// The × on a draft's photo (Olya, 23 Dec 2026): one photo, or all of them at
// once, leave the listing. They are not erased — no draft uses them any more,
// so they show on the first page again.

import type { ItemGroup } from "./types";

/** What changes on the item: its photos, and the ones picked for Re-analyze, without `ids`. */
export function withoutPhotos(
  g: Pick<ItemGroup, "photoIds" | "analysisPhotoIds">,
  ids: readonly string[],
): Pick<ItemGroup, "photoIds" | "analysisPhotoIds"> {
  const off = new Set(ids);
  const keep = (list: string[]) => list.filter((id) => !off.has(id));
  return {
    photoIds: keep(g.photoIds),
    ...(g.analysisPhotoIds ? { analysisPhotoIds: keep(g.analysisPhotoIds) } : {}),
  };
}
