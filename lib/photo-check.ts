// A read-only look at the working lister's cloud photos (Olya, 15 Dec 2026).
//
// Drafts came back with 0 photos, and "Needs review (44)" counted 44 photos
// with no pictures. This answers, without changing anything: which photos the
// cloud really holds, which ones each card expects, and which photos belong to
// a draft not yet on eBay, to a listing already on eBay, to the work screen
// only, or to nothing. Plain functions: no storage, no network.

import { refsIn } from "./cloud-records";

export interface StoredPhoto {
  id: string;
  size: number;
  uploadedAt: string;
}

export interface CardCheck {
  key: string;
  title: string;
  sku: string;
  posted: boolean;
  savedAt?: number;
  onWorkScreen: boolean;
  expected: number;
  inCloud: number;
  missing: number;
  lost: number;
}

export type PhotoGroup = "drafts" | "posted" | "workScreen" | "nobody";

export interface PhotoCheck {
  cloudPhotos: number;
  cloudMB: number;
  cards: CardCheck[];
  workScreen: {
    items: number;
    photos: number;
    photosInCloud: number;
    needsReview: number;
    needsReviewInCloud: number;
    needsReviewInACard: number;
    needsReviewEverUploaded: number;
    needsReviewInScreenPhotos: number;
  };
  groups: Record<PhotoGroup, { count: number; mb: number }>;
  missingEverUploaded: number;
  missingNeverRecorded: number;
  /** A few photos the cloud has but a screen showed without a picture: read back as a test. */
  readTestIds: string[];
}

interface Group {
  id?: string;
  sku?: string;
  name?: string;
  photoIds?: string[];
  lostPhotoIds?: string[];
  postStatus?: string;
  listing?: { title?: string };
}

const ids = (list: unknown): string[] =>
  Array.isArray(list) ? list.filter((x): x is string => typeof x === "string" && x.length > 0) : [];

const mb = (bytes: number) => Math.round((bytes / 1_048_576) * 10) / 10;

function parse(json: string | null | undefined): unknown {
  if (!json) return undefined;
  try {
    return JSON.parse(json);
  } catch {
    return undefined;
  }
}

/**
 * records: packed record JSON by key ("current", "history:card:*",
 * "history:photo:full:*"); stored: the photo files in the cloud; uploads: the
 * cloud's upload list (photo id → time), which names every photo ever saved
 * there and not yet cleaned up.
 */
