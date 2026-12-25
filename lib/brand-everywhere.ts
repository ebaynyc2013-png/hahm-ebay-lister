// The brand the seller types goes everywhere the listing names it (Olya, 24
// Dec 2026: she typed "Carolyn Pollack" in Brand and neither the title nor the
// description followed). Free: plain code, no AI. The same for the buttons of
// the "not sure" box, so a brand she picks and a brand she types end up alike.
//
// Client-safe: no server imports.

import { fitByFormula, brandCase, symbolsAndMarkers } from "./title-formula";
import { aestheticTail } from "./title-fit";
import { descriptionWithTitle } from "./title-line";
import type { ListingResult } from "./types";

const LIMIT = 80;
const NO_MAKER = /^(?:unbranded|unknown|no\s+brand|none|n\/?a|does not apply)$/i;
const HANDMADE = /^hand[\s-]?made$/i;

const clean = (s: unknown) => String(s ?? "").replace(/\s+/g, " ").trim();

/** A maker's name — not empty, "Unbranded" or "Handmade". */
export function isBrandName(brand: unknown): boolean {
  const b = clean(brand);
  return Boolean(b) && !NO_MAKER.test(b) && !HANDMADE.test(b);
}

/** The brand as her titles write it: "Dkny", "Tiffany and Co." */
export function brandForTitle(brand: string): string {
  const b = clean(brand);
  return brandCase(symbolsAndMarkers(b, b), b);
}

const pattern = (name: string, flags: string) =>
  new RegExp(
    `(?<![\\p{L}\\p{N}])${name
      .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
      .replace(/\s+/g, "\\s+")}(?![\\p{L}\\p{N}])`,
    flags,
  );

