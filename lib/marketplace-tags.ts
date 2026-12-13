/**
 * Tags for the seller's other shops — shown on the card for copying, never
 * sent to eBay.
 *
 * Her rules of 12 Dec 2026 replace the earlier ones (27–28 Oct 2026):
 *
 * Hashtags — one line shared by Depop, Poshmark and Mercari. Mercari and
 * Poshmark take the first 3, Depop all 5, so the first 3 matter most. Three
 * layouts — clothing and shoes, jewellery, everything else — see
 * cleanHashtags. Never a brand.
 *
 * Etsy — 13 tags, each at most 20 characters, letters, digits and spaces (an
 * apostrophe or hyphen only inside a word), all different, an aesthetic never
 * alone as one tag, and "gift" only on a new item.
 *
 * The model is told all of it; this file checks what a program can check.
 */

import { aestheticOfHashtag, hashtagForm, setWordsOf } from "./aesthetics";

export const HASHTAG_LIMIT = 5;
export const MERCARI_HASHTAGS = 3;
export const POSHMARK_HASHTAGS = 3;
export const ETSY_TAG_LIMIT = 13;
export const ETSY_TAG_MAX_CHARS = 20;

// "Châtelaine" → "Chatelaine": letters an Etsy tag certainly accepts.
const plain = (s: string) =>
  String(s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");

// A karat stamp or a sterling mark — the only things that make "gold" or
// "silver" a material rather than a colour (the seller, 28 Oct 2026: "it is
// gold-plated, not gold").
const KARAT = /\b(?:9|10|14|18|22|24)\s?(?:k|kt|karat|carat)\b|\b(?:375|585|750|916)\b/i;
const STERLING = /\b925\b|\bsterling\b/i;
// Leather counts only when a label, a stamp or her notes say it is genuine
// (the seller, 12 Dec 2026).
const GENUINE_LEATHER =
  /\b(?:genuine|real|100\s?%|full[- ]grain|top[- ]grain)\s+(?:(?:cow(?:hide)?|lamb(?:skin)?|calf(?:skin)?)\s+)?leather\b/i;

export interface TagEvidence {
  karat: boolean;
  sterling: boolean;
  /** A label, a stamp or her notes say genuine leather. */
  genuineLeather?: boolean;
}

/** Read the listing's own facts (and her notes) for a mark. */
export function tagEvidence(text: string): TagEvidence {
  const t = String(text ?? "");
  return { karat: KARAT.test(t), sterling: STERLING.test(t), genuineLeather: GENUINE_LEATHER.test(t) };
}

const NO_MARK: TagEvidence = { karat: false, sterling: false, genuineLeather: false };

// ---------------------------------------------------------------- hashtags

const SEASONS: Record<string, string> = {
  winter: "winter",
  spring: "spring",
  summer: "summer",
  fall: "fall",
  autumn: "fall",
};

// Patterns buyers search for: the first detail when no aesthetic is left.
const PATTERNS = new Set(
  "leopard leopardprint cheetah cheetahprint zebra zebraprint snakeprint animalprint plaid tartan gingham houndstooth argyle cherry cherries strawberry floral florals stripe stripes striped pinstripe polkadot polkadots checkered checkerboard paisley camo camouflage tiedye geometric hearts butterfly butterflies lemons".split(
    " ",
  ),
);

// The only valuable materials (the seller, 12 Dec 2026). Anything else —
// leatherette, faux or vegan leather, PU, polyester, acrylic — is not one.
const VALUABLE = new Set(["wool", "cashmere", "silk", "leather", "velvet", "sterlingsilver", "gold"]);

// Colours and shades: "pink", or "hotpink", "babyblue", "olivegreen".
const COLORS = new Set(
  "black white grey gray silver goldtone silvertone rosegold red pink blue green yellow orange purple brown beige cream ivory tan navy olive burgundy maroon lavender lilac mint teal turquoise aqua coral peach nude khaki camel charcoal fuchsia magenta mauve rust mustard emerald cobalt sage taupe wine plum blush chocolate multicolor".split(
    " ",
  ),
);
const SHADES =
  "hot baby light dark pale deep dusty bright neon pastel soft forest olive navy sky royal powder ice mint sage bubblegum blush rose cherry wine burnt electric seafoam emerald kelly lime".split(
    " ",
  );
const isColor = (w: string) =>
  COLORS.has(w) || SHADES.some((s) => w.startsWith(s) && COLORS.has(w.slice(s.length)));

// Jewellery details (the seller, 12 Dec 2026), in her order: a real stone
// buyers search for, then the motif as one word, then a form people type as
// one word. Never cz or zirconia, never a metal word (sterlingsilver, 925,
// silver, gold: millions of listings, hers would drown), never a size, never
// a glued compound nobody types ("pavering", "charmbracelet").
const STONES = new Set(
  "pearl pearls turquoise opal amethyst garnet jade onyx coral amber moonstone labradorite lapis lapislazuli malachite topaz citrine peridot aquamarine emerald ruby sapphire diamond diamonds quartz rosequartz agate jasper carnelian tanzanite tourmaline moissanite abalone motherofpearl marcasite tigerseye cameo".split(
    " ",
  ),
);
const MOTIFS = new Set(
  "heart snake star moon sun cross butterfly flower bee horseshoe anchor infinity evileye hamsa skull bow cherry leaf dragonfly owl cat dog bird feather key lock crown clover shell starfish dolphin elephant turtle angel dragon spider frog mushroom daisy rose tree celestial".split(
    " ",
  ),
);
const FORMS = new Set("choker hoops locket anklet cuff signet brooch bangle lariat".split(" "));

const isDetailWord = (w: string) =>
  STONES.has(w) || MOTIFS.has(w) || FORMS.has(w) || PATTERNS.has(w) || VALUABLE.has(w) || isColor(w);

// Never in a hashtag, whatever the item (the seller, 12 Dec 2026): no slur,
// no trademark ("barbie" anything but Barbiecore), no made-up "core" on Boho.
const FORBIDDEN = /gypsy|gipsy|^barbie(?!core$)|^bohocore$/;

/**
 * Where the one detail stands among the 5 hashtags of jewellery and of
 * everything that is not clothing — the other places are aesthetics. One
 * number each, easy to change. Both 3rd, so Poshmark and Mercari show it
 * too (the seller, 12 Dec 2026).
 */
export const JEWELRY_DETAIL_PLACE = 3;
export const OTHER_DETAIL_PLACE = 3;

/** Which of her three layouts (12 Dec 2026). */
export type TagKind = "clothing" | "jewelry" | "other";

export interface HashtagFacts {
  evidence?: TagEvidence;
  /** The aesthetics the photos show, each kept only with a reason. */
  aesthetics?: string[];
  /** Never in a hashtag. */
  brand?: string;
  /** Clothing and shoes, jewellery, or anything else. */
  kind?: TagKind;
}

type Kind = "aesthetic" | "season" | "setword" | "stone" | "motif" | "form" | "pattern" | "material" | "color";

/**
 * The hashtags in the seller's order, at most 5; the first 3 are what
 * Mercari and Poshmark take (her rules of 12 Dec 2026):
 * - clothing and shoes: aesthetic, aesthetic, the season (only a seasonal
 *   piece; otherwise an aesthetic), aesthetic, aesthetic — no details;
 * - jewellery: aesthetics with one detail in JEWELRY_DETAIL_PLACE — a real
 *   stone, a motif, a one-word form, in that order;
 * - everything else: aesthetics with one detail in OTHER_DETAIL_PLACE — a
 *   pattern, a valuable material, a shade or colour, in that order.
 * Fewer aesthetics than places: jewellery and the rest fill with details;
 * then, for all, words from the Vendoo set of an aesthetic already used.
 * Never a brand, never an offensive or wrong-form word.
 */
export function cleanHashtags(raw: unknown, facts: HashtagFacts = {}): string[] {
  const evidence = facts.evidence ?? NO_MARK;
  const kindOfItem: TagKind = facts.kind ?? "other";
  const used = (facts.aesthetics ?? []).map((a) => aestheticOfHashtag(a)).filter(Boolean);
  const allowed = new Set(used);
  const setWords = new Set(used.flatMap((a) => setWordsOf(a)));
  const brand = hashtagForm(facts.brand ?? "");
  const found: Record<Kind, string[]> = {
    aesthetic: [], season: [], setword: [], stone: [], motif: [], form: [], pattern: [], material: [], color: [],
  };
  const seen = new Set<string>();
  const seenAesthetic = new Set<string>();
  for (const r of Array.isArray(raw) ? raw : []) {
    let word = hashtagForm(plain(String(r)).replace(/&/g, "and"));
    if (word === "sterling") word = "sterlingsilver";
    if (word === "silver" && !evidence.sterling) word = "silvertone";
    if (word === "autumn") word = "fall";
    if (!word || FORBIDDEN.test(word)) continue;
    // A piece stamped 925 or sterling is never "silver tone", a karat piece
    // never "gold tone" (the seller, 12 Dec 2026: a Pandora 925 ring got
    // "silver tone ring").
    if ((word === "silvertone" && evidence.sterling) || (word === "goldtone" && evidence.karat)) continue;
    if (brand.length >= 2 && (word === brand || (brand.length >= 4 && word.includes(brand)))) continue;
    let kind: Kind | null = null;
    const aesthetic = aestheticOfHashtag(word);
    if (aesthetic) {
      // Only an aesthetic the photos show, and each one once.
      if (!allowed.has(aesthetic) || seenAesthetic.has(aesthetic)) continue;
      seenAesthetic.add(aesthetic);
      kind = "aesthetic";
    } else if (SEASONS[word]) {
      // A season by the item itself, and only on clothing and shoes.
      if (kindOfItem !== "clothing") continue;
      kind = "season";
    } else if (kindOfItem === "jewelry") {
      if (STONES.has(word)) kind = "stone";
      else if (MOTIFS.has(word)) kind = "motif";
      else if (FORMS.has(word)) kind = "form";
    } else if (kindOfItem === "other") {
      if (PATTERNS.has(word)) kind = "pattern";
      else if (word === "gold" && !evidence.karat) {
        word = "goldtone";
        kind = "color";
      } else if (word === "sterlingsilver" && !evidence.sterling) {
        word = "silvertone";
        kind = "color";
      } else if (word === "leather") {
        if (evidence.genuineLeather) kind = "material";
      } else if (VALUABLE.has(word)) kind = "material";
      else if (isColor(word)) kind = "color";
    }
    // A word from the Vendoo set of an aesthetic already used — never a
    // detail in disguise (a colour, a pattern, a material or a stone).
    // Wardrobe words belong to clothing only (12 Dec 2026: #capsulewardrobe
    // on a ring).
    if (!kind && setWords.has(word) && !isDetailWord(word) && (kindOfItem === "clothing" || !CLOTHING_ONLY.test(word)))
      kind = "setword";
    if (!kind || seen.has(word)) continue;
    seen.add(word);
    found[kind].push(`#${word}`);
  }
  const aesthetics = [...found.aesthetic];
  if (kindOfItem === "clothing") {
    const pool = [...aesthetics, ...found.setword];
    const head = pool.splice(0, 2);
    return topUp([...head, ...found.season.slice(0, 1), ...pool].slice(0, HASHTAG_LIMIT), used);
  }
  const details =
    kindOfItem === "jewelry"
      ? [...found.stone, ...found.motif, ...found.form]
      : [...found.pattern, ...found.material, ...found.color];
  const place = kindOfItem === "jewelry" ? JEWELRY_DETAIL_PLACE : OTHER_DETAIL_PLACE;
  const sets = [...found.setword];
  const out: string[] = [];
  for (let i = 1; i <= HASHTAG_LIMIT; i++) {
    const next =
      (i === place && details.shift()) || aesthetics.shift() || details.shift() || sets.shift();
    if (!next) break;
    out.push(next);
  }
  return topUp(out, used, kindOfItem);
}

// Set words that only make sense for clothes — never on jewellery, a case or
// a home item (the seller, 12 Dec 2026).
const CLOTHING_ONLY = /wardrobe|outfit|ootd|wear$|dadbod/;

/**
 * Fewer than five: the program itself adds words from the Vendoo sets of the
 * aesthetics already used, in their order — never a detail, a season or a
 * word already there (the seller, 12 Dec 2026: Depop takes five).
 */
function topUp(tags: string[], used: string[], kind: TagKind = "clothing"): string[] {
  const out = [...tags];
  const have = new Set(out.map((t) => t.slice(1)));
  for (const word of used.flatMap((a) => setWordsOf(a))) {
    if (out.length >= HASHTAG_LIMIT) break;
    if (have.has(word) || isDetailWord(word) || SEASONS[word]) continue;
    if (kind !== "clothing" && CLOTHING_ONLY.test(word)) continue;
    have.add(word);
    out.push(`#${word}`);
  }
  return out;
}

// -------------------------------------------------------------- Etsy tags

// "pink case" and "case pink", "earring" and "earrings" are the same tag.
const singular = (w: string) => (w.length > 3 && /[^su]s$/.test(w) && w !== "glasses" ? w.slice(0, -1) : w);
const sameTagKey = (tag: string) =>
  tag
    .replace(/[-']/g, "")
    .split(" ")
    .map(singular)
    .sort()
    .join(" ");

export interface EtsyFacts {
  /** New with or without tags: only then may a tag say "gift". */
  isNew?: boolean;
  /** Clothing, shoes, hats, scarves and gloves: only some fabrics may be named. */
  kind?: TagKind;
  /**
   * Detail phrases built from the listing's own facts, used only when the
   * model's tags fall short of 13 after the cleanup (her rule: exactly 13).
   */
  spares?: string[];
  /** The aesthetics the listing kept: a tag with any other aesthetic goes. */
  aesthetics?: string[];
}

/**
 * Detail phrases from the listing's own facts — brand, item, colour, metal,
 * material, stone, style, who it is for — to fill the Etsy tags back up to 13
 * (the seller, 12 Dec 2026: exactly 13). Only words the listing already
 * states; the cleanup checks each one like any other tag.
 */
export function etsySpareTags(
  l: {
    brand?: string;
    item_type?: string;
    category_path?: string;
    size?: string;
    item_specifics?: Record<string, string>;
  },
  isNew = false,
): string[] {
  const low = (x: unknown) => String(x ?? "").toLowerCase().replace(/[^a-z0-9' ]+/g, " ").replace(/\s+/g, " ").trim();
  const type = low(l.item_type);
  const item = type.split(" ").pop() ?? "";
  if (!item) return [];
  const spec = (name: string) => {
    const k = Object.keys(l.item_specifics ?? {}).find((x) => x.toLowerCase() === name.toLowerCase());
    return k ? low(l.item_specifics?.[k]) : "";
  };
  const rawSpec = (name: string) => {
    const k = Object.keys(l.item_specifics ?? {}).find((x) => x.toLowerCase() === name.toLowerCase());
    return k ? String(l.item_specifics?.[k] ?? "") : "";
  };
  const brand = /^(?:unbranded|unknown|handmade|n a|none)$/.test(low(l.brand)) ? "" : low(l.brand);
  const who = /\bwomen/i.test(String(l.category_path ?? "")) ? "womens" : /\bmen\b|\bmen's/i.test(String(l.category_path ?? "")) ? "mens" : "";
  const words = [
    brand && `${brand} ${item}`,
    type !== item ? type : "",
    `${spec("Color")} ${item}`,
    `${spec("Metal")} ${item}`,
    `${spec("Material")} ${item}`,
    `${spec("Main Stone")} ${item}`,
    `${spec("Style")} ${item}`,
    brand && spec("Style") && `${brand} ${spec("Style")}`,
    `${spec("Pattern")} ${item}`,
    who && `${who} ${item}`,
    brand && /jewel/i.test(String(l.category_path ?? "")) && `${brand} jewelry`,
    // A size Etsy can spell: no decimal point ("7.5" would read "7 5").
    ...[l.size, rawSpec("Ring Size"), rawSpec("Size")]
      .map((x) => String(x ?? "").trim())
      .filter((x) => x && !x.includes("."))
      .slice(0, 1)
      .flatMap((x) => [`${item} size ${low(x)}`, brand ? `${brand} ${item} ${low(x)}` : ""]),
    brand && spec("Model") && `${brand} ${spec("Model")}`,
    `${spec("Theme")} ${item}`,
    `${spec("Setting Style")} ${item}`,
    who === "womens" && `${item} for women`,
    who === "mens" && `${item} for men`,
    brand && !isNew && `preowned ${brand}`,
  ];
  return words.map((w) => String(w || "").replace(/\s+/g, " ").trim()).filter((w) => w.includes(" "));
}

// Clothing names a fabric only when it is wool, cashmere or cotton (a blend
// of them too) — never polyester or any other (the seller, 12 Dec 2026).
const OTHER_FABRIC =
  /\b(?:poly(?:ester)?|nylon|spandex|elastane|lycra|rayon|viscose|acrylic|modal|lyocell|tencel|polyamide|acetate|linen|silk|microfiber|microfibre)\b/;

/**
 * Tags Etsy accepts as they are, kept to her rules: at most 20 characters;
 * letters, digits and spaces, an apostrophe or hyphen only inside a word; no
 * two the same or the same words in another order; no aesthetic alone as one
 * tag; "gift" only on a new item; at most 13. A tag too long is left out
 * rather than cut mid-word into something untrue.
 */
export function cleanEtsyTags(raw: unknown, evidence: TagEvidence = NO_MARK, facts: EtsyFacts = {}): string[] {
  const out: string[] = [];
  const keys = new Set<string>();
  const usedIdeas = new Set<string>();
  const allowedAesthetics = new Set((facts.aesthetics ?? []).map((a) => `aesthetic:${aestheticOfHashtag(a)}`));
  for (const r of [...(Array.isArray(raw) ? raw : []), ...(facts.spares ?? [])]) {
    let tag = plain(String(r))
      .toLowerCase()
      .replace(/&/g, " and ")
      .replace(/[‘’`´]/g, "'")
      .replace(/[^a-z0-9' -]+/g, " ")
      // An apostrophe or hyphen only inside a word.
      .replace(/(^|\s)['-]+/g, "$1")
      .replace(/['-]+(?=\s|$)/g, "")
      .replace(/\s+/g, " ")
      .trim();
    if (!evidence.karat) tag = tag.replace(/\bgold\b(?!\s*-?\s*(?:tone|plated|filled))/g, "gold tone");
    if (!evidence.sterling)
      tag = tag
        .replace(/\bsterling(?: silver)?\b/g, "silver tone")
        .replace(/\bsilver\b(?!\s*-?\s*(?:tone|plated))/g, "silver tone")
        .replace(/\b(silver|gold) tone tone\b/g, "$1 tone");
    if (!tag || tag.length > ETSY_TAG_MAX_CHARS) continue;
    // A piece stamped 925 or sterling is never "silver tone", a karat piece
    // never "gold tone" (the seller, 12 Dec 2026: a Pandora 925 ring).
    if (evidence.sterling && /\bsilver tone\b/.test(tag)) continue;
    if (evidence.karat && /\bgold tone\b/.test(tag)) continue;
    if (/\bgifts?\b/.test(tag) && !facts.isNew) continue;
    if (facts.kind === "clothing" && OTHER_FABRIC.test(tag)) continue;
    // An aesthetic alone is no tag: it goes inside a phrase.
    if (aestheticOfHashtag(tag)) continue;
    const key = sameTagKey(tag);
    if (keys.has(key)) continue;
    // All different (the seller, 12 Dec 2026): each aesthetic, the sterling
    // metal and cubic zirconia in one tag only — "coquette ring" and
    // "coquette jewelry", "sterling silver ring" and "925 silver ring" said
    // the same thing twice.
    const ideas = tagIdeas(tag);
    if (ideas.some((i) => usedIdeas.has(i))) continue;
    // Only aesthetics the listing kept (12 Dec 2026: "minimalist ring" stayed
    // after Minimalist was taken off a pave ring).
    if (facts.aesthetics && ideas.some((i) => i.startsWith("aesthetic:") && !allowedAesthetics.has(i))) continue;
    ideas.forEach((i) => usedIdeas.add(i));
    keys.add(key);
    out.push(tag);
    if (out.length === ETSY_TAG_LIMIT) break;
  }
  return out;
}

/** The ideas a tag names that may appear in one tag only: its aesthetics, sterling, cubic zirconia. */
function tagIdeas(tag: string): string[] {
  const words = tag.split(" ");
  const ideas = new Set<string>();
  for (let i = 0; i < words.length; i++) {
    for (const n of [1, 2]) {
      const a = aestheticOfHashtag(words.slice(i, i + n).join(""));
      if (a) ideas.add(`aesthetic:${a}`);
    }
  }
  if (/\b(?:925|sterling)\b/.test(tag)) ideas.add("metal:sterling");
  for (const shape of tag.match(/\b(?:halo|pave|solitaire|cluster|eternity|signet|stackable|huggies?|hoops?|tennis)\b/g) ?? [])
    ideas.add(`shape:${shape.replace(/s$/, "")}`);
  if (/\b(?:cz|cubic zirconia|zirconia)\b/.test(tag)) ideas.add("stone:cz");
  return [...ideas];
}

/** What the copy buttons put on the clipboard. */
export const hashtagLine = (tags: string[]) => tags.join(" ");
export const etsyTagLine = (tags: string[]) => tags.join(", ");