export function checkPhotos(
  records: Record<string, string | null | undefined>,
  stored: StoredPhoto[],
  uploads: Record<string, string>,
): PhotoCheck {
  const inCloud = new Map(stored.map((p) => [p.id, p]));
  const cards = new Map<string, CardCheck & { photoIds: string[]; lostIds: string[] }>();
  const add = (key: string, g: Group, posted: boolean, onWorkScreen: boolean, savedAt?: number) => {
    const photoIds = ids(g.photoIds);
    const lostIds = ids(g.lostPhotoIds);
    const id = g.id ?? key;
    const before = cards.get(id);
    const all = [...new Set([...photoIds, ...lostIds])];
    cards.set(id, {
      key,
      title: g.listing?.title || g.name || "(no title)",
      sku: g.sku ?? "",
      posted: posted || Boolean(before?.posted),
      savedAt: savedAt ?? before?.savedAt,
      onWorkScreen: onWorkScreen || Boolean(before?.onWorkScreen),
      expected: photoIds.length,
      inCloud: all.filter((x) => inCloud.has(x)).length,
      missing: all.filter((x) => !inCloud.has(x)).length,
      lost: lostIds.length,
      photoIds,
      lostIds,
    });
  };

  // History cards first, then the work screen (its copy of a card is newer).
  for (const [key, json] of Object.entries(records)) {
    if (!key.startsWith("history:card:")) continue;
    const card = parse(json) as { published?: boolean; savedAt?: number; group?: Group } | undefined;
    if (!card?.group) continue;
    add(key, card.group, Boolean(card.published) || card.group.postStatus === "posted", false, card.savedAt);
  }
  const work = parse(records.current) as
    | { photos?: { id?: string }[]; groups?: Group[]; orphanIds?: string[] }
    | undefined;
  const workGroups = Array.isArray(work?.groups) ? work!.groups : [];
  for (const g of workGroups) add("current", g, g.postStatus === "posted", true);

  const workPhotoIds = (Array.isArray(work?.photos) ? work!.photos : [])
    .map((p) => (p && typeof p.id === "string" ? p.id : ""))
    .filter(Boolean);
  const orphans = ids(work?.orphanIds);
  const cardList = [...cards.values()];
  const inACard = new Set(cardList.flatMap((c) => [...c.photoIds, ...c.lostIds]));

  // Which group each cloud photo belongs to.
  const draftIds = new Set(cardList.filter((c) => !c.posted).flatMap((c) => [...c.photoIds, ...c.lostIds]));
  const postedIds = new Set(cardList.filter((c) => c.posted).flatMap((c) => c.photoIds));
  const workIds = new Set([...workPhotoIds, ...orphans]);
  // History photo records name photos too; they count as the work of a card.
  for (const [key, json] of Object.entries(records))
    if (key.startsWith("history:photo:full:") && json) {
      try {
        refsIn(json).forEach((x) => workIds.add(x));
      } catch {
        /* skip */
      }
    }
  const groups: PhotoCheck["groups"] = {
    drafts: { count: 0, mb: 0 },
    posted: { count: 0, mb: 0 },
    workScreen: { count: 0, mb: 0 },
    nobody: { count: 0, mb: 0 },
  };
  const bytes: Record<PhotoGroup, number> = { drafts: 0, posted: 0, workScreen: 0, nobody: 0 };
  for (const p of stored) {
    const g: PhotoGroup = draftIds.has(p.id)
      ? "drafts"
      : postedIds.has(p.id)
        ? "posted"
        : workIds.has(p.id)
          ? "workScreen"
          : "nobody";
    groups[g].count++;
    bytes[g] += p.size;
  }
  for (const g of Object.keys(groups) as PhotoGroup[]) groups[g].mb = mb(bytes[g]);

  const missingIds = [...new Set([...inACard, ...orphans])].filter((x) => !inCloud.has(x));
  const everUploaded = (x: string) => Object.prototype.hasOwnProperty.call(uploads, x);

  // Photos to read back as a test: those of a card that misses some photos,
  // then a few of Needs review — all ones the cloud does have.
  const readTestIds = [
    ...cardList.filter((c) => c.missing > 0 && !c.posted).flatMap((c) => c.photoIds.filter((x) => inCloud.has(x))).slice(0, 3),
    ...orphans.filter((x) => inCloud.has(x)).slice(0, 2),
  ];

  return {
    readTestIds,
    cloudPhotos: stored.length,
    cloudMB: mb(stored.reduce((n, p) => n + p.size, 0)),
    cards: cardList
      .map((c) => {
        const out: CardCheck & { photoIds?: string[]; lostIds?: string[] } = { ...c };
        delete out.photoIds;
        delete out.lostIds;
        return out as CardCheck;
      })
      .sort((a, b) => Number(a.posted) - Number(b.posted) || (b.savedAt ?? 0) - (a.savedAt ?? 0)),
    workScreen: {
      items: workGroups.length,
      photos: workPhotoIds.length,
      photosInCloud: workPhotoIds.filter((x) => inCloud.has(x)).length,
      needsReview: orphans.length,
      needsReviewInCloud: orphans.filter((x) => inCloud.has(x)).length,
      needsReviewInACard: orphans.filter((x) => inACard.has(x)).length,
      needsReviewEverUploaded: orphans.filter(everUploaded).length,
      needsReviewInScreenPhotos: orphans.filter((x) => workPhotoIds.includes(x)).length,
    },
    groups,
    missingEverUploaded: missingIds.filter(everUploaded).length,
    missingNeverRecorded: missingIds.filter((x) => !everUploaded(x)).length,
  };
}
