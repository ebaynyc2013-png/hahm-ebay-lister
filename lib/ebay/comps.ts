import { boundedFetch } from "@/lib/network";
// Comparable-listing price research via eBay's Browse API.
//
// The analysis model's suggested_price is a visual guess with no market data
// behind it. This module grounds it: search active eBay listings for the same
// kind of item, filter out bad comps (lots, wrong condition, parts,
// reproductions), and compute a median/trimmed price band with a confidence
// score. Active asking prices run higher than sold prices (eBay's sold-comps
// API requires special approval), so this is a sanity band, not gospel — the
// UI presents it beside the AI estimate and the seller decides.

import { EBAY_CURRENCY, EBAY_MARKETPLACE_ID } from "./config";
import type { CompsSource, CompsSummary, ListingResult } from "@/lib/types";
import { orderFinds, searchByPhoto, type PhotoFinds } from "./photo-match";
import { closest, isOwnListing, looseScore, matchLevel, matchProfile, matchQueries, otherLabel, titleWords, type MatchLevel } from "./price-match";

const EBAY_BROWSE_SEARCH =
  "https://api.ebay.com/buy/browse/v1/item_summary/search";

export type { CompsSummary };

// Comps that poison the statistics: multi-item lots when ours is one item,
// parts/repair listings, reproductions, and empty-box scams. (No "x 12"-style
// quantity heuristic — it false-positived on dimension titles like "16 x 20".)
const BAD_COMP_TITLE_RE =
  /\b(lot(?:\sof)?|bundle|wholesale|reseller|bulk|for\sparts|parts\sonly|repair|broken|damaged|repro(?:duction)?|replica|fake|style\sof|box\sonly|case\sonly|manual\sonly)\b/i;

const NEW_CONDITION_IDS = new Set([1000, 1500, 1750]);

function isNewGrade(condition: string | undefined): boolean {
  return /^NEW/i.test(String(condition || ""));
}

export function comparisonTerms(listing: ListingResult): string[] {
  const specifics = listing.item_specifics ?? {};
  const critical = [
    specifics.Collaboration,
    listing.material || specifics.Material,
    specifics.Style,
  ].filter((v): v is string => Boolean(v?.trim()));
  const normalize = (v: string) =>
    v
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
  const brand = normalize(listing.brand || "");
  const copyright = normalize(specifics.Copyright || "");
  const other = (listing.search_terms ?? [])
    .map((t) => {
      const n = normalize(t);
      return brand && n.startsWith(brand + " ")
        ? n
            .slice(brand.length)
            .trim()
            .replace(/^(for|x) /, "")
        : t;
    })
    .filter((t) => {
      const n = normalize(t);
      return (
        n &&
        n !== brand &&
        n !== brand + " brand" &&
        n !== "brand" &&
        !/^made in /i.test(t) &&
        (!copyright || n !== copyright) &&
        !compIdentifiers(listing).some((id) => normalize(id) === n) &&
        !critical.some((c) => normalize(c) === n)
      );
    });
  // Preserve all supplied identifying phrases: matching only a collaboration
  // or fiber can still admit a different garment style. Sparse results are honest.
  return [...new Set([...critical, ...other])].slice(0, 6);
}

