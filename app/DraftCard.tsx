"use client";
// One draft on the new full-screen, two-half layout (the seller's design of
// 11 Nov 2026 — see claude/draft-screen-design.md in the project):
//   left  — title, photos in one row, price / cost / SKU, the whole
//           description, Re-analyze, other shops' tags, shipping 2×2;
//   right — eBay category, Brand (and the "not sure" box only when the lister
//           doubts it), Condition, every field eBay has for the category,
//           grouped Required / Recommended / Optional; empty required = amber,
//           other empty = green.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { PhotoViewer, openOnKey } from "./PhotoViewer";
import { PhotoRemoveWindow } from "./PhotoRemoveWindow";
import { descriptionWithTitle } from "@/lib/title-line";
import { queuedSince } from "@/lib/write-queue";
import { applyChosenBrand, brandNeedsConfirmation, photoNumberOfMark } from "@/lib/maker-marks";
import { brandTyped, typingBrand, type BrandEdit } from "@/lib/brand-everywhere";
import { fieldTyped, isSizeField, notesTyped, putFieldSize, typingSize, type SizeEdit } from "@/lib/typed-sizes";
import { imageFromDataUrl, rememberBrandMark } from "@/lib/brand-memory";
import { makerSigns } from "@/lib/brand-signs";
import { DESCRIPTION_LIMIT } from "@/lib/description-format";
import { withCost } from "@/lib/sku";
import { withoutPhotos } from "@/lib/remove-photos";
import { confirmVintage } from "@/lib/vintage";
import { isListPage } from "@/lib/product-lookup";
import { effectiveMinOffer, typedMinOffer } from "@/lib/offers";
import { conditionMenuLabel, gradeChange, gradeForEbayCondition, pickEbayCondition } from "@/lib/condition-sync";
import { requestText } from "@/lib/text-dialog";
import { logMistake } from "@/lib/mistake-log";
import type { AspectMeta } from "@/lib/ebay/taxonomy";
import type { ItemGroup, ListingResult, Photo } from "@/lib/types";
import { canRestorePrevious } from "@/lib/previous-version";
import { smallCopyCount } from "@/lib/full-photos";
import { CopyButton } from "./CopyButton";
import { OtherShopsTags } from "./OtherShopsTags";
import { SimilarOnEbay } from "./SimilarOnEbay";
import { useDraftEbay } from "./useDraftEbay";
import { rememberPolicyChoice } from "@/lib/policy-memory";
import type { ShippingSelection } from "@/lib/validation";
import { reviseListing, showCost } from "./reviseClient";
import { stepCostLines } from "@/lib/usage-steps";
import { stepTimeLines } from "@/lib/step-times";

const TITLE_LIMIT = 80;
// She stopped typing the brand: long enough to look up a spelling mid-word.
const BRAND_PAUSE_MS = 1500;
// The Notes box among the places a size is typed; the others are eBay's field names.
const NOTES_BOX = "\u0000notes";
// Fields eBay calls free text but whose answer is one of eBay's own words.
const PICK_FROM_LIST = new Set(["size", "garment care"]);

// Before a category is prepared there is no eBay menu yet: the lister's grade.
const GRADES: { value: string; label: string }[] = [
  { value: "NEW_WITH_TAGS", label: "New with tags" },
  { value: "NEW_NO_TAGS", label: "New without tags" },
  { value: "EXCELLENT", label: "Pre-owned · Excellent" },
  { value: "VERY_GOOD", label: "Pre-owned · Very good" },
  { value: "GOOD", label: "Pre-owned · Good" },
  { value: "FAIR", label: "Pre-owned · Fair" },
  { value: "FOR_PARTS_OR_NOT_WORKING", label: "For parts / not working" },
];

