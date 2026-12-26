// The similar eBay listings under Price stay while she works on the draft
// (Olya, 24 Dec 2026: "он мне не дает ссылки на похожие вещи"). Before, any
// edit, even of the price, threw the list away and nothing brought it back.
//
// Now the list belongs to the words it was found by. Another price, note or
// description keeps it. Another title, brand, type, size, model or new/used
// makes it old: it stays on screen until eBay answers the new words, free and
// with no AI, and only then changes. The price itself is never touched.
//
// Client-safe: no server imports.

import type { ItemGroup, ListingResult } from "./types";

const plain = (v: unknown) => String(v ?? "").toLowerCase().replace(/\s+/g, " ").trim();

/** What eBay is asked by; the same words need no second search. */
export function similarKey(l: ListingResult): string {
  const s = l.item_specifics ?? {};
  return [l.title, l.brand, l.item_type, l.size, s.Model, s.MPN, s.UPC, /^new/i.test(String(l.condition ?? "")) ? "new" : "used"]
    .map(plain)
    .join("\n");
}

/** The words to search by now, or null when the list on the draft is theirs. */
export function similarToSearch(g: ItemGroup): string | null {
  const l = g.listing;
  if (!l || !plain(l.title) || g.status !== "done" || g.postStatus === "posted" || g.postStatus === "posting") return null;
  const key = similarKey(l);
  return g.comps && g.compsFor === key ? null : key;
}
