// Which items and photos show on which screen (Olya, 15 Dec 2026).
//
// "After the drafts are written, the photos must not stay on the first page;
// I work on the drafts from History." A written item now lives on the drafts
// screen and in History only: its photos leave the photo page and the item
// leaves the items (sort) screen. "Sort" then sorts only the photos that are
// not in a written draft, so an old item is never sorted, and paid for, again.
//
// Nothing here deletes anything: these are filters for the screens.

import type { ItemGroup, Photo } from "./types";

/** An item with a written listing: it belongs on the drafts screen and in History. */
export const isWritten = (g: Pick<ItemGroup, "listing">): boolean => Boolean(g.listing);

/** Every photo a written item uses (lost ones too). */
export function writtenPhotoIds(groups: ItemGroup[]): Set<string> {
  const ids = new Set<string>();
  for (const g of groups) {
    if (!isWritten(g)) continue;
    g.photoIds.forEach((id) => ids.add(id));
    (g.lostPhotoIds ?? []).forEach((id) => ids.add(id));
  }
  return ids;
}

/**
 * Every photo a History card uses (lost ones too). A card in History is a
 * written draft as much as one on the drafts screen (Olya, 16 Dec 2026: "the
 * photos still show on the first page though the drafts are written" — the
 * scissors and the mirror with the pink stone, whose drafts are in History).
 */
export function historyPhotoIds(cards: { group: ItemGroup }[]): Set<string> {
  const ids = new Set<string>();
  for (const c of cards) {
    (c.group.photoIds ?? []).forEach((id) => ids.add(id));
    (c.group.lostPhotoIds ?? []).forEach((id) => ids.add(id));
  }
  return ids;
}

/**
 * The photos the first page shows, and "Sort" sorts: none of a written
 * draft's, wherever the draft is — on the drafts screen or in History.
 * Nothing is deleted: the photos stay with their draft.
 */
export function uploadPagePhotos(
  photos: Photo[],
  groups: ItemGroup[],
  inHistory: Set<string> = new Set(),
): Photo[] {
  const used = writtenPhotoIds(groups);
  inHistory.forEach((id) => used.add(id));
  return used.size ? photos.filter((p) => !used.has(p.id)) : photos;
}

/** The "Needs review" photos the items screen shows: none that a History card uses. */
export function reviewOrphanIds(orphanIds: string[], inHistory: Set<string>): string[] {
  return inHistory.size ? orphanIds.filter((id) => !inHistory.has(id)) : orphanIds;
}

/** The items the items (sort) screen shows: only those not written yet. */
export function itemsScreenGroups(groups: ItemGroup[]): ItemGroup[] {
  return groups.filter((g) => !isWritten(g));
}

/**
 * Before a new batch replaces the work screen: which written drafts may leave
 * it, and which must stay. A draft leaves only when History holds every one
 * of its photos (`inHistory`) — so leaving the work screen never loses a
 * photo. One whose photos History lacks stays where it is.
 */
export function writtenToMove(
  groups: ItemGroup[],
  inHistory: Set<string>,
): { leave: ItemGroup[]; stay: ItemGroup[] } {
  const leave: ItemGroup[] = [];
  const stay: ItemGroup[] = [];
  for (const g of groups) {
    if (!isWritten(g)) continue;
    if (g.photoIds.every((id) => inHistory.has(id))) leave.push(g);
    else stay.push(g);
  }
  return { leave, stay };
}

/** Photos the work screen no longer needs once `leaving` drafts have gone to History. */
export function photosWithout(photos: Photo[], leaving: ItemGroup[], staying: ItemGroup[]): Photo[] {
  const keep = new Set(staying.flatMap((g) => g.photoIds));
  const drop = new Set(leaving.flatMap((g) => g.photoIds).filter((id) => !keep.has(id)));
  return drop.size ? photos.filter((p) => !drop.has(p.id)) : photos;
}

