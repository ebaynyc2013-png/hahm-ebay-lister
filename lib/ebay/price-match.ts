// Which eBay listings are the SAME item, or close enough to compare prices
// with (Olya, 24 Dec 2026: "чтобы он находил больше цен"). The old check asked
// for every word of the material, the style and all search phrases in one
// title, and found nothing for any of her 26 cards.
//
// Two ways to count:
//   "same":    the item has its own name or number (Radiant Elegance, Bonbi,
//              190986CZ) and the listing's title carries it. A different model
//              of the brand is never counted (Olya, 12 Dec 2026: another
//              Pandora ring's price was shown as hers).
//   "similar": no such name; the brand, the kind of item and most of its
//              telling words agree.
//
// Beside these, shown under Price but never counted into the figures:
//   "loose":   the same brand and kind of item, whatever its model, color or
//              size (Olya, 24 Dec 2026: "Я не могу посмотреть на похожие вещи
//              вообще"). Another brand or another kind is never shown.
//
// Plain functions: no storage, no network.

import { AESTHETICS } from "@/lib/aesthetics";
import type { ListingResult } from "@/lib/types";

const words = (v: unknown): string[] =>
  String(v ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[’']s\b/g, "")
    .replace(/['’]/g, "")
    // "Key Holder", "key-case" and "keychains" are one word each, so that a
    // key case is not a case and a key ring is not a ring (24 Dec 2026).
    .replace(/\bkey[\s-]*(ring|chain|holder|case|fob|pouch|wallet)s?\b/g, "key$1")
    .split(/[^a-z0-9]+/)
    .filter(Boolean);

// One spelling for words sellers write in different ways.
const SAME_WORD: Record<string, string> = {
  "925": "silver", sterling: "silver", ss: "silver", s925: "silver",
  crystal: "rhinestone", crystals: "rhinestone", rhinestones: "rhinestone", cz: "rhinestone", zirconia: "rhinestone",
  diamonds: "diamond", hearts: "heart", spikes: "spike", studs: "studded",
  sunglass: "eyeglass", sunglasses: "eyeglass", eyeglasses: "eyeglass", sunglasse: "eyeglass", glasses: "eyeglass",
  colorblocked: "colorblock", zipper: "zip", gray: "grey", golden: "gold", embroidered: "embroidery", dangling: "dangle",
  bulgari: "bvlgari", hooks: "hook",
  woolen: "wool", "585": "14k", "750": "18k", toes: "toe",
};
const same = (w: string) => SAME_WORD[w] ?? w;

// Kinds of item: any word of a row stands for the others.
const KINDS: string[][] = [
  ["pump", "pumps", "heel", "heels", "stiletto", "stilettos"],
  ["sandal", "sandals"],
  ["boot", "boots", "booties"],
  ["sneaker", "sneakers", "trainers"],
  ["flat", "flats", "loafer", "loafers"],
  ["dress", "gown"],
  ["skirt", "skirts"],
  ["shirt", "tee", "tshirt", "top", "blouse", "tank"],
  ["sweater", "cardigan", "pullover", "jumper"],
  ["jacket", "coat", "blazer"],
  ["pants", "trousers", "jeans"],
  ["ring", "rings", "band"],
  ["earring", "earrings"],
  ["necklace", "necklaces", "pendant", "choker"],
  ["bracelet", "bracelets", "bangle", "cuff"],
  ["brooch", "pin"],
  ["case", "cases"],
  ["keyholder", "keycase", "keychain", "keyring", "keyfob", "keypouch", "keywallet", "key", "keys"],
  ["palette", "palettes"],
  ["scissors", "scissor", "shears"],
  ["compact", "compacts"],
  ["mirror", "mirrors"],
  ["bag", "purse", "handbag", "tote", "clutch"],
  ["wallet", "wallets"],
  ["scarf", "scarves", "shawl"],
  ["belt", "belts"],
  ["watch", "watches", "wristwatch"],
  ["sunglasses", "sunglass"],
  ["eyeglasses", "eyeglass", "frames"],
  ["hat", "hats", "beanie"],
  ["gloves", "glove", "mittens"],
  ["cufflinks", "cufflink"],
];

// Stones and metals set the price: a listing naming one hers does not have is
// another piece.
const STONES = new Set(
  "diamond onyx amethyst sapphire ruby emerald topaz pearl pearls turquoise garnet peridot citrine opal morganite hematite malachite quartz aquamarine tanzanite lapis carnelian moonstone".split(" "),
);
const METALS = new Set("gold silver rose platinum 14k 18k 10k".split(" "));
// Other kinds of necklace than a chain or a choker.
const NECKLACE_PIECE = new Set("pendant locket amulet enhancer charm tag cross".split(" "));

// Words that describe any item; the rest of a title that her search phrases
// repeat is the item's own name.
const DESCRIBES = new Set([
  // A stone, a metal or a kind of item is never the item's own name.
  ...STONES,
  ...METALS,
  ...KINDS.flat(),
  ...(
    "a an the and or with for of in on by to from w x new nwt nwob nib euc vintage antique retro y2k authentic genuine original retired rare style size sz us eu it uk mm cm in inch " +
    "women womens woman men mens girls junior ladies unisex small medium large xs s m l xl xxl one os " +
    "black white pink blue red green yellow purple brown beige cream ivory gray grey orange navy tan nude multicolor clear taupe burgundy teal gold silver bronze copper rose metallic tone tones plated color colors " +
    "leather leatherette suede velvet wool silk cotton viscose nylon polyester cashmere linen lace denim satin metal steel stainless brass glass resin enamel fur mother pearl virgin blend stretch knit " +
    "rhinestone stone stones pave halo cluster cubic double triple beaded beads bead round oval square heart floral flower daisy leaf spike drop dangle stud studded hoop station chain cable toggle braided braid pendant box " +
    "mini midi maxi long short sleeve sleeves sleeveless front back full zip button v neck neckline bateau crew collar slit fit flare shift sheath pencil straight colorblock print printed logo lined fitted office chic modern racerback built bra gym vest athleisure workout sport activewear " +
    "peep pointed toe toes round open block high low knee ankle buckle strap crossover lace up slip platform stiletto cuff d orsay dorsay " +
    "magnetic hard semi soft lid puff powder loose vanity hand ornate eyeglass travel eye shadow liner eyeshadow set fine point sewing embroidery surgical bandage handle medical tempered ice support warmer thermal panel woven " +
    "teardrop fob wristlet hook clasp grained calfskin lambskin goatskin sheepskin pebbled saffiano patent canvas quilted textured smooth ring holder card coin pocket pockets compartment slot bifold trifold fold folding flap snap closure hardware accent trim detail signature designer luxury organizer everyday classic statement cocktail mosaic dog cat bird crown scroll baroque heeled usa made western goth"
  ).split(/\s+/),
]);

// A listing in none of her colors is a different item, unless it is the same model.
const COLORS = new Set("black white pink blue red green yellow purple brown beige cream ivory grey orange navy tan nude burgundy teal bronze".split(" "));
// Words that rule each other out: hers has one, the listing another.
const OPPOSITES: string[][][] = [
  [["peep toe", "open toe"], ["pointed toe", "pointed"], ["round toe"], ["almond toe"], ["square toe"]],
  [["long sleeve", "long sleeves"], ["short sleeve", "short sleeves", "cap sleeve"], ["sleeveless"]],
];
const FABRICS = "suede leather wool silk viscose cotton cashmere velvet denim linen polyester".split(" ");
// Another kind of footwear than hers, even when its title also says "heels".
const FOOTWEAR = "boot boots bootie booties sandal sandals sneaker sneakers loafer loafers flats mule mules wedge wedges clog clogs slippers".split(" ");

// "Horton" is a name; "Goth" and "Coquette" at the end of a title are a look.
const LOOKS = new Set(AESTHETICS.flatMap((a) => [a.name, ...(a.aliases ?? [])]).flatMap(words));

const kindOf = (w: string) => KINDS.find((row) => row.includes(w));
const KEY_CASE = /^key(?:ring|chain|holder|case|fob|pouch|wallet)$/;
const JEWELRY = ["ring", "earring", "necklace", "bracelet", "brooch"];

export interface MatchProfile {
  brand: string[];
  /** Words any of which names this kind of item. */
  kind: string[];
  /** The item's own numbers: 190986cz, d0826634. */
  codes: string[];
  /** The item's own name: radiant elegance; bonbi. */
  name: string[];
  /** That name and those numbers as she wrote them, to show why a listing counts as the same model. */
  model: string[];
  /** Every word her title and search phrases say of it, for telling listings apart. */
  telling: string[];
  /** Its telling words: black, suede, studded, buckle, pointed. */
  core: string[];
  /** Everything known about it, to see what a listing has that hers does not. */
  known: Set<string>;
  jewelry: boolean;
  own: Set<string>;
  ownText: string;
  sizes: string[];
  colors: string[];
}

const isCode = (t: string) => t.length >= 5 && (t.match(/\d/g) ?? []).length >= 3 && !/^\d{1,4}(?:mm|cm|g|oz)$/.test(t);

export function matchProfile(l: ListingResult): MatchProfile {
  const spec = (l.item_specifics ?? {}) as Record<string, unknown>;
  const val = (k: string) => {
    const v = spec[k];
    return Array.isArray(v) ? v.join(" ") : String(v ?? "");
  };
  const rawBrand = String(l.brand ?? "").trim();
  const noBrand = !rawBrand || /^(?:no\s?brand|unbranded|unknown|handmade)$/i.test(rawBrand);
  const brandWords = noBrand ? [] : words(rawBrand).filter((w) => !["and", "the", "of", "by", "new", "york", "co", "inc"].includes(w));
  const brand = [...new Set(brandWords.map(same))];
  const typeWords = words(l.item_type);
  // The last word that names a kind ("Pendant Necklace", "Heeled Sandals").
  const head = typeWords.find((w) => KEY_CASE.test(w)) ?? [...typeWords].reverse().find(kindOf) ?? [...words(l.title)].reverse().find(kindOf) ?? typeWords[typeWords.length - 1] ?? "";
  const kind = head ? (kindOf(head) ?? [head]) : [];
  const title = words(l.title).map(same);
  const phrases = (l.search_terms ?? []).map((t) => words(t).map(same));
  const sizeWords = new Set([...words(l.size), ...words(val("Size"))]);
  const model = [val("Model"), val("MPN"), val("Style Code")].filter(
    // An RN or CA number names the maker of a garment, not its model.
    (v) => v && !/^(?:unknown|n\/?a|does not apply|none)$/i.test(v.trim()) && !/^(?:rn|ca|wpl)[\s#:.]*\d+$/i.test(v.trim()),
  );
  const codes = [...new Set(model.flatMap(words).filter(isCode))];
  const skip = (w: string) => brand.includes(w) || kind.includes(w) || sizeWords.has(w) || codes.includes(w);
  const inPhrases = new Set(phrases.flat());
  let both = [...new Set(title.filter((w) => inPhrases.has(w) && !skip(w)))];
  // A bare title: the search phrases alone say what the item is.
  if (both.length < 2) both = [...new Set([...both, ...phrases.flat().filter((w) => !skip(w) && w.length > 2)])];
  // A short model name ("R5", "Flynn") is part of the name.
  const shortModel = model.flatMap((m) => (words(m).length <= 2 ? words(m) : [])).filter((w) => !isCode(w) && !/^\d+$/.test(w));
  const isName = (w: string) => !DESCRIBES.has(w) && !LOOKS.has(w) && !/^\d+$/.test(w) && w.length > 2;
  // A word she typed into the title herself: it stands in nothing else the
  // program wrote ("Horton", 26 Dec 2026). The first line of the description
  // is the title again, and the last ones are tags.
  const lines = String(l.description ?? "").split("\n").filter((x) => x.trim());
  const written = new Set(
    [
      ...lines.slice(1).filter((x) => !x.trim().startsWith("#")),
      ...Object.values(spec).map((v) => (Array.isArray(v) ? v.join(" ") : v)),
      ...(l.seo_keywords ?? []),
      ...(l.key_features ?? []),
    ].flatMap((v) => words(v).map(same)),
  );
  const typed = lines.length > 1 ? title.filter((w) => isName(w) && !skip(w) && !inPhrases.has(w) && !written.has(w)) : [];
  // Without a brand there is no telling whose model a word names.
  const name = noBrand ? [] : [...new Set([...shortModel, ...(typed.length ? typed : both.filter(isName))])];
  const asWritten = (w: string) =>
    `${l.title ?? ""} ${model.join(" ")} ${(l.search_terms ?? []).join(" ")}`.split(/[^\p{L}\p{N}'’-]+/u).find((x) => words(x).map(same).join("") === w) ?? w;
  const known = new Set(
    [...title, ...phrases.flat(), ...words(l.material).map(same), ...Object.values(spec).flatMap((v) => words(Array.isArray(v) ? v.join(" ") : v).map(same))],
  );
  const jewelry = JEWELRY.some((k) => kind.includes(k));
  return {
    brand,
    kind,
    codes,
    name,
    model: [...(name.length ? [name.map(asWritten).join(" ")] : []), ...codes.map((c) => c.toUpperCase())],
    telling: [...new Set([...title, ...phrases.flat()])].filter((w) => !skip(w) && w.length > 2 && !/^\d+$/.test(w) && !["women", "womens", "with", "and", "size", "the", "for"].includes(w)),
    core: both.filter((w) => !/^\d+$/.test(w)),
    known,
    jewelry,
    own: new Set(words(l.title)),
    ownText: words(l.title).join(" "),
    sizes: [...sizeWords],
    colors: title.filter((w) => COLORS.has(w)),
  };
}

export type MatchLevel = "same" | "similar" | null;

/** Her own listing, already on eBay: its price says nothing about the market. */
export function isOwnListing(title: string, p: MatchProfile): boolean {
  const t = new Set(words(title));
  if (t.size < 5 || p.own.size < 5) return false;
  const shared = [...t].filter((w) => p.own.has(w)).length;
  return shared / Math.max(t.size, p.own.size) >= 0.85;
}

/** Her brand and her kind of item: without both a listing is never shown. */
function sameBrandAndKind(raw: string[], t: Set<string>, p: MatchProfile): boolean {
  // The whole brand, except the double "MICHAEL Michael Kors" kind.
  if (p.brand.length && !p.brand.every((w) => t.has(w))) return false;
  // The kind of item, not something sold WITH it ("Eyeglasses … With Case").
  if (p.kind.length) {
    const at = raw.map((w, i) => (p.kind.includes(w) ? i : -1)).filter((i) => i >= 0);
    if (!at.length) return false;
    const before = (i: number) => raw.slice(Math.max(0, i - 3), i);
    if (at.every((i) => before(i).some((w) => w === "with" || w === "w"))) return false;
    if (NOT_WORN.some((k) => p.kind.includes(k)) && CLOTHES.some((w) => t.has(w) && !p.own.has(w))) return false;
    // A key pendant is jewelry, not a key case.
    if (p.kind.includes("key") && KINDS.some((row) => JEWELRY.some((k) => row.includes(k)) && raw.some((w) => row.includes(w)))) return false;
  }
  return true;
}

// A dress named after "Scissorhands" is not a pair of scissors (eBay, 25 Dec 2026).
const CLOTHES = "dress gown skirt shirt tshirt blouse sweater cardigan jacket coat pants jeans".split(" ");
const NOT_WORN = ["key", "case", "palette", "scissors", "compact", "mirror"];

const isFootwear = (p: MatchProfile) => p.kind.some((k) => ["pumps", "sandals", "boots", "sneakers", "flats"].includes(k));
const otherFootwear = (t: Set<string>, p: MatchProfile) =>
  isFootwear(p) && FOOTWEAR.some((w) => t.has(w) && !p.own.has(w) && !p.kind.includes(w));

export function matchLevel(title: string, p: MatchProfile): MatchLevel {
  const raw = words(title);
  const t = new Set([...raw, ...raw.map(same)]);
  if (!sameBrandAndKind(raw, t, p) || isOwnListing(title, p)) return null;
  const hasCode = p.codes.some((c) => t.has(c));
  if (p.jewelry) {
    // Stones and metals she does not have, or a stone she has that is missing.
    for (const w of t) {
      if ((STONES.has(w) || METALS.has(w)) && !p.known.has(w)) return null;
    }
    if (!hasCode) for (const s of STONES) if (p.own.has(s) && !t.has(s)) return null;
    if (p.kind.includes("necklace") && ![...NECKLACE_PIECE].some((w) => p.own.has(w)) && [...NECKLACE_PIECE].some((w) => t.has(w)))
      return null;
  }
  // Solid gold sets the price: hers has it, so must the listing.
  if (p.jewelry && !hasCode && ["14k", "18k", "10k"].some((k) => p.own.has(k)) && !["14k", "18k", "10k", "gold"].some((k) => t.has(k)))
    return null;
  if (hasCode) return "same";
  // Another number of the same make is another model (180986CZ, not 190986CZ).
  const shape = (c: string) => c.replace(/\d/g, "9").replace(/[a-z]/g, "a");
  const shapes = new Set(p.codes.map(shape));
  if ([...t].some((w) => isCode(w) && shapes.has(shape(w)))) return null;
  const share = (list: string[]) => list.filter((w) => t.has(w)).length / list.length;
  if (p.name.length) return share(p.name) >= 0.6 ? "same" : null;
  const mine = ` ${p.ownText} `;
  const theirs = ` ${raw.join(" ")} `;
  const says = (text: string, row: string[]) => row.some((x) => text.includes(` ${x} `));
  for (const group of OPPOSITES) {
    const hers = group.findIndex((row) => says(mine, row));
    if (hers >= 0 && !says(theirs, group[hers]) && group.some((row, i) => i !== hers && says(theirs, row))) return null;
  }
  if (otherFootwear(t, p)) return null;
  // Suede is not leather, wool is not silk: only when both titles say so.
  const cloth = FABRICS.filter((w) => p.own.has(w));
  if (!p.jewelry && cloth.length && FABRICS.some((w) => t.has(w)) && !cloth.some((w) => t.has(w))) return null;
  const colors = [...t].filter((w) => COLORS.has(w));
  if (p.colors.length && colors.length && !colors.some((w) => p.colors.includes(w))) return null;
  if (!p.core.length) return p.brand.length ? "similar" : null;
  return share(p.core) >= (p.brand.length ? 0.6 : 0.75) ? "similar" : null;
}

// Solid gold, platinum and diamonds: a piece with them is worth something else.
const PRECIOUS = ["14k", "18k", "10k", "platinum", "diamond"];

export function otherWorth(title: string, p: MatchProfile): boolean {
  const t = new Set(words(title).flatMap((w) => [w, same(w)]));
  return p.jewelry && PRECIOUS.some((w) => t.has(w) !== p.known.has(w));
}

/**
 * The same for what is found by her photo and shown with its picture: only what
 * a listing names and hers does not. The twin of her necklace says 18K where
 * hers says 14K, and a title that leaves the gold out is still that necklace.
 */
export function otherWorthSeen(title: string, p: MatchProfile): boolean {
  if (!p.jewelry) return false;
  const t = titleWords(title);
  const gold = /\b(?:10|14|18|22)\s?k(?:t|yg|wg|rg|y|w|g)?\b|\b(?:10|14|18|22)[\s-]?karat\b|\b(?:585|750)\b/i.test(title);
  const hersGold = ["14k", "18k", "10k"].some((k) => p.known.has(k));
  return (gold && !hersGold) || ["platinum", "diamond"].some((w) => t.has(w) && !p.known.has(w));
}

/** A pill box in the shape of a compact is not a powder compact. */
export const isOtherBox = (title: string, p: MatchProfile): boolean =>
  ["compact", "case"].some((k) => p.kind.includes(k)) && /\b(?:pill|trinket|snuff|ring|music)\s?box/i.test(title) && !/\bbox\b/.test(p.ownText);

/** The words of a title in the spelling used for comparing. */
export const titleWords = (title: string): Set<string> => new Set(words(title).flatMap((w) => [w, same(w)]));

/** The listing's title names her brand and her kind of item. */
export function isHerKind(title: string, p: MatchProfile): boolean {
  const raw = words(title);
  return sameBrandAndKind(raw, titleWords(title), p);
}

/** Of a brand's spellings on eBay ("Chloé", "Michael Kors"), those that are hers. */
export function brandSpellings(onEbay: string[], brand: string): string[] {
  const key = (v: string) => [...new Set(words(v).map(same))].filter((w) => !["by", "and", "the", "co", "inc"].includes(w)).sort().join(" ");
  const hers = key(brand);
  if (!hers) return [];
  const exact = onEbay.filter((v) => key(v) === hers);
  if (exact.length) return exact.slice(0, 5);
  // "Pucci" is "Emilio Pucci": one word more, and only when no other brand is
  // as near ("Chloe" is neither "Chase + Chloe" nor "See by Chloé").
  const own = hers.split(" ");
  const near = onEbay.filter((v) => {
    if (/[+&]|\b(?:and|by|x)\b/i.test(v)) return false;
    const k = key(v).split(" ");
    return k.length === own.length + 1 && own.every((w) => k.includes(w));
  });
  return new Set(near.map(key)).size === 1 ? near : [];
}

/** "Chase + Chloe" in a title is another brand than her "Chloe". */
export function otherLabel(title: string, p: MatchProfile): boolean {
  if (!p.brand.length) return false;
  const plain = title.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  return new RegExp(`[a-z]\\s*(?:[+&]|\\band\\b)\\s*${p.brand[0]}\\b`).test(plain);
}

/**
 * How near a listing that is not close enough for the figures still is: the
 * number of her telling words it shares, or null for another brand, another
 * kind of item or a piece of another worth. Without a brand the kind alone
 * says too little, so half of the telling words must agree.
 */
export function looseScore(title: string, p: MatchProfile): number | null {
  const raw = words(title);
  const t = new Set([...raw, ...raw.map(same)]);
  if (!p.kind.length || !sameBrandAndKind(raw, t, p) || isOwnListing(title, p) || otherFootwear(t, p)) return null;
  if (otherWorth(title, p)) return null;
  const telling = [...new Set([...p.core, ...p.name, ...p.colors])];
  const shared = telling.filter((w) => t.has(w)).length;
  if (!p.brand.length && (telling.length < 2 || shared / telling.length < 0.5)) return null;
  return shared;
}

/**
 * The closest of what matched. For the same item: when three or more listings
 * also carry a rarer word of its name (the shade "Taupe Craze" among all
 * "Color Design" palettes), only those. For similar ones: those that share the
 * most telling words, taking the next-best only until there are six.
 */
export function closest<T>(found: { item: T; title: string; level: MatchLevel }[], p: MatchProfile): T[] {
  const bag = (title: string) => {
    const raw = words(title);
    return new Set([...raw, ...raw.map(same)]);
  };
  let list = found.filter((x) => x.level).map((x) => ({ ...x, bag: bag(x.title) }));
  const sure = list.filter((x) => x.level === "same");
  if (sure.length) {
    list = sure;
    if (!list.some((x) => p.codes.some((c) => x.bag.has(c))))
      for (const w of [...p.name].sort((a, b) => list.filter((x) => x.bag.has(a)).length - list.filter((x) => x.bag.has(b)).length)) {
        const having = list.filter((x) => x.bag.has(w));
        if (having.length >= 3) list = having;
      }
    return list.map((x) => x.item);
  }
  const score = (x: { bag: Set<string> }) => p.core.filter((w) => x.bag.has(w)).length;
  const ranked = [...new Set(list.map(score))].sort((a, b) => b - a);
  const out: typeof list = [];
  for (const s of ranked) {
    if (out.length >= 6) break;
    out.push(...list.filter((x) => score(x) === s));
  }
  return out.map((x) => x.item);
}

/** Up to five free searches, the most exact first; the last is her brand and kind alone. */
export function matchQueries(l: ListingResult, p = matchProfile(l)): string[] {
  const brand = p.brand.length ? String(l.brand).trim().replace(/^(\w+)\s+\1\b/i, "$1") : "";
  const kind = p.kind.find((w) => words(l.item_type).includes(w) || words(l.title).includes(w)) ?? p.kind[0] ?? "";
  const join = (...parts: string[]) => parts.filter(Boolean).join(" ").replace(/\s+/g, " ").trim().slice(0, 100);
  // Her own spelling, not the one used for comparing ("CZ", not "rhinestone").
  const spelled = (w: string) => words(l.title).find((x) => same(x) === w && x !== "ss") ?? w;
  const withBrand = (t: string) => (!brand || words(t).some((w) => p.brand.includes(same(w))) ? t : `${brand} ${t}`);
  const out = [
    ...(brand ? p.codes.slice(0, 1).map((c) => join(brand, c.toUpperCase())) : []),
    // The name alone: sellers write "Horton Pump" where she writes "Heel".
    ...(p.name.length ? [join(brand, ...p.name.slice(0, 3).map(spelled))] : []),
    ...(l.search_terms ?? []).slice(0, 2).map(withBrand).map((t) => join(t)),
    ...(p.core.length ? [join(brand, ...p.core.slice(0, 3).map(spelled), kind)] : [join(brand, kind)]),
  ];
  // eBay looks for the words apart: "key holder", not "keyholder".
  const isKey = p.kind.includes("key");
  const broad = brand && kind ? [...(isKey ? [`${brand} key holder`] : []), join(brand, isKey ? "key" : kind)] : [];
  const apart = (q: string) => q.replace(/\bkey(ring|chain|holder|case|fob|pouch|wallet)s?\b/gi, (_, x: string) => `key ${x}`);
  const seen = new Set<string>();
  const fresh = (q: string) => {
    const k = words(q).sort().join(" ");
    return Boolean(k) && !seen.has(k) && Boolean(seen.add(k));
  };
  const exact = out.map(apart).filter(fresh).slice(0, 5 - broad.length);
  return [...exact, ...broad.filter(fresh)];
}
