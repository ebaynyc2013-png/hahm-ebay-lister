"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { flushSync } from "react-dom";
import { loadDraft, saveDraft, type WorkspaceDraft } from "@/lib/draft-store";
import { baseOf, mergeSince } from "@/lib/work-merge";
import { MissingFullPhotosError, missingFullPhotosNote, needsFullCopy, smallCopiesNote, withFullCopies } from "@/lib/full-photos";
import { claimQueued, cloudCardPhotoIds, enterCodeForCloud, eraseFromCloud, note, onBeforeCloudWrites, onCloudChanges, onCloudErased, onSyncState, photosFromCloud, startCloudSync, syncNow, syncStateNow, type SyncState } from "@/lib/cloud-sync";
import {
  canErase,
  canErasePhoto,
  isLoosePhoto,
  itemsWithoutErased,
  draftPhotosToErase,
  mergeErased,
  photosToErase,
  withoutDeletedGroups,
  withoutErased,
  workAfterCardDeleted,
} from "@/lib/erase-card";
import { PhotoRemoveWindow } from "./PhotoRemoveWindow";
import { draftPhotosToFind, mayGoBack, photosToFetch, putBackFound } from "@/lib/photo-repair";
import {
  deleteFromHistory,
  historyPhotos,
  isPublished,
  loadHistory,
  resetHistoryMemo,
  saveToHistory,
  type HistoryEntry,
} from "@/lib/history-store";
import { processFiles } from "@/lib/intake";
import { draftIssues } from "@/lib/client-review";
import { needsFreshFields, withFreshFields } from "@/lib/fresh-fields";
import { accessHeaders, apiPost } from "@/lib/api-client";
import { pacificToIso } from "@/lib/pacific-time";
import { getAnalysisModel, getSortModel } from "@/lib/model-preferences";
import { ANALYSIS_PHOTO_BUDGET, fitPhotosForAnalysis, resizeImage } from "@/lib/resize";
import { lookupEvidence, lookupFacts, needsLookup, skippedLookup, type ProductLookup } from "@/lib/product-lookup";
import { reviseListing } from "./reviseClient";
import type { CategoryPick } from "@/lib/category-pick";
import type { StepTiming } from "@/lib/step-times";
import { buildSku, nextIndexFromSkus, numberBatch, skuPrefix } from "@/lib/sku";
import { chunkImagesForUpload } from "@/lib/uploadBatches";
import { ACCOUNT_CHANGED, EbayConnect } from "./EbayConnect";
import { offerChoice } from "@/lib/offers";

// The active eBay account's slot, remembered on this device (not secret).
const ACCOUNT_KEY = "listing-writer:ebay-account";
import { ModelSelector } from "./ModelSelector";
import { ReviewBoard } from "./ReviewBoard";
import { similarKey, similarPhotos } from "@/lib/similar-listings";
import { DraftScreen } from "./DraftScreen";
import { PhotoViewer, openOnKey } from "./PhotoViewer";
import { DraftsButton } from "./DraftsButton";
import { HistoryPanel } from "./HistoryPanel";
import {
  historyPhotoIds,
  draftsAndPublished,
  isWritten,
  itemsScreenGroups,
  photosWithout,
  reviewOrphanIds,
  uploadPagePhotos,
  writtenToMove,
} from "@/lib/work-screen";
import { snapshotVersion, swapToPrevious } from "@/lib/previous-version";
import { BrandMemoryPanel } from "./BrandMemoryPanel";
import { loadBrandMarks, referencesForAnalysis } from "@/lib/brand-memory";
import { smallCopiesForRouting } from "@/lib/router-images";
import { baselineOf, cardChanges, itemKind, needsRules, ruleLine } from "@/lib/learn-diff";
import {
  categoriesFor,
  loadCategoryMemory,
  loadRules,
  rememberCategory,
  rememberRules,
  rulesToSend,
} from "@/lib/listing-memory";
import { ListingMemoryPanel } from "./ListingMemoryPanel";
import { MistakeLogPanel } from "./MistakeLogPanel";
import {
  QUEUE_CHECK_MS,
  afterCheck,
  queueFailure,
  splitByMode,
  type QueueCheck,
  type QueuedWrite,
} from "@/lib/write-queue";
import { lessonsForAnalysis, loadTagLessons } from "@/lib/tag-memory";
import { loadPhraseUses, markPhraseUsed, pickPhrases } from "@/lib/style-rotation";
import { TagMemoryPanel } from "./TagMemoryPanel";
import type {
  AnalyzeResponse,
  CompsSummary,
  EbayAccountInfo,
  ItemGroup,
  ListingResult,
  Photo,
  SortResponse,
} from "@/lib/types";

type Step = "upload" | "review" | "listings";
// Big batches are sorted in chunks of SORT_CHUNK photos per request — each
// chunk's thumbnail payload stays under Vercel's 4.5 MB body limit — then
// stitched back together with a merge check at every chunk boundary.
const MAX_PHOTOS = 300;
/** Photos one item can have on the draft screen (Olya, 10 Nov 2026). */
const ITEM_PHOTO_LIMIT = 12;
const SORT_CHUNK = 100;
const WRITE_CONCURRENCY = 3;
// eBay accepts at most 12 photos per listing. They ship to eBay in small
// batches (lib/uploadBatches.ts) before publish, so no single request ever
// nears Vercel's 4.5 MB body limit.
const MAX_PUBLISH_PHOTOS = 24;
// HTTP statuses worth waiting out and retrying: rate limits and transient
// platform errors.
const TRANSIENT_STATUSES = new Set([429, 502, 503, 504]);

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function newId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `id-${Math.floor(performance.now() * 1000)}-${Math.random()}`;
}

// Parse a fetch response as JSON, but turn non-JSON error bodies (e.g. a 413
// "Request Entity Too Large" plain-text page) into a friendly message instead
// of a cryptic "Unexpected token" error. Callers pass a hint that fits their
// step — "sort fewer photos" advice on a posting error sent sellers down the
// wrong path.
async function readJson(
  res: Response,
  tooLargeHint = "Try again with fewer or smaller photos.",
): Promise<any> {
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    if (res.status === 413) {
      throw new Error(
        `That was too much photo data to send at once. ${tooLargeHint}`,
      );
    }
    throw new Error(
      text.trim().slice(0, 140) || `Request failed (${res.status}).`,
    );
  }
}

// Run async workers over items with a fixed concurrency limit.
async function runPool<T>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<void>,
): Promise<void> {
  let cursor = 0;
  const runners = Array.from(
    { length: Math.min(limit, items.length) },
    async () => {
      while (cursor < items.length) {
        const idx = cursor++;
        await worker(items[idx]);
      }
    },
  );
  await Promise.all(runners);
}

