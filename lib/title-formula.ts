// The seller's title formula for every category, as a guarantee after the
// model writes (the seller, 12 Dec 2026: "сделай формулу для всего, что я
// когда-либо буду выставлять"). It is the formula she uses in Vendoo:
// Vintage, Brand, Lot/Set, Color, Material, Model, Item, Details, Size,
// Aesthetic — never over 80, as close to 80 as it goes.
//
// The prompt says it all; this only fixes the words she never wants, the
// colours she always writes one way, a word written twice, and the aesthetic
// on things that are not fashion. It never reorders a title. Client-safe.

import type { ListingResult } from "./types";
import { aestheticTail } from "./title-fit";
import { isJewelry } from "./jewelry-title";

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const FASHION_PATH = /^\s*(?:clothing,?\s+shoes|jewel(?:le)?ry\s*&\s*watches)/i;
const NOT_FASHION_PATH =
  /^\s*(?:home|consumer\s+electronics|computers|cameras|cell\s+phones|video\s+games|toys|collectibles|books|music|movies|health\s*&\s*beauty|sporting|business|business\s*&\s*industrial|baby|pet|crafts|art|antiques|pottery|dolls|coins|stamps|tickets|travel|musical|everything\s+else|ebay\s+motors|specialty|gift\s+cards|real\s+estate|entertainment)/i;
const FASHION_ITEM =
  /\b(?:dress|skirt|shirt|blouse|top|tee|t-shirt|tank|cami|sweater|cardigan|hoodie|sweatshirt|jacket|coat|blazer|vest|pants|trousers|jeans|shorts|leggings|jumpsuit|romper|suit|bra|bralette|lingerie|swimsuit|bikini|robe|pajamas?|shoes?|boots?|heels|pumps|sandals|sneakers|loafers|flats|mules|slippers|clogs|bag|handbag|purse|tote|clutch|backpack|crossbody|satchel|wallet|card\s+holder|belt|hat|cap|beanie|scarf|shawl|gloves?|sunglasses|eyeglass(?:es)?|tie|necktie|bow\s+tie|watch)\b/i;

/**
 * Clothing and fashion accessories — what takes an aesthetic in her titles.
 * The eBay category decides first; without one, what the item is.
 */
export function isFashion(l: Pick<ListingResult, "item_type" | "category_path" | "brand">): boolean {
  if (/^\s*supreme\b/i.test(String(l.brand ?? ""))) return true;
  const path = String(l.category_path ?? "");
  if (FASHION_PATH.test(path)) return true;
  if (NOT_FASHION_PATH.test(path)) return false;
  if (isJewelry(l)) return true;
  return FASHION_ITEM.test(String(l.item_type ?? ""));
}

/** Not fashion for sure: a home, electronics or other non-fashion category. */
export function isNotFashion(l: Pick<ListingResult, "item_type" | "category_path" | "brand">): boolean {
  return NOT_FASHION_PATH.test(String(l.category_path ?? "")) && !isFashion(l);
}

// Seller markers she drops (her Vendoo rule): never words of the brand.
const MARKERS = [/\bBrand\s+New\b(?!\s+With)/gi, /\bAuthentic\b/gi, /\bGenuine\b/gi, /\bOriginal\b/gi, /\bSealed\b/gi];

// Small words that may stand twice ("Lot of 3 … Set of 2").
const MAY_REPEAT = new Set(["and", "of", "with", "for", "the", "in", "on", "a", "to", "x", "us", "eu", "uk", "it"]);

function protect(title: string, brand: string): { t: string; back: (s: string) => string } {
  const kept: string[] = [];
  let t = title;
  const b = brand.trim();
  if (b) {
    // The brand as written, and with "and" for "&".
    for (const form of [b, b.replace(/\s*&\s*/g, " and ")]) {
      t = t.replace(new RegExp(esc(form), "i"), (m) => {
        kept.push(m);
        return `\u0000${kept.length - 1}\u0000`;
      });
    }
  }
  return { t, back: (s) => s.replace(/\u0000(\d+)\u0000/g, (_, i) => kept[Number(i)]) };
}

