// "Update with notes" and the doubt buttons (12 Nov 2026): the written
// listing is corrected from a new fact the seller typed or a choice she
// clicked — TEXT ONLY, no photos, so it costs cents instead of a full
// Re-analyze. The model gets the listing as it stands and the new facts, and
// returns the title, the description, the condition notes and only the item
// specifics that change.
//
// Client-safe: no server imports.

import { tidyConditionNotes } from "./condition-sync";
import { DESCRIPTION_LIMIT, formatDescription, hasHashtagLine, hashtagLineOf, syncHashtagLine } from "./description-format";
import { PAGE_FACTS_LEAD } from "./product-lookup";
import { descriptionWithSizes, titleWithSizes } from "./size-rules";
import { COLOR_SYNONYMS, isChoiceSet, isColorAspect, toAllowedValue } from "./ebay/aspects";
import { isStatement, statementApplies, statementTagPatch, withoutStatementStyle } from "./statement";
import { withoutStudForClips } from "./clip-earrings";
import { withPieceName } from "./jewelry-title";
import type { AspectMeta } from "./ebay/taxonomy";
import type { ListingResult } from "./types";
import { putSizes, sizesKey, sizesStand, typedSizes } from "./typed-sizes";
import type { SellerRule } from "./learn-diff";
import { sellerRulesText } from "./learn";

export const REVISE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  properties: {
    title: { type: "string" },
    description: { type: "string" },
    condition_notes: { type: "string" },
    changed_specifics: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        properties: { name: { type: "string" }, value: { type: "string" } },
        required: ["name", "value"],
      },
    },
    removed_specifics: { type: "array", items: { type: "string" } },
    // A measurement in the new facts can settle a statement piece (15 Nov 2026).
    statement: { type: "string", enum: ["unchanged", "yes", "no"] },
  },
  required: ["title", "description", "condition_notes", "changed_specifics", "removed_specifics", "statement"],
};

export const REVISE_RULES = `You correct an eBay listing that is already written, from new facts the seller gives you. You see no photos — only the listing and her words. Her facts are true; they win over anything in the listing.

Change ONLY what her new facts touch, everywhere they appear: the title, the description, the condition notes and the item specifics. Keep every other word, line and value exactly as it is — her own edits are in there. Never invent a fact she did not give and the listing does not already state.

The rules the listing follows (keep them):
- Title: at most 80 characters, plain words, no punctuation tricks.
- Description: the first line is the title, word for word. Then labeled sections, one blank line between them, at most 920 characters in all; a last line of hashtags (#word #word …), if the listing has one, is the program's — leave it out of what you return, it goes back on by itself. The measurements stand right after the Condition line, one per line, no heading, no bullets: "Length: Approximately 1.5\" (3.8 cm)"; three sides, height first: "Measurements: Approximately 13.5\"H x 16.5\"W x 6.25\"D (34.3 H x 41.9 W x 15.9 D cm)"; two sides without a known height: "Measurements: Approximately 2.75\" x 2\" (7 x 5.1 cm)". The inch mark " right after each number, inches rounded to the nearest quarter, centimetres to one decimal in brackets. Her own numbers stay exactly as she typed them, the other unit is worked out from them: "5.5 x 4.0 cm" is 2.25\" x 1.5\" (5.5 cm x 4.0 cm), never 5.7 x 3.8. Under 1 inch the inches keep two decimals and the millimetres come from the source, never from rounded inches: "Ring top: Approximately 0.31\" (8 mm)". Jewellery with two or three sides: one line named for what is measured, no letters H/W/D, height x width x depth, the unit after every number: "Ring top: Approximately 0.12\" x 0.31\" x 0.08\" (3 mm x 8 mm x 2 mm)". The letter x, never ×.
- Description sections, always in this order (the seller, 16 Nov 2026): the opening sentence, Brand, Condition, the measurements, Size, Color, Material, Stones, Hallmarks (jewellery) or Model (electronics), Details (one paragraph — the closure, fit, chain and bail are in it), Style, then a true closing line. No Occasion, Design, Closure or Type section. Style is the piece's own name (without the brand); the collection only when it has no name of its own. Condition: the exact condition first, then exactly three more sentences (up to five for heavy damage); it assumes everything works unless her facts say otherwise. The maker's colour name: "Color: Pink. The maker calls it Pinkerton."
- Condition notes: one line — the grade and a colon, then the points with "• ": "Excellent pre-owned condition: • A • B • C".
- Item specifics: short values; a measurement is the number and "in" only ("1.5 in"), no "Approximately". When an item is made of two metals, Metal and Base Metal take the one there is most of; the other is named in the title and the description.
- Statement pieces (jewellery; "statement" in the listing says whether this piece is one). Answer "yes" or "no" in "statement" ONLY when the new facts settle it — the seller says so, or they give a measurement: it IS a statement piece with a single stone or pearl 3/8" (1 cm) or larger; a face of many small stones 3/4" (1.9 cm) or larger; a bracelet or cuff 1" (2.5 cm) or wider; a chain 3/8" (1 cm) or wider; a ring top without a big stone 1" (2.5 cm) or larger; a pendant without a big stone 1.5" (3.8 cm) or longer; earrings without a big stone 2" (5.1 cm) long and 1/2" (1.3 cm) wide; measured smaller, it is not one. Otherwise "unchanged". A piece that is not a statement piece carries the words statement, bold, chunky, oversized and massive nowhere; a statement piece takes "Statement" in the Style item specific. The word "Statement" is never in the title.

Return the whole title, the whole description and the whole condition notes (unchanged ones as they are), and in "changed_specifics" ONLY the item specifics whose value changes or that are new; in "removed_specifics" the names of any that are now wrong and have no right value.`;

