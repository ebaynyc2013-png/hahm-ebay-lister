import { boundedFetch } from "@/lib/network";
// eBay's own search by photo (Olya, 26 Dec 2026: "чтобы на такую же модель
// находил"). Her Michael Kors pumps carry no model name anywhere, so words
// found any black suede pumps. By photo eBay found the very model, "Horton",
// in brown. Free, with the keys the program has; it counts to the same daily
// 5,000 calls as the other searches.
//
// What is found looks like hers. That is no proof of the same model: "Shirley"
// with a square crystal buckle came first for her oval buckle. So these are
// shown with their pictures, to compare, and only a name or a number in the
// title makes a listing "the same model".

import { EBAY_CURRENCY, EBAY_MARKETPLACE_ID } from "./config";
import { categoryAspects } from "./taxonomy";
import { brandSpellings, isHerKind, isOwnListing, otherLabel, otherWorth, titleWords, type MatchProfile } from "./price-match";
import type { ListingResult } from "@/lib/types";

const SEARCH_BY_IMAGE = "https://api.ebay.com/buy/browse/v1/item_summary/search_by_image";
/** eBay gives up to 200; without her brand in the filter most are other brands. */
const PER_PHOTO = 200;
/** Fewer than this in her category: ask once more in all of eBay. */
const TOO_FEW = 3;

export interface PhotoHit<T> {
  item: T;
  title: string;
  /** Place in eBay's own order, the most alike first. */
  rank: number;
}

/**
 * Nearest first: eBay's order, helped by her telling words. A word few of the
 * found titles have ("studded", "buckle") says more than one nearly all have
 * ("suede", "black"), so the brown Horton comes before plain black pumps.
 */
export function rankByLook<T>(hits: PhotoHit<T>[], p: MatchProfile): PhotoHit<T>[] {
  const bags = hits.map((h) => titleWords(h.title));
  // Her title names what matters most; a word of the search phrases alone counts half.
  const inTitle = titleWords(p.ownText);
  const weight = new Map(
    p.telling.map((w) => [w, (inTitle.has(w) ? 1 : 0.5) * Math.log((hits.length + 1) / (bags.filter((b) => b.has(w)).length + 1))]),
  );
  const score = (i: number) => 3 * (1 - hits[i].rank / PER_PHOTO) + p.telling.reduce((n, w) => n + (bags[i].has(w) ? weight.get(w)! : 0), 0);
  return hits
    .map((h, i) => ({ h, s: score(i) }))
    .sort((a, b) => b.s - a.s || a.h.rank - b.h.rank)
    .map((x) => x.h);
}

export async function searchByPhoto<T extends { itemId?: string; title?: string; price?: { value?: string } }>(
  token: string,
  listing: ListingResult,
  photos: string[],
  p: MatchProfile,
): Promise<PhotoHit<T>[]> {
  if (!photos.length) return [];
  const category = /^\d+$/.test(String(listing.category_id ?? "")) ? String(listing.category_id) : "";
  // eBay drops a brand filter it does not know without a word, so only its own
  // spellings are sent.
  const brands =
    category && p.brand.length
      ? brandSpellings((await categoryAspects(category)).find((a) => a.name === "Brand")?.values ?? [], String(listing.brand ?? ""))
      : [];
  const ask = async (image: string, inCategory: boolean): Promise<T[]> => {
    const q = new URLSearchParams({ limit: String(PER_PHOTO), filter: `buyingOptions:{FIXED_PRICE},priceCurrency:${EBAY_CURRENCY}` });
    if (inCategory && category) {
      q.set("category_ids", category);
      if (brands.length) q.set("aspect_filter", `categoryId:${category},Brand:{${brands.map((b) => b.replace(/([|{},\\])/g, "\\$1")).join("|")}}`);
    }
    const r = await boundedFetch(`${SEARCH_BY_IMAGE}?${q}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
        "Content-Type": "application/json",
        "X-EBAY-C-MARKETPLACE-ID": EBAY_MARKETPLACE_ID,
      },
      body: JSON.stringify({ image }),
    });
    if (!r.ok) throw new Error(`eBay search by photo failed (${r.status}).`);
    return ((await r.json().catch(() => null))?.itemSummaries ?? []) as T[];
  };
  const best = new Map<string, PhotoHit<T>>();
  const take = (items: T[], sure: boolean) =>
    items.forEach((item, rank) => {
      const title = String(item.title || "");
      if (!item.itemId || isOwnListing(title, p) || otherLabel(title, p) || otherWorth(title, p)) return;
      // Her brand by eBay's own field, or else by the title.
      const words = titleWords(title);
      if (!sure && p.brand.length && !p.brand.every((w) => words.has(w))) return;
      if (!category && !isHerKind(title, p)) return;
      const twin = `${title.toLowerCase().trim()}|${item.price?.value}`;
      const known = best.get(twin);
      if (!known || rank < known.rank) best.set(twin, { item, title, rank });
    });
  const answers = await Promise.allSettled(photos.map((x) => ask(x, true)));
  const good = answers.flatMap((a) => (a.status === "fulfilled" ? [a.value] : []));
  if (!good.length) throw (answers[0] as PromiseRejectedResult).reason;
  good.forEach((items) => take(items, brands.length > 0));
  if (category && best.size < TOO_FEW) {
    const all = await ask(photos[0], false).catch(() => [] as T[]);
    take(all.filter((it) => isHerKind(String(it.title || ""), p)), false);
  }
  return [...best.values()].sort((a, b) => a.rank - b.rank);
}
