// Photos the screen names but has no picture for (Olya, 16 Dec 2026).
//
// "Needs review (44)" showed 44 photos with no pictures, and a draft came back
// with 0 photos, though the cloud held every one of them. The cloud's copy of
// the work screen named the photos but no longer pointed at them, and a
// browser only fetched the photos a record pointed at — once. These plain
// functions let the lister look for any named photo by its id, every time, and
// never send the cloud a work screen that forgets one. Nothing here deletes.

import type { PhotoRef } from "./cloud-records";
import type { ItemGroup } from "./types";

/** Every photo id the work screen names: Needs review and every item's photos (lost ones too). */
export function namedPhotoIds(groups: ItemGroup[], orphanIds: string[]): string[] {
  const ids = new Set<string>();
  for (const id of orphanIds) if (id) ids.add(id);
  for (const g of groups) {
    for (const id of g.photoIds ?? []) if (id) ids.add(id);
    for (const id of g.lostPhotoIds ?? []) if (id) ids.add(id);
  }
  return [...ids];
}

/** The named photos this screen has no picture for, not yet looked for. */
export function photosToFetch(
  haveIds: Iterable<string>,
  groups: ItemGroup[],
  orphanIds: string[],
  alreadyTried: Set<string>,
): string[] {
  const have = new Set(haveIds);
  return namedPhotoIds(groups, orphanIds).filter((id) => !have.has(id) && !alreadyTried.has(id));
}

/**
 * Lost photos that turned up go back onto their item, in their place, while
 * the item has room (its photo limit).
 */
export function putBackFound(groups: ItemGroup[], found: Set<string>, limit: number): ItemGroup[] {
  let changed = false;
  const out = groups.map((g) => {
    const lost = g.lostPhotoIds ?? [];
    if (!lost.some((id) => found.has(id))) return g;
    const back = lost
      .filter((id) => found.has(id) && !g.photoIds.includes(id))
      .slice(0, Math.max(0, limit - g.photoIds.length));
    if (!back.length) return g;
    changed = true;
    const stillLost = lost.filter((id) => !back.includes(id));
    return {
      ...g,
      photoIds: [...g.photoIds, ...back],
      lostPhotoIds: stillLost.length ? stillLost : undefined,
    };
  });
  return changed ? out : groups;
}

/**
 * The work screen as it goes to the cloud: every photo it names keeps a
 * pointer, even one this browser has no copy of, so another browser can still
 * fetch it. A pointer to a photo the cloud lacks is harmless: it is skipped
 * on the way back. `json` is the packed work screen; anything else passes as is.
 */
export function withNamedPhotoRefs(json: string): string {
  let v: unknown;
  try {
    v = JSON.parse(json);
  } catch {
    return json;
  }
  const w = v as { photos?: unknown; groups?: unknown; orphanIds?: unknown };
  if (!w || typeof w !== "object" || !Array.isArray(w.photos) || !Array.isArray(w.groups)) return json;
  const present = new Set(
    w.photos.map((p) => (p && typeof p === "object" ? String((p as { id?: unknown }).id ?? "") : "")),
  );
  const orphans = Array.isArray(w.orphanIds) ? w.orphanIds.filter((x): x is string => typeof x === "string") : [];
  const missing = namedPhotoIds(w.groups as ItemGroup[], orphans).filter((id) => !present.has(id));
  if (!missing.length) return json;
  const refs: PhotoRef[] = missing.map((id) => ({ __photo: 1, id, mediaType: "image/jpeg" }));
  return JSON.stringify({ ...(v as object), photos: [...w.photos, ...refs] });
}

/** Every photo id a History card names (its photos and lost ones). */
export function cardPhotoIds(cardJson: string | null | undefined): string[] {
  if (!cardJson) return [];
  try {
    const card = JSON.parse(cardJson) as { group?: ItemGroup };
    return card?.group ? namedPhotoIds([card.group], []) : [];
  } catch {
    return [];
  }
}