/** One line of the "Drafts" list: an item that is not on eBay yet. */
export interface DraftRow<C extends { id: string; group: ItemGroup }> {
  id: string;
  group: ItemGroup;
  /** On the drafts screen now; otherwise it waits in this browser's History store. */
  onScreen: boolean;
  /** Its saved card, when there is one. */
  card?: C;
}

/** One line of "History": an item on eBay. */
export type PublishedRow<C> = C & {
  /** The drafts screen has it, as posted: it can simply be opened there. */
  onScreen: boolean;
  /** The work screen holds a copy of it, posted or an older one. */
  inWork: boolean;
};

const posted = (g: Pick<ItemGroup, "postStatus">) => g.postStatus === "posted";
/** Being written now, or waiting in the cheap queue: it has a place among the drafts already. */
const inTheWorks = (g: Pick<ItemGroup, "status">) => g.status === "writing" || g.status === "queued";

/**
 * One place for everything not on eBay yet (Olya, 24 Dec 2026: two places for
 * the same item, Drafts and History, were confusing). "Drafts" lists every
 * item without a finished posting — on the drafts screen or in the saved
 * cards — and "History" only what is on eBay. Every written item is in exactly
 * one of the two; one still posting, or whose posting failed, is a draft.
 *
 * Only a view: nothing is moved, changed or deleted.
 */
export function draftsAndPublished<
  C extends { id: string; savedAt: number; published: boolean; group: ItemGroup },
>(groups: ItemGroup[], cards: C[]): { drafts: DraftRow<C>[]; published: PublishedRow<C>[] } {
  const cardOf = new Map(cards.map((c) => [c.id, c]));
  const onEbay = (g: ItemGroup | undefined, c: C | undefined) =>
    Boolean((g && posted(g)) || (c && (c.published || posted(c.group))));
  const drafts: DraftRow<C>[] = [];
  const published: PublishedRow<C>[] = [];
  const shown = new Set<string>();

  for (const g of groups) {
    if (shown.has(g.id)) continue;
    const card = cardOf.get(g.id);
    // An item that lost its text (a photo was moved, writing failed) while its
    // card still holds it is listed from the card, below.
    if (!isWritten(g) && !inTheWorks(g) && (card || g.status !== "error" || !g.photoIds.length)) continue;
    shown.add(g.id);
    if (!onEbay(g, card)) drafts.push({ id: g.id, group: g, onScreen: true, card });
    else if (card)
      // The copy that knows it is on eBay is the one to trust.
      published.push({ ...card, published: true, group: posted(g) ? g : card.group, onScreen: posted(g), inWork: true });
    else published.push({ id: g.id, savedAt: Date.now(), published: true, group: g, onScreen: true, inWork: true } as PublishedRow<C>);
  }
  for (const c of cards) {
    if (shown.has(c.id)) continue;
    shown.add(c.id);
    const g = groups.find((x) => x.id === c.id);
    if (g && posted(g) && !c.published && !posted(c.group)) {
      // Posted from the work screen, its text cleared since: still on eBay.
      const group = { ...c.group, postStatus: g.postStatus, listingId: g.listingId };
      published.push({ ...c, published: true, group, onScreen: false, inWork: true });
    } else if (onEbay(undefined, c)) published.push({ ...c, onScreen: false, inWork: Boolean(g) });
    else drafts.push({ id: c.id, group: c.group, onScreen: false, card: c });
  }
  published.sort((a, b) => b.savedAt - a.savedAt);
  return { drafts, published };
}

/** What the "Drafts" list says about an item. */
export function draftStateText(g: Pick<ItemGroup, "status" | "postStatus" | "listing">, onScreen: boolean): string {
  if (g.postStatus === "posting" && onScreen) return "Posting…";
  if (g.postStatus === "error" || g.postStatus === "posting") return "⚠️ Posting did not finish";
  if (g.status === "writing" && onScreen) return "Writing…";
  if (g.status === "queued" && onScreen) return "🌙 In the cheap queue";
  if (!g.listing) return "⚠️ Not written";
  return "Not on eBay yet";
}
