// "Уже на eBay, стереть всё" (Olya, 16 Dec 2026): a History card whose item is
// already on eBay is erased for good, with its description and its photos,
// from this computer and from the lister cloud, so it takes no cloud space.
// Its photos must not come back to the first page either.
//
// A photo that another draft or card still uses is never erased: only the
// photos this card alone uses go.

import type { ItemGroup } from "./types";

type HasGroup = { group: Pick<ItemGroup, "photoIds" | "lostPhotoIds"> };

const idsOf = (g: Pick<ItemGroup, "photoIds" | "lostPhotoIds">) => [
  ...g.photoIds,
  ...(g.lostPhotoIds ?? []),
];

/** The photos to erase with `card`: its own, minus any another card or item uses. */
export function photosToErase(
  card: HasGroup,
  otherCards: HasGroup[],
  workGroups: Pick<ItemGroup, "photoIds" | "lostPhotoIds">[],
): string[] {
  const usedElsewhere = new Set<string>();
  for (const c of otherCards) idsOf(c.group).forEach((id) => usedElsewhere.add(id));
  for (const g of workGroups) idsOf(g).forEach((id) => usedElsewhere.add(id));
  return [...new Set(idsOf(card.group))].filter((id) => id && !usedElsewhere.has(id));
}

/** At most this many erased ids are remembered (newest kept). */
export const ERASED_LIMIT = 3000;

/** Two lists of erased photo ids as one, oldest first, without repeats. */
export function mergeErased(a: readonly string[] | undefined, b: readonly string[] | undefined): string[] {
  const out = [...new Set([...(a ?? []), ...(b ?? [])].filter((id) => typeof id === "string" && id))];
  return out.length > ERASED_LIMIT ? out.slice(out.length - ERASED_LIMIT) : out;
}

/**
 * The work screen without erased photos: they leave Needs review and the
 * first page. A photo an item uses stays (an item never loses a photo here).
 */
export function withoutErased<P extends { id: string }>(
  erased: ReadonlySet<string>,
  photos: P[],
  orphanIds: string[],
  groups: Pick<ItemGroup, "photoIds">[],
): { photos: P[]; orphanIds: string[] } {
  if (!erased.size) return { photos, orphanIds };
  const used = new Set(groups.flatMap((g) => g.photoIds));
  return {
    photos: photos.filter((p) => !erased.has(p.id) || used.has(p.id)),
    orphanIds: orphanIds.filter((id) => !erased.has(id) || used.has(id)),
  };
}

/**
 * Which History cards get the "Уже на eBay, стереть всё" button: only one
 * marked Published on eBay, so an item not yet posted is never erased by
 * mistake (Olya, 16 Dec 2026: "Да, только на Published").
 */
export const canErase = (card: { published?: boolean }): boolean => card.published === true;

/**
 * Whether one loose photo — on the first page or in Needs review — may be
 * erased forever with its × (Olya, 16 Dec 2026: "Нужен такой крестик на
 * фотографиях, который сотрет эти фотографии навсегда"). Never a photo that an
 * item on the work screen or a History card still uses: a draft never loses a
 * photo this way.
 */
export function canErasePhoto(
  id: string,
  groups: Pick<ItemGroup, "photoIds" | "lostPhotoIds">[],
  inHistory: ReadonlySet<string>,
): boolean {
  if (!id || inHistory.has(id)) return false;
  return !groups.some((g) => g.photoIds.includes(id) || (g.lostPhotoIds ?? []).includes(id));
}
