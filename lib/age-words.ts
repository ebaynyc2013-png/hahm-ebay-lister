// "Vintage" and "Antique" only where the seller said so — her rules (31 Oct
// and 6 Nov 2026) made sure by the program as well as asked of the AI (12 Dec
// 2026: a hand mirror came out "Antique Gold …", two powder compacts and a
// pair of scissors "Vintage" / "Excellent vintage condition" with nothing
// from her). A wrong age word brings a not-as-described return.
//
//   - Vintage: her photographed note (source "note"), her tick on "Possible
//     vintage", or her typed Notes saying vintage.
//   - Antique: her typed Notes saying antique, or Antique = Yes (which the AI
//     gives only from her note).
//   - "Antique gold", "antique brass"… is a finish, but a buyer reads it as
//     age: it becomes "gold tone", "brass tone".
//   - A material stamp is not a maker: "Carbo Inox", "Inox", "Rostfrei",
//     "Ice Tempered" never open a title that has no brand.
//
// Client-safe: no server imports.

import { hasHashtagLine, syncHashtagLine } from "./description-format";
import type { ListingResult } from "./types";
import { isVintage } from "./vintage";

const says = (text: string | undefined, word: string) => new RegExp(`\\b${word}\\b`, "i").test(text ?? "");

export function vintageAllowed(l: Pick<ListingResult, "vintage">, sellerNotes?: string): boolean {
  return isVintage(l) || says(sellerNotes, "vintage");
}

export function antiqueAllowed(l: Pick<ListingResult, "item_specifics">, sellerNotes?: string): boolean {
  return says(sellerNotes, "antique") || /^yes$/i.test(String(l.item_specifics?.Antique ?? "").trim());
}

const FINISH = /\bantique([\s-]+)(gold|silver|brass|bronze|copper|white|ivory)(?:[\s-]+tone)?\b/gi;

/** "Antique Gold" → "Gold Tone", "antique brass tone" → "brass tone". */
export function finishWithoutAntique(text: string): string {
  return String(text ?? "").replace(FINISH, (m: string, _sp: string, metal: string) => {
    // "Antique Gold" (a title's case) → "Gold Tone"; "Antique gold tone"
    // opening a sentence → "Gold tone"; "antique gold" → "gold tone".
    const titleCase = metal[0] === metal[0].toUpperCase();
    const first = m[0] === m[0].toUpperCase() ? metal[0].toUpperCase() + metal.slice(1) : metal;
    return `${first} ${titleCase ? "Tone" : "tone"}`;
  });
}

/**
 * The word taken out where it describes something ("This vintage compact",
 * "Vintage Gold Compact"); a sentence it opened starts with a capital again.
 */
export function withoutAgeWord(text: string, word: "vintage" | "antique"): string {
  let s = String(text ?? "");
  // Opening a sentence or a line: drop it and capitalise what follows.
  s = s.replace(new RegExp(`(^|[.!?]\\s+|\\n\\s*)${word}\\s+([a-zA-Z])`, "gi"), (_m, start: string, c: string) => start + c.toUpperCase());
  // Anywhere else, before another word.
  s = s.replace(new RegExp(`\\s${word}\\s+(?=[a-zA-Z])`, "gi"), " ");
  return s;
}

/** A tag without the word: "#vintagecompact" → "#compact", "vintage compact" → "compact". */
function tagWithout(tag: string, word: string): string {
  return tag.replace(new RegExp(word, "gi"), "").replace(/\s+/g, " ").trim();
}

function cleanTags(tags: string[] | undefined, word: string): string[] | undefined {
  if (!Array.isArray(tags)) return tags;
  const out: string[] = [];
  for (const t of tags) {
    const x = tagWithout(t, word);
    if (x && x !== "#" && !out.some((o) => o.toLowerCase() === x.toLowerCase())) out.push(x);
  }
  return out;
}

const STAMP_LEAD =
  /^(?:(?:carbo\s+inox|acciaio\s+inox|inox(?:ydable)?|rostfrei|ice[\s-]+tempered|inossidabile)\b[\s,-]*)+/i;

/** A title with no brand never opens with a steel or temper stamp. */
export function titleWithoutStampLead(title: string, brand?: string): string {
  const b = String(brand ?? "").trim();
  if (b && !/^unbranded$/i.test(b)) return title;
  const t = String(title ?? "").trim();
  const out = t.replace(STAMP_LEAD, "").trim();
  return out || t;
}

/** The title alone, as ageWordsOut leaves it — nothing else is changed. */
export function titleWithoutAgeWords(l: ListingResult, sellerNotes?: string): string {
  const copy: ListingResult = { ...l, hashtags: undefined, etsy_tags: undefined, description: "", condition_notes: "" };
  ageWordsOut(copy, sellerNotes);
  return copy.title ?? "";
}

/**
 * Every age word the seller did not give taken out of the title, the
 * condition notes, the description and the tags; returns what changed.
 */
export function ageWordsOut(l: ListingResult, sellerNotes?: string): string[] {
  const changed: string[] = [];
  // The hashtag line comes off first and goes back last, as the hashtags
  // then stand: "#vintage" in it is a tag, not a word of the text.
  const descBefore = l.description;
  if (typeof l.description === "string" && l.description) l.description = syncHashtagLine(l.description, []);
  const set = (key: "title" | "condition_notes" | "description", value: string) => {
    if (value !== (l[key] ?? "")) {
      (l as unknown as Record<string, unknown>)[key] = value;
      if (!changed.includes(key)) changed.push(key);
    }
  };
  if (!antiqueAllowed(l, sellerNotes)) {
    for (const key of ["title", "condition_notes", "description"] as const) {
      const v = l[key];
      if (typeof v === "string") set(key, withoutAgeWord(finishWithoutAntique(v), "antique"));
    }
    l.hashtags = cleanTags(l.hashtags, "antique") ?? l.hashtags;
    l.etsy_tags = cleanTags(l.etsy_tags, "antique") ?? l.etsy_tags;
  }
  if (!vintageAllowed(l, sellerNotes)) {
    for (const key of ["title", "condition_notes", "description"] as const) {
      const v = l[key];
      if (typeof v !== "string") continue;
      set(key, withoutAgeWord(v.replace(/\bvintage condition\b/gi, (m) => (m[0] === "V" ? "Pre-owned condition" : "pre-owned condition")), "vintage"));
    }
    l.hashtags = cleanTags(l.hashtags, "vintage") ?? l.hashtags;
    l.etsy_tags = cleanTags(l.etsy_tags, "vintage") ?? l.etsy_tags;
  }
  const stampless = titleWithoutStampLead(l.title ?? "", l.brand);
  set("title", stampless);
  // The description's last line follows the hashtags (12 Dec 2026).
  if (typeof l.description === "string" && l.description && descBefore && hasHashtagLine(descBefore)) {
    l.description = syncHashtagLine(l.description, l.hashtags);
    if (l.description !== descBefore && !changed.includes("description")) changed.push("description");
  }
  return changed;
}
