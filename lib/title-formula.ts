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
import { aestheticTail, fitTitle } from "./title-fit";
import { isJewelry, withoutJewelryDetails } from "./jewelry-title";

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
const MARKERS = [/\bBrand\s+New\b/gi, /\bAuthentic\b/gi, /\bGenuine\b/gi, /\bOriginal\b/gi, /\bSealed\b/gi];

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

/**
 * The brand in normal case, never all capitals (her Vendoo formula, 12 Dec
 * 2026): "DKNY" is "Dkny", "UGG" is "Ugg". Only the brand's own words; a
 * brand with dots (A.P.C.) stays as written. Model numbers and sizes are not
 * the brand and keep their capitals.
 */
export function brandCase(title: string, brand = ""): string {
  let t = title;
  for (const w of brand.split(/\s+/)) {
    if (!/^[A-Z]{2,}$/.test(w)) continue;
    const plain = w[0] + w.slice(1).toLowerCase();
    t = t.replace(new RegExp(`\\b${w}\\b`, "g"), plain);
  }
  return t;
}

const LETTER_PAIR =
  /\b((?:[2-6]?X{0,3}[SL]|XS|XXS|M|[2-6]XL|XL|XXL|XXXL))\s+(?:XX-Small|X-Small|Small|Medium|Large|X-Large|XX-Large|XXX-Large)\b/;
const SIZE_BLOCK =
  /\b(?:Size\s+\S+(?:\s+(?:US|EU|UK|IT)\s+\S+)?|(?:US|EU|UK|IT)\s+\d\S*(?:\s+(?:US|EU|UK|IT)\s+\S+)?|(?:[2-6]?X{0,3}[SL]|XS|XXS|M|[2-6]XL|XL|XXL|XXXL)(?:\s+(?:XX-Small|X-Small|Small|Medium|Large|X-Large|XX-Large|XXX-Large))?(?=\s|$)|\d+(?:\.\d+)?in|\d+(?:\.\d+)?(?:x\d+(?:\.\d+)?)+|One Size|OS)/g;

/** Where the first size after a given place starts in a title, or -1. */
export function sizeStart(title: string, after = 0): number {
  for (const m of title.matchAll(SIZE_BLOCK)) if (m.index !== undefined && m.index >= after) return m.index;
  return -1;
}

/**
 * Over 80, in her order (Vendoo formula, 12 Dec 2026): the aesthetic goes
 * first, then the word "Size", then the full size word ("L Large" → "L"),
 * then the details just before the size — never the size, the item word or
 * the brand. Only then whole words from the end.
 */
export function fitByFormula(title: string, l: Partial<ListingResult>, limit = 80): string {
  let t = String(title ?? "").replace(/\s+/g, " ").trim();
  if (t.length <= limit) return t;
  // Jewellery (the seller, 12 Dec 2026 15:30): nobody searches "Double
  // Halo" — the details after the item word go before the aesthetic.
  if (isJewelry(l as ListingResult)) t = withoutJewelryDetails(t, l as ListingResult, (x) => x.length <= limit);
  if (t.length <= limit) return t;
  for (const tail of aestheticTail(t, l)) {
    t = t.slice(0, t.length - tail.length).trim();
    if (t.length <= limit) return t;
  }
  const lastSize = () => {
    const all = [...t.matchAll(SIZE_BLOCK)];
    return all.length ? all[all.length - 1] : null;
  };
  // In her order only the aesthetic follows the size (and "Damaged" or
  // "For Parts", which stay): words after the size go first, from the end.
  let m = lastSize();
  if (m && m.index !== undefined) {
    const head = t.slice(0, m.index + m[0].length);
    const tail = t.slice(head.length).trim().split(" ").filter(Boolean);
    const kept = /\b(?:Damaged|For\s+Parts)\s*$/i.exec(tail.join(" "))?.[0] ?? "";
    const words = kept ? tail.join(" ").slice(0, -kept.length).trim().split(" ").filter(Boolean) : tail;
    while (words.length && [head, ...words, kept].filter(Boolean).join(" ").length > limit) words.pop();
    t = [head, ...words, kept].filter(Boolean).join(" ");
    if (t.length <= limit) return t;
  }
  t = t.replace(/\bSize\s+(?=\S)/, "");
  if (t.length <= limit) return t;
  t = t.replace(LETTER_PAIR, "$1");
  if (t.length <= limit) return t;
  // The details: whole words just before the size, never the item word,
  // its second variant, the brand or the first three words.
  m = lastSize();
  if (m && m.index !== undefined && m.index > 0) {
    const keep = new Set(
      `${l.item_type ?? ""} ${l.brand ?? ""} tee shoes`.toLowerCase().split(/\s+/).filter(Boolean),
    );
    const before = t.slice(0, m.index).trim().split(" ");
    const after = t.slice(m.index).trim();
    let i = before.length - 1;
    while ([...before, after].join(" ").length > limit && i >= 3) {
      if (!keep.has(before[i].toLowerCase().replace(/[^a-z0-9-]/g, ""))) before.splice(i, 1);
      i--;
    }
    t = [...before, after].join(" ");
  }
  return fitTitle(t, limit);
}

/** All of it, in order. Lengthening words go in only when the title still fits. */
export function titleFormula(title: string, l: ListingResult, limit = 80): string {
  const brand = String(l.brand ?? "");
  const base = noRepeatedWords(brandCase(symbolsAndMarkers(title, brand), brand), brand);
  const colored = noRepeatedWords(colorWords(base, brand, isFashion(l)), brand);
  const t = colored.length <= limit ? colored : base;
  return noAestheticOffFashion(t, l);
}