/** Her colour words: Gray not Grey, Navy Blue, Cream Beige, never Ivory. */
export function colorWords(title: string, brand = "", fashion = true): string {
  const { t, back } = protect(title, brand);
  let out = t
    .replace(/(?<!\bEarl\s)\bGrey\b/g, "Gray")
    .replace(/(?<!\bearl\s)\bgrey\b/g, "gray")
    .replace(/(?<!\bOld\s)\bNavy\b(?!\s+Blue\b)/g, "Navy Blue")
    .replace(/\bIndigo\b(?!\s+Blue\b)/g, "Indigo Blue");
  // Ivory goes (eBay's animal-products filter); Cream travels with Beige —
  // on clothing and fashion accessories, where Cream is a colour, not a
  // face cream or an ice cream.
  if (!fashion) return back(out.replace(/\s{2,}/g, " ").trim());
  out = /\b(?:Cream|Beige)\b/i.test(out)
    ? out.replace(/\bIvory\b/gi, " ")
    : out.replace(/\bIvory\b/gi, "Cream Beige");
  out = out.replace(/\bCream\b(?!\s+Beige\b)/g, (m, at: number, s: string) =>
    /\bBeige\b/i.test(s) ? m : "Cream Beige",
  );
  return back(out.replace(/\s{2,}/g, " ").trim());
}

/** "&" is "and", "100% Silk" is "Pure Silk", "V-Neck" is "V Neck", no markers. */
export function symbolsAndMarkers(title: string, brand = ""): string {
  const { t, back } = protect(title, brand);
  let out = t
    .replace(/\s*&\s*/g, " and ")
    .replace(/\b100\s*%\s*(?=[A-Za-z])/g, "Pure ")
    .replace(/\bV-Neck\b/gi, "V Neck")
    .replace(/\bHand-Forged\b/gi, "Hand Forged");
  for (const m of MARKERS) out = out.replace(m, " ");
  // The brand itself: "and" for "&" (Paul and Shark), no apostrophes.
  const restored = back(out.replace(/\s{2,}/g, " ").trim());
  const b = brand.trim();
  if (!b || !/[&'’]/.test(b)) return restored;
  const plain = b.replace(/\s*&\s*/g, " and ").replace(/['’]/g, "");
  return restored.replace(new RegExp(esc(b), "i"), plain);
}

/** Each word once (her Vendoo rule): the first stays, a later repeat goes. */
export function noRepeatedWords(title: string, brand = ""): string {
  const brandWords = new Set(
    brand
      .toLowerCase()
      .split(/\s+/)
      .map((w) => w.replace(/[^a-z0-9-]/g, ""))
      .filter(Boolean),
  );
  const seen = new Set<string>();
  const words = title.split(/\s+/).filter(Boolean);
  const out: string[] = [];
  for (const w of words) {
    const key = w.toLowerCase().replace(/[^a-z-]/g, "");
    const alpha = /^[a-z][a-z-]*$/.test(key) && key.length >= 3;
    if (alpha && !MAY_REPEAT.has(key) && !brandWords.has(key) && seen.has(key)) continue;
    if (alpha) seen.add(key);
    out.push(w);
  }
  return out.join(" ");
}

/** No aesthetic on a router or a bath hook (her Vendoo rule). */
export function noAestheticOffFashion(title: string, l: ListingResult): string {
  if (!isNotFashion(l)) return title;
  let t = title;
  for (const tail of aestheticTail(title, l)) t = t.slice(0, t.length - tail.length).trim();
  return t;
}

/** All of it, in order. Lengthening words go in only when the title still fits. */
export function titleFormula(title: string, l: ListingResult, limit = 80): string {
  const brand = String(l.brand ?? "");
  const base = noRepeatedWords(symbolsAndMarkers(title, brand), brand);
  const colored = noRepeatedWords(colorWords(base, brand, isFashion(l)), brand);
  const t = colored.length <= limit ? colored : base;
  return noAestheticOffFashion(t, l);
}
