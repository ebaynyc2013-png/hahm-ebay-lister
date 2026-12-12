/**
 * Tags for the seller's other shops — shown on the card for copying, never
 * sent to eBay.
 *
 * Her rules of 12 Dec 2026 replace the earlier ones (27–28 Oct 2026):
 *
 * Hashtags — one line shared by Depop, Poshmark and Mercari. Mercari and
 * Poshmark take the first 3, Depop all 5, so the first 3 matter most. They
 * hold only aesthetics, the season and a few details: 1st and 2nd an
 * aesthetic, 3rd the season (only where a season belongs), then more
 * aesthetics, and only when none are left a detail — the pattern first, then
 * a valuable material, then the shade or colour. Never a brand.
 *
 * Etsy — 13 tags, each at most 20 characters, letters, digits and spaces (an
 * apostrophe or hyphen only inside a word), all different, an aesthetic never
 * alone as one tag, and "gift" only on a new item.
 *
 * The model is told all of it; this file checks what a program can check.
 */

import { aestheticOfHashtag, hashtagForm } from "./aesthetics";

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

// Never in a hashtag, whatever the item (the seller, 12 Dec 2026): no slur,
// no trademark alone, no made-up "core" on Boho.
const FORBIDDEN = /gypsy|gipsy|^barbie$|^bohocore$/;

export interface HashtagFacts {
  evidence?: TagEvidence;
  /** The aesthetics the photos show, each kept only with a reason. */
  aesthetics?: string[];
  /** Never in a hashtag. */
  brand?: string;
}

type Kind = "aesthetic" | "season" | "pattern" | "material" | "color";

/**
 * The hashtags in the seller's order, at most 5; the first 3 are what
 * Mercari and Poshmark take. Only aesthetics the photos show, the season, a
 * pattern, a valuable material, or a shade or colour — the details in that
 * order. Never a brand, never an offensive or wrong-form word.
 */
export function cleanHashtags(raw: unknown, facts: HashtagFacts = {}): string[] {
  const evidence = facts.evidence ?? NO_MARK;
  const allowed = new Set((facts.aesthetics ?? []).map((a) => aestheticOfHashtag(a)).filter(Boolean));
  const brand = hashtagForm(facts.brand ?? "");
  const found: Record<Kind, string[]> = { aesthetic: [], season: [], pattern: [], material: [], color: [] };
  const seen = new Set<string>();
  const seenAesthetic = new Set<string>();
  for (const r of Array.isArray(raw) ? raw : []) {
    let word = hashtagForm(plain(String(r)).replace(/&/g, "and"));
    if (word === "sterling") word = "sterlingsilver";
    if (word === "silver" && !evidence.sterling) word = "silvertone";
    if (!word || FORBIDDEN.test(word)) continue;
    if (brand.length >= 2 && (word === brand || (brand.length >= 4 && word.includes(brand)))) continue;
    let kind: Kind | null = null;
    const aesthetic = aestheticOfHashtag(word);
    if (aesthetic) {
      // Only an aesthetic the photos show, and each one once.
      if (!allowed.has(aesthetic) || seenAesthetic.has(aesthetic)) continue;
      seenAesthetic.add(aesthetic);
      kind = "aesthetic";
    } else if (SEASONS[word]) {
      word = SEASONS[word];
      kind = "season";
    } else if (PATTERNS.has(word)) kind = "pattern";
    else if (word === "gold" && !evidence.karat) {
      word = "goldtone";
      kind = "color";
    } else if (word === "sterlingsilver" && !evidence.sterling) {
      word = "silvertone";
      kind = "color";
    } else if (word === "leather") {
      if (!evidence.genuineLeather) continue;
      kind = "material";
    } else if (VALUABLE.has(word)) kind = "material";
    else if (isColor(word)) kind = "color";
    if (!kind || seen.has(word)) continue;
    seen.add(word);
    found[kind].push(`#${word}`);
  }
  const aesthetics = [...found.aesthetic];
  const details = [...found.pattern, ...found.material, ...found.color];
  const head = aesthetics.splice(0, 2);
  while (head.length < 2 && details.length) head.push(details.shift()!);
  return [...head, ...found.season.slice(0, 1), ...aesthetics, ...details].slice(0, HASHTAG_LIMIT);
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
}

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
  for (const r of Array.isArray(raw) ? raw : []) {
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
    if (/\bgifts?\b/.test(tag) && !facts.isNew) continue;
    // An aesthetic alone is no tag: it goes inside a phrase.
    if (aestheticOfHashtag(tag)) continue;
    const key = sameTagKey(tag);
    if (keys.has(key)) continue;
    keys.add(key);
    out.push(tag);
    if (out.length === ETSY_TAG_LIMIT) break;
  }
  return out;
}

/** What the copy buttons put on the clipboard. */
export const hashtagLine = (tags: string[]) => tags.join(" ");
export const etsyTagLine = (tags: string[]) => tags.join(", ");
