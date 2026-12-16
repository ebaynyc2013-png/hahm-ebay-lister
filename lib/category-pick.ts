// The eBay category chosen while the online search runs (Olya, 16 Dec 2026:
// "шаги одновременно"). Before, the lister waited for the search, then chose
// the category. Now the category is chosen at the same time from the listing
// as first written, and Prepare uses that choice — but only when the search
// left eBay's list of candidate categories exactly as it was. If the search
// changed what eBay offers (a new item type in the title, say), the category
// is chosen again from the new list, as before, so the result is never worse
// than the old order; it only costs that one extra choice (about 1–2¢).

import { z } from "zod";
import type { ListingResult } from "./types";
import type { CategorySuggestion } from "./ebay/taxonomy";
import type { CategorySelection } from "./ebay/categorySelect";
import { imagesSchema, routerImagesSchema } from "./validation";

/** The small copies when the screen sent them and they are usable; otherwise the full photos. */
export function categoryPhotos(
  body: { categoryImages?: unknown },
  full: ReturnType<typeof imagesSchema.parse>,
) {
  if (!full.length) return full;
  const small = routerImagesSchema.safeParse(body.categoryImages ?? []);
  return small.success && small.data.length ? small.data : full;
}

const suggestionSchema = z.object({
  id: z.string().min(1).max(20),
  name: z.string().max(300),
  path: z.string().max(600),
});

/** A choice made earlier, as the screen sends it back to Prepare. */
export const categoryPickSchema = z.object({
  /** The category searches it was made from (title, type, hint). */
  queries: z.array(z.string().max(200)).max(5),
  selection: z
    .object({
      selected: suggestionSchema,
      suggestions: z.array(suggestionSchema).min(1).max(20),
      alternatives: z
        .array(suggestionSchema.extend({ warning: z.string().max(400) }))
        .max(5),
      confidence: z.enum(["high", "medium", "low"]),
      reason: z.string().max(600),
    })
    // The pick must be one of eBay's own candidates.
    .refine((s) => s.suggestions.some((c) => c.id === s.selected.id), {
      message: "The chosen category is not among eBay's candidates.",
    }),
});

export type CategoryPick = z.infer<typeof categoryPickSchema>;

/** Same eBay candidates, in any order. */
export function sameCandidates(
  a: readonly Pick<CategorySuggestion, "id">[],
  b: readonly Pick<CategorySuggestion, "id">[],
): boolean {
  const ids = new Set(a.map((c) => c.id));
  return ids.size === new Set(b.map((c) => c.id)).size && b.every((c) => ids.has(c.id));
}

function sameQueries(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((q, i) => q === b[i]);
}

/**
 * The earlier choice when it still holds for this listing, otherwise null
 * (then the category is chosen again). It holds when the category searches
 * are word for word the same, or when eBay returns the same candidates for
 * the new ones. `candidates` asks eBay (free, no AI).
 */
export async function reusablePick(
  pick: CategoryPick | undefined,
  listing: ListingResult,
  queriesOf: (l: ListingResult) => string[],
  candidates: (l: ListingResult) => Promise<CategorySuggestion[]>,
): Promise<CategorySelection | null> {
  if (!pick) return null;
  if (sameQueries(pick.queries, queriesOf(listing))) return pick.selection;
  try {
    const now = await candidates(listing);
    return sameCandidates(now, pick.selection.suggestions) ? pick.selection : null;
  } catch {
    return null;
  }
}
