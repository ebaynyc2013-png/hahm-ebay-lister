// The category menu follows her words (Olya, 24 Dec 2026). A pair of
// hairdresser's shears was first written as embroidery scissors; she put the
// title right with her notes, and the menu still offered sewing categories
// only: they were searched for once, from the first words, and never again.
// Now a changed title (or Type) is searched in eBay's own category list, free,
// with no AI, and what it finds joins the same menu. The category itself is
// never changed here: another category refills the fields and costs money, so
// that stays her choice.
//
// Client-safe: no server imports.

import { cardChanges } from "./learn-diff";
import type { CategorySearch, ItemGroup, ListingResult } from "./types";

const words = (s: string | undefined): string[] =>
  (s ?? "")
    .toLowerCase()
    .replace(/['’]s\b/g, "")
    .match(/[\p{L}\p{N}]+/gu) ?? [];
/** "Scissors" and "Scissor", "Brushes" and "Brush" are one word. */
const root = (w: string) => (w.length > 3 ? w.replace(/(?<=ch|sh|ss|x|z)es$|(?<!s)s$/, "") : w);

const typeOf = (l: ListingResult) => (l.item_specifics?.Type || l.item_type || "").trim();

/**
 * A Type the listing no longer speaks of: one of its words stands neither in
 * the title nor in the description ("Embroidery Scissors" on hair shears).
 * The hashtag line does not count: old tags can outlive a correction. Of
 * eBay's joined words ("Drop/Dangle") one is enough.
 */
export function typeIsStale(l: ListingResult, type = typeOf(l)): boolean {
  const kinds = type.split("/").map((k) => words(k).map(root).filter((w) => w.length > 2)).filter((k) => k.length);
  if (!kinds.length) return false;
  const text = (l.description ?? "")
    .split("\n")
    .filter((line) => !line.trim().startsWith("#"))
    .join("\n");
  const said = new Set(words(`${l.title ?? ""}\n${text}`).map(root));
  return kinds.every((k) => k.some((w) => !said.has(w)));
}

/** What eBay's category search is asked: the title, the title without the brand, the Type. */
export function categoryWords(l: ListingResult): string[] {
  const title = (l.title ?? "").replace(/\s+/g, " ").trim();
  if (!title) return [];
  const brand = new Set(words(l.item_specifics?.Brand || l.brand));
  const plain = title.split(" ").filter((w) => !words(w).length || !words(w).every((x) => brand.has(x))).join(" ");
  const type = typeOf(l);
  const all = [title, plain, typeIsStale(l, type) ? "" : type].map((q) => q.trim().slice(0, 180)).filter(Boolean);
  return all.filter((q, i) => all.findIndex((x) => x.toLowerCase() === q.toLowerCase()) === i);
}

const keyOf = (queries: readonly string[]) => queries.join("\n").toLowerCase();

/**
 * The words to search eBay's categories for now, or null when the menu already
 * answers these words: they were searched before, or the draft still reads as
 * it was first written and has eBay's list from then.
 */
export function wordsToSearch(g: ItemGroup): { queries: string[]; key: string } | null {
  const l = g.listing;
  if (!l || !g.preparation || g.postStatus === "posted" || g.postStatus === "posting") return null;
  const queries = categoryWords(l);
  const key = keyOf(queries);
  if (!queries.length || g.categorySearch?.key === key) return null;
  const asWritten = g.learnBase?.title === l.title && (g.learnBase?.item_specifics.Type ?? "") === (l.item_specifics?.Type ?? "");
  if (!g.categorySearch && asWritten && g.preparation.suggestions?.length) return null;
  return { queries, key };
}

/** eBay's answer, kept on the draft for the menu. */
export const categorySearchFrom = (key: string, options: CategorySearch["options"]): CategorySearch => ({
  key,
  options: options.map(({ id, path }) => ({ id, path })),
});

/**
 * The fields a new category starts from: those the listing was first written
 * with, not words the old category put there. What was put right since stays
 * right: before, picking the hairdressing category brought back the first
 * misread brand ("Sportnette") and the Type "Embroidery Scissors". A Type the
 * listing no longer speaks of is left empty for the fill to read again.
 */
export function restartForCategory(g: ItemGroup): { specifics: Record<string, string>; itemType: string } {
  const l = g.listing!;
  const now = l.item_specifics ?? {};
  const specifics = { ...(g.analysisSpecifics ?? now) };
  // Her corrections since the program wrote it; after another category was
  // filled the two lists are not comparable.
  if (g.analysisSpecifics && g.learnBase && g.learnBase.category_id === l.category_id)
    for (const c of cardChanges(g.learnBase, l)?.specifics ?? []) {
      if (now[c.name]?.trim()) specifics[c.name] = now[c.name];
      else delete specifics[c.name];
    }
  // The brand does not depend on the category: the one on the draft is it.
  const brand = now.Brand?.trim() || l.brand?.trim();
  if (brand) specifics.Brand = brand;
  if (specifics.Type && typeIsStale(l, specifics.Type)) delete specifics.Type;
  const itemType = specifics.Type || (l.item_type && !typeIsStale(l, l.item_type) ? l.item_type : "");
  return { specifics, itemType };
}