export default function Home() {
  const [photos, setPhotos] = useState<Photo[]>([]);
  // The old "Shelf / bin" text. No longer shown or used in a SKU (Olya, 23 Dec
  // 2026); it only stays in the saved work as it was.
  const [binPrefix, setBinPrefix] = useState("");
  const [step, setStep] = useState<Step>("upload");
  const [groups, setGroups] = useState<ItemGroup[]>([]);
  const originalListingsRef = useRef<Record<string, ListingResult>>({});
  const [orphanIds, setOrphanIds] = useState<string[]>([]);
  // Photos erased with "Уже на eBay, стереть всё" (16 Dec 2026): never shown again.
  const [erasedPhotoIds, setErasedPhotoIds] = useState<string[]>([]);
  // Drafts deleted with "Удалить черновик" (Olya, 16 Dec 2026): never come back.
  const [deletedGroupIds, setDeletedGroupIds] = useState<string[]>([]);
  // The draft "Return to work" asked for: the drafts screen opens on it.
  const [draftFocus, setDraftFocus] = useState<{ id: string; at: number }>();
  const [historyNote, setHistoryNote] = useState("");
  const [dragging, setDragging] = useState(false);
  // The photo shown big on the photo screen (Olya, 13 Dec 2026).
  const [bigPhoto, setBigPhoto] = useState<number | null>(null);
  const [sorting, setSorting] = useState(false);
  const [sortProgress, setSortProgress] = useState<string | null>(null);
  // Where the old day-by-day numbering started. Kept as it was, like the text
  // above: every number now comes from the SKUs in use.
  const [skuStart, setSkuStart] = useState(0);
  // How far each month's numbers go on eBay, as last asked this visit.
  const ebaySkuIndex = useRef(new Map<string, number>());
  const [error, setError] = useState<string | null>(null);
  const [ebayConnected, setEbayConnected] = useState(false);
  // Which eBay account posts go to (1 Nov 2026: jewelry and clothing on
  // different accounts). `key` changes on a switch so cards reload policies.
  const [ebayAccount, setEbayAccount] = useState<EbayAccountInfo>({
    label: "",
    slot: null,
    key: 0,
  });
  const ebayAccountRef = useRef(ebayAccount);
  ebayAccountRef.current = ebayAccount;
  const [restored, setRestored] = useState(false);
  const [saveStatus, setSaveStatus] = useState("Loading saved work…");
  // The cloud copy (11 Nov 2026): same work in every Chrome profile and device.
  // Sellers never see the sync working — only a warning when saving fails.
  // The status icon is for the site's owner; until sellers have their own
  // sign-in, everyone on this site is the owner (11 Nov 2026).
  const SHOW_CLOUD_ICON = true;
  const [cloud, setCloud] = useState<SyncState>({ phase: "off", message: "" });
  useEffect(() => onSyncState(setCloud), []);
  const [readOnly, setReadOnly] = useState(false);
  // Written cards kept after they leave the work screen (see history-store).
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  // Photos of drafts in History never show on the first page, in Needs review
  // or in Sort (Olya, 16 Dec 2026). Until History is read, Sort waits, so it
  // never sorts (and pays for) a History draft's photos again.
  const [historyReady, setHistoryReady] = useState(false);
  // The × on a loose photo opens a window first: this photo, all, or cancel
  // (Olya, 23 Dec 2026). Then a short note says what happened.
  const [askErasePhoto, setAskErasePhoto] = useState<string | null>(null);
  const [photoNote, setPhotoNote] = useState("");
  const historyIds = useMemo(() => historyPhotoIds(history), [history]);
  const historyCardIds = useMemo(() => new Set(history.map((h) => h.id)), [history]);
  const [historyError, setHistoryError] = useState("");
  // The "Drafts" list under the big button (Olya, 24 Dec 2026). Not part of
  // the saved work: it only opens and closes on this page.
  const [draftsOpen, setDraftsOpen] = useState(false);
  const [returningId, setReturningId] = useState<string>();
  const inFlight = useRef(new Set<string>());
  const inputRef = useRef<HTMLInputElement>(null);

  const photoMap = useMemo(() => {
    const m = new Map<string, Photo>();
    photos.forEach((p) => m.set(p.id, p));
    return m;
  }, [photos]);
  const photoById = useCallback((id: string) => photoMap.get(id), [photoMap]);

  useEffect(() => {
    let active = true;
    let release: () => void = () => {};
    const restore = async () => {
      try {
        // First bring in what was done in other profiles and devices. Never
        // fails the restore: without the cloud, this browser's copy opens.
        await startCloudSync().catch(() => {});
        const d = await loadDraft();
        note(`page opened groups=${d?.groups.length ?? "none"}`);
        if (d && active) {
          setPhotos(d.photos);
          setGroups(withoutDeletedGroups(d.groups, d.deletedGroupIds));
          setOrphanIds(d.orphanIds);
          setErasedPhotoIds(d.erasedPhotoIds ?? []);
          setDeletedGroupIds(d.deletedGroupIds ?? []);
          setBinPrefix(d.binPrefix);
          setSkuStart(d.skuStart);
          setStep(d.step);
        }
      } catch (e) {
        if (active) {
          setError((e as Error).message);
          setSaveStatus(
            "Autosave unavailable — keep this tab open and export drafts.",
          );
        }
      } finally {
        if (active) setRestored(true);
      }
    };
    if (navigator.locks)
      void navigator.locks.request(
        "listing-writer-workspace",
        { ifAvailable: true },
        async (lock) => {
          if (!active) return;
          if (!lock) {
            setReadOnly(true);
            setRestored(true);
            return;
          }
          await restore();
          await new Promise<void>((resolve) => {
            release = resolve;
            if (!active) resolve();
          });
        },
      );
    else void restore();
    return () => {
      active = false;
      release();
    };
  }, []);
  // Photos the screen names but has no picture for — in Needs review or on an
  // item — are looked for in the cloud by their id (Olya, 16 Dec 2026: 44
  // photos counted with no pictures, though the cloud held all of them). Each
  // is looked for once per visit, and again after every sync with the cloud.
  const triedFromCloud = useRef(new Set<string>());
  useEffect(() => {
    if (cloud.phase === "idle") triedFromCloud.current.clear();
  }, [cloud.phase]);
  useEffect(() => {
    if (!restored || readOnly) return;
    if (cloud.phase !== "idle" && cloud.phase !== "error") return;
    const want = photosToFetch(
      photos.map((p) => p.id),
      groups,
      orphanIds,
      triedFromCloud.current,
    );
    if (!want.length) return;
    want.forEach((id) => triedFromCloud.current.add(id));
    note(`fetch named photos want=${want.length}`);
    const putOnScreen = (got: Photo[]) => {
      if (!got.length) return;
      const small = new Set(got.filter(needsFullCopy).map((p) => p.id));
      const big = new Set(
        [...photosRef.current, ...got].filter((p) => !needsFullCopy(p)).map((p) => p.id),
      );
      setPhotos((prev) => {
        const have = new Set(prev.map((p) => p.id));
        return [...withFullCopies(prev, got), ...got.filter((p) => !have.has(p.id))];
      });
      setGroups((prev) =>
        putBackFound(prev, new Set(got.map((p) => p.id)), ITEM_PHOTO_LIMIT, small, big),
      );
    };
    // A draft's photos are looked for in this browser's History first (Olya,
    // 23 Dec 2026: the Lancome draft showed 0 photos though History held all
    // 7) and shown at once; then the cloud is asked for everything still
    // missing and for the big copy of every small one.
    const ofDrafts = new Set(draftPhotosToFind(photos.map((p) => p.id), groups));
    void (async () => {
      const here = await historyPhotos(want.filter((id) => ofDrafts.has(id))).catch(() => [] as Photo[]);
      putOnScreen(here);
      const hereBig = new Set(here.filter((p) => !needsFullCopy(p)).map((p) => p.id));
      const fromCloud = await photosFromCloud(want.filter((id) => !hereBig.has(id)));
      note(`fetch named photos here=${here.length} cloud=${fromCloud.length}`);
      putOnScreen(fromCloud);
    })();
  }, [restored, readOnly, cloud.phase, photos, groups, orphanIds]);

  // The work screen as it is right now, for the cloud sync below.
  const workNow = useRef<WorkspaceDraft>(undefined);
  workNow.current = {
    version: 1,
    photos,
    groups,
    orphanIds,
    ...(erasedPhotoIds.length ? { erasedPhotoIds } : {}),
    ...(deletedGroupIds.length ? { deletedGroupIds } : {}),
    binPrefix,
    skuStart,
    step,
    updatedAt: Date.now(),
  };
  const restoredRef = useRef(false);
  restoredRef.current = restored;
  // While the cloud sync writes, saving waits (Olya, 23 Dec 2026): the screen
  // is saved first, then takes what arrived, and only then saves again.
  const gate = useRef<Promise<void> | null>(null);
  const flushed = useRef<WorkspaceDraft>(undefined);
  useEffect(
    () =>
      onBeforeCloudWrites(async () => {
        let open: () => void = () => {};
        const mine = new Promise<void>((resolve) => (open = resolve));
        gate.current = mine;
        for (let i = 0; i < 100 && !restoredRef.current; i++) await sleep(50);
        flushed.current = undefined;
        if (restoredRef.current && !readOnly && workNow.current) {
          const now = { ...workNow.current, updatedAt: Date.now() };
          flushed.current = now;
          await saveDraft(now)
            .then(() => saveToHistory(withoutDeletedGroups(now.groups, now.deletedGroupIds ?? []), now.photos))
            .catch(() => {});
        }
        return () => {
          if (gate.current === mine) gate.current = null;
          open();
        };
      }),
    [readOnly],
  );
  // Work from another browser or device arrived after the lister opened: put
  // it on the screen straight away (no reload button for sellers). What she
  // typed in the meantime stays, and so does an item being written or posted
  // here right now.
  useEffect(
    () =>
      onCloudChanges(async () => {
        if (readOnly) return;
        triedFromCloud.current.clear();
        try {
          const d = await loadDraft();
          resetHistoryMemo();
          const cards = await loadHistory();
          await sleep(0);
          note(`page refreshed groups=${d?.groups.length ?? "none"}`);
          flushSync(() => {
            if (d) {
              const busy = new Set(inFlight.current);
              for (const g of workNow.current?.groups ?? [])
                if (g.status === "writing" || g.postStatus === "posting" || (g.status === "queued" && !g.queue))
                  busy.add(g.id);
              const next = (
                flushed.current && restoredRef.current
                  ? mergeSince(baseOf(flushed.current), workNow.current, d, busy)
                  : d
              ) as WorkspaceDraft;
              setPhotos(next.photos);
              setGroups(withoutDeletedGroups(next.groups, next.deletedGroupIds));
              setOrphanIds(next.orphanIds);
              setErasedPhotoIds(next.erasedPhotoIds ?? []);
              setDeletedGroupIds(next.deletedGroupIds ?? []);
              setBinPrefix(next.binPrefix);
              setSkuStart(next.skuStart);
              setStep(next.step);
            }
            setHistory(cards);
          });
        } catch {
          /* the next change brings it */
        }
      }),
    [readOnly],
  );
  // Mark changed work unsaved before paint; older save completions cannot clear it.
  useLayoutEffect(() => {
    if (!restored || readOnly) return;
    let current = true;
    setSaveStatus("Saving…");
    const timer = setTimeout(async () => {
      // Work from the cloud is just being written: wait, then save only if
      // this is still what the screen shows.
      while (gate.current) await gate.current;
      if (!current) return;
      void saveDraft({
        version: 1,
        photos,
        groups,
        orphanIds,
        ...(erasedPhotoIds.length ? { erasedPhotoIds } : {}),
        ...(deletedGroupIds.length ? { deletedGroupIds } : {}),
        binPrefix,
        skuStart,
        step,
        updatedAt: Date.now(),
      })
        .then(() => {
          if (current) setSaveStatus("Saved on this device");
        })
        // Then copy every written card into History, so the next batch
        // replacing the work screen never takes a listing with it.
        .then(async () => {
          while (gate.current) await gate.current;
          return current ? saveToHistory(withoutDeletedGroups(groups, deletedGroupIds), photos) : false;
        })
        .then(async (changed) => {
          if (changed) setHistory(await loadHistory());
          setHistoryError("");
        })
        .catch(() => {
          if (current)
            setSaveStatus(
              "Could not save — device storage may be full. Keep this tab open and export drafts.",
            );
          setHistoryError(
            "Could not save to History — device storage may be full. Delete old cards from History to make room.",
          );
        });
    }, 300);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [
    restored,
    readOnly,
    photos,
    groups,
    orphanIds,
    erasedPhotoIds,
    deletedGroupIds,
    binPrefix,
    skuStart,
    step,
  ]);

  // A draft deleted here or in another Chrome leaves History too, so it never
  // comes back from there (Olya, 16 Dec 2026).
  useEffect(() => {
    if (!historyReady || readOnly || !deletedGroupIds.length) return;
    const gone = new Set(deletedGroupIds);
    const left = history.filter((h) => gone.has(h.id));
    if (!left.length) return;
    void (async () => {
      try {
        for (const h of left) await deleteFromHistory(h.id);
        setHistory(await loadHistory());
      } catch {
        /* tried again on the next change */
      }
    })();
  }, [historyReady, readOnly, deletedGroupIds, history]);

  // History lives beside the saved work, in this browser.
  useEffect(() => {
    if (!restored || readOnly) return;
    void loadHistory()
      .then(setHistory)
      .catch(() => setHistoryError("History could not be read on this device."))
      .finally(() => setHistoryReady(true));
  }, [restored, readOnly]);

  /**
   * Bring a card back from History onto the work screen, beside whatever is
   * already there — nothing on the screen is replaced. A card not yet on eBay
   * whose category check has expired (it is good for 23 hours) gets a fresh
   * one at no AI cost, so it can be published without pressing Prepare.
   */
  const returnToWork = async (entry: HistoryEntry) => {
    setReturningId(entry.id);
    setHistoryError("");
    try {
      // Photos first from this computer, then any still missing from the
      // cloud (Olya, 15 Dec 2026: a draft written in another Chrome came back
      // here with 0 photos — its photos were only in the cloud).
      // The cloud's copy of the card too (Olya, 16 Dec 2026): this browser's
      // copy may list fewer photos. Photos only the cloud's list names count
      // as lost ones: they come back if found, in the places still free.
      const fromCloudList = await cloudCardPhotoIds(entry.id);
      const extraLost = fromCloudList.filter(
        (id) => !entry.group.photoIds.includes(id) && !(entry.group.lostPhotoIds ?? []).includes(id),
      );
      const lostIds = [...(entry.group.lostPhotoIds ?? []), ...extraLost];
      const wanted = [...entry.group.photoIds, ...lostIds];
      const onScreen = new Set(photosRef.current.map((p) => p.id));
      const here = await historyPhotos(wanted.filter((id) => !onScreen.has(id)));
      const found = new Set([...onScreen, ...here.map((p) => p.id)]);
      // A photo held here only as its small copy asks the cloud for its big
      // copy too, so Re-analyze and posting can use it (Olya, 16 Dec 2026).
      // The small copy stays when the cloud has none.
      const smallHere = new Set(
        [...photosRef.current, ...here]
          .filter((p) => wanted.includes(p.id) && needsFullCopy(p))
          .map((p) => p.id),
      );
      const fromCloud = await photosFromCloud(
        wanted.filter((id) => !found.has(id) || smallHere.has(id)),
      );
      const hereIds = new Set(here.map((p) => p.id));
      const back = [
        ...withFullCopies(here, fromCloud),
        ...fromCloud.filter((p) => !hereIds.has(p.id) && !onScreen.has(p.id)),
      ];
      const upgraded = fromCloud.filter((p) => onScreen.has(p.id));
      const has = new Set([...found, ...fromCloud.map((p) => p.id)]);
      // A lost photo that turned up goes back onto the item, in its place.
      // A photo found nowhere moves to the item's lost photos: it no longer
      // takes a place out of 12 or stops posting, and its id stays, so the
      // cloud keeps it and the next "Return to work" looks for it again.
      const kept = entry.group.photoIds.filter((id) => has.has(id));
      // A small copy does not come back among her big photos (23 Dec 2026).
      const bigNow = new Set(
        [...photosRef.current, ...here, ...fromCloud].filter((p) => !needsFullCopy(p)).map((p) => p.id),
      );
      const smallNow = new Set([...has].filter((id) => !bigNow.has(id)));
      const lostFound = lostIds
        .filter((id) => has.has(id) && !kept.includes(id) && mayGoBack(id, kept, smallNow, bigNow))
        .slice(0, Math.max(0, ITEM_PHOTO_LIMIT - kept.length));
      const stillLost = wanted.filter(
        (id) => !kept.includes(id) && !lostFound.includes(id),
      );
      const group: ItemGroup = {
        ...entry.group,
        photoIds: [...kept, ...lostFound],
        lostPhotoIds: stillLost.length ? [...new Set(stillLost)] : undefined,
        status: entry.group.listing ? "done" : "idle",
        postStatus:
          entry.group.postStatus === "posting" ? "error" : entry.group.postStatus,
      };
      setPhotos((prev) => {
        const have = new Set(prev.map((p) => p.id));
        return [...withFullCopies(prev, upgraded), ...back.filter((p) => !have.has(p.id))];
      });
      setGroups((prev) =>
        prev.some((g) => g.id === group.id)
          ? prev.map((g) => (g.id === group.id ? group : g))
          : [...prev, group],
      );
      setOrphanIds((prev) => prev.filter((id) => !group.photoIds.includes(id)));
      // The drafts screen opens on this item (Olya, 16 Dec 2026).
      setDraftFocus({ id: group.id, at: Date.now() });
      setStep("listings");
      setDraftsOpen(false);
      window.scrollTo({ top: 0 });
      const listing = group.listing;
      if (
        listing?.category_id &&
        !isPublished(group) &&
        (!group.preparation || group.preparation.expiresAt < Date.now())
      ) {
        // No photos and no enrich: the category is already chosen, so this
        // only re-reads eBay's fields and conditions — no AI call.
        const pd = await readJson(
          await apiPost("/api/ebay/prepare", { listing, images: [], enrich: false }),
        );
        setGroups((prev) =>
          prev.map((g) =>
            g.id !== group.id || g.listing !== listing
              ? g
              : pd.ok
                ? {
                    ...g,
                    listing: pd.listing,
                    preparation: {
                      ...pd.preparation,
                      categoryChoices:
                        pd.preparation?.categoryChoices ??
                        group.preparation?.categoryChoices,
                    },
                    preparationError: undefined,
                  }
                : { ...g, preparationError: pd.error },
          ),
        );
      }
    } catch (e) {
      setHistoryError((e as Error).message);
    } finally {
      setReturningId(undefined);
    }
  };

  /**
   * "Уже на eBay, стереть всё" (Olya, 16 Dec 2026): the card, its description
   * and every photo only it uses are erased for good — from History, from the
   * work screen (its photos do not come back to the first page) and, after the
   * next save, from the lister cloud. A photo another card or item uses stays.
   */
  const eraseEverywhere = async (entry: HistoryEntry) => {
    // Only a card on eBay is erased (Olya, 16 Dec 2026: "только на Published").
    if (!canErase(entry)) return;
    try {
      const others = (await loadHistory()).filter((h) => h.id !== entry.id);
      const work = groupsRef.current.filter((g) => g.id !== entry.id);
      const ids = photosToErase(entry, others, work);
      const gone = new Set(ids);
      await deleteFromHistory(entry.id);
      const left = withoutErased(gone, photosRef.current, orphanIdsRef.current, work);
      // Remembered as deleted too (Olya, 29 Dec 2026), so a browser that still
      // has the item on its work screen does not write the card again.
      setDeletedGroupIds((prev) => mergeErased(prev, [entry.id]));
      setGroups(work);
      setPhotos(left.photos);
      setOrphanIds(left.orphanIds);
      setErasedPhotoIds((prev) => mergeErased(prev, ids));
      setHistory(await loadHistory());
      setHistoryError("");
      const title = entry.group.listing?.title || entry.group.name;
      setHistoryNote(
        ids.length
          ? `Стёрто навсегда: «${title}». Фото (${ids.length}) стираются и из облака.`
          : `Стёрто навсегда: «${title}».`,
      );
      note(`erase card photos=${ids.length}`);
      eraseFromCloud(ids);
    } catch (e) {
      setHistoryError((e as Error).message);
    }
  };
  useEffect(
    () =>
      onCloudErased(({ removed, waiting }) => {
        if (!removed && !waiting) return;
        setHistoryNote(
          waiting
            ? `Из облака стёрто фото: ${removed}. Ещё ${waiting} сотрутся после следующего сохранения.`
            : `Из облака стёрто фото: ${removed}. Место в облаке освободилось.`,
        );
      }),
    [],
  );

  /**
   * "Удалить черновик" (Olya, 16 Dec 2026: «Стереть навсегда»): the draft
   * leaves the drafts screen, History and the cloud for good, and is
   * remembered, so neither the cloud nor another Chrome brings it back. Its
   * photos are erased forever too, except a photo another draft still uses.
   */
  const deleteDraftForever = async (groupId: string) => {
    const draft = groupsRef.current.find((g) => g.id === groupId);
    if (!draft || !historyReady) return false;
    try {
      const cards = await loadHistory();
      const work = groupsRef.current.filter((g) => g.id !== groupId);
      const ids = draftPhotosToErase(draft, cards, work);
      await deleteFromHistory(groupId);
      const left = withoutErased(new Set(ids), photosRef.current, orphanIdsRef.current, work);
      setDeletedGroupIds((prev) => mergeErased(prev, [groupId]));
      setGroups(work);
      setPhotos(left.photos);
      setOrphanIds(left.orphanIds);
      setErasedPhotoIds((prev) => mergeErased(prev, ids));
      setHistory(await loadHistory());
      const title = draft.listing?.title || draft.name;
      setHistoryNote(
        ids.length
          ? `Черновик стёрт навсегда: «${title}». Фото (${ids.length}) стираются и из облака.`
          : `Черновик стёрт навсегда: «${title}».`,
      );
      note(`delete draft photos=${ids.length}`);
      eraseFromCloud(ids);
      if (!work.length) setStep("upload");
      return true;
    } catch (e) {
      setHistoryError((e as Error).message);
      return false;
    }
  };

  /**
   * "Delete" beside a card, in the Drafts list or in History. The card goes
   * from History and is remembered as deleted (Olya, 29 Dec 2026: "кольцо
   * Пандора я удалила. Но оно все еще в моих драфтах"), so no other browser
   * and no copy in the cloud brings it back. Before, only the card went: a
   * browser that still had the item on its work screen wrote it again.
   */
  const removeFromHistory = async (entry: HistoryEntry) => {
    // An item being written, waiting in the cheap queue or being posted has
    // no Delete. If one got here all the same, it is left alone.
    const live = groupsRef.current.find((g) => g.id === entry.id);
    if (
      live &&
      (inFlight.current.has(live.id) ||
        live.status === "writing" ||
        live.status === "queued" ||
        live.postStatus === "posting")
    )
      return;
    try {
      await deleteFromHistory(entry.id);
      const cards = await loadHistory();
      setDeletedGroupIds((prev) => mergeErased(prev, [entry.id]));
      setGroups((prev) => workAfterCardDeleted({ groups: prev }, entry.id, newId).groups);
      setHistory(cards);
      note("delete card");
    } catch (e) {
      setHistoryError((e as Error).message);
    }
  };

  // Latest groups, readable inside async workers without stale closures.
  const groupsRef = useRef(groups);
  useEffect(() => {
    groupsRef.current = groups;
  }, [groups]);
  const photosRef = useRef(photos);
  useEffect(() => {
    photosRef.current = photos;
  }, [photos]);
  const orphanIdsRef = useRef(orphanIds);
  useEffect(() => {
    orphanIdsRef.current = orphanIds;
  }, [orphanIds]);
  // eBay's fields expire 23 hours after they are prepared. A draft that waits
  // on the drafts screen gets them renewed by itself an hour before, with no
  // AI call and no change to the draft (her Carbo Inox scissors, 22 Dec 2026).
  const renewing = useRef(new Set<string>());
  const [renewTick, setRenewTick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setRenewTick((n) => n + 1), 5 * 60_000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    for (const g of groups) {
      if (!needsFreshFields(g) || renewing.current.has(g.id)) continue;
      const listing = g.listing!;
      const stamp = g.preparation!.expiresAt;
      renewing.current.add(g.id);
      void (async () => {
        try {
          const pd = await readJson(
            await apiPost("/api/ebay/prepare", { listing, images: [], enrich: false }),
          );
          setGroups((prev) =>
            prev.map((x) =>
              x.id !== g.id ||
              x.listing?.category_id !== listing.category_id ||
              x.preparation?.expiresAt !== stamp
                ? x
                : pd.ok
                  ? withFreshFields(x, pd.preparation)
                  : { ...x, preparationError: pd.error },
            ),
          );
          if (pd.ok) renewing.current.delete(g.id);
          // A failed try is tried again in ten minutes, not on every render.
          else setTimeout(() => renewing.current.delete(g.id), 10 * 60_000);
        } catch (e) {
          setTimeout(() => renewing.current.delete(g.id), 10 * 60_000);
          setGroups((prev) =>
            prev.map((x) =>
              x.id === g.id ? { ...x, preparationError: (e as Error).message } : x,
            ),
          );
        }
      })();
    }
  }, [groups, renewTick]);
  /**
   * A new batch is starting ("Sort" or "These photos are one item"): written
   * drafts go to History and leave the work screen, with their photos (Olya,
   * 15 Dec 2026: "after the drafts are written, the photos must not stay on
   * the first page"). A draft leaves only once History holds every one of its
   * photos; if History cannot save, every draft stays where it is. Returns the
   * written drafts that stay.
   */
  const moveWrittenToHistory = async (): Promise<ItemGroup[]> => {
    const all = groupsRef.current;
    const written = all.filter(isWritten);
    if (!written.length) return [];
    try {
      await saveToHistory(all, photosRef.current);
      const inHistory = new Set(
        (await historyPhotos(written.flatMap((g) => g.photoIds))).map((p) => p.id),
      );
      const { leave, stay } = writtenToMove(all, inHistory);
      setHistory(await loadHistory());
      // Last, so the photos and the drafts leave the screen together.
      setPhotos((prev) => photosWithout(prev, leave, stay));
      return stay;
    } catch {
      setHistoryError(
        "Could not save to History — device storage may be full. Your written drafts stay on the drafts screen.",
      );
      return written;
    }
  };

  /** "Вернуть старую": the spare copy comes back, the newer one becomes the spare. */
  const restorePrevious = (groupId: string) => {
    if (inFlight.current.has(groupId)) return;
    setGroups((prev) => prev.map((g) => (g.id === groupId ? swapToPrevious(g) : g)));
  };

  /**
   * Copy the written cards into History right now, before something replaces
   * or drops them. The autosave does this too, but only once the page has
   * been still for a moment — a quick click onto the next batch beat it.
   */
  const keepInHistory = () =>
    void saveToHistory(groupsRef.current, photosRef.current)
      .then(async (changed) => {
        if (changed) setHistory(await loadHistory());
      })
      .catch(() =>
        setHistoryError(
          "Could not save to History — device storage may be full. Delete old cards from History to make room.",
        ),
      );

  // Keep eBay connection status in sync (also after the connect bar updates).
  useEffect(() => {
    const check = () =>
      fetch("/api/ebay/status", { cache: "no-store", headers: accessHeaders() })
        .then((r) => r.json())
        .then((d) => {
          setEbayConnected(Boolean(d.connected));
          const active = (d.accounts ?? []).find(
            (a: { active?: boolean }) => a.active,
          ) as { slot: number; label: string } | undefined;
          const slot = active?.slot ?? null;
          // Remembered across visits: a switch made elsewhere (or a newly
          // connected account) still clears the other account's policies.
          let before: string | null = null;
          try {
            before = localStorage.getItem(ACCOUNT_KEY);
            if (slot !== null) localStorage.setItem(ACCOUNT_KEY, String(slot));
          } catch {
            /* storage unavailable: compare within this visit only */
          }
          const prev = ebayAccountRef.current;
          const changed =
            slot !== null &&
            ((prev.slot !== null && prev.slot !== slot) ||
              (prev.slot === null && before !== null && before !== String(slot)));
          if (changed) {
            // Policies and the shipping origin belong to one eBay account;
            // the new account's are loaded by each card.
            setGroups((gs) =>
              gs.map((g) =>
                g.postStatus === "posted" || !g.shipping
                  ? g
                  : {
                      ...g,
                      shipping: {
                        ...g.shipping,
                        fulfillmentPolicyId: undefined,
                        paymentPolicyId: undefined,
                        returnPolicyId: undefined,
                        locationKey: undefined,
                      },
                    },
              ),
            );
          }
          setEbayAccount((a) =>
            a.slot === slot && a.label === (d.activeLabel ?? "")
              ? a
              : {
                  label: d.activeLabel ?? "",
                  slot,
                  key: changed ? a.key + 1 : a.key,
                },
          );
        })
        .catch(() => setEbayConnected(false));
    check();
    const onFocus = () => check();
    window.addEventListener("focus", onFocus);
    window.addEventListener(ACCOUNT_CHANGED, onFocus);
    return () => {
      window.removeEventListener("focus", onFocus);
      window.removeEventListener(ACCOUNT_CHANGED, onFocus);
    };
  }, []);

  // ── Upload ──────────────────────────────────────────────
  const addFiles = useCallback(
    async (fileList: FileList | null) => {
      if (!fileList || fileList.length === 0) return;
      setError(null);
      const files = Array.from(fileList).filter((f) =>
        f.type.startsWith("image/"),
      );
      if (files.length === 0) {
        setError("Those didn't look like photos. Use JPG, PNG, or WebP.");
        return;
      }
      try {
        // Room counts only the photos on this page: a written draft's photos
        // have left it (Olya, 15 Dec 2026).
        const room = Math.max(0, MAX_PHOTOS - uploadPagePhotos(photos, groups, historyIds).length);
        const result = await processFiles(files, room, resizeImage);
        const resized = result.values;
        if (result.errors.length) setError(result.errors.join("; "));
        // Never cut photos already here: only the new ones are limited.
        setPhotos((prev) => [
          ...prev,
          ...resized.slice(0, room).map((r) => ({ id: newId(), ...r })),
        ]);
      } catch (e) {
        setError((e as Error).message);
      }
    },
    [photos, groups, historyIds],
  );

  // Photos added on the draft screen to one item, up to 12 for that item.
  // Returns how many were added; the draft then asks about Re-analyze.
  const addPhotosToGroup = async (groupId: string, fileList: FileList | null): Promise<number> => {
    const group = groupsRef.current.find((g) => g.id === groupId);
    if (!group || !fileList || fileList.length === 0) return 0;
    setError(null);
    const files = Array.from(fileList).filter((f) => f.type.startsWith("image/"));
    if (files.length === 0) {
      setError("Those didn't look like photos. Use JPG, PNG, or WebP.");
      return 0;
    }
    // Photos this computer does not have do not take places (Olya, 15 Dec
    // 2026): they move to the item's lost photos, kept so the cloud never
    // throws them away, and the new photos take their places.
    // Small copies (360 px, too small for eBay) make room the same way, once
    // the cloud was asked for their big copies (Olya, 23 Dec 2026).
    const smallHere = photosRef.current.filter((p) => group.photoIds.includes(p.id) && needsFullCopy(p));
    const bigFromCloud = smallHere.length ? await photosFromCloud(smallHere.map((p) => p.id)) : [];
    if (bigFromCloud.length) setPhotos((prev) => withFullCopies(prev, bigFromCloud));
    const have = new Set(
      [...photosRef.current, ...bigFromCloud].filter((p) => !needsFullCopy(p)).map((p) => p.id),
    );
    const lost = group.photoIds.filter((id) => !have.has(id));
    const room = Math.max(0, ITEM_PHOTO_LIMIT - (group.photoIds.length - lost.length));
    try {
      const result = await processFiles(files, room, resizeImage);
      const errors = result.errors.map((e) =>
        e.includes("exceed the batch limit") ? `Up to ${ITEM_PHOTO_LIMIT} photos per item — the rest were not added.` : e,
      );
      if (errors.length) setError(errors.join("; "));
      const added: Photo[] = result.values.map((r) => ({ id: newId(), ...r }));
      if (!added.length) return 0;
      const ids = added.map((x) => x.id);
      setPhotos((prev) => [...prev, ...added]);
      setGroups((prev) =>
        prev.map((g) =>
          g.id === groupId
            ? {
                ...g,
                photoIds: [...g.photoIds.filter((id) => !lost.includes(id)), ...ids],
                ...(lost.length
                  ? { lostPhotoIds: [...new Set([...(g.lostPhotoIds ?? []), ...lost])] }
                  : {}),
                ...(g.analysisPhotoIds
                  ? { analysisPhotoIds: [...g.analysisPhotoIds.filter((id) => !lost.includes(id)), ...ids] }
                  : {}),
              }
            : g,
        ),
      );
      return added.length;
    } catch (e) {
      setError((e as Error).message);
      return 0;
    }
  };

  /**
   * The × on a loose photo (first page, Needs review) erases it forever, or
   * all of them at once (23 Dec 2026): from this Chrome, from the work screen
   * and, after the next save, from the lister cloud, so they never come back
   * (Olya, 16 Dec 2026). A photo sorted into an item with no text yet leaves
   * that item (24 Dec 2026). A photo a draft uses — on the work screen or in
   * History — is never erased this way.
   */
  const erasePhotosForever = (asked: string[]) => {
    if (!historyReady) {
      setPhotoNote("Not erased: your saved drafts are still loading. Try again in a moment.");
      return;
    }
    const ids = asked.filter((id) =>
      canErasePhoto(id, groupsRef.current, historyIds, historyCardIds, inFlight.current),
    );
    if (!ids.length) {
      setPhotoNote("Not erased: this photo's item is being written or already has a text.");
      return;
    }
    const gone = new Set(ids);
    const work = itemsWithoutErased(groupsRef.current, gone);
    const left = withoutErased(gone, photosRef.current, orphanIdsRef.current, work);
    setGroups(work);
    setPhotos(left.photos);
    setOrphanIds(left.orphanIds);
    setErasedPhotoIds((prev) => mergeErased(prev, ids));
    setPhotoNote(
      ids.length === 1
        ? "Фото стёрто навсегда. Из облака оно сотрётся после следующего сохранения."
        : `Стёрто навсегда фото: ${ids.length}. Из облака они сотрутся после следующего сохранения.`,
    );
    note(`erase loose photos=${ids.length}`);
    eraseFromCloud(ids);
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    void addFiles(e.dataTransfer.files);
  };

  // ── SKU numbering ───────────────────────────────────────
  // A month's items are numbered 1, 2, 3… (Dec-2026-1). Every next batch of
  // that month continues after every SKU already in use — on eBay, on this
  // screen and in History — so no two items ever share a SKU.
  const nextSkuIndex = async (prefix: string): Promise<number> => {
    const local = nextIndexFromSkus(
      [...groupsRef.current, ...history.map((h) => h.group)].map((g) => g.sku),
      prefix,
    );
    let remote = 0;
    try {
      const r = await apiPost("/api/ebay/next-sku", { prefix });
      const d = (await readJson(r)) as { ok?: boolean; nextIndex?: number };
      if (d.ok && Number.isInteger(d.nextIndex)) {
        remote = d.nextIndex as number;
        ebaySkuIndex.current.set(prefix, remote);
      }
    } catch {
      /* not connected or lookup failed — this device's numbering only */
    }
    return Math.max(local, remote);
  };
  /** The month an item's photos were taken in: its first photo that says one. */
  const itemSkuPrefix = (photoIds: string[]): string =>
    skuPrefix(
      photoIds.map((id) => photosRef.current.find((p) => p.id === id)?.takenMonth).find(Boolean),
    );
  /** New SKUs for a batch of items, given each one's photos. */
  const newSkus = async (items: string[][]): Promise<string[]> => {
    const prefixes = items.map(itemSkuPrefix);
    const used = new Map<string, number>();
    for (const p of new Set(prefixes)) used.set(p, await nextSkuIndex(p));
    return numberBatch(prefixes, used);
  };

  // ── Sort ────────────────────────────────────────────────
  const sort = async () => {
    // Only the photos on the first page: a written draft's photos are never
    // sorted (and paid for) again (Olya, 15 Dec 2026).
    if (!historyReady) return;
    const sortable = uploadPagePhotos(photos, groups, historyIds);
    if (sortable.length === 0) return;
    setSorting(true);
    setError(null);
    try {
      // Sort in chunks so each request's thumbnail payload stays small.
      type RawGroup = { name: string; photoIds: string[] };
      const chunkResults: RawGroup[][] = [];
      const orphanIdsAll: string[] = [];
      for (let off = 0; off < sortable.length; off += SORT_CHUNK) {
        const chunk = sortable.slice(off, off + SORT_CHUNK);
        if (sortable.length > SORT_CHUNK) {
          setSortProgress(
            `Sorting photos ${off + 1}–${off + chunk.length} of ${sortable.length}…`,
          );
        }
        const res = await apiPost("/api/sort", {
          // Use the small thumbnail for sorting to keep the payload small.
          images: chunk.map((p) => ({
            mediaType: p.mediaType,
            data: p.previewUrl.split(",")[1],
          })),
          sortModel: getSortModel() ?? undefined,
        });
        const data = (await readJson(
          res,
          "Try sorting fewer photos per batch.",
        )) as SortResponse;
        if (!data.ok || !data.groups) {
          throw new Error(data.error || "Could not sort the photos.");
        }
        const idxToId = (i: number) => chunk[i]?.id;
        chunkResults.push(
          data.groups
            .map((g) => ({
              name: g.name,
              photoIds: g.photoIndices.map(idxToId).filter(Boolean) as string[],
            }))
            .filter((g) => g.photoIds.length > 0),
        );
        orphanIdsAll.push(
          ...((data.orphanIndices ?? [])
            .map(idxToId)
            .filter(Boolean) as string[]),
        );
      }

      // Cross-chunk identity requires review; never join physical items from one thumbnail.
      const merged: RawGroup[] = chunkResults.flat();
      const assigned = new Set<string>();
      merged.forEach((g) => g.photoIds.forEach((id) => assigned.add(id)));
      orphanIdsAll.forEach((id) => assigned.add(id));
      // Any photo the sorter never placed shouldn't vanish — surface it.
      const leftover = sortable
        .filter((p) => !assigned.has(p.id))
        .map((p) => p.id);

      const skus = await newSkus(merged.map((g) => g.photoIds));
      const nextGroups: ItemGroup[] = merged.map((g, i) => ({
        id: newId(),
        sku: skus[i],
        name: g.name,
        photoIds: g.photoIds,
        status: "idle",
      }));
      const stay = await moveWrittenToHistory();
      setGroups([...stay, ...nextGroups]);
      setOrphanIds([...orphanIdsAll, ...leftover]);
      setStep("review");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSorting(false);
      setSortProgress(null);
    }
  };

  // ── Review edits ────────────────────────────────────────
  const rename = (groupId: string, name: string) =>
    setGroups((prev) =>
      prev.map((g) => (g.id === groupId ? { ...g, name } : g)),
    );

  const renameSku = (groupId: string, sku: string) =>
    setGroups((prev) =>
      prev.map((g) => (g.id === groupId ? { ...g, sku } : g)),
    );

  const movePhoto = (photoId: string, toGroupId: string | "orphans") => {
    // Moving a photo clears that card's listing; History keeps the last one.
    keepInHistory();
    setGroups((prev) =>
      prev.map((g) => {
        const nextIds =
          g.id === toGroupId
            ? g.photoIds.includes(photoId)
              ? g.photoIds
              : [...g.photoIds, photoId]
            : g.photoIds.filter((id) => id !== photoId);
        // A gained/lost photo invalidates an already-written listing — reset
        // it so "Write all listings" knows to redo this one (and only this one).
        const changed = nextIds.length !== g.photoIds.length;
        return {
          ...g,
          photoIds: nextIds,
          ...(changed
            ? {
                status: "idle" as const,
                listing: undefined,
                analysisPhotoIds: undefined,
                analysisSpecifics: undefined,
                analysisEvidence: undefined,
                preparation: undefined,
                categorySearch: undefined,
                comps: undefined,
                imageUrls: undefined,
                uploadedPhotoIds: undefined,
              }
            : {}),
        };
      }),
    );
    setOrphanIds((prev) => {
      const without = prev.filter((id) => id !== photoId);
      return toGroupId === "orphans" ? [...without, photoId] : without;
    });
  };

  // Reorder photos within a group. The array order is the eBay photo order
  // (index 0 = cover/gallery image), so this is all that's needed — `writeGroup`
  // and `postGroup` re-derive their image order from `photoIds` at call time.
  const reorderPhoto = (
    groupId: string,
    fromIndex: number,
    toIndex: number,
  ) => {
    if (fromIndex === toIndex) return;
    setGroups((prev) =>
      prev.map((g) => {
        if (g.id !== groupId) return g;
        if (
          fromIndex < 0 ||
          toIndex < 0 ||
          fromIndex >= g.photoIds.length ||
          toIndex >= g.photoIds.length
        ) {
          return g;
        }
        const next = [...g.photoIds];
        const [moved] = next.splice(fromIndex, 1);
        next.splice(toIndex, 0, moved);
        return {
          ...g,
          photoIds: next,
          imageUrls: undefined,
          uploadedPhotoIds: undefined,
        };
      }),
    );
  };

  const deleteGroup = (groupId: string) => {
    // Delete takes a card off the work screen; History keeps it until it is
    // deleted there too.
    keepInHistory();
    setGroups((prev) => {
      const target = prev.find((g) => g.id === groupId);
      if (target && target.photoIds.length > 0) {
        setOrphanIds((o) => [...o, ...target.photoIds]);
      }
      return prev.filter((g) => g.id !== groupId);
    });
  };

  const addGroup = () =>
    setGroups((prev) => {
      const prefix = skuPrefix();
      const next = Math.max(
        ebaySkuIndex.current.get(prefix) ?? 0,
        nextIndexFromSkus(
          [...prev, ...history.map((h) => h.group)].map((g) => g.sku),
          prefix,
        ),
      );
      return [
        ...prev,
        {
          id: newId(),
          sku: buildSku(prefix, next),
          name: `new-item-${prev.length + 1}`,
          photoIds: [],
          status: "idle",
        },
      ];
    });

  /**
   * Learning from her corrections (18 Nov 2026): when she posts a card or
   * saves it to History, what she changed since the program wrote it — the
   * title, the description, the item specifics, the category — is made into
   * short rules for similar items (the AI, a cent or two) and a category
   * memory (free). Nothing to press; the list of what was learned is on the
   * page, where a wrong rule can be removed.
   */
  const learning = useRef(new Set<string>());
  const learnFrom = useCallback(async (groupId: string) => {
    const g = groupsRef.current.find((x) => x.id === groupId);
    if (!g?.listing || !g.learnBase || learning.current.has(groupId)) return;
    const listing = g.listing;
    const changes = cardChanges(g.learnBase, listing);
    if (!changes) return;
    learning.current.add(groupId);
    try {
      const kind = itemKind(listing.category_path, listing);
      const item = (listing.item_type || listing.title || "item").trim().slice(0, 80);
      // A new category is remembered for this kind of item. Its fields were
      // filled again for the new category, so they teach nothing about her.
      if (changes.category) {
        if (listing.item_type && listing.category_id)
          await rememberCategory({
            itemType: listing.item_type,
            kind,
            categoryId: listing.category_id,
            categoryPath: listing.category_path ?? "",
          });
        delete changes.specifics;
      }
      let usage: NonNullable<ItemGroup["usage"]> = [];
      if (needsRules(changes)) {
        const known = (await loadRules().catch(() => []))
          .filter((r) => r.kind === kind)
          .slice(0, 60)
          .map(ruleLine);
        const res = await apiPost("/api/learn", {
          kind,
          item,
          notes: (g.notes || listing.seller_notes || "").slice(0, 2000),
          changes: {
            title: changes.title,
            description: changes.description,
            condition: changes.condition,
            specifics: changes.specifics,
          },
          known,
        });
        const data = (await readJson(res)) as {
          ok?: boolean;
          error?: string;
          rules?: Parameters<typeof rememberRules>[0];
          usage?: NonNullable<ItemGroup["usage"]>;
        };
        if (!data.ok) throw new Error(data.error || "Could not learn from this card.");
        if (data.rules?.length) await rememberRules(data.rules, item);
        usage = data.usage ?? [];
      }
      // What was learned is not learned again on the next save.
      setGroups((prev) =>
        prev.map((x) =>
          x.id === groupId
            ? { ...x, learnBase: baselineOf(listing), usage: [...(x.usage ?? []), ...usage] }
            : x,
        ),
      );
    } catch (e) {
      console.warn("[learn]", (e as Error).message);
    } finally {
      learning.current.delete(groupId);
    }
  }, []);

  // ── Write listings ──────────────────────────────────────
  /**
   * What the AI gets for one item, from the latest state: its chosen photos,
   * small copies for the first step, her confirmed marks, tag lessons and
   * phrases. The same for "now" and for the cheap queue (18 Nov 2026).
   */
  const writingInputs = useCallback(
    async (group: ItemGroup) => {
      let chosen = (group.analysisPhotoIds ?? group.photoIds)
        .map((id) => photoMap.get(id))
        .filter((p): p is Photo => Boolean(p) && p!.analysisSelected !== false);
      // A draft back from History may have only small copies of its photos:
      // their big copies come from the cloud first. One found nowhere stops
      // the writing before any AI call, with a plain note (Olya, 16 Dec 2026).
      const smallOnly = chosen.filter(needsFullCopy);
      if (smallOnly.length) {
        const got = await photosFromCloud(smallOnly.map((p) => p.id));
        if (got.length) {
          chosen = withFullCopies(chosen, got);
          setPhotos((prev) => withFullCopies(prev, got));
        }
        const still = chosen.filter(needsFullCopy).length;
        if (still) throw new MissingFullPhotosError(still);
      }
      // The seller's confirmed marks go along, newest first; if the
      // browser cannot read them the analysis simply runs without.
      const references = await loadBrandMarks()
        .then(referencesForAnalysis)
        .catch(() => []);
      // Made to fit one request: many photos are drawn a little smaller
      // so the AI still sees all of them (12 Dec 2026). Room is left for
      // the reference photos of her marks, which travel in the same request.
      const refChars = references.reduce(
        (n: number, r: { image?: { data: string } }) => n + (r.image?.data.length ?? 0),
        0,
      );
      const imgs = await fitPhotosForAnalysis(
        chosen.map((p) => ({ mediaType: p.mediaType, data: p.data })),
        Math.max(2_000_000, Math.min(ANALYSIS_PHOTO_BUDGET, 3_900_000 - refChars)),
      );
      // Her corrections to tags on earlier cards, newest first.
      const lessons = await loadTagLessons()
        .then(lessonsForAnalysis)
        .catch(() => []);
      // Her own phrases, the least-used of each kind first.
      const phrases = await loadPhraseUses()
        .catch(() => ({}))
        .then((uses) => pickPhrases(uses));
      const routerImages = smallCopiesForRouting(chosen, imgs, references);
      const body = {
        profile: "auto",
        images: imgs,
        ...(group.notes?.trim() ? { sellerNotes: group.notes.trim().slice(0, 2000) } : {}),
        ...(routerImages ? { routerImages } : {}),
        references,
        lessons,
        phrases,
        // Rules learned from her corrections (18 Nov 2026).
        sellerRules: rulesToSend(await loadRules().catch(() => [])),
        analysisModel: getAnalysisModel() ?? undefined,
        routerModel: getSortModel() ?? undefined,
      };
      return { imgs, routerImages, body };
    },
    [photoMap],
  );

  /**
   * Everything after the AI wrote the listing: the online search, Prepare and
   * the price check — the same whether it was written now or came back from
   * the cheap queue.
   */
  const finishWritten = useCallback(
    async (
      groupId: string,
      written: ListingResult,
      usage: NonNullable<ItemGroup["usage"]>,
      imgs: { mediaType: string; data: string }[],
      routerImages: ReturnType<typeof smallCopiesForRouting>,
      // When the writing started and how long it took (16 Dec 2026).
      started?: { at: number; writingMs: number } | { queued: true },
    ) => {
        // How long each step takes, shown on the card (Olya, 16 Dec 2026).
        const timing: StepTiming =
          started && "queued" in started ? { queued: true } : started ? { writingMs: started.writingMs } : {};
        const startedAt = started && "at" in started ? started.at : undefined;
        // That phrase has had its turn; the next listings take others first.
        if (written.style_phrase_id)
          void markPhraseUsed(written.style_phrase_id).catch(() => {});
        setGroups((prev) =>
          prev.map((g) =>
            g.id === groupId
              ? {
                  ...g,
                  status: "writing",
                  // The version this one replaces stays as one spare copy
                  // (Olya, 15 Dec 2026); an older spare is dropped.
                  previousVersion: g.listing ? snapshotVersion(g) : g.previousVersion,
                  listing: written,
                  // Kept so a later switch of category starts from these.
                  analysisSpecifics: { ...(written?.item_specifics ?? {}) },
                  analysisEvidence: { ...(written?.evidence ?? {}) },
                  evidencePhotoIds: [
                    ...(g.analysisPhotoIds ?? g.photoIds),
                  ],
                  // A failed try before this one was paid for too (13 Dec 2026).
                  usage: [
                    ...(g.usage ?? []).filter((u) => u.failed && !usage.includes(u)),
                    ...usage,
                  ],
                  preparation: undefined,
                  categorySearch: undefined,
                  comps: undefined,
                  compsStatus: "loading",
                  timing: { ...timing },
                }
              : g,
          ),
        );
        // The eBay category is chosen while the online search runs (Olya,
        // 16 Dec 2026: "шаги одновременно"). Prepare uses this choice only
        // when the search left eBay's candidate categories as they were;
        // otherwise it chooses again, as before.
        let categoryPick:
          | Promise<{ pick?: CategoryPick; usage: NonNullable<ItemGroup["usage"]>; ms: number }>
          | undefined;
        if (needsLookup(written) && !written.category_id) {
          const pickStarted = Date.now();
          categoryPick = (async () => {
            let usage: NonNullable<ItemGroup["usage"]> = [];
            try {
              const cr = await apiPost("/api/ebay/category", {
                listing: written,
                // The small copies are what the category is chosen from.
                ...(routerImages?.length ? { categoryImages: routerImages } : { images: imgs }),
                categories: categoriesFor(await loadCategoryMemory().catch(() => []), written.item_type),
              });
              const cd = (await readJson(cr)) as {
                ok?: boolean;
                pick?: CategoryPick;
                usage?: NonNullable<ItemGroup["usage"]>;
              };
              usage = cd.usage ?? [];
              return { pick: cd.ok ? cd.pick : undefined, usage, ms: Date.now() - pickStarted };
            } catch {
              return { usage, ms: Date.now() - pickStarted };
            }
          })();
        }
        // Find the item online first (the seller, 12 Nov 2026): its own
        // page on the brand's site or a big store; found facts go into the
        // listing at once, before the eBay fields are prepared from it.
        let lookedUp = written;
        let lookup: ProductLookup | undefined;
        // Its cost goes into the card's total too (13 Nov 2026).
        const lookupUsage: NonNullable<ItemGroup["usage"]> = [];
        // Only Pandora is searched (31 Dec 2026); any other item: nothing spent.
        const searchStarted = Date.now();
        if (!needsLookup(written)) lookup = skippedLookup(written);
        else {
          setGroups((prev) =>
            prev.map((g) => (g.id === groupId ? { ...g, lookup: { status: "searching" } } : g)),
          );
          try {
            const lr = await apiPost("/api/lookup", {
              listing: written,
              images: (routerImages ?? []).slice(0, 4),
            });
            const ld = (await readJson(lr)) as {
              ok?: boolean;
              lookup?: ProductLookup;
              error?: string;
              usage?: NonNullable<ItemGroup["usage"]>;
            };
            lookupUsage.push(...(ld.usage ?? []));
            lookup = ld.ok && ld.lookup ? ld.lookup : { status: "error", error: ld.error || "Could not look it up." };
            const facts = lookupFacts(lookup, written.seller_notes);
            if (facts) {
              const r = await reviseListing(lookedUp, facts);
              lookupUsage.push(...r.usage);
              lookedUp = { ...lookedUp, ...r.patch, web_facts: lookupEvidence(lookup) };
              lookup = { ...lookup, changed: r.changed, usd: (lookup.usd ?? 0) + (r.usd ?? 0) };
            }
          } catch (e) {
            lookup = { status: "error", error: (e as Error).message };
          }
          timing.searchMs = Date.now() - searchStarted;
        }
        setGroups((prev) =>
          prev.map((g) =>
            g.id === groupId
              ? { ...g, lookup, listing: lookedUp, usage: [...(g.usage ?? []), ...lookupUsage], timing: { ...timing } }
              : g,
          ),
        );
        // The category chosen during the search; its cost goes on the card
        // even when Prepare has to choose again.
        let pick: CategoryPick | undefined;
        if (categoryPick) {
          const r = await categoryPick;
          pick = r.pick;
          timing.categoryMs = r.ms;
          if (r.usage.length)
            setGroups((prev) =>
              prev.map((g) => (g.id === groupId ? { ...g, usage: [...(g.usage ?? []), ...r.usage] } : g)),
            );
        }
        // Resolve final category/schema before review, never during publication.
        let researchListing = lookedUp;
        const prepareStarted = Date.now();
        try {
          const pr = await apiPost("/api/ebay/prepare", {
            listing: lookedUp,
            images: imgs,
            // Small copies for choosing the category (12 Dec 2026).
            ...(routerImages?.length ? { categoryImages: routerImages } : {}),
            enrich: true,
            // What she taught it (18 Nov 2026).
            rules: rulesToSend(await loadRules().catch(() => [])),
            categories: categoriesFor(await loadCategoryMemory().catch(() => []), lookedUp.item_type),
            ...(pick ? { categoryPick: pick } : {}),
          });
          const pd = await readJson(pr);
          if (pd.ok) researchListing = pd.listing;
          if (pick) timing.categoryReused = pd.ok === true && pd.categoryReused === true;
          setGroups((prev) =>
            prev.map((g) =>
              g.id === groupId
                ? pd.ok
                  ? {
                      ...g,
                      status: "done",
                      queue: undefined,
                      listing: pd.listing,
                      preparation: pd.preparation,
                      usage: [...(g.usage ?? []), ...(pd.usage ?? [])],
                    }
                  : { ...g, status: "done", queue: undefined, preparationError: pd.error }
                : g,
            ),
          );
        } catch (e) {
          setGroups((prev) =>
            prev.map((g) =>
              g.id === groupId
                ? {
                    ...g,
                    status: "done",
                    queue: undefined,
                    preparationError: (e as Error).message,
                  }
                : g,
            ),
          );
        }
        timing.prepareMs = Date.now() - prepareStarted;
        if (startedAt !== undefined) timing.totalMs = Date.now() - startedAt;
        // The version the program wrote, kept to compare her corrections
        // with when she posts or saves the card (18 Nov 2026).
        setGroups((prev) =>
          prev.map((g) =>
            g.id === groupId
              ? { ...g, timing: { ...timing }, ...(g.listing ? { learnBase: baselineOf(g.listing) } : {}) }
              : g,
          ),
        );
        // Market price check — advisory and best-effort, so it runs in the
        // background and silently stays hidden if it can't answer.
        void (async () => {
          try {
            const card = groupsRef.current.find((x) => x.id === groupId);
            const photos = card ? similarPhotos(card, (id) => photosRef.current.find((p) => p.id === id)) : [];
            const key = similarKey(researchListing, photos);
            const res = await apiPost("/api/ebay/comps", {
              listing: researchListing,
              photos: photos.map((p) => p.image),
            });
            const d = (await readJson(res)) as {
              ok?: boolean;
              comps?: CompsSummary;
            };
            if (d.ok && d.comps) {
              setGroups((prev) =>
                prev.map((g) =>
                  g.id === groupId && g.listing && similarKey(g.listing, photos) === key
                    ? { ...g, comps: d.comps, compsStatus: d.comps?.ok ? "ready" : "unavailable", compsFor: key }
                    : g,
                ),
              );
            } else {
              setGroups((prev) =>
                prev.map((g) =>
                  g.id === groupId && g.listing === researchListing
                    ? { ...g, compsStatus: "unavailable" }
                    : g,
                ),
              );
            }
          } catch {
            setGroups((prev) =>
              prev.map((g) =>
                g.id === groupId && g.listing === researchListing
                  ? { ...g, compsStatus: "unavailable" }
                  : g,
              ),
            );
          }
        })();
    },
    [],
  );

  const writeGroup = useCallback(
    async (groupId: string) => {
      // Snapshot this group's photos from the latest state (no stale closure).
      const group = groupsRef.current.find((g) => g.id === groupId);
      if (!group || inFlight.current.has(groupId)) return;
      inFlight.current.add(groupId);
      setGroups((prev) =>
        prev.map((g) =>
          g.id === groupId
            ? { ...g, status: "writing", error: undefined, queue: undefined, rewriteNote: undefined }
            : g,
        ),
      );
      try {
        const writeStarted = Date.now();
        const { imgs, routerImages, body } = await writingInputs(group);
        const res = await apiPost("/api/analyze", body);
        const data = (await readJson(res)) as AnalyzeResponse;
        if (!data.ok || !data.listing) {
          // A failed run was still paid for: keep its cost on the card so the
          // "AI cost" line tells the truth (13 Dec 2026).
          const paid = (data.usage ?? []).map((u) => ({ ...u, failed: true }));
          if (paid.length)
            setGroups((prev) =>
              prev.map((g) =>
                g.id === groupId ? { ...g, usage: [...(g.usage ?? []), ...paid] } : g,
              ),
            );
          throw new Error(data.error || "Could not write this listing.");
        }
        await finishWritten(groupId, data.listing, data.usage ?? [], imgs, routerImages, {
          at: writeStarted,
          writingMs: Date.now() - writeStarted,
        });
      } catch (e) {
        // A draft that already had text keeps showing it: the failed writing
        // replaced nothing (Olya, 16 Dec 2026).
        setGroups((prev) =>
          prev.map((g) =>
            g.id !== groupId
              ? g
              : g.listing?.title
                ? {
                    ...g,
                    status: "done",
                    error: undefined,
                    rewriteNote:
                      e instanceof MissingFullPhotosError
                        ? missingFullPhotosNote(e.count, true)
                        : "Re-analyze не получился. Текст остался прежний.",
                  }
                : { ...g, status: "error", error: (e as Error).message },
          ),
        );
      } finally {
        inFlight.current.delete(groupId);
      }
    },
    [writingInputs, finishWritten],
  );

  /**
   * "By morning · half price" (18 Nov 2026): the first step runs now, the
   * main writing waits in the cheap queue; checkQueue brings it back.
   */
  const queueGroup = useCallback(
    async (groupId: string, retries = 0) => {
      const group = groupsRef.current.find((g) => g.id === groupId);
      if (!group || inFlight.current.has(groupId)) return;
      inFlight.current.add(groupId);
      setGroups((prev) =>
        prev.map((g) =>
          g.id === groupId
            ? { ...g, status: "queued", error: undefined, queue: undefined }
            : g,
        ),
      );
      try {
        const { body } = await writingInputs(group);
        const res = await apiPost("/api/analyze/queue", body);
        const data = (await readJson(res)) as {
          ok?: boolean;
          error?: string;
          queued?: QueuedWrite;
          usage?: NonNullable<ItemGroup["usage"]>;
        };
        if (!data.ok || !data.queued) {
          throw new Error(data.error || "Could not put this listing in the cheap queue.");
        }
        const queued = { ...data.queued, retries };
        setGroups((prev) =>
          prev.map((g) =>
            g.id === groupId
              ? {
                  ...g,
                  status: "queued",
                  queue: queued,
                  usage: retries ? [...(g.usage ?? []), ...(data.usage ?? [])] : data.usage ?? [],
                }
              : g,
          ),
        );
      } catch (e) {
        setGroups((prev) =>
          prev.map((g) =>
            g.id === groupId
              ? { ...g, status: "error", error: (e as Error).message, queue: undefined }
              : g,
          ),
        );
      } finally {
        inFlight.current.delete(groupId);
      }
    },
    [writingInputs],
  );

  /**
   * Looks at the cheap queue for every item waiting in it — when the lister
   * opens, every two minutes, and when its tab comes back into view. A
   * finished listing goes on by itself to the online search and Prepare.
   */
  const checkingQueue = useRef(false);
  const checkQueue = useCallback(async () => {
    if (checkingQueue.current) return;
    const waiting = groupsRef.current.filter(
      (g) => g.status === "queued" && g.queue && !inFlight.current.has(g.id),
    );
    if (!waiting.length) return;
    checkingQueue.current = true;
    try {
      for (let i = 0; i < waiting.length; i += 25) {
        const chunk = waiting.slice(i, i + 25);
        const res = await apiPost("/api/analyze/queue-check", {
          items: chunk.map((g) => ({ groupId: g.id, queue: g.queue })),
        });
        const data = (await readJson(res)) as {
          ok?: boolean;
          error?: string;
          results?: (QueueCheck & {
            groupId: string;
            listing?: ListingResult;
            usage?: NonNullable<ItemGroup["usage"]>;
          })[];
        };
        // A check that did not work (no credit left, say) is shown on the
        // waiting items; they stay in the queue and are checked again.
        const ids = new Set(chunk.map((g) => g.id));
        const problem = data.ok ? undefined : data.error || "Could not check the cheap queue.";
        setGroups((prev) =>
          prev.map((x) =>
            ids.has(x.id) && x.status === "queued" && x.error !== problem ? { ...x, error: problem } : x,
          ),
        );
        if (!data.ok) return;
        for (const r of data.results ?? []) {
          const g = groupsRef.current.find((x) => x.id === r.groupId);
          if (!g || g.status !== "queued" || !g.queue || inFlight.current.has(g.id)) continue;
          const action = afterCheck(r, g.queue);
          if (action === "wait") continue;
          // Open in Chrome and in Edge: only one of them goes on with it.
          if (!(await claimQueued(g.id, `${g.queue.batchId}:${g.queue.retries}`))) continue;
          if (inFlight.current.has(g.id) || groupsRef.current.find((x) => x.id === g.id)?.status !== "queued") continue;
          if (action === "requeue") {
            void queueGroup(g.id, g.queue.retries + 1);
            continue;
          }
          if (action === "fail") {
            // "Try again" then writes it now.
            setGroups((prev) =>
              prev.map((x) =>
                x.id === g.id
                  ? {
                      ...x,
                      status: "error",
                      error: queueFailure(r),
                      queue: undefined,
                      writeMode: "now",
                      usage: [...(x.usage ?? []), ...(r.usage ?? [])],
                    }
                  : x,
              ),
            );
            continue;
          }
          if (!r.listing) continue;
          const listing = r.listing;
          inFlight.current.add(g.id);
          void (async () => {
            try {
              const { imgs, routerImages } = await writingInputs(g);
              await finishWritten(g.id, listing, [...(g.usage ?? []), ...(r.usage ?? [])], imgs, routerImages, {
                queued: true,
              });
            } catch (e) {
              setGroups((prev) =>
                prev.map((x) =>
                  x.id === g.id ? { ...x, status: "error", error: (e as Error).message } : x,
                ),
              );
            } finally {
              inFlight.current.delete(g.id);
            }
          })();
        }
      }
    } catch (e) {
      console.warn("[queue] check did not work:", (e as Error).message);
    } finally {
      checkingQueue.current = false;
    }
  }, [writingInputs, finishWritten, queueGroup]);

  useEffect(() => {
    if (!restored || readOnly) return;
    void checkQueue();
    const timer = setInterval(() => void checkQueue(), QUEUE_CHECK_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible") void checkQueue();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [restored, readOnly, checkQueue]);

  /**
   * "Try again" on an item that could not be written: into the cheap queue
   * again if that is how the item is written. "Re-analyze" on a written
   * item always writes it now.
   */
  const retryGroup = (groupId: string) => {
    const g = groupsRef.current.find((x) => x.id === groupId);
    if (g?.status === "error" && g.writeMode === "morning") void queueGroup(groupId);
    else void writeGroup(groupId);
  };

  const writeAll = async () => {
    // Only write listings that don't exist yet. Re-running everything after a
    // trip back to the review step re-billed the AI for unchanged listings
    // (issue #30) — groups whose photos changed are reset to "idle" by
    // movePhoto, so they (and only they) get rewritten here. One waiting in
    // the cheap queue is already on its way.
    const usable = groups.filter(
      (g) =>
        g.photoIds.length > 0 &&
        g.status !== "done" &&
        g.status !== "queued" &&
        g.writeMode !== "later", // "Not now" stays on the items screen (14 Dec 2026)
    );
    setStep("listings");
    if (usable.length === 0) return;
    const { now, morning } = splitByMode(usable);
    // The cheap queue takes a few seconds an item, then the items wait there.
    const queueing = runPool(morning, WRITE_CONCURRENCY, (id) => queueGroup(id));
    // The first listing goes alone: it puts the listing rules into the AI's
    // memory (cache), and only then do the rest start, three at a time, each
    // reading the rules for about a tenth of the price. Started together, the
    // first three would each pay the full price (10 Nov 2026).
    if (now.length) {
      const [first, ...rest] = now;
      await writeGroup(first);
      if (rest.length) await runPool(rest, WRITE_CONCURRENCY, writeGroup);
    }
    await queueing;
  };

  const editGroup = (id: string, patch: Partial<ItemGroup>) =>
    setGroups((prev) =>
      prev.map((g) => (g.id === id ? { ...g, ...patch } : g)),
    );
  const editListing = (groupId: string, patch: Partial<ListingResult>) => {
  setGroups((prev) => {
    const originalGroup = prev.find((g) => g.id === groupId);

    if (originalGroup?.listing && !originalListingsRef.current[groupId]) {
      originalListingsRef.current[groupId] = structuredClone(originalGroup.listing);
    }

    return prev.map((g) =>
        g.id === groupId && g.listing
          ? {
              ...g,
              listing: {
                ...g.listing,
                ...patch,
                ...(patch.size !== undefined
                  ? {
                      item_specifics: {
                        ...g.listing.item_specifics,
                        Size: patch.size,
                      },
                      evidence: {},
                    }
                  : {}),
              },
            }
          : g,
         );
  });
};

  const postGroup = useCallback(
    async (groupId: string) => {
      const group = groupsRef.current.find((g) => g.id === groupId);
      if (!group || !group.listing || inFlight.current.has(groupId)) return;
      const issues = draftIssues(group);
      if (
        groupsRef.current.some((g) => g.id !== groupId && g.sku === group.sku)
      )
        issues.push("Another item in this batch has the same SKU.");
      if (issues.length) {
        editGroup(groupId, {
          postStatus: "error",
          postError: issues.join("; "),
        });
        return;
      }
      inFlight.current.add(groupId);
      // Posting from here on: the card is locked, so nothing typed is lost.
      setGroups((prev) =>
        prev.map((g) =>
          g.id === groupId
            ? { ...g, postStatus: "posting", postError: undefined }
            : g,
        ),
      );
      // A photo held only as its small copy (360 px) cannot go to eBay, which
      // needs 500 px or more. Its big copy is asked from the cloud first; if
      // the cloud has none, nothing is posted and the card says which to add
      // again (Olya, 23 Dec 2026). Photos already on eBay need nothing.
      const onEbayAlready =
        Boolean(group.imageUrls?.length) && group.uploadedPhotoIds?.join(",") === group.photoIds.join(",");
      let chosen = group.photoIds.map((id) => photoMap.get(id)).filter((p): p is Photo => Boolean(p));
      const smallOnly = onEbayAlready ? [] : chosen.filter(needsFullCopy);
      const big = smallOnly.length
        ? await photosFromCloud(smallOnly.map((p) => p.id)).catch(() => [] as Photo[])
        : [];
      if (big.length) {
        chosen = withFullCopies(chosen, big);
        setPhotos((prev) => withFullCopies(prev, big));
      }
      const still = onEbayAlready ? 0 : chosen.filter(needsFullCopy).length;
      if (still) {
        inFlight.current.delete(groupId);
        editGroup(groupId, { postStatus: "error", postError: smallCopiesNote(still) });
        return;
      }
      const images = chosen.map((p) => ({ mediaType: p.mediaType, data: p.uploadData ?? p.data }));
      try {
        // 1. Ship the photos to eBay first, in batches small enough that no
        // single request can hit Vercel's 4.5 MB body limit — the old
        // all-in-one publish request 413-failed on photo-heavy listings.
        const alreadyUploaded =
          group.uploadedPhotoIds?.join(",") === group.photoIds.join(",")
            ? group.imageUrls
            : undefined;
        const imageUrls: string[] = alreadyUploaded ? [...alreadyUploaded] : [];
        let uploadedCount = 0;
        for (const batch of chunkImagesForUpload(
          alreadyUploaded ? [] : images,
        )) {
          for (let attempt = 0; ; attempt++) {
            const res = await apiPost("/api/ebay/upload-photos", {
              sku: group.sku,
              images: batch,
              startIndex: uploadedCount,
            });
            if (attempt < 2 && TRANSIENT_STATUSES.has(res.status)) {
              await sleep(res.status === 429 ? 65_000 : 8_000);
              continue;
            }
            const d = (await readJson(res)) as {
              ok?: boolean;
              error?: string;
              urls?: string[];
              errors?: string[];
            };
            if (!d.ok)
              throw new Error(d.error || "Could not upload photos to eBay.");
            if (!Array.isArray(d.urls) || d.urls.length !== batch.length)
              throw new Error(
                "Some selected photos failed to upload. Nothing was published. Retry the upload." +
                  (d.errors?.length ? ` ${d.errors.slice(0, 3).join(" · ")}` : ""),
              );
            imageUrls.push(...d.urls);
            break;
          }
          uploadedCount += batch.length;
        }
        if (imageUrls.length === 0) {
          throw new Error("Could not upload any photos to eBay.");
        }
        if (imageUrls.length !== images.length)
          throw new Error("All selected photos must upload before posting.");
        const uploadWarnings: string[] = [];
        const uploaded = {
          ...group,
          imageUrls,
          uploadedPhotoIds: [...group.photoIds],
          postStatus: "posting" as const,
          publicationAttemptSku: group.sku,
        };
        editGroup(groupId, uploaded);
        await saveDraft({
          version: 1,
          photos: withFullCopies([...photoMap.values()], big),
          groups: groupsRef.current.map((g) =>
            g.id === groupId ? uploaded : g,
          ),
          orphanIds,
          binPrefix,
          skuStart,
          step: "listings",
          updatedAt: Date.now(),
        });
        // 2. Publish with the eBay-hosted URLs (a few KB instead of megabytes).
        let data: {
          success: boolean;
          listingId?: string;
          error?: string;
          alreadyListed?: boolean;
          warnings?: string[];
          scheduledFor?: string;
        } | null = null;
        let hadTransientRetry = false;
        for (let attempt = 0; ; attempt++) {
          const res = await apiPost("/api/ebay/publish", {
            sku: group.sku,
            listing: group.listing,
            imageUrls,
            shipping: group.shipping,
            review: group.preparation,
            expectedPhotoCount: group.photoIds.length,
            scheduled: group.scheduleStart === true,
            // The seller's own date and time, in Pacific time as eBay shows
            // it (11 Nov 2026).
            ...(group.scheduleStart === true && group.scheduleAt
              ? { scheduleAt: pacificToIso(group.scheduleAt) }
              : {}),
            offers: offerChoice(group, group.listing?.suggested_price),
          });
          // Wait out rate limits / transient platform errors instead of dying
          // mid-batch with "try again later".
          if (attempt < 2 && TRANSIENT_STATUSES.has(res.status)) {
            hadTransientRetry = true;
            await sleep(res.status === 429 ? 65_000 : 8_000);
            continue;
          }
          data = await readJson(res);
          break;
        }
        // A retried publish that finds the SKU already live means the earlier
        // attempt actually landed before the timeout — that's a success.
        if (
          data &&
          !data.success &&
          data.alreadyListed &&
          (hadTransientRetry || group.publicationAttemptSku === group.sku) &&
          data.listingId
        ) {
          data = { success: true, listingId: data.listingId };
        }
        if (!data?.success)
          throw new Error(data?.error || "eBay rejected the listing.");
        const allWarnings = [...uploadWarnings, ...(data.warnings ?? [])];
        setGroups((prev) =>
          prev.map((g) =>
            g.id === groupId
              ? {
                  ...g,
                  postStatus: "posted",
                  postedAccount: ebayAccountRef.current.label || undefined,
                  listingId: data!.listingId,
                  scheduledFor: data!.scheduledFor,
                  postWarnings: allWarnings.length ? allWarnings : undefined,
                }
              : g,
          ),
        );
        // Posted: what she changed on it is learned (18 Nov 2026).
        void learnFrom(groupId);
      } catch (e) {
        setGroups((prev) =>
          prev.map((g) =>
            g.id === groupId
              ? { ...g, postStatus: "error", postError: (e as Error).message }
              : g,
          ),
        );
      } finally {
        inFlight.current.delete(groupId);
      }
    },
    [photoMap, orphanIds, binPrefix, skuStart],
  );

  const postAll = async () => {
    const ready = groups
      .filter(
        (g) =>
          g.status === "done" &&
          g.postStatus !== "posted" &&
          !draftIssues(g).length,
      )
      .map((g) => g.id);
    // Sequential — keeps eBay calls gentle and errors easy to read.
    for (const id of ready) {
      await postGroup(id);
    }
  };

  // The first page and the items screen show only what is not written yet;
  // written drafts live on the drafts screen and in History (15 Dec 2026).
  const upPhotos = useMemo(
    () => uploadPagePhotos(photos, groups, historyIds),
    [photos, groups, historyIds],
  );
  // What "all" in the × window erases here: the photos no item or draft uses.
  // A photo already sorted into an item goes only one at a time (24 Dec 2026).
  const looseUpIds = useMemo(
    () =>
      upPhotos
        .map((p) => p.id)
        .filter((id) => isLoosePhoto(id, groups) && canErasePhoto(id, groups, historyIds)),
    [upPhotos, groups, historyIds],
  );
  const reviewOrphans = useMemo(() => reviewOrphanIds(orphanIds, historyIds), [orphanIds, historyIds]);
  const itemsGroups = useMemo(() => itemsScreenGroups(groups), [groups]);
  // "Drafts": all that is not on eBay yet; "History": only what is (24 Dec 2026).
  // A card deleted for good is not listed in the moment between another
  // browser sending it again and this page deleting it again (29 Dec 2026).
  const lists = useMemo(
    () => draftsAndPublished(groups, withoutDeletedGroups(history, deletedGroupIds)),
    [groups, history, deletedGroupIds],
  );
  /** Open an item that is on the drafts screen already; nothing is replaced. */
  const openOnScreen = (id: string) => {
    setDraftFocus({ id, at: Date.now() });
    setStep("listings");
    setDraftsOpen(false);
    window.scrollTo({ top: 0 });
  };
  const usableGroups = useMemo(
    // A written draft stays on the screen with no photos too: "Убрать все фото"
    // takes the photos off, never the listing (23 Dec 2026).
    () => groups.filter((g) => g.photoIds.length > 0 || isWritten(g)),
    [groups],
  );
  // The drafts screen leaves out "Not now" items nobody wrote yet: they wait
  // on the items screen (Olya, 14 Dec 2026). One that has a text, is being
  // written or failed is always here, so "Drafts" can open it (24 Dec 2026).
  const draftGroups = useMemo(
    () =>
      usableGroups.filter(
        (g) =>
          isWritten(g) ||
          g.status === "writing" ||
          g.status === "queued" ||
          g.status === "error" ||
          !(g.writeMode === "later" && g.status !== "done"),
      ),
    [usableGroups],
  );

  if (!restored)
    return (
      <main className="wrap">
        Restoring saved work…
      </main>
    );
  if (readOnly)
    return (
      <main className="wrap">
        This workspace is already open in another tab. Close that tab and reload
        here to avoid conflicting edits.
      </main>
    );
  return (
    <main className="wrap">
      <p role="status">
        {saveStatus}
        {SHOW_CLOUD_ICON && (cloud.phase === "idle" || cloud.phase === "pulling" || cloud.phase === "pushing") && (
          <>
            {" "}
            <button
              type="button"
              className="cloud-icon"
              title={`${cloud.message} — click to sync now`}
              aria-label={cloud.phase === "idle" ? "Saved in the cloud. Sync now" : "Syncing with the cloud"}
              onClick={() => void syncNow()}
            >
              {cloud.phase === "idle" ? "☁️ ✓" : "☁️ ↻"}
            </button>
          </>
        )}
        {cloud.phase === "needsCode" && (
          <>
            {" "}
            <button type="button" onClick={() => void enterCodeForCloud()}>
              Turn on cloud
            </button>
          </>
        )}
        {cloud.phase === "error" && (
          <span style={{ display: "block", color: "var(--color-danger)", fontWeight: 600 }} title={cloud.message}>
            Not saved yet — check your internet. Don&apos;t close this page.
          </span>
        )}
      </p>
      <header className="masthead">
        <span className="logo-mark" aria-hidden="true">
          🪄
        </span>
        <div>
          <h1>Listing Writer</h1>
          <p>
            Upload a pile of photos · auto-sort into items · write every
            listing.
          </p>
        </div>
      </header>

      <EbayConnect />

      <DraftsButton
        rows={lists.drafts}
        ready={historyReady}
        open={draftsOpen}
        onToggle={() => setDraftsOpen((o) => !o)}
        thumbOf={(r) => photoById(r.group.photoIds[0])?.previewUrl ?? r.card?.thumb}
        busyId={returningId}
        error={historyError}
        onOpen={(r) => (r.onScreen || !r.card ? openOnScreen(r.id) : void returnToWork(r.card))}
        onDelete={(e) => void removeFromHistory(e)}
      />

      {step === "upload" && (
        <>
          <section className="hero">
            <h2>
              Dump every photo. <em>We&rsquo;ll sort it out.</em>
            </h2>
            <p>
              Add all your photos for the whole batch at once. The app groups
              them into separate items, then writes a polished eBay listing for
              each one.
            </p>
          </section>

          <section className="panel" aria-labelledby="upload-heading">
            <h2 id="upload-heading" className="section-label">
              1 · Add all your photos
            </h2>

            {/* This month is the browser's own — the server's may differ. */}
            <p className="field-hint sku-hint" suppressHydrationWarning>
              SKUs: {buildSku(skuPrefix(), 0)}, {buildSku(skuPrefix(), 1)}… — the month the photos
              were taken and the item&apos;s number. The cost of goods adds -COG5 at the end.
            </p>

            <div
              className={`dropzone${dragging ? " dragging" : ""}`}
              role="button"
              tabIndex={0}
              onClick={() => inputRef.current?.click()}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ")
                  inputRef.current?.click();
              }}
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={onDrop}
            >
              <span className="icon" aria-hidden="true">
                📸
              </span>
              <strong>Tap to choose photos, or drag them all here</strong>
              <span>
                Every item in the batch · up to {MAX_PHOTOS} photos · JPG, PNG,
                WebP
              </span>
              <input
                ref={inputRef}
                type="file"
                accept="image/*"
                multiple
                hidden
                onChange={(e) => void addFiles(e.target.files)}
              />
            </div>

            {upPhotos.length > 0 && (
              <div className="thumbs" aria-label="Selected photos">
                {upPhotos.map((p, i) => (
                  <div className="thumb" key={p.id}>
                    {/* Click opens it big, with arrows to the next. */}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={p.previewUrl}
                      alt={`Photo ${i + 1}`}
                      className="thumb-open"
                      role="button"
                      tabIndex={0}
                      title="Open large"
                      onClick={() => setBigPhoto(i)}
                      onKeyDown={openOnKey(() => setBigPhoto(i))}
                    />
                    <button
                      type="button"
                      aria-label="Стереть фото навсегда"
                      title="Стереть навсегда"
                      onClick={() => setAskErasePhoto(p.id)}
                    >
                      ✕
                    </button>
                  </div>
                ))}
              </div>
            )}
            {photoNote && (
              <p className="field-hint" role="status">
                {photoNote}
              </p>
            )}
            <PhotoViewer
              photos={upPhotos}
              index={bigPhoto}
              onIndex={setBigPhoto}
              onClose={() => setBigPhoto(null)}
            />
            {askErasePhoto && (
              <PhotoRemoveWindow
                kind="erase"
                count={looseUpIds.includes(askErasePhoto) ? looseUpIds.length : 1}
                onOne={() => {
                  const id = askErasePhoto;
                  setAskErasePhoto(null);
                  erasePhotosForever([id]);
                }}
                onAll={() => {
                  setAskErasePhoto(null);
                  erasePhotosForever(looseUpIds);
                }}
                onCancel={() => setAskErasePhoto(null)}
              />
            )}

            <div
              className="result-actions"
              style={{ borderTop: "none", paddingTop: 0 }}
            >
              <ModelSelector />
              <button
                type="button"
                className="btn btn-ghost"
                disabled={!upPhotos.length || upPhotos.length > 24 || sorting || !historyReady}
                onClick={async () => {
                  const id = newId();
                  const ids = upPhotos.map((p) => p.id);
                  const [sku] = await newSkus([ids]);
                  const stay = await moveWrittenToHistory();
                  setGroups([
                    ...stay,
                    {
                      id,
                      sku,
                      name: "Single item",
                      photoIds: ids,
                      status: "idle",
                    },
                  ]);
                  setOrphanIds([]);
                  setStep("review");
                }}
              >
                These photos are one item
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={sort}
                disabled={upPhotos.length === 0 || sorting || !historyReady}
              >
                {sorting ? (
                  <>
                    <span className="spinner" aria-hidden="true" /> Sorting{" "}
                    {upPhotos.length} photos…
                  </>
                ) : (
                  <>🔀 Sort {upPhotos.length || ""} photos into items</>
                )}
              </button>
            </div>

            {error && (
              <p className="note note-error" role="alert">
                {error}
              </p>
            )}
          </section>

          {sorting && (
            <section className="panel">
              <div className="loading-card">
                <span className="spinner" aria-hidden="true" />
                <span>
                  {sortProgress ??
                    "Grouping photos by item, then double-checking for mixed-up or split items. This takes a little while for big batches."}
                </span>
              </div>
            </section>
          )}
        </>
      )}

      {step === "review" && (
        <ReviewBoard
          groups={itemsGroups}
          orphanIds={reviewOrphans}
          onErasePhotos={erasePhotosForever}
          photoNote={photoNote}
          photoById={photoById}
          onRename={rename}
          onRenameSku={renameSku}
          onNotes={(id, notes) => editGroup(id, { notes })}
          onWriteMode={(id, writeMode) => editGroup(id, { writeMode })}
          onMovePhoto={movePhoto}
          onReorderPhoto={reorderPhoto}
          onDeleteGroup={deleteGroup}
          onAddGroup={addGroup}
          onWriteAll={writeAll}
          onBack={() => setStep("upload")}
        />
      )}

      {step === "listings" && (
        <DraftScreen
          groups={draftGroups}
          photoById={photoById}
          ebayConnected={ebayConnected}
          ebayAccount={ebayAccount}
          onEdit={editListing}
          onGroupEdit={editGroup}
          onRenameSku={renameSku}
          onRetry={retryGroup}
          onRestorePrevious={restorePrevious}
          onAddPhotos={addPhotosToGroup}
          photoLimit={ITEM_PHOTO_LIMIT}
          onPost={postGroup}
          onPostAll={postAll}
          onSaveHistory={async (groupId) => {
            // Saved: what she changed on it is learned (18 Nov 2026).
            void learnFrom(groupId);
            // "Save draft" (12 Nov 2026): save now, send to the cloud now,
            // and say so. It is saved on every change anyway.
            try {
              await saveToHistory(groupsRef.current, photosRef.current);
              await syncNow();
              return syncStateNow().phase !== "error";
            } catch {
              return false;
            }
          }}
          onBack={() => setStep("review")}
          onWriteWaiting={() => void writeAll()}
          focus={draftFocus}
          onDeleteDraft={historyReady ? (id) => deleteDraftForever(id) : undefined}
        />
      )}

      <HistoryPanel
        // Only what is on eBay; everything else is in "Drafts" at the top.
        entries={lists.published}
        busyId={returningId}
        onReturn={(e) => (e.onScreen ? openOnScreen(e.id) : void returnToWork(e))}
        onDelete={(e) => void removeFromHistory(e)}
        onErase={(e) => void eraseEverywhere(e)}
        note={historyNote}
      />

      <BrandMemoryPanel />
      <TagMemoryPanel />
      <ListingMemoryPanel />
      <MistakeLogPanel />

      <p className="footnote">
        Your photos are sent securely to sort and write listings, and are not
        stored. One-click posting to eBay is coming in the next phase.
      </p>
    </main>
  );
}
