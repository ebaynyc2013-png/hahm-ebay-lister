// One spare copy of a draft (Olya, 15 Dec 2026): "my listings must not get
// lost if a fix goes wrong". Re-analyze still replaces the draft, but the
// version it replaced is kept as ONE spare copy, with a button to bring it
// back. Bringing it back keeps the newer text as the spare in its place, so
// pressing the button never loses either version. The next Re-analyze
// replaces the spare: there is never more than one.

import type { ItemGroup } from "./types";

/** What a new writing replaces on a draft — and what bringing a version back restores. */
export const VERSION_FIELDS = [
  "listing",
  "analysisSpecifics",
  "analysisEvidence",
  "evidencePhotoIds",
  "usage",
  "timing",
  "preparation",
  "categorySearch",
  "preparationError",
  "comps",
  "compsStatus",
  "compsFor",
  "lookup",
  "learnBase",
] as const;

export type VersionField = (typeof VERSION_FIELDS)[number];

export interface PreviousVersion {
  /** When this version was put aside as the spare copy. */
  savedAt: number;
  fields: Partial<Pick<ItemGroup, VersionField>>;
}

/** The draft's present version as a spare copy; none when nothing is written yet. */
export function snapshotVersion(g: ItemGroup, now = Date.now()): PreviousVersion | undefined {
  if (!g.listing) return undefined;
  const fields: Partial<Pick<ItemGroup, VersionField>> = {};
  for (const k of VERSION_FIELDS) {
    if (g[k] !== undefined) (fields as Record<string, unknown>)[k] = g[k];
  }
  return { savedAt: now, fields };
}

/**
 * Bring the spare copy back. The version on screen becomes the spare, so
 * nothing is lost. A draft already on eBay is never changed here: what is on
 * eBay would no longer match the card.
 */
export function swapToPrevious(g: ItemGroup, now = Date.now()): ItemGroup {
  const prev = g.previousVersion;
  if (!prev?.fields.listing) return g;
  if (g.postStatus === "posted" || g.postStatus === "posting") return g;
  const next: ItemGroup = { ...g };
  for (const k of VERSION_FIELDS) delete (next as unknown as Record<string, unknown>)[k];
  Object.assign(next, prev.fields);
  next.previousVersion = snapshotVersion(g, now);
  next.status = "done";
  next.error = undefined;
  return next;
}

/** A spare copy can be brought back on this draft now. */
export function canRestorePrevious(g: ItemGroup): boolean {
  return (
    !!g.previousVersion?.fields.listing &&
    g.status === "done" &&
    g.postStatus !== "posted" &&
    g.postStatus !== "posting"
  );
}
