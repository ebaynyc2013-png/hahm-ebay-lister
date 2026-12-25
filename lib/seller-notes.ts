// What the seller typed in the item's Notes box (12 Nov 2026): facts she
// knows that the photos may not show — "copper flower, bronze disc", "zipper
// works", "bought in 1985". Sent with the photos, after them, so the photo
// numbers stay the item's own.

export const SELLER_NOTES_RULES = `THE SELLER'S TYPED NOTES — when the photos are followed by a block headed "THE SELLER'S NOTES FOR THIS ITEM", those are her own words about this item. They count exactly like her photographed note: a fact she states there is true — the metal, the material, the age, a measurement, what works — and it wins over a screenshot of another listing and over anything the photos only suggest; a size she typed wins over a ruler or tape in a photo too, and her numbers stay exactly as she typed them. Use every fact in them where it belongs: the title, the description, the condition notes and the item specifics (a specific from them: basis "label", quote her words exactly, photoIndices []). Never add to them, and never write that a fact came from her notes. When her notes and a screenshot or a label disagree, follow her notes and report the disagreement in "doubts".`;

export function sellerNotesBlocks(notes: string | undefined): { type: "text"; text: string }[] {
  const n = String(notes ?? "").trim();
  if (!n) return [];
  return [
    {
      type: "text",
      text: `THE SELLER'S NOTES FOR THIS ITEM (typed by her — facts she knows):\n${n.slice(0, 2000)}`,
    },
  ];
}

// ---------------------------------------------------------------------------
// What her Notes say the item is NOT (the seller, 12 Dec 2026): "TOUS
// eyeglass case, not a jewelry box" came back titled as a case, but its
// category, type, price search and tags still said jewelry box. The AI now
// says what the item is first; this is the program's own check after it.

const STOP = new Set(["the", "and", "for", "with"]);
const norm = (s: string) => s.toLowerCase().replace(/jewellery/g, "jewelry");

/** The things her Notes say it is not: "not a jewelry box" → ["jewelry box"]. */
export function notThings(notes: string | undefined): string[] {
  const out: string[] = [];
  const re = /\bnot\s+(?:an?\s+|the\s+)?([a-z][a-z' -]{2,40}?)(?=\s*(?:[,.;!?)\n]|\bbut\b|\band\b|$))/gi;
  for (const m of String(notes ?? "").matchAll(re)) {
    const thing = m[1].trim();
    // "not sure of the year", "not working": a state, not a thing it is not.
    if (thing && !/^(?:sure|working|included|real|original|authentic|used|new|worn|tested|known|marked|signed|much|very|too)\b/i.test(thing)) out.push(thing);
  }
  return out;
}

/** The words that must all be there for a text to name the thing ("jewelry", "box"). */
function thingWords(thing: string): string[] {
  return norm(thing)
    .split(/[^a-z]+/)
    .filter((w) => w.length >= 3 && !STOP.has(w));
}

/** Does this text name the thing? "#jewelrygiftbox" and "pink jewelry box" name "jewelry box". */
export function namesThing(text: unknown, thing: string): boolean {
  const words = thingWords(thing);
  if (!words.length) return false;
  const t = norm(String(text ?? ""));
  return words.every((w) => t.includes(w));
}

/** What her Notes say it IS: "TOUS eyeglass case, not a jewelry box" → "eyeglass case". */
export function notesIsThing(notes: string | undefined, brand = ""): string {
  const n = String(notes ?? "").trim();
  const m = n.match(/^([^,.;\n]+?)\s*(?:,|;|-|–)?\s*\bnot\s+(?:an?\s+|the\s+)?/i);
  if (!m) return "";
  let s = m[1];
  const b = brand.trim();
  if (b) s = s.replace(new RegExp(`\\b${b.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i"), "");
  s = s.replace(/^(?:it'?s|it is|this is|is)\s+(?:an?\s+)?/i, "").replace(/\s+/g, " ").trim();
  return /\bnot\b/i.test(s) ? "" : s;
}

const titleWords = (s: string) => s.replace(/\b[a-z]/g, (c) => c.toUpperCase());

interface IdentityFields {
  brand?: string;
  category?: string;
  category_hint?: string;
  item_type?: string;
  item_specifics?: Record<string, string>;
  search_terms?: string[];
  seo_keywords?: string[];
  hashtags?: string[];
  etsy_tags?: string[];
}

/**
 * Nothing names what her Notes say the item is not. The item word comes from
 * what the AI said it is, or from her own words before "not". Returns the
 * fields it changed. Free — no AI.
 */
export function notesIdentityFix(l: IdentityFields, notes: string | undefined, whatItIs = ""): string[] {
  const nots = notThings(notes);
  if (!nots.length) return [];
  const isNot = (s: unknown) => nots.some((x) => namesThing(s, x));
  const brand = String(l.brand ?? "").trim();
  const what = [whatItIs.trim(), notesIsThing(notes, brand)].find((w) => w && !isNot(w)) ?? "";
  const changed: string[] = [];
  if (what) {
    const item = titleWords(what);
    if (isNot(l.item_type)) { l.item_type = item; changed.push("item_type"); }
    if (isNot(l.category_hint)) { l.category_hint = [brand, what].filter(Boolean).join(" "); changed.push("category_hint"); }
    if (isNot(l.category)) { l.category = item; changed.push("category"); }
    const type = l.item_specifics?.Type;
    if (type && isNot(type)) { l.item_specifics = { ...l.item_specifics, Type: item }; changed.push("Type"); }
  }
  const lists = ["search_terms", "seo_keywords", "hashtags", "etsy_tags"] as const;
  for (const key of lists) {
    const xs = l[key];
    if (!Array.isArray(xs)) continue;
    const kept = xs.filter((x) => !isNot(x));
    if (kept.length === xs.length) continue;
    if (what && (key === "search_terms" || key === "seo_keywords")) {
      const add = [brand, what].filter(Boolean).join(" ");
      if (!kept.some((k) => k.toLowerCase() === add.toLowerCase())) kept.unshift(add);
    }
    if (what && key === "hashtags") {
      const tag = `#${what.toLowerCase().replace(/[^a-z0-9]/g, "")}`;
      if (!kept.includes(tag)) kept.unshift(tag);
    }
    if (what && key === "etsy_tags" && what.length <= 20) {
      if (!kept.some((k) => k.toLowerCase() === what.toLowerCase())) kept.unshift(what.toLowerCase());
    }
    l[key] = kept.slice(0, xs.length);
    changed.push(key);
  }
  return changed;
}
