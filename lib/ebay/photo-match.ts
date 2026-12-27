import { boundedFetch } from "@/lib/network";
// eBay's own search by photo (Olya, 26 Dec 2026: "чтобы на такую же модель
// находил"). Her Michael Kors pumps carry no model name anywhere, so words
// found any black suede pumps. By photo eBay found the very model, "Horton",
// in brown. Free, with the keys the program has; it counts to the same daily
// 5,000 calls as the other searches.
//
// Two searches (Olya, 26 Dec 2026: "многие туфли не были похожи на мои"). In
// all of eBay by her first photo, with no filter: eBay then looks at the
// picture alone, and finds her very pendant in a category she did not pick.
// And inside her category and brand, as before, for what the first one misses.
// Only the first photo goes to all of eBay: a second one, often the back,
// brings other backs.
//
// What is found looks like hers. That is no proof of the same model: "Shirley"
// with a square crystal buckle came first for her oval buckle. So these are
// shown with their pictures, to compare, and only a name or a number in the
// title makes a listing "the same model".

import { EBAY_CURRENCY, EBAY_MARKETPLACE_ID } from "./config";
import { categoryAspects } from "./taxonomy";
import { brandSpellings, isHerKind, isOtherBox, isOwnListing, otherLabel, otherWorthSeen, titleWords, type MatchProfile } from "./price-match";
import type { ListingResult } from "@/lib/types";

const SEARCH_BY_IMAGE = "https://api.ebay.com/buy/browse/v1/item_summary/search_by_image";
/** eBay gives up to 200; without her brand in the filter most are other brands. */
const PER_PHOTO = 200;
/** This many nearest to her first photo stand first; the list by words and photos follows. */
const NEAREST_FIRST = 5;
/** Fewer than this under her brand in her category: ask there without the brand filter. */
const TOO_FEW = 3;
/** One word in just one title ("twisted") says no more than this. */
const RAREST = 3;

export interface PhotoHit<T> {
  item: T;
  title: string;
  /** Place in eBay's own order, the most alike first. */
  rank: number;
  /** That place for her first photo alone. */
  first?: number;
}

export interface PhotoFinds<T> {
  /** From all of eBay by the first photo: her brand and her kind of item, in eBay's order. */
  wide: PhotoHit<T>[];
  /** From her category and brand, by both photos. */
  near: PhotoHit<T>[];
}

/** How much a rare telling word of hers in a title says; common ones say nearly nothing. */
function wordWeights(titles: Set<string>[], p: MatchProfile): Map<string, number> {
  // Her title names what matters most; a word of the search phrases alone counts half.
  const inTitle = titleWords(p.ownText);
  return new Map(p.telling.map((w) => [w, (inTitle.has(w) ? 1 : 0.5) * Math.log((titles.length + 1) / (titles.filter((b) => b.has(w)).length + 1))]));
}
const sayMine = (bag: Set<string>, weight: Map<string, number>) => [...weight].reduce((n, [w, x]) => n + (bag.has(w) ? x : 0), 0);

/**
 * Nearest first: eBay's order, helped by her telling words. A word few of the
 * found titles have ("studded", "buckle") says more than one nearly all have
 * ("suede", "black"), so the brown Horton comes before plain black pumps.
 */
export function rankByLook<T>(hits: PhotoHit<T>[], p: MatchProfile): PhotoHit<T>[] {
  const bags = hits.map((h) => titleWords(h.title));
  const weight = wordWeights(bags, p);
  const score = (i: number) => 3 * (1 - hits[i].rank / PER_PHOTO) + sayMine(bags[i], weight);
  return hits
    .map((h, i) => ({ h, s: score(i) }))
    .sort((a, b) => b.s - a.s || a.h.rank - b.h.rank)
    .map((x) => x.h);
}

type Found = { itemId?: string; title?: string; price?: { value?: string }; seller?: { username?: string } };

/** One seller's same piece put up again: the same price and nearly the same title. */
function isTwin(a: PhotoHit<Found>, b: PhotoHit<Found>): boolean {
  if (a.item.itemId === b.item.itemId) return true;
  if (a.item.price?.value !== b.item.price?.value) return false;
  const [x, y] = [titleWords(a.title), titleWords(b.title)];
  const alike = [...x].filter((w) => y.has(w)).length / Math.max(x.size, y.size);
  return alike >= (a.item.seller?.username && a.item.seller.username === b.item.seller?.username ? 0.4 : 0.9);
}

