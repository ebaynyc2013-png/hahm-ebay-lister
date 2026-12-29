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

/** What says whether an item still has to keep its photos. */
type ItemState = Pick<
  ItemGroup,
  "id" | "photoIds" | "lostPhotoIds" | "listing" | "previousVersion" | "status" | "queue" | "postStatus"
>;

/**
 * An item that keeps every photo: it has a text (now, or an older one kept
 * aside or on its History card), is being written or waits in the cheap queue,
 * or has been posted. `busy`: items this page is working on right now.
 */
export function keepsPhotos(
  g: Omit<ItemState, "photoIds" | "lostPhotoIds">,
  cardIds: ReadonlySet<string> = new Set(),
  busy: ReadonlySet<string> = new Set(),
): boolean {
  return Boolean(
    g.listing ||
      g.previousVersion ||
      g.queue ||
      g.status === "writing" ||
      g.status === "queued" ||
      (g.postStatus && g.postStatus !== "idle") ||
      cardIds.has(g.id) ||
      busy.has(g.id),
  );
}

/**
 * Whether the × may erase a photo forever — on the first page or in Needs
 * review (Olya, 16 Dec 2026: "Нужен такой крестик на фотографиях, который
 * сотрет эти фотографии навсегда"). A photo only sorted into an item, with
 * nothing written yet, may go too (Olya, 24 Dec 2026: "Нажимаю, и фотография
 * не стирается"). Never one a draft or a History card uses.
 */
export function canErasePhoto(
  id: string,
  groups: ItemState[],
  inHistory: ReadonlySet<string>,
  cardIds?: ReadonlySet<string>,
  busy?: ReadonlySet<string>,
): boolean {
  if (!id || inHistory.has(id)) return false;
  return !groups.some(
    (g) =>
      (g.lostPhotoIds ?? []).includes(id) || (g.photoIds.includes(id) && keepsPhotos(g, cardIds, busy)),
  );
}

/** A photo no item holds: the only kind "all" in the × window erases, so a sorted batch never goes at once. */
export const isLoosePhoto = (id: string, groups: Pick<ItemGroup, "photoIds">[]): boolean =>
  !groups.some((g) => g.photoIds.includes(id));

/**
 * Items without the erased photos. An item left with none goes too, as it
 * would when the lister opens again. One with a text, or in `keep`, loses
 * nothing. The same list back when nothing changes.
 */
export function itemsWithoutErased<
  T extends Pick<ItemGroup, "id" | "photoIds" | "listing" | "analysisPhotoIds">,
>(groups: T[], erased: ReadonlySet<string>, keep: ReadonlySet<string> = new Set()): T[] {
  let changed = false;
  const out: T[] = [];
  for (const g of groups) {
    if (g.listing || keep.has(g.id) || !g.photoIds.some((id) => erased.has(id))) {
      out.push(g);
      continue;
    }
    changed = true;
    const left = (ids: string[]) => ids.filter((id) => !erased.has(id));
    const photoIds = left(g.photoIds);
    if (!photoIds.length) continue;
    out.push({
      ...g,
      photoIds,
      ...(g.analysisPhotoIds ? { analysisPhotoIds: left(g.analysisPhotoIds) } : {}),
    });
  }
  return changed ? out : groups;
}

/**
 * "Удалить черновик" (Olya, 16 Dec 2026): the photos to erase with a deleted
 * draft — its own on the work screen and on its History card — minus any
 * another draft or History card still uses.
 */
export function draftPhotosToErase(
  draft: Pick<ItemGroup, "id" | "photoIds" | "lostPhotoIds">,
  historyCards: { id: string; group: Pick<ItemGroup, "photoIds" | "lostPhotoIds"> }[],
  workGroups: Pick<ItemGroup, "id" | "photoIds" | "lostPhotoIds">[],
): string[] {
  const ownCards = historyCards.filter((c) => c.id === draft.id);
  const own = {
    group: {
      photoIds: [...draft.photoIds, ...ownCards.flatMap((c) => c.group.photoIds)],
      lostPhotoIds: [...(draft.lostPhotoIds ?? []), ...ownCards.flatMap((c) => c.group.lostPhotoIds ?? [])],
    },
  };
  return photosToErase(
    own,
    historyCards.filter((c) => c.id !== draft.id),
    workGroups.filter((g) => g.id !== draft.id),
  );
}

/** The groups that were not deleted with "Удалить черновик". */
export function withoutDeletedGroups<T extends { id: string }>(
  groups: readonly T[],
  deleted: readonly string[] | ReadonlySet<string> | undefined,
): T[] {
  const gone = deleted instanceof Set ? deleted : new Set(deleted ?? []);
  return gone.size ? groups.filter((g) => !gone.has(g.id)) : [...groups];
}

/**
 * "Delete" beside a saved card, in the Drafts list or in History (Olya,
 * 29 Dec 2026: "кольцо Пандора я удалила. Но оно все еще в моих драфтах. Мне
 * нужно, чтобы когда я удаляю, оно уходило"). The card left this browser, but
 * nothing remembered that she had deleted it: a browser that still had the
 * item on its work screen wrote the card again a few seconds later, and the
 * draft was back in every browser.
 *
 * The work screen after such a Delete. The id is remembered as deleted, the
 * way "Удалить черновик" remembers it, so no browser and no copy in the cloud
 * brings it back. An item on the screen with that id and a text leaves with
 * it. One with no text yet (its photos are only sorted) stays as a new item,
 * so her sorted photos are not scattered. The same `groups` back when the
 * screen has no such item.
 */
export function workAfterCardDeleted<T extends { id: string; listing?: unknown }>(
  work: { groups: T[]; deletedGroupIds?: readonly string[] },
  id: string,
  newId: () => string,
): { groups: T[]; deletedGroupIds: string[] } {
  const groups = work.groups.some((g) => g.id === id)
    ? work.groups.flatMap((g) => (g.id !== id ? [g] : g.listing ? [] : [{ ...g, id: newId() }]))
    : work.groups;
  return { groups, deletedGroupIds: mergeErased(work.deletedGroupIds, [id]) };
}

/** Where the drafts screen opens: the asked-for draft, else the first not posted. */
export function draftOpenIndex(
  groups: readonly Pick<ItemGroup, "id" | "postStatus">[],
  focusId?: string,
): number {
  const asked = focusId ? groups.findIndex((g) => g.id === focusId) : -1;
  if (asked >= 0) return asked;
  const i = groups.findIndex((g) => g.postStatus !== "posted");
  return i < 0 ? 0 : i;
}
