// The seller's jewellery title rules, as a guarantee after the model writes
// (the seller, 12 Dec 2026: a Pandora ring came back "Pandora Silver Clear CZ
// Sterling Silver Halo Ring EU 56 US 7.5 Pave Beaded Band" — "Silver" twice,
// a colour word for clear CZ, and "Band" not right before "Ring").
//
// Her title formula is the one she uses in Vendoo (12 Dec 2026): Brand,
// Colour ("Clear CZ" keeps its "Clear"), Material, Model, Item, Details, Size,
// Aesthetic — as close to 80 characters as it goes. The prompt says it all;
// this removes the extra colour word, moves "Band" next to "Ring" and adds the
// aesthetic the model chose at the end when it fits. Client-safe.

import type { ListingResult } from "./types";
import { isFashion } from "./title-formula";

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

/** Both, for a piece of jewellery only; "Band" only for a ring. */
export function jewelryTitleRules(title: string, l: ListingResult): string {
  if (!isJewelry(l)) return title;
  const brand = String(l.brand ?? "");
  let t = withoutExtraMetalColor(title, brand);
  if (isRing(l)) t = bandBeforeRing(t, brand);
  return t;
}

// Never an aesthetic in her titles (her Vendoo rule).
const NOT_AN_AESTHETIC = /^(?:professional|casual|classic|formal|party|barbie|gypsy)$/i;

/**
 * As close to 80 as it goes (the seller, 12 Dec 2026: "ты должна стремиться к
 * 80"): her formula ends every clothing and fashion-accessory title with an
 * aesthetic — jewellery, clothing, shoes, bags — and nothing else. A title
 * without one takes the first aesthetic the model chose that still fits in
 * 80; Supreme always takes Streetwear or Hypebeast. Last step, after both
 * sizes are in.
 */
export function fillWithAesthetic(title: string, l: ListingResult, limit = 80): string {
  if (!isFashion(l)) return title;
  const chosen = (l.aesthetics ?? []).map((a) => String(a ?? "").trim());
  const supreme = /^\s*supreme\b/i.test(String(l.brand ?? ""));
  const names = [...chosen, ...(supreme ? ["Streetwear", "Hypebeast"] : [])].filter(
    (a) => a && !NOT_AN_AESTHETIC.test(a) && (!/^coquette$/i.test(a) || !/\bmen\b|menswear/i.test(String(l.category_path ?? ""))),
  );
  const low = title.toLowerCase();
  const pool = [...chosen.filter(Boolean), ...names];
  if (pool.some((n) => n && new RegExp(`(?:^|\\s)${n.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:\\s|$)`).test(low)))
    return title;
  const fit = names.find((n) => title.length + 1 + n.length <= limit);
  return fit ? `${title} ${fit}` : title;
}