/** The id a check-bar link jumps to. */
export const fieldAnchor = (groupId: string, field: string) =>
  `f-${groupId}-${field.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;

const toInput = (v: ListingResult["suggested_price"]) => {
  const n = typeof v === "string" ? parseFloat(v) : v;
  return n === undefined || Number.isNaN(n) ? "" : String(n);
};

interface Props {
  group: ItemGroup;
  photoById: (id: string) => Photo | undefined;
  accountKey: number;
  onGroupEdit: (id: string, patch: Partial<ItemGroup>) => void;
  onEdit: (groupId: string, patch: Partial<ListingResult>) => void;
  onRenameSku: (groupId: string, sku: string) => void;
  onRetry: (groupId: string) => void;
  /**
   * Re-analyze keeps the draft it replaces as one spare copy; this swaps them
   * back (Olya, 15 Dec 2026: listings must not get lost if a fix goes wrong).
   */
  onRestorePrevious?: (groupId: string) => void;
  onAddPhotos: (groupId: string, files: FileList | null) => Promise<number>;
  photoLimit: number;
  /**
   * Items brought here before "Write" was pressed (Olya, 13 Dec 2026: she
   * pressed "Return to work" on a History card while new items were still on
   * the items screen, the lister jumped to the drafts, and the new items sat
   * at "Waiting to be written" with no way to start them). Same as the
   * "Write listings" button on the items screen.
   */
  onWriteWaiting?: () => void;
  waitingCount?: number;
  /**
   * What her other items have in the policy menus: Returns, Payment and Ship
   * from of a new draft follow them (the seller, 31 Dec 2026).
   */
  otherShipping?: () => (Partial<ShippingSelection> | undefined)[];
}

export function DraftCard(props: Props) {
  const { group } = props;
  if (group.status !== "done" || !group.listing)
    return (
      <div className="draft-pending">
        {group.status === "writing" && (
          <p>
            <span className="spinner small" aria-hidden="true" />{" "}
            {group.lookup?.status === "searching" ? "Looking this item up online…" : "Writing this listing…"}
          </p>
        )}
        {group.status === "idle" && (
          <>
            <p>Waiting to be written…</p>
            {props.onWriteWaiting && (
              <button type="button" className="btn btn-primary" onClick={props.onWriteWaiting}>
                ✍️ {(props.waitingCount ?? 1) > 1 ? `Write the ${props.waitingCount} waiting listings` : "Write this listing"}
              </button>
            )}
          </>
        )}
        {group.status === "queued" && (
          <p>
            {group.queue
              ? `🌙 Waiting in the cheap queue ${queuedSince(group.queue.submittedAt)} — half price. Usually ready within an hour, at most 24 hours. It finishes by itself while the lister is open.`
              : "🌙 Putting it in the cheap queue…"}
          </p>
        )}
        {group.status === "queued" && group.error && (
          <p className="note-error">⚠️ Could not check the queue: {group.error} It will be checked again in two minutes.</p>
        )}
        {group.status === "error" && (
          <>
            <p className="note-error">⚠️ {group.error || "Writing this listing failed."}</p>
            <button type="button" className="btn" onClick={() => props.onRetry(group.id)}>
              ↻ Try again
            </button>
          </>
        )}
      </div>
    );
  return <DraftBody {...props} />;
}

function DraftBody({ group: g, photoById, accountKey, onGroupEdit, onEdit, onRenameSku, onRetry, onRestorePrevious, onAddPhotos, photoLimit, otherShipping }: Props) {
  // Photos just added to this item: until she answers, ask whether to
  // re-analyze — a new photo (a tag, a mark) can change the listing.
  const [justAdded, setJustAdded] = useState(0);
  const [adding, setAdding] = useState(false);
  const addInput = useRef<HTMLInputElement>(null);
  const addPhotos = async (files: FileList | null) => {
    setAdding(true);
    const n = await onAddPhotos(g.id, files);
    setAdding(false);
    if (n) setJustAdded((x) => x + n);
    if (addInput.current) addInput.current.value = "";
  };
  const d = useDraftEbay(g, photoById, onGroupEdit, accountKey, otherShipping);
  const l = d.l;
  // A draft prepared before 12 Dec 2026 may have no eBay condition: the one
  // matching its grade is chosen once, as Prepare now does (the seller, 12
  // Dec 2026). A posted draft is left as it is.
  const conditionValues = (g.preparation?.conditions ?? []).map((c) => c.value).join(",");
  useEffect(() => {
    if (!conditionValues || g.postStatus === "posted" || g.postStatus === "posting") return;
    const accepted = conditionValues.split(",");
    if (l.ebay_condition && accepted.includes(l.ebay_condition)) return;
    const pick = pickEbayCondition(l.ebay_condition, l.condition, accepted);
    if (pick && pick !== l.ebay_condition) d.edit({ ebay_condition: pick });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conditionValues, l.ebay_condition, l.condition, g.postStatus]);
  // "The lister made a mistake" (12 Dec 2026): written down on a list, free.
  const [mistakeMsg, setMistakeMsg] = useState<{ text: string; error?: boolean } | null>(null);
  const noteMistake = async () => {
    const text = await requestText("What did the lister get wrong? It goes on the list for fixing the rules (free).");
    if (!text?.trim()) return;
    try {
      await logMistake({ text, title: l.title, sku: g.sku, category: l.category_path });
      setMistakeMsg({ text: "✓ Noted on the list “Lister mistakes to fix”, at the bottom of the page." });
    } catch {
      setMistakeMsg({ text: "⚠️ Could not save the note on this device.", error: true });
    }
  };
  // "Update with notes": the listing corrected from what she typed, text
  // only — a few cents, not a Re-analyze (12 Nov 2026).
  const [updating, setUpdating] = useState(false);
  const [updateMsg, setUpdateMsg] = useState<{ text: string; error?: boolean } | null>(null);
  const updateWithNotes = async () => {
    const notes = (g.notes ?? "").trim();
    if (!notes) return;
    setUpdating(true);
    setUpdateMsg(null);
    try {
      const r = await reviseListing(l, notes, g.preparation?.aspects);
      d.edit({ ...r.patch, seller_notes: notes });
      setUpdateMsg({
        text: r.changed.length
          ? `Updated: ${r.changed.join(" · ")}${r.usd ? ` · ${showCost(r.usd)}` : ""}`
          : `Nothing needed to change${r.usd ? ` · ${showCost(r.usd)}` : ""}`,
      });
    } catch (e) {
      setUpdateMsg({ text: (e as Error).message, error: true });
    } finally {
      setUpdating(false);
    }
  };
  const [zoom, setZoom] = useState<number | null>(null);
  // The × on a photo asks first: this one, all, or cancel (Olya, 23 Dec 2026).
  const [removing, setRemoving] = useState<string | null>(null);
  // Drag a photo to a new place; the order is eBay's order, the first is the
  // main photo (the seller, 12 Nov 2026).
  const [dragFrom, setDragFrom] = useState<number | null>(null);
  const [dragOver, setDragOver] = useState<number | null>(null);
  const locked = g.postStatus === "posted" || g.postStatus === "posting";
  const a = (field: string) => fieldAnchor(g.id, field);

  // The whole description, always: the box grows with the text (no scrolling
  // inside it — the seller reads the whole description at a glance).
  const descRef = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const t = descRef.current;
    if (!t) return;
    t.style.height = "auto";
    t.style.height = `${t.scrollHeight + 2}px`;
  }, [l.description]);

  // Keep a confirmed maker's mark (its words and the small photo it was seen on).
  const rememberMark = async (brand: string) => {
    if (!brand.trim() || /^unbranded$/i.test(brand.trim())) return;
    const marks = makerSigns(l.maker_marks);
    if (!marks.length) return;
    const n = marks.map(photoNumberOfMark).find((x): x is number => Boolean(x));
    const ids = g.evidencePhotoIds ?? g.analysisPhotoIds ?? g.photoIds;
    const photo = n ? photoById(ids[n - 1]) : undefined;
    try {
      await rememberBrandMark({ brand, marks, itemType: l.item_type, image: imageFromDataUrl(photo?.previewUrl) });
    } catch {
      onEdit(g.id, { brand_remembered: false });
    }
  };
  const chooseBrand = (brand: string) => {
    const { listing: next } = applyChosenBrand(l, brand);
    onEdit(g.id, {
      brand: next.brand,
      brand_source: next.brand_source,
      brand_confirmed: true,
      brand_remembered: true,
      item_specifics: next.item_specifics,
      title: next.title,
      description: next.description,
    });
    void rememberMark(brand);
  };
  // A brand she types goes into the title and the description by itself (Olya,
  // 24 Dec 2026) — when she leaves the field, presses Enter or stops typing,
  // never letter by letter. Free, no AI.
  const brandEdit = useRef<BrandEdit | null>(null);
  const brandPause = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const putBrand = () => {
    clearTimeout(brandPause.current);
    if (locked) return;
    const r = brandTyped(brandEdit.current, l);
    brandEdit.current = r.edit;
    if (r.patch) onEdit(g.id, r.patch);
  };
  const putBrandNow = useRef(putBrand);
  putBrandNow.current = putBrand;
  useEffect(() => () => clearTimeout(brandPause.current), []);
  const typeBrand = (brand: string) => {
    brandEdit.current = typingBrand(brandEdit.current, l);
    clearTimeout(brandPause.current);
    brandPause.current = setTimeout(() => putBrandNow.current(), BRAND_PAUSE_MS);
    d.edit({ item_specifics: { ...d.specifics, Brand: brand } });
  };
  // A size she types in Notes or in an eBay size field replaces the old one in
  // the description by itself (Olya, 24 Dec 2026). When she leaves the box or
  // stops typing, never letter by letter. Free, no AI.
  const sizeEdits = useRef<Record<string, SizeEdit | null>>({});
  const sizePause = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const putSize = () => {
    clearTimeout(sizePause.current);
    if (locked) return;
    // One at a time: the next one is worked out from the listing this one made.
    const next = () => {
      if (Object.values(sizeEdits.current).some((x) => x?.typing)) sizePause.current = setTimeout(() => putSizeNow.current(), 50);
    };
    for (const [key, edit] of Object.entries(sizeEdits.current)) {
      if (!edit?.typing) continue;
      if (key === NOTES_BOX) {
        // "Update with notes" is writing: it puts the size in itself.
        if (updating) continue;
        const r = notesTyped(edit, l, g.notes, g.preparation?.aspects);
        sizeEdits.current[key] = r.edit;
        if (r.say) setUpdateMsg({ text: r.say });
        if (r.patch) {
          onEdit(g.id, r.patch);
          return next();
        }
      } else {
        const r = fieldTyped(edit, l, key);
        sizeEdits.current[key] = r.edit;
        if (r.patch) {
          onEdit(g.id, r.patch);
          return next();
        }
      }
    }
  };
  const putSizeNow = useRef(putSize);
  putSizeNow.current = putSize;
  useEffect(() => () => clearTimeout(sizePause.current), []);
  const typeSize = (key: string, was = "") => {
    sizeEdits.current[key] = typingSize(sizeEdits.current[key] ?? null, l, was);
    clearTimeout(sizePause.current);
    sizePause.current = setTimeout(() => putSizeNow.current(), BRAND_PAUSE_MS);
  };
  // The lister doubts the brand: marks it could not settle, or a brand read
  // from a mark only. A brand from a label is plain — no box (11 Nov 2026).
  const brandDoubt =
    !!l.maker_marks?.length && (!l.brand || brandNeedsConfirmation(l) || !!l.brand_candidates?.length && !l.brand_confirmed);

  // Every field eBay has for this category, grouped as eBay ranks them.
  const aspects: AspectMeta[] = g.preparation?.aspects ?? [];
  const known = new Set(aspects.map((x) => x.name));
  const extra = Object.keys(d.specifics).filter((k) => !known.has(k) && k !== "Brand");
  const groups: { key: string; title: string; items: { name: string; meta?: AspectMeta }[] }[] = [
    { key: "req", title: "Required", items: aspects.filter((x) => x.required && x.name !== "Brand").map((meta) => ({ name: meta.name, meta })) },
    { key: "rec", title: "Recommended", items: aspects.filter((x) => !x.required && x.usage === "RECOMMENDED").map((meta) => ({ name: meta.name, meta })) },
    {
      key: "opt",
      title: "Optional",
      items: [
        ...aspects.filter((x) => !x.required && x.usage !== "RECOMMENDED").map((meta) => ({ name: meta.name, meta })),
        ...extra.map((name) => ({ name })),
      ],
    },
  ];
  const filled = (name: string) => Boolean((d.specifics[name] ?? "").trim());
  const counts = groups.map((gr) => ({
    ...gr,
    total: gr.items.length + (gr.key === "req" && known.has("Brand") ? 1 : 0),
    empty:
      gr.items.filter((i) => !filled(i.name)).length +
      (gr.key === "req" && known.has("Brand") && !filled("Brand") && !(l.brand ?? "").trim() ? 1 : 0),
  }));

  const setSpecific = (name: string, value: string) => {
    if (name === "Department") {
      const family = (l.category || "clothing").replace(/^(womens|mens)_/, "");
      return d.edit({
        category: value === "Women" ? `womens_${family}` : value === "Men" ? `mens_${family}` : l.category,
        item_specifics: { ...d.specifics, Department: value },
      });
    }
    d.edit({ item_specifics: { ...d.specifics, [name]: value } });
  };
  // Picked from eBay's list: the description follows at once.
  const pickSpecific = (name: string, value: string) => {
    const patch = locked ? null : putFieldSize(l, name, d.specifics[name] ?? "", value);
    if (!patch) return setSpecific(name, value);
    d.edit({ item_specifics: { ...d.specifics, [name]: value }, ...patch });
  };

  const field = (name: string, meta?: AspectMeta, groupKey = "opt") => {
    const value = d.specifics[name] ?? "";
    const empty = !value.trim();
    const tone = empty ? (meta?.required ? " empty-required" : " empty") : "";
    const picker =
      meta &&
      meta.cardinality !== "MULTI" &&
      (meta.mode === "SELECTION_ONLY" || (PICK_FROM_LIST.has(name.toLowerCase()) && meta.values.length > 0));
    const vintageHint = /^vintage$/i.test(name) && l.vintage?.source === "clues" && !l.vintage.confirmed;
    return (
      <div key={name} id={a(`aspect:${name}`)} className={`spec${tone}`} data-group={groupKey}>
        <label className="spec-name" htmlFor={`${a(`aspect:${name}`)}-in`}>
          {name}
          {meta?.required ? " *" : ""}
        </label>
        {picker ? (
          <select id={`${a(`aspect:${name}`)}-in`} value={value} onChange={(e) => pickSpecific(name, e.target.value)}>
            <option value="">{meta?.required ? "Required — choose" : "—"}</option>
            {value && !meta!.values.includes(value) && <option value={value}>{value} — not on eBay&apos;s list</option>}
            {meta!.values.map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        ) : (
          <input
            id={`${a(`aspect:${name}`)}-in`}
            value={value}
            placeholder={meta?.required ? "Required — not filled" : meta?.cardinality === "MULTI" ? "— (several: use |)" : "—"}
            onChange={(e) => {
              if (isSizeField(name)) typeSize(name, value);
              setSpecific(name, e.target.value);
            }}
            onBlur={putSize}
            onKeyDown={(e) => {
              if (e.key === "Enter") putSize();
            }}
          />
        )}
        {vintageHint && (
          <div className="vintage-hint">
            <span>
              Looks vintage{l.vintage?.era ? ` (${l.vintage.era})` : ""} — check
            </span>
            <button type="button" onClick={() => onEdit(g.id, confirmVintage(l, aspects))}>
              Yes
            </button>
            <button
              type="button"
              onClick={() => onEdit(g.id, { vintage: undefined, item_specifics: { ...d.specifics, Vintage: "No" } })}
            >
              No
            </button>
          </div>
        )}
      </div>
    );
  };

  const prepared = Boolean(g.preparation);
  // The fields eBay gave expire after 23 hours, and another category needs its
  // own. Until 10 Dec 2026 the button was shown only when there was no
  // preparation at all, so an old draft could not be prepared again and could
  // not be posted either (the seller's Pandora ring).
  const prepareNeeded =
    !g.preparation ||
    g.preparation.expiresAt < Date.now() ||
    (Boolean(l.category_id) && g.preparation.categoryId !== l.category_id);
  // Every category this draft may be moved to: eBay's for the title as it
  // reads now (24 Dec 2026), then the writer's own choices, then
  // eBay's suggestions for the item (a draft with no choices could not be
  // moved at all — her Tumi case, 10 Dec 2026), then the one it sits in.
  const catOptions: { id: string; path: string; warning: string }[] = (() => {
    const seen = new Set<string>();
    const out: { id: string; path: string; warning: string }[] = [];
    const add = (id: string, path: string, warning = "") => {
      if (!id || seen.has(id)) return;
      seen.add(id);
      out.push({ id, path: path || `Category ${id}`, warning });
    };
    for (const o of g.categorySearch?.options ?? []) add(o.id, o.path);
    for (const o of d.choices?.options ?? []) add(o.id, o.path, o.warning);
    for (const sug of g.preparation?.suggestions ?? []) add(sug.id, sug.path || sug.name);
    if (l.category_id && !seen.has(l.category_id))
      out.unshift({
        id: l.category_id,
        path: l.category_path || g.preparation?.categoryName || `Category ${l.category_id}`,
        warning: "",
      });
    return out;
  })();
  // "Fashion Jewelry > Rings", not a bare "Rings": two categories named Rings
  // looked the same in the list (the seller, 10 Dec 2026).
  const catLabel = (path: string) => path.split(" > ").slice(-2).join(" > ");
  const photos = g.photoIds.map((id) => photoById(id)).filter((p): p is Photo => Boolean(p));
  // Photos the item had that are not here: lost ones, and any not yet found.
  const missingPhotos = new Set(
    [...(g.lostPhotoIds ?? []), ...g.photoIds].filter((id) => !photoById(id)),
  ).size;
  const smallCopies = g.postStatus === "posted" ? 0 : smallCopyCount(photos);
  const movePhoto = (from: number, to: number) => {
    if (from === to) return;
    const order = photos.map((p) => p.id);
    const [moved] = order.splice(from, 1);
    order.splice(to, 0, moved);
    onGroupEdit(g.id, { photoIds: [...order, ...g.photoIds.filter((id) => !order.includes(id))] });
  };
  const endDrag = () => {
    setDragFrom(null);
    setDragOver(null);
  };

  return (
    <fieldset className="draft-halves" disabled={locked || d.busy}>
      {/* ---------------- LEFT ---------------- */}
      <div className="draft-half draft-left">
        <div className="df" id={a("title")}>
          <label htmlFor={`${a("title")}-in`} className="df-label">
            Title{" "}
            <span className={`count${l.title.length > TITLE_LIMIT ? " over" : ""}`}>
              {l.title.length} / {TITLE_LIMIT}
            </span>
            <CopyButton text={l.title} label="title" />
          </label>
          <textarea
            id={`${a("title")}-in`}
            className="df-title"
            rows={2}
            value={l.title}
            onChange={(e) => {
              // The description's first line is the title: it follows (12 Dec 2026).
              const title = e.target.value.replace(/\n/g, " ");
              onEdit(g.id, { title, description: descriptionWithTitle(l.description ?? "", l.title, title) });
            }}
          />
          {/* Her words stay as she wrote them; she shortens (21 Nov 2026). */}
          {l.title.length > TITLE_LIMIT && (
            <p className="hint over-limit">
              Over {TITLE_LIMIT} by {l.title.length - TITLE_LIMIT} characters — shorten it to fit.
            </p>
          )}
        </div>

        <div className="df photos-df" id={a("photos")}>
          <span className="df-label">
            Photos · {photos.length} · Click to zoom
          </span>
          {missingPhotos > 0 && (
            // Olya, 15 Dec 2026: a draft came back with 0 photos and nothing
            // said why. Now it says so, and how to fix it — at the top of the
            // photos, where it is seen (16 Dec 2026).
            <p className="hint photos-missing" role="status">
              {missingPhotos} photo{missingPhotos > 1 ? "s" : ""} of this listing{" "}
              {missingPhotos > 1 ? "were" : "was"} not found on this computer or in the cloud. Add{" "}
              {missingPhotos > 1 ? "them" : "it"} again with + (the empty places are free). If{" "}
              {missingPhotos > 1 ? "they turn" : "it turns"} up later, {missingPhotos > 1 ? "they come" : "it comes"}{" "}
              back here by {missingPhotos > 1 ? "themselves" : "itself"}.
            </p>
          )}
          {smallCopies > 0 && (
            // Olya, 23 Dec 2026: the Lancome draft's photos came back from
            // History as small copies (360 px). Enough to see the item, not
            // for eBay (500 px or more): posting asks the cloud for the big
            // copies and stops, free, if there are none.
            <p className="hint photos-missing" role="status">
              {smallCopies} photo{smallCopies > 1 ? "s are" : " is"} only a small copy, too small for eBay
              (it needs 500 px). If the cloud has the big {smallCopies > 1 ? "copies" : "copy"}, posting
              uses {smallCopies > 1 ? "them" : "it"}; if not, add {smallCopies > 1 ? "these photos" : "this photo"} again
              with + and the small {smallCopies > 1 ? "copies make" : "copy makes"} room.
            </p>
          )}
          <div className="photo-row">
            {photos.map((p, i) => (
              <div
                key={p.id}
                className={`photo-cell${dragOver === i && dragFrom !== null && dragFrom !== i ? " drop-here" : ""}${dragFrom === i ? " dragging" : ""}`}
                draggable={!locked}
                onDragStart={(e) => {
                  setDragFrom(i);
                  e.dataTransfer.effectAllowed = "move";
                  e.dataTransfer.setData("text/plain", String(i));
                }}
                onDragOver={(e) => {
                  if (dragFrom === null) return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect = "move";
                  if (dragOver !== i) setDragOver(i);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  if (dragFrom !== null) movePhoto(dragFrom, i);
                  endDrag();
                }}
                onDragEnd={endDrag}
              >
                {/* Not a <button>: the draft's fieldset switches buttons off while
                    eBay work runs and after posting, and then the photo would
                    not open (Olya, 13 Dec 2026). A photo opens always. */}
                <div
                  className="photo-thumb"
                  role="button"
                  tabIndex={0}
                  onClick={() => setZoom(i)}
                  onKeyDown={openOnKey(() => setZoom(i))}
                  aria-label={`Open photo ${i + 1} large`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.previewUrl} alt="" draggable={false} />
                </div>
                {/* Takes the photo off this listing only: it goes back to the first page. */}
                <button
                  type="button"
                  className="photo-remove"
                  aria-label={`Remove photo ${i + 1}`}
                  title="Remove this photo"
                  onClick={() => setRemoving(p.id)}
                >
                  ✕
                </button>
              </div>
            ))}
            {Array.from({ length: Math.max(0, photoLimit - photos.length) }, (_, i) => (
              <button
                key={`add-${i}`}
                type="button"
                className="photo-thumb photo-add"
                aria-label="Add photos"
                disabled={adding}
                onClick={() => addInput.current?.click()}
              >
                {adding && i === 0 ? <span className="spinner small" aria-hidden="true" /> : "+"}
              </button>
            ))}
          </div>
          <input
            ref={addInput}
            type="file"
            accept="image/*"
            multiple
            hidden
            onChange={(e) => void addPhotos(e.target.files)}
          />
          {justAdded > 0 && (
            <div className="photos-added" role="alert">
              <span>
                You added {justAdded} photo{justAdded > 1 ? "s" : ""}. Re-analyze listing?
              </span>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setJustAdded(0);
                  onRetry(g.id);
                }}
              >
                Yes
              </button>
              <button type="button" className="btn" onClick={() => setJustAdded(0)}>
                No
              </button>
            </div>
          )}
        </div>

        <div className="money-row">
          <div className="df" id={a("price")}>
            <label htmlFor={`${a("price")}-in`} className="df-label">
              Price
            </label>
            <div className="price-input">
              <span aria-hidden="true">$</span>
              <input
                id={`${a("price")}-in`}
                type="number"
                min="0"
                step="0.01"
                inputMode="decimal"
                className="big"
                value={toInput(l.suggested_price)}
                onChange={(e) => onEdit(g.id, { suggested_price: e.target.value === "" ? "" : Number(e.target.value) })}
              />
            </div>
            <div className="offer-row" id={a("offer")}>
              <label>
                <input
                  type="checkbox"
                  checked={g.allowOffers !== false}
                  onChange={(e) => onGroupEdit(g.id, { allowOffers: e.target.checked })}
                />{" "}
                Allow offers
              </label>
              {g.allowOffers !== false && (
                <label>
                  Minimum offer amount ${" "}
                  <input
                    type="number"
                    className="no-spin"
                    inputMode="decimal"
                    min="0"
                    step="0.01"
                    aria-label="Minimum offer amount"
                    placeholder="none"
                    value={effectiveMinOffer(g, l.suggested_price)}
                    onChange={(e) => onGroupEdit(g.id, typedMinOffer(e.target.value, l.suggested_price))}
                  />
                </label>
              )}
              <span className="hint">eBay declines lower offers for you</span>
            </div>
            {(() => {
              // This exact item's prices online, each with its site (the
              // seller, 13 Nov 2026): a guide only, never put in the listing.
              const lk = g.lookup;
              if (!lk) return null;
              const store =
                lk.status === "found" && lk.retail_price && lk.source
                  ? [{ site: lk.source.site, price: lk.retail_price, url: lk.source.url }]
                  : [];
              // A page that lists many items is no price of this item, also
              // on drafts written before that rule (the seller, 12 Dec 2026).
              const all: { site: string; price: string; url: string; title?: string; sold?: boolean }[] = [
                ...store,
                ...(lk.prices ?? []).filter((p) => !store.some((s) => s.url && s.url === p.url)),
              ].filter((p) => !p.url || !isListPage(p.url));
              if (!all.length) return null;
              return (
                <span className="hint retail-hint">
                  Prices online:{" "}
                  {all.map((p, i) => (
                    <span key={`${i}-${p.url}`}>
                      {i ? " · " : ""}
                      {p.url ? (
                        <a href={p.url} target="_blank" rel="noopener noreferrer" title={p.title || undefined}>
                          {p.site} {p.price}
                          {p.sold ? " SOLD" : ""} ↗
                        </a>
                      ) : (
                        // The brand's page did not open for a check: its price, no link (12 Dec 2026).
                        <span>
                          {p.site} {p.price}
                        </span>
                      )}
                    </span>
                  ))}
                </span>
              );
            })()}
            {g.comps?.ok && g.comps.median !== undefined && (
              <span className="hint" title={g.comps.basis}>
                Market: {g.comps.count} {g.comps.level === "same" ? "of this item" : "similar"}, ${g.comps.low?.toFixed(0)}–${g.comps.high?.toFixed(0)} ·{" "}
                <button
                  type="button"
                  className="link-button"
                  onClick={() => onEdit(g.id, { suggested_price: g.comps!.listPrice ?? g.comps!.median })}
                >
                  use ${(g.comps.listPrice ?? g.comps.median).toFixed(2)}
                </button>
              </span>
            )}
          </div>
          <div className="df">
            <label htmlFor={`cost-${g.id}`} className="df-label">
              Cost of goods
            </label>
            <div className="price-input">
              <span aria-hidden="true">$</span>
              <input
                id={`cost-${g.id}`}
                type="number"
                min="0"
                step="1"
                inputMode="numeric"
                value={g.cost ?? ""}
                onChange={(e) => {
                  const cost = e.target.value === "" ? "" : Number(e.target.value);
                  onGroupEdit(g.id, { cost, sku: withCost(g.sku, cost) });
                }}
              />
            </div>
          </div>
          <div className="df" id={a("sku")}>
            <label htmlFor={`${a("sku")}-in`} className="df-label">
              SKU
            </label>
            <input id={`${a("sku")}-in`} value={g.sku} onChange={(e) => onRenameSku(g.id, e.target.value)} />
          </div>
        </div>
        <SimilarOnEbay group={g} looking={d.similarAsk === "looking"} failed={d.similarAsk === "failed"} />

        <div className="df draft-notes" id={a("notes")}>
          <label htmlFor={`${a("notes")}-in`} className="df-label">
            Notes
          </label>
          <textarea
            id={`${a("notes")}-in`}
            rows={1}
            value={g.notes ?? ""}
            placeholder="What you know about this item — e.g. copper flower, bronze disc; zipper works"
            onChange={(e) => {
              typeSize(NOTES_BOX);
              onGroupEdit(g.id, { notes: e.target.value });
            }}
            onBlur={putSize}
          />
          <div className="draft-notes-row">
            <button
              type="button"
              className="btn btn-small"
              disabled={updating || !(g.notes ?? "").trim() || (g.notes ?? "").trim() === (l.seller_notes ?? "").trim()}
              onClick={() => void updateWithNotes()}
            >
              {updating ? (
                <>
                  <span className="spinner small" aria-hidden="true" /> Updating…
                </>
              ) : (
                "Update with notes"
              )}
            </button>
            {updateMsg && <span className={`hint${updateMsg.error ? " warn" : ""}`}>{updateMsg.text}</span>}
          </div>
        </div>

        <div className="df" id={a("description")}>
          <label htmlFor={`${a("description")}-in`} className="df-label">
            Description{" "}
            <span className={`count desc-count${l.description.length > DESCRIPTION_LIMIT ? " over" : ""}`}>
              {l.description.length} / {DESCRIPTION_LIMIT}
            </span>
            <CopyButton text={l.description} label="description" />
          </label>
          <textarea
            id={`${a("description")}-in`}
            ref={descRef}
            className="df-description"
            value={l.description}
            onChange={(e) => onEdit(g.id, { description: e.target.value })}
          />
          {l.description.length > DESCRIPTION_LIMIT && (
            <p className="hint over-limit">
              Over {DESCRIPTION_LIMIT} by {l.description.length - DESCRIPTION_LIMIT} characters — shorten it to fit.
            </p>
          )}
          {!!l.contact_seen?.length && (
            <p className="hint warn">
              Contact details are visible on a photo ({l.contact_seen.join("; ")}) — eBay hides such listings; crop or
              remove that photo.
            </p>
          )}
        </div>

        <div>
          <button type="button" className="btn btn-reanalyze" onClick={() => onRetry(g.id)}>
            ↻ Re-analyze selected photos (this draft is kept as a spare copy)
          </button>
          {g.rewriteNote && <p className="hint warn">{g.rewriteNote}</p>}
          {onRestorePrevious && canRestorePrevious(g) && g.previousVersion && (
            <>
              <button type="button" className="btn btn-ghost" onClick={() => onRestorePrevious(g.id)}>
                ↩ Вернуть старую
              </button>
              <p className="hint">
                Spare copy saved{" "}
                {new Date(g.previousVersion.savedAt).toLocaleString(undefined, {
                  month: "short",
                  day: "numeric",
                  hour: "numeric",
                  minute: "2-digit",
                })}
                . Pressing it brings that version back; this one becomes the spare.
              </p>
            </>
          )}
          {/* Free: noted on a list to fix the rules later (12 Dec 2026). */}
          <button type="button" className="btn btn-ghost btn-mistake" onClick={() => void noteMistake()}>
            ✎ The lister made a mistake
          </button>
          {mistakeMsg && (
            <p className={`hint${mistakeMsg.error ? " warn" : ""}`} role="status">
              {mistakeMsg.text}
            </p>
          )}
        </div>

        {!!(l.hashtags?.length || l.etsy_tags?.length) && (
          <div className="df other-shops">
            <OtherShopsTags listing={l} onEdit={(patch) => onEdit(g.id, patch)} />
          </div>
        )}

        <div className="policy-grid" id={a("shipping")}>
          {(
            [
              ["fulfillment", "fulfillmentPolicyId", "Shipping"],
              ["returns", "returnPolicyId", "Returns"],
              ["payment", "paymentPolicyId", "Payment"],
              ["locations", "locationKey", "Ship from"],
            ] as const
          ).map(([kind, key, label]) => (
            <label key={key} className="policy">
              <span>{label}</span>
              <select
                value={g.shipping?.[key] ?? ""}
                onChange={(e) => {
                  onGroupEdit(g.id, { shipping: { ...g.shipping, [key]: e.target.value } });
                  // Her pick in Returns, Payment or Ship from goes into every later draft (31 Dec 2026).
                  void rememberPolicyChoice(key, e.target.value).catch(() => {});
                }}
              >
                <option value="">Select…</option>
                {!d.options && g.shipping?.[key] && <option value={g.shipping[key]}>{g.shipping[key]} (saved)</option>}
                {d.options?.[kind].map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
        {d.options && d.options.returns.length === 0 && (
          <p className="hint warn">No returns-accepted policy was found in your eBay account.</p>
        )}
        {d.options && !d.options.locations.length && (
          <p className="hint warn">Create an inventory location with your real address in eBay before publishing.</p>
        )}
        <details className="df-more">
          <summary>More: reload policies · market check · AI cost · time of each step</summary>
          <button type="button" onClick={() => void d.loadOptions()}>
            Reload my eBay policies
          </button>{" "}
          <button type="button" onClick={() => void d.research()}>
            Check similar listings on eBay
          </button>
          {g.comps?.sources && (
            <ul className="hint">
              {g.comps.sources.map((s) => (
                <li key={s.id}>
                  <a href={s.url} target="_blank" rel="noreferrer">
                    {s.title}
                  </a>{" "}
                  — ${s.price.toFixed(2)}
                </li>
              ))}
            </ul>
          )}
          {!!g.usage?.length && (
            <div className="hint">
              <p>
                AI cost of this draft so far: ${g.usage.reduce((n, u) => n + (u.estimatedUsd ?? 0), 0).toFixed(3)}
              </p>
              {/* Each step's price (13 Dec 2026). */}
              <ul aria-label="AI cost by step">
                {stepCostLines(g.usage).map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </div>
          )}
          {/* How long each step took (Olya, 16 Dec 2026). */}
          {!!stepTimeLines(g.timing).length && (
            <div className="hint">
              <p>Time of each step:</p>
              <ul aria-label="Time of each step">
                {stepTimeLines(g.timing).map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </div>
          )}
        </details>
      </div>

      {/* ---------------- RIGHT ---------------- */}
      <div className="draft-half draft-right">
        <div className="df" id={a("category")}>
          <span className="df-label">eBay category</span>
          {catOptions.length > 1 ? (
            <select
              className="big"
              value={l.category_id ?? ""}
              onChange={(e) => {
                const o = catOptions.find((x) => x.id === e.target.value);
                if (o) d.switchCategory(o);
              }}
            >
              {catOptions.map((o) => (
                <option key={o.id} value={o.id}>
                  {catLabel(o.path)}
                </option>
              ))}
            </select>
          ) : (
            <strong className="big">
              {g.preparation?.categoryName ?? (l.category_path || "").split(" > ").pop() ?? ""}
              {!g.preparation?.categoryName && !l.category_path ? "Not chosen yet" : ""}
            </strong>
          )}
          <span className="hint">{l.category_path || g.preparation?.categoryName}</span>
          {d.switching && <span className="hint">Filling the fields for this category…</span>}
          {(d.error || g.preparationError) && <p className="note-error">{d.error || g.preparationError}</p>}
          {prepareNeeded && (
            <button type="button" className="btn" onClick={() => void d.prepare()}>
              {d.busy
                ? "Working…"
                : prepared
                  ? "Prepare the fields again"
                  : "Prepare category and fields"}
            </button>
          )}
          {prepareNeeded && prepared && !d.busy && (
            <span className="hint">
              eBay&rsquo;s fields for this draft are out of date — press the button above before posting.
            </span>
          )}
        </div>

        <div className="df" id={a("brand")}>
          <label className="df-label" htmlFor={`${a("brand")}-in`}>
            Brand{known.has("Brand") && aspects.find((x) => x.name === "Brand")?.required ? " *" : ""}
          </label>
          <input
            id={`${a("brand")}-in`}
            className={`big${!(d.specifics.Brand ?? l.brand ?? "").trim() ? " empty-required-input" : ""}`}
            value={d.specifics.Brand ?? l.brand ?? ""}
            placeholder="Required — not filled"
            onChange={(e) => typeBrand(e.target.value)}
            onBlur={putBrand}
            onKeyDown={(e) => {
              if (e.key === "Enter") putBrand();
            }}
          />
          {brandDoubt && (
            <div className="brand-doubt">
              <p>
                The lister was not sure about the brand
                {l.maker_marks?.length ? <> — mark seen: “{l.maker_marks.join("; ")}”</> : null}. Remember the mark as:
              </p>
              <div className="brand-doubt-buttons">
                {brandNeedsConfirmation(l) && (
                  <button type="button" onClick={() => chooseBrand(l.brand ?? "")}>
                    ✓ {l.brand}
                  </button>
                )}
                {!l.brand &&
                  l.brand_candidates?.map((c) => (
                    <button key={c.brand} type="button" title={c.why} onClick={() => chooseBrand(c.brand)}>
                      {c.brand}
                    </button>
                  ))}
                <button type="button" onClick={() => chooseBrand("Unbranded")}>
                  Unbranded
                </button>
                <button type="button" onClick={() => chooseBrand("Handmade")}>
                  Handmade
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const b = await requestText("Which brand is it?");
                    if (b?.trim()) chooseBrand(b.trim());
                  }}
                >
                  Another brand…
                </button>
              </div>
            </div>
          )}
          {l.brand_remembered && brandDoubt === false && l.maker_marks?.length ? (
            <span className="hint">🧠 Remembered — future marks are compared with this one.</span>
          ) : null}
        </div>

        <div className="df" id={a("condition")}>
          <label className="df-label" htmlFor={`${a("condition")}-in`}>
            Condition
          </label>
          {prepared ? (
            <select
              id={`${a("condition")}-in`}
              className="big"
              value={l.ebay_condition ?? ""}
              onChange={(e) => {
                const accepted = g.preparation!.conditions.map((c) => c.value);
                if (!e.target.value) return d.edit({ ebay_condition: "" });
                const grade = gradeForEbayCondition(e.target.value, accepted);
                d.edit({ ...gradeChange(l, grade, accepted), ebay_condition: e.target.value });
              }}
            >
              <option value="">Choose condition</option>
              {g.preparation!.conditions.map((c) => (
                <option key={c.value} value={c.value}>
                  {conditionMenuLabel(c.value, g.preparation!.conditions.map((x) => x.value))}
                </option>
              ))}
            </select>
          ) : (
            <select
              id={`${a("condition")}-in`}
              className="big"
              value={l.condition ?? "GOOD"}
              onChange={(e) => onEdit(g.id, gradeChange(l, e.target.value, []))}
            >
              {GRADES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          )}
          <textarea
            aria-label="Condition notes"
            rows={3}
            value={l.condition_notes ?? ""}
            onChange={(e) => d.edit({ condition_notes: e.target.value })}
          />
        </div>

        <div className="spec-head">
          <h3>Item specifics</h3>
          <span className="hint">
            {g.preparation?.categoryName ?? "Category not prepared"}
            {aspects.length ? ` · eBay has ${aspects.length} fields here` : ""}
          </span>
        </div>
        {aspects.length > 0 && (
          <div className="spec-counts">
            {counts.map((c) => (
              <div key={c.key} className={`spec-count${c.key === "req" && c.empty ? " amber" : " green"}`}>
                <b>{c.title}</b> {c.total}
                <br />
                <b>
                  {c.empty} empty{c.key === "req" && c.empty ? " — cannot post" : ""}
                </b>
              </div>
            ))}
          </div>
        )}
        {counts.map(
          (c) =>
            c.items.length > 0 && (
              <section key={c.key} className="spec-group">
                <h4>
                  {c.title} · {c.total} · {c.empty} empty
                </h4>
                <div className="spec-grid">{c.items.map((i) => field(i.name, i.meta, c.key))}</div>
              </section>
            ),
        )}
        <button
          type="button"
          className="btn"
          onClick={async () => {
            const name = await requestText("Field name, such as Model");
            if (name?.trim()) d.edit({ item_specifics: { ...d.specifics, [name.trim()]: "" } });
          }}
        >
          + Add a field
        </button>
        {g.preparation?.fill && <p className="hint">Photo analysis: {g.preparation.fill}</p>}
      </div>

      <PhotoViewer photos={photos} index={zoom} onIndex={setZoom} onClose={() => setZoom(null)} />
      {removing && (
        <PhotoRemoveWindow
          kind="take-off"
          count={photos.length}
          onOne={() => {
            setRemoving(null);
            onGroupEdit(g.id, withoutPhotos(g, [removing]));
          }}
          // Only the photos she sees: one still looked for in the cloud stays.
          onAll={() => {
            setRemoving(null);
            onGroupEdit(g.id, withoutPhotos(g, photos.map((p) => p.id)));
          }}
          onCancel={() => setRemoving(null)}
        />
      )}
    </fieldset>
  );
}