/**
 * The list she sees: what looks most like her first photo, in all of eBay and
 * then in her category; in the second place the listing that says most of her
 * rare words, so that a brown "Studded Buckle" pump does not sink below plain
 * black ones; then the rest by words and photos together.
 */
export function orderFinds<T extends Found>({ wide, near }: PhotoFinds<T>, p: MatchProfile): PhotoHit<T>[] {
  const pool = [...near, ...wide];
  const weight = new Map([...wordWeights(pool.map((h) => titleWords(h.title)), p)].map(([w, x]) => [w, Math.min(x, RAREST)]));
  const says = pool.map((h) => ({ h, s: sayMine(titleWords(h.title), weight) })).sort((a, b) => b.s - a.s);
  const worded = says.length && says[0].s > 0 ? [says[0].h] : [];
  const out: PhotoHit<T>[] = [];
  const put = (list: PhotoHit<T>[], upTo = Infinity) => {
    for (const h of list) {
      if (out.length >= upTo) return;
      if (!out.some((x) => isTwin(x, h))) out.push(h);
    }
  };
  const nearest = [...wide, ...near.filter((h) => h.first !== undefined).sort((a, b) => a.first! - b.first!)];
  put(nearest, 1);
  put(worded);
  put(nearest, NEAREST_FIRST + 1);
  put(rankByLook(near, p));
  put(wide);
  return out;
}

export async function searchByPhoto<T extends Found>(token: string, listing: ListingResult, photos: string[], p: MatchProfile): Promise<PhotoFinds<T>> {
  if (!photos.length) return { wide: [], near: [] };
  const category = /^\d+$/.test(String(listing.category_id ?? "")) ? String(listing.category_id) : "";
  // eBay drops a brand filter it does not know without a word, so only its own
  // spellings are sent.
  const brands =
    category && p.brand.length
      ? brandSpellings((await categoryAspects(category).catch(() => [])).find((a) => a.name === "Brand")?.values ?? [], String(listing.brand ?? ""))
      : [];
  const ask = async (image: string, inCategory: boolean, ofBrand = true): Promise<T[]> => {
    const q = new URLSearchParams({ limit: String(PER_PHOTO), filter: `buyingOptions:{FIXED_PRICE},priceCurrency:${EBAY_CURRENCY}` });
    if (inCategory) {
      q.set("category_ids", category);
      if (brands.length && ofBrand) q.set("aspect_filter", `categoryId:${category},Brand:{${brands.map((b) => b.replace(/([|{},\\])/g, "\\$1")).join("|")}}`);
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
  const [everywhere, ...inside] = await Promise.allSettled([ask(photos[0], false), ...(category ? photos.map((x) => ask(x, true)) : [])]);
  if ([everywhere, ...inside].every((a) => a.status === "rejected")) throw (everywhere as PromiseRejectedResult).reason;
  const pick = (answers: PromiseSettledResult<T[]>[], fits: (title: string) => boolean): PhotoHit<T>[] => {
    const best = new Map<string, PhotoHit<T>>();
    for (const [k, a] of answers.entries())
      if (a.status === "fulfilled")
        a.value.forEach((item, rank) => {
          const title = String(item.title || "");
          if (!item.itemId || isOwnListing(title, p) || otherLabel(title, p) || otherWorthSeen(title, p) || !fits(title)) return;
          const twin = `${title.toLowerCase().trim()}|${item.price?.value}`;
          const known = best.get(twin);
          const first = known?.first ?? (k === 0 ? rank : undefined);
          best.set(twin, known && known.rank <= rank ? { ...known, first } : { item, title, rank, first });
        });
    return [...best.values()].sort((a, b) => a.rank - b.rank);
  };
  // Her brand by eBay's own field, or else by the title.
  const named = (title: string) => p.brand.every((w) => titleWords(title).has(w));
  let near = pick(inside, (t) => (brands.length > 0 || named(t)) && !isOtherBox(t, p));
  // eBay knows her "Kenneth Cole New York" boots, and gives none by photo.
  if (brands.length && near.length < TOO_FEW) {
    const more = pick(await Promise.allSettled([ask(photos[0], true, false)]), named);
    near = [...near, ...more.filter((h) => !near.some((x) => x.item.itemId === h.item.itemId))];
  }
  return { wide: pick([everywhere], (t) => isHerKind(t, p) && !isOtherBox(t, p)), near };
}
