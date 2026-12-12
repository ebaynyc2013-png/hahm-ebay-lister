// Every size rule for the title and the description in one place, for a
// listing rewritten after its first writing — by the search online ("Found
// online · Updated: Title · Description") or by Update with notes. The first
// writing applies the same rules in lib/analyze-core.ts.
//
// 21 Nov 2026: a Pandora ring found online came back "…Ring Size 56 Beaded
// Band" — the rewrite had no size rules, so the American size the seller wants
// beside the European one was never added (she: "it should say both").
//
// Client-safe: no server imports.

import { foreignSizeInDescription } from "./foreign-size";
import { ringSizeInDescription } from "./ring-size";
import { otherSizeInDescription } from "./size-conversions";
import { shoeSizeInDescription } from "./title-shoe-size";
import { finalTitle } from "./title-pipeline";
import type { ListingResult } from "./types";

/** The title with both sizes, as the first writing gives them — the one shared way (12 Dec 2026). */
export function titleWithSizes(title: string, l: ListingResult, sellerNotes = l.seller_notes ?? ""): string {
  return finalTitle(title, { ...l, title }, sellerNotes);
}

/** The description's Size line with both sizes; `l.title` is the final title. */
export function descriptionWithSizes(description: string, l: ListingResult): string {
  let d = foreignSizeInDescription(description, l);
  d = ringSizeInDescription(d, l);
  d = otherSizeInDescription(d, l);
  return shoeSizeInDescription(d, l);
}