/** The user turn: the listing as it stands, then her new facts. */
export function reviseMessage(l: ListingResult, facts: string, rules: SellerRule[] = []): string {
  const listing = {
    title: l.title,
    description: l.description,
    condition: l.condition,
    condition_notes: l.condition_notes ?? "",
    brand: l.brand ?? "",
    item_specifics: l.item_specifics ?? {},
    statement: statementApplies(l) ? l.statement?.answer : "not jewellery",
  };
  // Her rules for this kind of item, learned from her corrections — only for
  // what is written anew; the rest of the listing stays as it is (18 Nov 2026).
  const learned = sellerRulesText(rules, REVISE_RULES_INTRO);
  return `THE LISTING AS IT STANDS:\n${JSON.stringify(listing, null, 1)}\n\nTHE SELLER'S NEW FACTS (true — correct the listing from them):\n${facts.trim().slice(0, 2000)}\n\n${learned ? `${learned}\n\n` : ""}Return the corrected listing JSON now.`;
}

const REVISE_RULES_INTRO =
  "THE SELLER'S RULES for this kind of item, learned from her own corrections of earlier listings. Follow them in every word you write or rewrite for her new facts. Do NOT change anything else in the listing to follow them — what her facts do not touch stays exactly as it is.";

export interface Revision {
  title?: string;
  description?: string;
  condition_notes?: string;
  changed_specifics?: { name?: string; value?: string }[];
  removed_specifics?: string[];
  statement?: string;
}

