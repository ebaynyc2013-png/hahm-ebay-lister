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
import { isFashion, sizeStart } from "./title-formula";
import { aestheticTail } from "./title-fit";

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

/**
 * "Band" only in "Band Ring" (the seller, 12 Dec 2026: a Pandora halo ring is
 * not a band — "Band Ring" is only for a thin, plain or stackable band). The
 * program cannot see which ring it is, so it never adds "Band": a "Band Ring"
 * the writer chose stays, and any other "Band" goes.
 */
export function bandBeforeRing(title: string, brand = ""): string {
  if (/\bBand\b/i.test(brand)) return title;
  if (!/\bRing\b/i.test(title) || !/\bBand\b/i.test(title)) return title;
  return title.replace(/\bBand\b(?!\s+Ring\b)/gi, " ").replace(/\s{2,}/g, " ").trim();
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
 * Jewellery details — the words after the item word and before the size or
 * the aesthetic ("Ring Double Halo Size 56") — go one by one from the end
 * until done(title) is true (the seller, 12 Dec 2026 15:30: in jewellery the
 * aesthetic matters more than details; nobody searches "Double Halo").
 * Clothing, shoes, bags, accessories: details matter more — not touched here.
 * Nothing found or nothing helps: the title comes back as it was.
 */
export function withoutJewelryDetails(title: string, l: ListingResult, done: (t: string) => boolean): string {
  if (!isJewelry(l)) return title;
  const item = (String(l.item_type ?? "").trim().split(/\s+/).pop() ?? "").toLowerCase();
  if (item.length < 3) return title;
  const words = title.split(" ");
  let itemAt = -1;
  words.forEach((w, i) => {
    if (w.toLowerCase().replace(/[^a-z]/g, "") === item) itemAt = i;
  });
  if (itemAt < 0) return title;
  // The end of the details: the size, else the aesthetic tail, else the end.
  const tails = aestheticTail(title, l).join("");
  const headLen = words.slice(0, itemAt + 1).join(" ").length;
  const sizeAt = sizeStart(title, headLen);
  const endChar = sizeAt > headLen ? sizeAt : title.length - tails.length;
  if (endChar <= headLen) return title;
  const head = words.slice(0, itemAt + 1).join(" ");
  const details = title.slice(head.length, endChar).trim().split(" ").filter(Boolean);
  const rest = title.slice(endChar).trim();
  while (details.length) {
    details.pop();
    const t = [head, ...details, rest].filter(Boolean).join(" ");
    if (done(t)) return t;
  }
  return title;
}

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
  if (fit) return `${title} ${fit}`;
  // Jewellery: the details make room for an aesthetic; if none fits even
  // then, the title stays as it was (the seller, 12 Dec 2026 15:30).
  const shorter = withoutJewelryDetails(title, l, (t) => names.some((n) => t.length + 1 + n.length <= limit));
  const room = names.find((n) => shorter.length + 1 + n.length <= limit);
  return shorter !== title && room ? `${shorter} ${room}` : title;
}

// Where the material ends in a jewellery title: the model place comes next.
const ANY_METAL = new RegExp(
  `${SILVER_METAL.source}|${GOLD_METAL.source}|\\b(?:Stainless\\s+Steel|Platinum|Titanium|Brass|Copper)\\b`,
  "gi",
);

/**
 * The piece's own name from the brand's page goes into the title, in the
 * model place of her formula — Brand, Colour, Material, MODEL, Item, Details
 * (the seller, 12 Dec 2026: the search found Pandora's "Elegant Sparkle", the
 * specifics took it, the title did not). Words that stood in the model place
 * ("Double Halo Pave") move after the item word as details, which go first
 * when the title is too long. Jewellery only; a name already there, too long
 * or not found leaves the title as it was.
 */
export function withPieceName(title: string, l: ListingResult, pieceName: string): string {
  if (!isJewelry(l)) return title;
  const brand = String(l.brand ?? "").trim();
  let name = String(pieceName ?? "");
  if (brand) name = name.replace(new RegExp(`\\b${brand.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "gi"), " ");
  name = name
    .replace(new RegExp(JEWELRY.source, "gi"), " ")
    .replace(/[^A-Za-z0-9' &]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!name || name.length > 30 || name.split(" ").length > 4 || !/[a-z]{3}/i.test(name)) return title;
  if (title.toLowerCase().includes(name.toLowerCase())) return title;
  const item = (String(l.item_type ?? "").trim().split(/\s+/).pop() ?? "").toLowerCase().replace(/s$/, "");
  if (item.length < 3) return title;
  const words = title.split(" ");
  const itemAt = words.findIndex((w) => w.toLowerCase().replace(/[^a-z]/g, "").replace(/s$/, "") === item);
  if (itemAt < 0) return title;
  const head = words.slice(0, itemAt).join(" ");
  let modelStart = head.length;
  ANY_METAL.lastIndex = 0;
  for (const m of head.matchAll(ANY_METAL)) modelStart = (m.index ?? 0) + m[0].length;
  const before = head.slice(0, modelStart).trim();
  const model = head.slice(modelStart).trim();
  const rest = words.slice(itemAt + 1).join(" ");
  return [before, name, words[itemAt], model, rest].filter(Boolean).join(" ").replace(/\s{2,}/g, " ").trim();
}
