import type { ListingResult } from "@/lib/types";
import { NOT_IN_TITLE } from "@/lib/aesthetics";
import { shoeSizesInTitle } from "@/lib/title-shoe-size";
import { teeInTitle } from "@/lib/title-tee";
import { foreignSizeInTitle } from "@/lib/foreign-size";
import { fitByFormula } from "@/lib/title-formula";

export const EBAY_TITLE_LIMIT = 80;

const Q = "['’]"; // straight or curly apostrophe

/**
 * The seller's never-in-the-title list, applied after the model writes.
 *
 * The prompt already tells the model all of this; this is the guarantee. It
 * only ever REMOVES these exact words — it never reorders or rewrites, because
 * every other word in a title is the seller's to keep. (The only additions the
 * optimizer makes are a shoe's second size and a European clothing size's
 * letter and word, both from eBay's charts, and "Tee" beside "T-Shirt".)
 *
 *   - gender words: she never spends title space on them
 *   - condition wording, except "Damaged" and "For Parts", which she wants
 *     at the end; "New With Tags" and "NWT" never (her Vendoo formula,
 *     12 Dec 2026): new goes in the Condition field
 *   - Barbie (a trademark) and Gypsy (a slur): listings carrying either are
 *     taken down. Both remain fine as item specifics.
 */
const NEVER_IN_TITLE: RegExp[] = [
  new RegExp(`\\bwomen${Q}?s\\b`, "gi"),
  new RegExp(`\\bwoman${Q}?s?\\b`, "gi"),
  new RegExp(`\\bladies${Q}?(?=\\s|$)`, "gi"),
  // Men's too: the seller writes no gender in a title, women's or men's.
  new RegExp(`\\bmen${Q}?s\\b`, "gi"),
  /\b(?:excellent|great|good|very good|gently used|like new|mint)\s+condition\b/gi,
  /\b(?:euc|guc|vguc)\b/gi,
  /\bpre[\s-]?owned\b/gi,
  /\bnew\s+with(?:out)?\s+tags\b/gi,
  /\bnew\s+in\s+box\b/gi,
  /\b(?:NWT|NWOT|NWB|NIB)\b/g,
  /\bbrand\s+new\b/gi,
  ...NOT_IN_TITLE.map((w) => new RegExp(`\\b${w}\\b`, "gi")),
];

/**
 * Remove the never-in-title words, except where one is part of the brand
 * itself — "Woman Within" is a label, and breaking a brand apart is the one
 * thing a title must never do.
 */
export function stripNeverInTitle(title: string, brand = ""): string {
  let out = title;
  for (const pattern of NEVER_IN_TITLE) {
    pattern.lastIndex = 0;
    if (brand && pattern.test(brand)) continue;
    pattern.lastIndex = 0;
    out = out.replace(pattern, " ");
  }
  return out.replace(/\s{2,}/g, " ").trim();
}

/**
 * "XS X-Small", "XL X-Large" — the seller's spelling, as on tags (1 Nov 2026),
 * wherever the model still wrote "Extra Small" or "Extra Large" after the letter.
 */
export function xWords(title: string): string {
  return title
    .replace(/\bXS\s+Extra\s+Small\b/gi, "XS X-Small")
    .replace(/\bXL\s+Extra\s+Large\b/gi, "XL X-Large");
}

export function optimizeTitle(listing: ListingResult): string {
  // Too long: whole words go from the end, never half a word (13 Nov 2026).
  // Over 80, her order (12 Dec 2026): the aesthetic, the word "Size", the
  // full size word, the details — then whole words from the end.
  const normalized = fitByFormula(String(listing.title || ""), listing, EBAY_TITLE_LIMIT);
  const stripped = xWords(stripNeverInTitle(normalized, listing.brand) || normalized);
  // The one thing this adds: a shoe's second size, read off eBay's chart.
  const title = foreignSizeInTitle(
    teeInTitle(shoeSizesInTitle(stripped, listing, EBAY_TITLE_LIMIT), EBAY_TITLE_LIMIT),
    listing,
    EBAY_TITLE_LIMIT,
  );

  if (title.length > EBAY_TITLE_LIMIT) {
    throw new Error(
      `Generated title exceeds eBay's ${EBAY_TITLE_LIMIT}-character limit.`,
    );
  }

  return title;
}