// Search may relax size terms. Require a matching tagged apparel size in
// candidate titles; a men's possessive must not accidentally match size S.
export function matchesApparelSize(
  title: string,
  listing: ListingResult,
): boolean {
  if (!/^(mens|womens)_/.test(listing.category || "")) return true;
  const aliases = [
    ["xxs", "2xs", "xx small", "xxsmall", "extra extra small"],
    ["xs", "x small", "xsmall", "extra small"],
    ["s", "small"],
    ["m", "medium"],
    ["l", "large"],
    ["xl", "x large", "xlarge", "extra large"],
    ["xxl", "2xl", "xx large", "xxlarge", "extra extra large"],
    ["xxxl", "3xl", "xxx large", "xxxlarge", "extra extra extra large"],
  ];
  const normalize = (v: string) =>
    v
      .toLowerCase()
      .replace(/[’']s\b/g, "")
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
  const size = normalize(
    listing.size || listing.item_specifics?.Size || "",
  ).replace(/^us /, "");
  const wanted = aliases.find((row) => row.includes(size));
  if (!wanted) return true;
  // Longer phrases win so "extra large" cannot count as plain Large.
  let rest = " " + normalize(title) + " ";
  const matches = new Set<string[]>();
  for (const [phrase, row] of aliases
    .flatMap((row) => row.map((a) => [a, row] as const))
    .sort((a, b) => b[0].length - a[0].length)) {
    const token = " " + phrase + " ";
    if (rest.includes(token)) {
      matches.add(row);
      rest = rest.split(token).join(" ");
    }
  }
  return matches.has(wanted) && matches.size === 1;
}

export function buildCompQuery(listing: ListingResult): string {
  const brand = String(listing.brand || "").trim();
  const usableBrand =
    brand && !/^(no\s?brand|unbranded|unknown)$/i.test(brand) ? brand : "";
  const itemType = String(listing.item_type || "").trim();
  const ids = compIdentifiers(listing).filter((id) => !/^\d{8,14}$/.test(id));
  const terms = comparisonTerms(listing);
  const parts = [
    usableBrand,
    ...(terms.length ? terms : ids),
    ...(!terms.length && listing.material ? [String(listing.material)] : []),
    itemType,
    String(listing.size || ""),
    String(listing.item_specifics?.Edition || ""),
  ].filter(Boolean);
  if (parts.length) return [...new Set(parts)].join(" ").slice(0, 100);
  // No brand/type — fall back to the first few title words.
  return String(listing.title || "")
    .split(/\s+/)
    .slice(0, 6)
    .join(" ")
    .slice(0, 100);
}

export function compIdentifiers(listing: ListingResult): string[] {
  const fields = ["UPC", "ISBN", "EAN", "MPN", "Model"];
  return [
    ...new Set(
      fields
        .map((k) => String(listing.item_specifics?.[k] || "").trim())
        .filter((v) => v && !/^(unknown|n\/?a|does not apply)$/i.test(v)),
    ),
  ];
}

interface BrowseItem {
  itemId?: string;
  itemWebUrl?: string;
  shippingOptions?: { shippingCost?: { value?: string; currency?: string } }[];
  title?: string;
  price?: { value?: string; currency?: string };
  conditionId?: string;
  itemGroupType?: string;
  image?: { imageUrl?: string };
  seller?: { username?: string };
}

export function filterComps(
  items: BrowseItem[],
  listingCondition: string | undefined,
): number[] {
  const wantNew = isNewGrade(listingCondition);
  const prices: number[] = [];
  for (const it of items) {
    const price = Number(it.price?.value);
    if (!Number.isFinite(price) || price <= 0) continue;
    // Comps must be priced in the currency the listing will publish in —
    // mixing currencies would corrupt the median/band silently.
    if (it.price?.currency && it.price.currency !== EBAY_CURRENCY) continue;
    if (BAD_COMP_TITLE_RE.test(String(it.title || ""))) continue;
    const condId = Number(it.conditionId);
    if (Number.isFinite(condId) && condId > 0) {
      const compIsNew = NEW_CONDITION_IDS.has(condId);
      if (compIsNew !== wantNew) continue;
    }
    prices.push(price);
  }
  return prices;
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  const frac = idx - lo;
  return sorted[lo] * (1 - frac) + sorted[hi] * frac;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

// Median, 10–90% band, trimmed mean, and a confidence heuristic based on how
// many valid comps exist and how tightly they cluster.
export function compStats(
  prices: number[],
): Omit<CompsSummary, "ok" | "query" | "basis"> {
  const sorted = [...prices].sort((a, b) => a - b);
  const count = sorted.length;
  if (count === 0) return { count: 0, confidence: 0 };

  const median = percentile(sorted, 0.5);
  const low = percentile(sorted, 0.1);
  const high = percentile(sorted, 0.9);
  const trimStart = Math.floor(count * 0.1);
  const trimmed = sorted.slice(trimStart, count - trimStart || count);
  const trimmedMean = trimmed.reduce((s, n) => s + n, 0) / trimmed.length;

  // Confidence: volume (12+ comps → full marks) damped by dispersion — a band
  // spanning 3× the median means the query matched too many different things.
  const volumeScore = Math.min(1, count / 12);
  const spread = median > 0 ? (high - low) / median : 1;
  const tightness = Math.max(0.2, 1 - spread / 3);
  const confidence = Math.round(volumeScore * tightness * 100) / 100;

  return {
    count,
    median: round2(median),
    trimmedMean: round2(trimmedMean),
    low: round2(low),
    high: round2(high),
    confidence,
  };
}

// Identical items in a batch (or a re-analyze) shouldn't re-spend Browse API
// quota — cache per warm lambda for a while.
const compsCache = new Map<
  string,
  { summary: CompsSummary; expiresAt: number }
>();
const COMPS_TTL_MS = 10 * 60_000;
const COMPS_CACHE_MAX = 200;

// With this many close listings she has enough to compare with; with fewer,
// looser ones (same brand and kind) fill the list up to MORE_UP_TO.
const ENOUGH_CLOSE = 5;
const MORE_UP_TO = 8;
const SAME_UP_TO = 8;
const LOOKS_UP_TO = 8;

const EBAY_PICTURE = /^https:\/\/i\.ebayimg\.com\/[^\s"'<>]+$/;

const onEbay = (url: string) => {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && (u.hostname === "www.ebay.com" || u.hostname === "ebay.com");
  } catch {
    return false;
  }
};

function toSource(it: BrowseItem): CompsSource {
  const shipping = it.shippingOptions?.[0]?.shippingCost;
  const shippingPrice =
    shipping?.currency === EBAY_CURRENCY && Number.isFinite(Number(shipping.value)) ? Number(shipping.value) : undefined;
  const price = Number(it.price!.value);
  return {
    id: it.itemId!,
    title: it.title || "",
    url: it.itemWebUrl!,
    price,
    shipping: shippingPrice,
    total: shippingPrice === undefined ? undefined : price + shippingPrice,
    condition: it.conditionId || "unknown",
    ...(EBAY_PICTURE.test(it.image?.imageUrl ?? "") ? { image: it.image!.imageUrl } : {}),
  };
}

// Search active comps for a listing. `appToken` comes from the taxonomy
// module's client-credentials flow — the Browse API accepts the same scope.
export async function searchComps(
  appToken: string,
  listing: ListingResult,
  /** Up to two of her photos, base64, for eBay's search by photo. */
  photos: string[] = [],
): Promise<CompsSummary> {
  // Up to five free searches, the most exact first (Olya, 24 Dec 2026).
  const profile = matchProfile(listing);
  const queries = matchQueries(listing, profile);
  if (!queries.length) {
    const plain = buildCompQuery(listing);
    if (plain) queries.push(plain);
  }
  const query = queries[0] ?? "";
  const empty: CompsSummary = {
    ok: false,
    query,
    count: 0,
    confidence: 0,
    basis: "",
  };
  if (!query) return empty;

  const wantNew = isNewGrade(listing.condition);
  const cacheKey = JSON.stringify([
    queries,
    listing.title,
    listing.condition,
    listing.size,
    listing.item_type,
    listing.description,
    listing.category_id,
    photos.map((x) => `${x.length}:${x.slice(-60)}`),
    listing.item_specifics?.UPC,
    listing.item_specifics?.EAN,
    EBAY_CURRENCY,
    EBAY_MARKETPLACE_ID,
  ]);
  const cached = compsCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) return cached.summary;
  // No category: her cards' categories and other sellers' differ too often,
  // and the title already has to name the kind of item.
  // Her model by its name or number is shown new and pre-owned; only the
  // figures keep to her kind of condition (filterComps).
  const names = new Set([...profile.codes, ...profile.name]);
  const paramsFor = (q: string) =>
    new URLSearchParams({
      q,
      limit: "100",
      filter: `buyingOptions:{FIXED_PRICE},${[...titleWords(q)].some((w) => names.has(w)) ? "" : `conditions:{${wantNew ? "NEW" : "USED"}},`}priceCurrency:${EBAY_CURRENCY}`,
    });
  const requestSearch = async (p: URLSearchParams) => {
    const resp = await boundedFetch(`${EBAY_BROWSE_SEARCH}?${p}`, {
      headers: {
        Authorization: `Bearer ${appToken}`,
        Accept: "application/json",
        "X-EBAY-C-MARKETPLACE-ID": EBAY_MARKETPLACE_ID,
      },
    });
    if (!resp.ok)
      throw new Error(`eBay comparable search failed (${resp.status}).`);
    const data = await resp.json().catch(() => null);
    return (data?.itemSummaries ?? []) as BrowseItem[];
  };
  const gtin = [listing.item_specifics?.UPC, listing.item_specifics?.EAN].find(
    (x) => x && /^\d{8,14}$/.test(x),
  );
  // Asked beside the words; without an answer the words alone still count.
  const byPhoto: Promise<PhotoFinds<BrowseItem>> = searchByPhoto<BrowseItem>(appToken, listing, photos, profile).catch((e) => {
    console.warn(`[ebay/comps] search by photo failed: ${(e as Error).message}`);
    return { wide: [], near: [] };
  });
  let gtinMatched = false;
  let items: BrowseItem[] = [];
  if (gtin) {
    const exact = paramsFor(query);
    exact.delete("q");
    exact.set("gtin", gtin);
    items = await requestSearch(exact);
    gtinMatched = items.length > 0;
  }
  if (!items.length) {
    // One search that does not answer never loses the others.
    const answers = await Promise.allSettled(queries.map((q) => requestSearch(paramsFor(q))));
    const good = answers.filter((a) => a.status === "fulfilled");
    if (!good.length) throw (answers[0] as PromiseRejectedResult).reason;
    items = good.flatMap((a) => (a as PromiseFulfilledResult<BrowseItem[]>).value);
  }
  const levels = new Map<string, MatchLevel>();
  const seen = new Set<string>();
  const distinct = items.filter((it) => {
    if (!it.itemId || seen.has(it.itemId) || !it.itemWebUrl) return false;
    seen.add(it.itemId);
    const title = String(it.title || "");
    // The same seller's card put up twice counts once.
    const twin = `${title.toLowerCase().trim()}|${it.price?.value}`;
    if (seen.has(twin)) return false;
    seen.add(twin);
    return !isOwnListing(title, profile) && !otherLabel(title, profile);
  });
  const candidates = distinct.filter((it) => {
    const title = String(it.title || "");
    if (!matchesApparelSize(title, listing)) return false;
    // GTIN retrieval matches the product identifier even when sellers omit it
    // from their titles.
    const level = gtinMatched ? "same" : matchLevel(title, profile);
    levels.set(it.itemId!, level);
    return level !== null;
  });
  const priced = candidates.filter((it) => filterComps([it], listing.condition).length);
  const near = gtinMatched
    ? priced
    : closest(priced.map((item) => ({ item, title: String(item.title || ""), level: levels.get(item.itemId!) ?? null })), profile);
  const sources = near.map(toSource).filter((it) => onEbay(it.url));
  // To look at, any condition and size: first her model by its name or number,
  // then what eBay finds by her photo (26 Dec 2026).
  const usable = (it: BrowseItem) =>
    Number(it.price?.value) > 0 && it.price?.currency === EBAY_CURRENCY && !BAD_COMP_TITLE_RE.test(String(it.title || "")) && onEbay(String(it.itemWebUrl));
  const finds = await byPhoto;
  const photoHits = orderFinds(
    { wide: finds.wide.filter((h) => usable(h.item)), near: finds.near.filter((h) => usable(h.item)) },
    profile,
  );
  const isSame = (title: string) => matchLevel(title, profile) === "same";
  const shown = new Set<string>();
  const once = (it: BrowseItem) => {
    const twin = `${String(it.title).toLowerCase().trim()}|${it.price?.value}`;
    return !shown.has(it.itemId!) && !shown.has(twin) && Boolean(shown.add(it.itemId!) && shown.add(twin));
  };
  const same = [
    ...(gtinMatched ? near : []),
    ...photoHits.filter((h) => isSame(h.title)).map((h) => h.item),
    ...distinct.filter((it) => isSame(String(it.title || ""))),
  ]
    .filter((it) => usable(it) && once(it))
    .slice(0, SAME_UP_TO)
    .map(toSource);
  const looks = photoHits
    .filter((h) => !isSame(h.title))
    .map((h) => h.item)
    .filter(once)
    .slice(0, LOOKS_UP_TO)
    .map(toSource);
  // Too few close ones: the nearest of the same brand and kind, to look at.
  const taken = new Set(sources.map((x) => x.id));
  const more =
    gtinMatched || sources.length >= ENOUGH_CLOSE
      ? []
      : distinct
          .filter((it) => !taken.has(it.itemId!) && filterComps([it], listing.condition).length)
          .map((it) => ({ it, score: looseScore(String(it.title || ""), profile) }))
          .filter((x): x is { it: BrowseItem; score: number } => x.score !== null)
          .sort((a, b) => b.score - a.score)
          .map((x) => toSource(x.it))
          .filter((x) => onEbay(x.url))
          .slice(0, MORE_UP_TO - sources.length);
  // Shipping worked out by the buyer's address is not in the answer: such a
  // listing counts by its item price rather than not at all (24 Dec 2026).
  const prices = sources.map((s) => s.total ?? s.price);
  const stats = compStats(prices);
  const level = sources.length && sources.every((x) => levels.get(x.id) === "same") ? "same" : "similar";
  const summary: CompsSummary = {
    ok: stats.count > 0,
    query,
    ...stats,
    confidence: Math.min(stats.confidence, gtinMatched ? 0.8 : level === "same" ? 0.6 : 0.3),
    level,
    sources,
    more,
    same,
    looks,
    model: profile.model,
    checkedAt: new Date().toISOString(),
    matchBasis: gtinMatched
      ? "GTIN-matched asking prices"
      : level === "same"
        ? "the same item by its name or number, asking prices"
        : "similar items of the brand, asking prices",
    basis:
      stats.count > 0
        ? `${stats.count} active ${wantNew ? "new" : "pre-owned"} ${level === "same" ? "listings of this item" : "similar listings"}, searched as “${query}” (item + shipping when eBay gives it; active asking prices, not sold; verify each match)`
        : "",
  };
  if (compsCache.size > COMPS_CACHE_MAX) compsCache.clear();
  compsCache.set(cacheKey, { summary, expiresAt: Date.now() + COMPS_TTL_MS });
  return summary;
}
