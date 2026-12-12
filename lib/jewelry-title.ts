// The seller's jewellery title rules, as a guarantee after the model writes
// (the seller, 12 Dec 2026: a Pandora ring came back "Pandora Silver Clear CZ
// Sterling Silver Halo Ring EU 56 US 7.5 Pave Beaded Band" — "Silver" twice,
// a colour word for clear CZ, and "Band" not right before "Ring").
//
// The prompt (JEWELLERY TITLE WORD ORDER, 29 Nov 2026) already says all of
// this; this only removes the extra colour words and moves "Band" next to
// "Ring". It never adds a word of its own. Client-safe.

import type { ListingResult } from "./types";

const JEWELRY =
  /\b(?:rings?|necklaces?|pendants?|bracelets?|bangles?|earrings?|brooch(?:es)?|charms?|anklets?|chokers?|lockets?|jewel(?:le)?ry)\b/i;

/** A piece of jewellery, by what it is or where it is listed. */
export function isJewelry(l: Pick<ListingResult, "item_type" | "category_path">): boolean {
  if (/\b(?:key\s*rings?|ring\s+box|jewel(?:le)?ry\s+box)/i.test(String(l.item_type ?? ""))) return false;
  return JEWELRY.test(`${l.item_type ?? ""} ${l.category_path ?? ""}`);
}

/** A ring — not an earring, a key ring or a ring box. */
export function isRing(l: Pick<ListingResult, "item_type">): boolean {
  const t = String(l.item_type ?? "");
  return /(?<![a-z])rings?\b/i.test(t) && !/\b(?:key|ring\s+box|ring\s+holder|earring)/i.test(t);
}

const SILVER_METAL = /\b(?:Sterling\s+Silver|\d{3}\s+Silver|Silver\s+(?:Tone|Plated|Filled))\b/gi;
const GOLD_METAL =
  /\b(?:\d{1,2}\s?K(?:T)?\s+(?:Yellow\s+|White\s+|Rose\s+)?Gold|(?:Yellow|White|Rose)\s+Gold|Gold\s+(?:Tone|Plated|Filled|Vermeil))\b/gi;

/** Removes the lone colour word when the metal already names it ("Silver CZ … Sterling Silver"). */
export function withoutExtraMetalColor(title: string, brand = ""): string {
  const kept: string[] = [];
  const keep = (m: string) => {
    kept.push(m);
    return `\u0000${kept.length - 1}\u0000`;
  };
  let t = title;
  // The brand stays whole ("Silver Jeans Co.").
  if (brand.trim()) t = t.replace(new RegExp(brand.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"), keep);
  for (const [metal, word] of [
    [SILVER_METAL, /\bSilver\b/gi],
    [GOLD_METAL, /\bGold\b/gi],
  ] as const) {
    metal.lastIndex = 0;
    if (!metal.test(t)) continue;
    metal.lastIndex = 0;
    t = t.replace(metal, keep);
    t = t.replace(word, " ");
  }
  return t
    .replace(/\u0000(\d+)\u0000/g, (_, i) => kept[Number(i)])
    .replace(/\s{2,}/g, " ")
    .trim();
}

/** Clear cubic zirconia, clear crystal and white diamonds take no colour word. Clear Quartz is a stone's name. */
export function withoutClearStone(title: string): string {
  return title
    .replace(/\bClear\s+(?=(?:CZ|Cubic\s+Zirconia|Crystals?|Diamonds?|Rhinestones?)\b)/gi, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/** "Band" always stands right before "Ring": "… Halo Ring … Beaded Band" → "… Halo Band Ring … Beaded". */
export function bandBeforeRing(title: string, brand = ""): string {
  if (/\bBand\b/i.test(brand)) return title;
  if (!/\bRing\b/i.test(title) || !/\bBand\b/i.test(title)) return title;
  // Already in place: only a second, stray "Band" goes.
  if (/\bBand\s+Ring\b/i.test(title))
    return title.replace(/\bBand\b(?!\s+Ring\b)/gi, " ").replace(/\s{2,}/g, " ").trim();
  return title
    .replace(/\bBand\b/gi, " ")
    .replace(/\bRing\b/i, "Band Ring")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/** All three, for a piece of jewellery only; "Band" only for a ring. */
export function jewelryTitleRules(title: string, l: ListingResult): string {
  if (!isJewelry(l)) return title;
  const brand = String(l.brand ?? "");
  let t = withoutClearStone(withoutExtraMetalColor(title, brand));
  if (isRing(l)) t = bandBeforeRing(t, brand);
  return t;
}
