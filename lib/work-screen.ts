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

/** The photos the first page shows, and "Sort" sorts: none of a written draft's. */
export function uploadPagePhotos(photos: Photo[], groups: ItemGroup[]): Photo[] {
  const used = writtenPhotoIds(groups);
  return used.size ? photos.filter((p) => !used.has(p.id)) : photos;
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
