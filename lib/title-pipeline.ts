// ONE way to the final title (the seller, 12 Dec 2026): the first writing,
// Update with notes and the search online all end here, so a rule made for
// one path holds on every path. Before this, a rewrite skipped the cleanup of
// the first writing and "Womens", "NWT" and "New With Tags" came back after
// Update with notes or the search online; and the two paths ran the rules in
// different orders (the lost "Silver" of "Sterling Silver", the added "Band").
//
// The code owns her title formula; the AI only chooses the words.
//
// Client-safe: no server imports.

import { titleWithoutAgeWords } from "./age-words";
import { fillWithAesthetic, jewelryTitleRules } from "./jewelry-title";
import { ringSizeInTitle } from "./ring-size";
import { otherSizeInTitle } from "./size-conversions";
import { statementApplies, statementOutOfTitle } from "./statement";
import { fitByFormula, titleFormula } from "./title-formula";
import { optimizeTitle } from "./titleOptimizer";
import type { ListingResult } from "./types";
import { vintageTitle } from "./vintage";

/**
 * The title as it publishes, from the words the AI (or the seller) wrote.
 * `sellerNotes` is what she typed — it alone allows "Vintage" or "Antique"
 * beside her photographed note and her ticks.
 */
export function finalTitle(raw: string, l: ListingResult, sellerNotes = ""): string {
  let t = String(raw ?? "").replace(/\s+/g, " ").trim();
  const at = () => ({ ...l, title: t });
  // Never-in-title words, a shoe's second size, "Tee", a European size.
  t = optimizeTitle(at());
  // "Vintage" and "Antique" only where she said so; no steel stamp as a brand.
  t = titleWithoutAgeWords(at(), sellerNotes);
  // Jewellery: one metal word, no "Clear" before CZ, "Band" only in "Band Ring".
  t = jewelryTitleRules(t, at());
  // Her formula: colour words, no markers or symbols, each word once, brand case.
  t = titleFormula(t, at());
  // Her photographed note says vintage: the title opens with it.
  if (l.vintage?.source === "note" && !/^vintage\b/i.test(t)) t = vintageTitle(t, l.vintage.era, at());
  // "Statement" is never in a jewellery title.
  if (statementApplies(l)) t = statementOutOfTitle(t, l.brand ?? "");
  // Both sizes for a ring or a size not made in America, then 80 by her order.
  t = fitByFormula(otherSizeInTitle(ringSizeInTitle(t, at()), at()), at(), 80);
  // Toward 80 with one aesthetic, for fashion only.
  return fillWithAesthetic(t, at());
}