/** The listing patch from a revision, kept to the listing's own rules, and what changed. */
export function applyRevision(
  l: ListingResult,
  r: Revision,
  facts = "",
): { patch: Partial<ListingResult>; changed: string[] } {
  const changed: string[] = [];
  const patch: Partial<ListingResult> = {};
  // A statement piece settled by the new facts (15 Nov 2026); the word is
  // never in a jewellery title either way.
  const jewellery = statementApplies(l);
  // From a product page, only a measurement on it settles it — never its
  // section name (29 Nov 2026). Her own words settle it as before.
  const pageFacts = facts.trimStart().startsWith(PAGE_FACTS_LEAD);
  const measured = /\d\s*(?:"|”|in\b|inch|cm\b|mm\b)/i.test(facts);
  if (
    jewellery &&
    (r.statement === "yes" || r.statement === "no") &&
    r.statement !== l.statement?.answer &&
    (!pageFacts || measured)
  ) {
    patch.statement = { answer: r.statement, measure: "the seller's new facts" };
    changed.push(`Statement: ${r.statement === "yes" ? "Yes" : "No"}`);
  }
  const statementNow = { statement: patch.statement ?? l.statement };
  const rawTitle = String(r.title ?? "").trim();
  // The one shared way to the final title (12 Dec 2026): every rule of the
  // first writing — before, "Womens" and "NWT" came back here. Her own typed
  // facts may allow "Vintage"; a store page's never do.
  const notes = pageFacts ? (l.seller_notes ?? "") : `${l.seller_notes ?? ""}\n${facts}`;
  // The piece's own name from the brand's page goes into a jewellery title
  // (the seller, 12 Dec 2026: "Elegant Sparkle" reached the specifics only).
  const pieceName = pageFacts ? (facts.match(/^The piece's own name on the page:\s*(.+)$/m)?.[1] ?? "") : "";
  const named = pieceName ? withPieceName(rawTitle || l.title, { ...l, ...statementNow }, pieceName) : rawTitle;
  const title = named ? titleWithSizes(named, { ...l, ...statementNow }, notes) : named;
  if (title && title !== l.title) {
    patch.title = title;
    changed.push("Title");
  }
  const finalTitle = patch.title ?? l.title;
  if (typeof r.description === "string" && r.description.trim()) {
    // The first line is the title, word for word — the same guarantee the
    // first writing has.
    const lines = r.description.replace(/\r\n?/g, "\n").trim().split("\n");
    const body = lines.slice(1).join("\n").trim();
    const sized = descriptionWithSizes(body ? `${finalTitle}\n\n${body}` : finalTitle, { ...l, title: finalTitle });
    // Room is left for the hashtag line that goes back on last (12 Dec 2026).
    const lineLen = hasHashtagLine(l.description) ? hashtagLineOf(l.hashtags).length : 0;
    const text = formatDescription(sized, DESCRIPTION_LIMIT - (lineLen ? lineLen + 2 : 0), l.brand ?? "").text;
    if (text !== l.description) {
      patch.description = text;
      changed.push("Description");
    }
  }
  if (typeof r.condition_notes === "string" && r.condition_notes.trim()) {
    const notes = tidyConditionNotes(r.condition_notes, l.condition);
    if (notes !== (l.condition_notes ?? "")) {
      patch.condition_notes = notes;
      changed.push("Condition notes");
    }
  }
  const specifics = { ...(l.item_specifics ?? {}) };
  let specificsChanged = false;
  const keyOf = (name: string) =>
    Object.keys(specifics).find((k) => k.toLowerCase() === name.toLowerCase()) ?? name;
  for (const c of r.changed_specifics ?? []) {
    const name = String(c?.name ?? "").trim();
    const value = String(c?.value ?? "").trim();
    if (!name || !value || name.length > 100 || value.length > 500) continue;
    const key = keyOf(name);
    if (specifics[key] === value) continue;
    changed.push(specifics[key] ? `${key}: ${specifics[key]} → ${value}` : `${key}: ${value}`);
    specifics[key] = value;
    specificsChanged = true;
  }
  for (const name of r.removed_specifics ?? []) {
    const key = keyOf(String(name ?? ""));
    if (key in specifics && !/^brand$/i.test(key)) {
      changed.push(`${key} removed`);
      delete specifics[key];
      specificsChanged = true;
    }
  }
  if (jewellery && !isStatement(statementNow)) {
    const kept = withoutStatementStyle(specifics);
    if (Object.keys(kept).length !== Object.keys(specifics).length || Object.entries(kept).some(([k, v]) => specifics[k] !== v)) {
      changed.push("Style: Statement removed");
      for (const k of Object.keys(specifics)) delete specifics[k];
      Object.assign(specifics, kept);
      specificsChanged = true;
    }
  }
  // Clip-on earrings are never Style "Stud" (the seller, 16 Nov 2026).
  const noStud = withoutStudForClips(specifics, { ...l, title: finalTitle });
  if (Object.keys(noStud).length !== Object.keys(specifics).length || Object.entries(noStud).some(([k, v]) => specifics[k] !== v)) {
    changed.push("Style: Stud removed (clip-on earrings)");
    for (const k of Object.keys(specifics)) delete specifics[k];
    Object.assign(specifics, noStud);
    specificsChanged = true;
  }
  if (specificsChanged) patch.item_specifics = specifics;
  // The tags follow: a statement hashtag, or no big-piece word.
  if (jewellery) {
    const tags = statementTagPatch(l, statementNow.statement);
    Object.assign(patch, tags);
    if (tags.hashtags || tags.etsy_tags) changed.push("Tags");
  }
  // The description's last line is the hashtags as they now stand.
  const descNow = patch.description ?? l.description;
  if (descNow && hasHashtagLine(l.description)) {
    const synced = syncHashtagLine(descNow, patch.hashtags ?? l.hashtags);
    if (synced !== l.description) {
      patch.description = synced;
      if (!changed.includes("Description")) changed.push("Description");
    } else delete patch.description;
  }
  // Her size is the size (Olya, 24 Dec 2026): the one in her new facts; or,
  // when these facts give none or come from a store's page, the one from her
  // Notes that already stood in the description.
  const typed = pageFacts ? [] : typedSizes(facts);
  const noted = typedSizes(l.seller_notes);
  const hers = typed.length ? typed : noted.length && sizesStand(l, noted) ? noted : [];
  if (hers.length) {
    const r = putSizes({ ...l, ...patch }, hers);
    Object.assign(patch, r.patch);
    if (typed.length && r.put.length) patch.notes_sizes = sizesKey(typed);
    if (r.patch.statement) changed.push("Statement: please check");
    const say = (key: "title" | "description", line: string) => {
      if (patch[key] === l[key]) delete patch[key];
      const at = changed.indexOf(line);
      if (patch[key] === undefined && at >= 0) changed.splice(at, 1);
      else if (patch[key] !== undefined && at < 0) changed.push(line);
    };
    say("title", "Title");
    say("description", "Description");
    for (const [k, v] of Object.entries(r.patch.item_specifics ?? {})) {
      const line = changed.findIndex((c) => c.startsWith(`${k}: `));
      const now = `${k}: ${l.item_specifics?.[k] ? `${l.item_specifics[k]} → ` : ""}${v}`;
      if (l.item_specifics?.[k] === v) {
        if (line >= 0) changed.splice(line, 1);
      } else if (line >= 0) changed[line] = now;
      else changed.push(now);
    }
  }
  return { patch, changed };
}

/**
 * The fields eBay gives a list for take a word from that list (13 Nov 2026:
 * "navy blue" in her notes put Color "Navy Blue" into the item specifics,
 * while eBay's Color list has only "Blue"). Her words stay in the title and
 * the description; the field gets eBay's word. A value with no word on the
 * list is not applied, and the message says so.
 */
export function snapRevisionToLists(
  before: ListingResult,
  rev: { patch: Partial<ListingResult>; changed: string[] },
  aspects: AspectMeta[] | undefined,
): { patch: Partial<ListingResult>; changed: string[] } {
  const next = rev.patch.item_specifics;
  if (!next || !aspects?.length) return rev;
  const old = before.item_specifics ?? {};
  const specifics = { ...next };
  let changed = [...rev.changed];
  const say = (key: string, line: string | null) => {
    changed = changed.filter((c) => !c.toLowerCase().startsWith(`${key.toLowerCase()}:`) && c !== `${key} removed`);
    if (line) changed.push(line);
  };
  for (const [key, value] of Object.entries(next)) {
    if (old[key] === value) continue;
    const a = aspects.find((x) => x.name.toLowerCase() === key.toLowerCase());
    if (!a || !a.values.length) continue;
    if (!(a.mode === "SELECTION_ONLY" || isChoiceSet(a))) continue;
    const synonyms = isColorAspect(a.name) ? COLOR_SYNONYMS : undefined;
    const words = [
      ...new Set(
        String(value)
          .split(" | ")
          .map((v) => toAllowedValue(v.trim(), a.values, synonyms))
          .filter((v): v is string => Boolean(v)),
      ),
    ];
    const was = old[key];
    if (!words.length) {
      // Not eBay's word: the field keeps what it had.
      if (was) specifics[key] = was;
      else delete specifics[key];
      say(key, `${key}: "${value}" is not on eBay's list — ${was ? `kept ${was}` : "left empty"}`);
      continue;
    }
    const word = words.join(" | ");
    if (word === value) continue;
    specifics[key] = word;
    say(key, word === was ? `${key} stays ${word} (eBay's word for ${value})` : `${key}: ${was ? `${was} → ` : ""}${word} (eBay's word for ${value})`);
  }
  const same =
    Object.keys(specifics).length === Object.keys(old).length &&
    Object.entries(specifics).every(([k, v]) => old[k] === v);
  const patch = { ...rev.patch };
  if (same) delete patch.item_specifics;
  else patch.item_specifics = specifics;
  return { patch, changed };
}