/** The ways one brand is written in a title or a text, the longest first. */
function forms(brand: string): string[] {
  const b = clean(brand);
  const all = [b, b.replace(/\s*&\s*/g, " and "), b.replace(/['’]/g, ""), brandForTitle(b)];
  return [...new Set(all)].filter(Boolean).sort((x, y) => y.length - x.length);
}

const names = (text: string, brand: string) => forms(brand).some((f) => pattern(f, "iu").test(text));

/**
 * `from` becomes `to` in the text; "" takes the name out. A place that already
 * says the new brand ("Tiffany" → "Tiffany & Co.") is left as it is.
 */
function swapName(text: string, from: string, to: string, flags: string): string {
  const kept: string[] = [];
  const keep = (m: string) => {
    kept.push(m);
    return `\u0000${kept.length - 1}\u0000`;
  };
  let t = text;
  // The longer name first: "Pollack Relios" → "Pollack" must still find itself.
  if (to && !names(from, to))
    for (const f of forms(to)) t = t.replace(pattern(f, "giu"), keep);
  for (const f of forms(from)) {
    if (to) {
      // "A Tiffany ring" → "An Anne Klein ring".
      t = t.replace(new RegExp(`\\b([Aa])n?\\s+(?=${pattern(f, "u").source})`, "gu"), (_m, a: string) =>
        `${a}${/^[aeiou]/i.test(to) ? "n" : ""} `,
      );
      t = t.replace(pattern(f, flags), () => keep(to));
    } else {
      t = t
        .replace(new RegExp(`\\s+(?:by|from)\\s+${pattern(f, "u").source}`, flags), "")
        .replace(new RegExp(`${pattern(f, flags).source}(?:['’]s)?[ \\t]*`, flags), "");
    }
  }
  t = t.replace(/\u0000(\d+)\u0000/g, (_m, i) => kept[Number(i)]);
  return t.replace(/[ \t]{2,}/g, " ").trim();
}

const lastWord = (s: unknown) => (clean(s).split(" ").pop() ?? "").toLowerCase().replace(/[^a-z0-9-]/g, "");
const wordKey = (w: string) => w.toLowerCase().replace(/[^a-z0-9.-]/g, "");
const PLAIN_KEEP =
  /^(?:sterling|silver|gold|tone|plated|filled|vermeil|platinum|brass|copper|size|us|eu|uk|it|xxs|xs|s|m|l|xl|xxl|small|medium|large|x-small|x-large|vintage|lot|set|of|and|damaged|for|parts|[\d.]+k?)$/;

// Half of these says something untrue: a "Long Sleeve" tee is not a long tee,
// "Gold Tone" is not gold. When the second word went, the first goes too.
const PAIR = /(\S+)\s+(sleeves?|neck|breasted|waist|rise|leg|shoulder|toe|heel|hem|length|tone|plated|filled)(?=\s|$)/gi;

function withoutHalfPairs(before: string, after: string, l: ListingResult): string {
  let t = after;
  for (const [pair, first] of before.matchAll(PAIR))
    if (!pattern(pair, "iu").test(t)) t = t.replace(pattern(first, "iu"), " ").replace(/\s{2,}/g, " ").trim();
  // Room left by the pair: her aesthetic comes back when it fits.
  if (t !== after)
    for (const tail of aestheticTail(before, l))
      if (!names(t, tail) && t.length + tail.length <= LIMIT) t += tail;
  return t;
}

/**
 * Room for the brand in a full title. Her own order first (title-formula): the
 * details, the aesthetic, the word "Size", the full size word. The brand, the
 * item word and the size never go; when they would, describing words before
 * the item word go instead. If even that is not enough the title stays over 80
 * and the card says by how much — nothing important is cut quietly.
 */
function fitWithBrand(title: string, l: ListingResult): string {
  if (title.length <= LIMIT) return title;
  const item = lastWord(l.item_type);
  const has = (t: string, w: string) => t.split(" ").some((x) => wordKey(x) === w);
  const brand = brandForTitle(l.brand ?? "");
  const whole = (t: string) =>
    t.length <= LIMIT && (!brand || names(t, brand)) && (!item || !has(title, item) || has(t, item));
  const byFormula = withoutHalfPairs(title, fitByFormula(title, l, LIMIT), l);
  if (item && has(title, item) && whole(byFormula)) return byFormula;
  const keep = new Set(
    `${l.item_type ?? ""} ${brand} ${l.brand ?? ""} ${l.material ?? ""} ${l.size ?? ""} ${l.color ?? ""}`
      .split(/\s+/)
      .map(wordKey)
      .filter(Boolean),
  );
  const words = title.split(" ");
  let i = item ? words.map(wordKey).lastIndexOf(item) - 1 : words.length - 1;
  for (; i >= 1 && words.join(" ").length > LIMIT; i--) {
    const w = wordKey(words[i]);
    if (!keep.has(w) && !PLAIN_KEEP.test(w)) words.splice(i, 1);
  }
  const shorter = withoutHalfPairs(title, words.join(" "), l);
  if (whole(shorter)) return shorter;
  // No item word to hold on to: whole words from the end, as everywhere.
  if (!(item && has(title, item)) && whole(byFormula)) return byFormula;
  return title;
}

/** The title with `brand` where `oldBrand` stood, or first (after "Vintage 90s"). */
export function titleWithBrand(l: ListingResult, oldBrand: string, brand: string): string {
  const title = clean(l.title);
  const old = clean(oldBrand);
  const name = clean(brand);
  const next = { ...l, brand: name };
  if (!title) return String(l.title ?? "");
  const wanted = isBrandName(name) ? brandForTitle(name) : "";
  const oldIsName = isBrandName(old) || HANDMADE.test(old);
  let t = title;
  if (oldIsName && old !== name && names(t, old)) t = swapName(t, old, wanted, "iu");
  // "Handmade" is a word buyers look for, but it never pushes others out.
  const put = wanted || (HANDMADE.test(name) ? "Handmade" : "");
  if (put && !names(t, put)) {
    const lead = t.match(/^vintage(?:\s+(?:\d0s|y2k|\d{4}s))?(?:\s+|$)/i)?.[0] ?? "";
    const withName = `${lead}${put} ${t.slice(lead.length)}`.trim();
    if (wanted || withName.length <= LIMIT) t = withName;
  }
  if (t === title) return String(l.title ?? "");
  // A title she herself left over 80 is hers to shorten.
  return title.length > LIMIT ? t : fitWithBrand(t, next);
}

// Lines that quote what is on the piece, not what the listing calls it.
const QUOTES_THE_PIECE = /^\s*(?:hallmarks?|marks?|markings?|stamps?|labels?|tags?|etsy tags?)\s*:/i;
const HASHTAGS = /^\s*(?:#[\p{L}\p{N}_]+[\s,]*)+$/u;
const BRAND_LINE = /^\s*brand\s*:/i;

/** The description: its first line the new title, its Brand line, and the old name in its sentences. */
export function descriptionWithBrand(
  description: string,
  titles: { old: string; now: string },
  oldBrand: string,
  brand: string,
): string {
  const before = String(description ?? "");
  if (!before.trim()) return before;
  const old = clean(oldBrand);
  const name = clean(brand);
  const lines = descriptionWithTitle(before, titles.old, titles.now).split(/\r?\n/);
  const first = lines.findIndex((x) => x.trim());
  if (isBrandName(old) && old !== name)
    for (let i = 0; i < lines.length; i++) {
      if (i === first || BRAND_LINE.test(lines[i]) || QUOTES_THE_PIECE.test(lines[i]) || HASHTAGS.test(lines[i])) continue;
      if (!forms(old).some((f) => pattern(f, "u").test(lines[i]))) continue;
      const said = swapName(lines[i], old, isBrandName(name) ? name : "", "gu");
      lines[i] = isBrandName(name) ? said : said.replace(/^[a-z]/, (c) => c.toUpperCase());
    }
  const at = lines.findIndex((x) => BRAND_LINE.test(x));
  if (at >= 0) {
    if (name) lines[at] = `Brand: ${name}`;
    else lines.splice(at, 1);
  } else if (name) {
    // Her order: the opening sentence, Brand, Condition.
    const condition = lines.findIndex((x) => /^\s*condition\s*:/i.test(x));
    lines.splice(condition > first ? condition : first + 1, 0, "", `Brand: ${name}`, "");
  }
  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

/** The title and the description with the brand she typed or picked. */
export function brandEverywhere(
  l: ListingResult,
  oldBrand: string,
  brand: string,
): Pick<ListingResult, "title" | "description"> {
  const title = titleWithBrand(l, oldBrand, brand);
  return {
    title,
    description: descriptionWithBrand(l.description ?? "", { old: l.title ?? "", now: title }, oldBrand, brand),
  };
}

type Texts = { title: string; description: string; brand: string };

/**
 * One go at the Brand field. The texts are always worked out from how they
 * were before she began, so a half-typed or wrong name put in on the way
 * leaves no trace, and words that made room for a longer name come back.
 */
export interface BrandEdit {
  before: Texts;
  /** What the last go put in; absent until the first one. */
  after?: Texts;
  /** She typed since the last go. */
  typing: boolean;
}

const textsOf = (l: ListingResult): Texts => ({
  title: l.title ?? "",
  description: l.description ?? "",
  brand: l.item_specifics?.Brand ?? l.brand ?? "",
});
const sameTexts = (a: Texts, b: Texts) => a.title === b.title && a.description === b.description;

/** She types in Brand; `l` is the listing just before this keystroke. */
export function typingBrand(edit: BrandEdit | null, l: ListingResult): BrandEdit {
  const now = textsOf(l);
  if (edit?.typing) return edit;
  if (edit?.after && sameTexts(edit.after, now) && edit.after.brand === now.brand) return { ...edit, typing: true };
  return { before: now, typing: true };
}

/** She stopped: the patch for the title and the description, or null when nothing changes. */
export function brandTyped(
  edit: BrandEdit | null,
  l: ListingResult,
): { edit: BrandEdit | null; patch: Partial<ListingResult> | null } {
  if (!edit?.typing) return { edit, patch: null };
  const now = textsOf(l);
  // Something else changed the texts meanwhile: those words stay.
  const untouched = sameTexts(edit.after ?? edit.before, now);
  const before = untouched ? edit.before : { ...now, brand: edit.after?.brand ?? edit.before.brand };
  const next = brandEverywhere({ ...l, title: before.title, description: before.description }, before.brand, now.brand);
  const after: Texts = { title: next.title ?? "", description: next.description ?? "", brand: now.brand };
  return {
    edit: { before, after, typing: false },
    patch: sameTexts(after, now) ? null : { title: after.title, description: after.description },
  };
}
