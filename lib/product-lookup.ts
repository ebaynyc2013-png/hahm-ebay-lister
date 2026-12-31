// Finding the item online (the seller, 12 Nov 2026; since 31 Dec 2026 only for
// Pandora): the writer searches the web — at most 3 searches — for THIS item's
// page on the brand's own site or a big store (Saks, Bloomingdale's,
// Nordstrom, Neiman Marcus…). Found: its facts go into the listing at once
// and the screen says what changed and where from. Not found exactly: similar
// items are shown, never used. Resale sites (eBay, Poshmark, Mercari…) are
// other sellers' words: shown as suggestions only.
//
// Client-safe: no server imports.

import { sayFor, typedSizes } from "./typed-sizes";
import type { ListingResult } from "./types";

export interface LookupLink {
  title: string;
  url: string;
}

/** A price for this exact item somewhere online, shown as a guide only. */
export interface PriceLink extends LookupLink {
  site: string;
  price: string;
  /** Sold or ended, not for sale now: shown only when no active listing was found (the seller, 12 Dec 2026). */
  sold?: boolean;
}

export interface ProductLookup {
  status: "searching" | "skipped" | "found" | "similar" | "not_found" | "error";
  /** Skipped because the paid search is off for this brand, not because there was no brand. */
  brandOff?: boolean;
  source?: LookupLink & { site: string };
  product_name?: string;
  model_name?: string;
  official_color?: string;
  material?: string;
  dimensions?: string;
  country?: string;
  retail_price?: string;
  other_facts?: string[];
  similar?: LookupLink[];
  resale?: LookupLink[];
  /** Prices for THIS exact item on resale sites and in stores — a guide, never a fact. */
  prices?: PriceLink[];
  /** What the listing update changed, for the screen. */
  changed?: string[];
  usd?: number;
  error?: string;
}

// Other sellers' words, never a source of facts.
const RESALE =
  /(?:^|\.)(?:ebay|poshmark|mercari|depop|etsy|grailed|vinted|therealreal|vestiairecollective|thredup|tradesy|rebag|fashionphile|whatnot|facebook|craigslist|offerup|amazon|walmart|aliexpress|temu|shein|pinterest|worthpoint|liveauctioneers|1stdibs|rubylane|chairish)\.[a-z.]+$/i;
// Never used at all, not even for a price (the seller, 13 Nov 2026).
const NEVER = /(?:^|\.)amazon\.[a-z.]+$/i;

export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return "";
  }
}

export const isResale = (url: string) => RESALE.test(hostOf(url));
export const isNeverUsed = (url: string) => NEVER.test(hostOf(url));

/**
 * A page that lists many items — a search, a category, Etsy's "market", eBay's
 * catalogue "/p/" — is no price of THIS item (29 Nov 2026: an Etsy search page
 * was shown as the ring's price).
 */
export function isListPage(url: string): boolean {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\./, "").toLowerCase();
    const path = u.pathname.toLowerCase();
    if (/\/(?:search|sch|market|browse|category|categories)(?:\/|$)/.test(path)) return true;
    // eBay's catalogue and browse pages, Etsy's and resale sites' list pages.
    if (/(?:^|\.)ebay\.[a-z.]+$/.test(host) && /^\/(?:p|b|str)\//.test(path)) return true;
    if (/(?:^|\.)(?:etsy|poshmark|mercari|depop|grailed)\.[a-z.]+$/.test(host) && /^\/(?:c|brand|shop|closet)\//.test(path)) return true;
    return ["q", "k", "keyword", "keywords", "query", "_nkw", "search", "search_query"].some((k) => u.searchParams.has(k));
  } catch {
    return true;
  }
}

/**
 * The brands the paid online search still runs for: only Pandora (the seller,
 * 31 Dec 2026). The free eBay search under Price does not depend on this and
 * runs for every item.
 */
const SEARCHED_BRANDS = /\bpandora\b/i;

/** Whether the paid online search runs for this item. */
export function needsLookup(l: Pick<ListingResult, "brand">): boolean {
  return SEARCHED_BRANDS.test(String(l.brand ?? ""));
}

/** The card's record of an item that was not searched, and why. */
export function skippedLookup(l: Pick<ListingResult, "brand">): ProductLookup {
  const b = String(l.brand ?? "").trim();
  const named = Boolean(b) && !/^(?:unbranded|handmade|hand[\s-]?made|unknown|no brand|n\/?a)\b/i.test(b);
  return named ? { status: "skipped", brandOff: true } : { status: "skipped" };
}

export const LOOKUP_RULES = `You find ONE resale item online, to make its eBay listing exact and to show the seller what it sells for. You see small photos of the item and what was already written about it.

SEARCH: at most 3 searches. Search for the exact item — brand, model or style name, colour, material, any style number on a tag or note. Use the searches for two things:
1. The item's own product page: on the brand's own website or shop — its US site when the brand has sites for each country (the seller is in the US: another country's page may not open for her), or in any known store that sells new clothing and accessories — department stores and chains, luxury or mass-market alike (Saks Fifth Avenue, Bloomingdale's, Nordstrom, Neiman Marcus, Macy's, Selfridges, Net-a-Porter, Zalando, H&M, Forever 21, Zara and the like). You judge which stores count as known stores.
2. Prices for this exact item on resale sites: eBay, Poshmark, Mercari, Depop, Grailed, Etsy, Vestiaire Collective, Whatnot, The RealReal, ThredUp, Fashionphile — any platform.

NEVER use Amazon at all — no facts, no prices, no links.

FACTS come ONLY from the brand's page or a known store's page. Resale sites (all of those in 2.) are other sellers' words: never a source of facts, only of prices.

DECIDE THE MATCH — be strict:
- "found": a brand or store page for THIS item — the same brand, the same model or style, the same colour or pattern and material as the photos and the tag. Give every fact that page states.
- "similar": pages for close items (another colour, another size of the same model, a look-alike) — list them under "similar"; give NO facts.
- "not_found": nothing close.
Never fill a fact from your own memory, only from the page you found. Never guess.

LINKS: copy every "url" exactly as a search result gave it — the address of the page you read. Never build, guess, shorten or change an address, and never write one from memory: a made-up address opens a different page or a whole category (the seller, 12 Dec 2026: a Pandora price opened Pandora's rings in general). A page you did not get from a search result gets no link.

PRICES: a price link is the page of ONE item — a listing or a product page — never a search, category, "market" or catalogue page that lists many items (the seller, 29 Nov 2026). List a price ONLY for a listing or page of THIS exact item — the same brand, model or style and colour. A similar item's price is left out. The brand's or store's page you found goes in too, with its price. Give the price as the page shows it, with the currency ("$47"). ACTIVE listings first — for sale now, on any platform. Only when you find no active listing of this item, give sold or ended ones, each with "sold":true (the seller, 12 Dec 2026). Copy each listing's title as the search result shows it.

Return ONLY this JSON (no other words):
{"status":"found|similar|not_found","source":{"site":"Macy's","title":"page title","url":"https://…"},"product_name":"","model_name":"","official_color":"","material":"","dimensions":"","country":"","retail_price":"","other_facts":[""],"similar":[{"title":"","url":""}],"prices":[{"site":"Poshmark","price":"$47","title":"listing title","url":"https://…","sold":false}]}
- "material": the materials and composition exactly as the page gives them ("100% cotton; leather trim").
- "dimensions": as the page gives them ("13.4\\"H x 16.5\\"W x 6.3\\"D").
- "country": where it was made, only if the page names a country ("Made in China"); "Imported" is not a country — leave it "".
- "retail_price": the brand's or store's price with the currency ("$298").
- "other_facts": other facts the page states about this item — closure, pockets, strap drop, lining, hardware, care, features.
Empty string or [] for anything not found.`;

// eBay's plain colour words: not a name of the maker's own.
const PLAIN_COLOR =
  /^(?:beige|black|blue|brown|clear|gold|gray|grey|green|ivory|multicolou?r|orange|pink|purple|red|silver|white|yellow|metallic|bronze|rose gold|silver[- ]tone|gold[- ]tone)$/i;

/** The opening words of a product page's facts, so the update can tell them from hers. */
export const PAGE_FACTS_LEAD = "These facts come from the item's own product page";

/** The user turn: what was written about the item so far. */
export function lookupMessage(l: ListingResult): string {
  const known = {
    title: l.title,
    brand: l.brand ?? "",
    item_type: l.item_type ?? "",
    maker_marks: l.maker_marks ?? [],
    seller_notes: l.seller_notes ?? "",
    item_specifics: l.item_specifics ?? {},
    description: (l.description ?? "").slice(0, 900),
  };
  return `WHAT IS KNOWN ABOUT THIS ITEM:\n${JSON.stringify(known, null, 1)}\n\nFind its product page now and return the JSON.`;
}

/** The model's answer, checked: resale pages are never a source; a found page must name the brand. */
export function checkLookup(raw: Partial<ProductLookup> | null | undefined, brand = ""): ProductLookup {
  const r = raw ?? {};
  const links = (xs: unknown): LookupLink[] =>
    (Array.isArray(xs) ? xs : [])
      .map((x) => ({ title: String((x as LookupLink)?.title ?? "").slice(0, 200), url: String((x as LookupLink)?.url ?? "") }))
      .filter((x) => /^https?:\/\//.test(x.url))
      .slice(0, 5);
  const str = (v: unknown, n = 300) => String(v ?? "").trim().slice(0, n);
  let status: ProductLookup["status"] =
    r.status === "found" || r.status === "similar" || r.status === "not_found" ? r.status : "not_found";
  const source = r.source && /^https?:\/\//.test(String(r.source.url ?? ""))
    ? { site: str(r.source.site, 80) || hostOf(r.source.url), title: str(r.source.title, 200), url: String(r.source.url) }
    : undefined;
  let similar = links(r.similar);
  const resale = [...links(r.resale)];
  // A resale page is never the source; a "found" page that does not name the
  // brand is only similar.
  const b = brand.trim().toLowerCase();
  const named = `${r.product_name ?? ""} ${source?.title ?? ""} ${source?.url ?? ""}`.toLowerCase();
  if (status === "found" && (!source || isResale(source.url))) {
    if (source && isResale(source.url) && !isNeverUsed(source.url)) resale.unshift({ title: source.title, url: source.url });
    status = similar.length ? "similar" : "not_found";
  } else if (status === "found" && b && !/^unbranded|^handmade/.test(b) && !named.includes(b.split(/\s+/)[0])) {
    similar = [{ title: source?.title ?? "", url: source?.url ?? "" }, ...similar].filter((x) => x.url);
    status = "similar";
  }
  similar = similar.filter((x) => !isResale(x.url) && !isNeverUsed(x.url));
  const seen = new Set<string>();
  const prices: PriceLink[] = (Array.isArray(r.prices) ? r.prices : [])
    .map((x) => {
      const p: PriceLink = {
        site: str((x as PriceLink)?.site, 60) || hostOf(String((x as PriceLink)?.url ?? "")),
        price: str((x as PriceLink)?.price, 30),
        title: str((x as PriceLink)?.title, 200),
        url: String((x as PriceLink)?.url ?? ""),
      };
      if ((x as PriceLink)?.sold === true || /\bsold\b/i.test(p.title)) p.sold = true;
      return p;
    })
    .filter((x) => /^https?:\/\//.test(x.url) && !isNeverUsed(x.url) && !isListPage(x.url) && /\d/.test(x.price))
    .filter((x) => !seen.has(x.url) && Boolean(seen.add(x.url)))
    .slice(0, 12);
  const out: ProductLookup = { status, similar, resale: resale.filter((x) => !isNeverUsed(x.url)).slice(0, 5), prices };
  if (status === "found" && source) {
    Object.assign(out, {
      source,
      product_name: str(r.product_name, 200),
      model_name: str(r.model_name, 120),
      official_color: str(r.official_color, 80),
      material: str(r.material),
      dimensions: str(r.dimensions, 200),
      country: /^\s*imported\s*$/i.test(String(r.country ?? "")) ? "" : str(r.country, 60),
      retail_price: str(r.retail_price, 30),
      other_facts: (Array.isArray(r.other_facts) ? r.other_facts : []).map((f) => str(f, 200)).filter(Boolean).slice(0, 12),
    });
  }
  return out;
}

/**
 * The found page's facts as the seller's new facts for the text update.
 * The page wins over the tag, the ruler and the notes (the seller, 12 Nov
 * 2026). The official colour name goes in the description only; the store
 * and the price are never written into the listing.
 */
export function lookupFacts(r: ProductLookup, sellerNotes = ""): string {
  if (r.status !== "found" || !r.source) return "";
  const lines = [
    `${PAGE_FACTS_LEAD} (${r.source.site}). They are the most reliable source — they win over the tag, the measurements and the seller's notes. Use each one where it belongs: the title, the description and the item specifics.`,
    // The piece's own name goes in too: without it the update wrote the
    // collection as the Style line (29 Nov 2026).
    r.product_name && `The piece's own name on the page: ${r.product_name}`,
    r.model_name && `Model / style name: ${r.model_name}`,
    r.product_name &&
      `The title takes the piece's own name (without the brand and the item word) in the model place: brand, colour, material, NAME, item word, then details, size, aesthetic. To make room, drop details such as "Double Halo Pave" first — never the name, the brand or the size.`,
    `The description's Style line takes the piece's own name, without the brand and without the item word ("Ring", "Necklace"); the collection or line name only when the piece has no name of its own.`,
    r.material && `Material and composition: ${r.material}`,
    r.dimensions &&
      `Measurements: ${r.dimensions} — write them in the listing's own measurement format (inches with the mark ", rounded to the nearest quarter, height first, centimetres in brackets; under 1 inch two decimals and the page's own millimetres: 8 mm → 0.31\" (8 mm); jewellery: one line named for the part measured, no letters H/W/D, height x width x depth, the unit after every number: "Ring top: Approximately 0.12\" x 0.31\" x 0.08\" (3 mm x 8 mm x 2 mm)")`,
    // Her own size wins over the page's (Olya, 24 Dec 2026).
    typedSizes(sellerNotes).length > 0 &&
      `The seller typed this item's size herself: "${sayFor(typedSizes(sellerNotes))}". Her size wins over this page's: leave the measurements she gave exactly as the listing has them.`,
    r.country && `Country of manufacture: ${r.country}`,
    ...(r.other_facts ?? []).map((f) => `Also: ${f}`),
    // A plain colour ("Silver") is no name of the maker's own: "Color:
    // Silver. The maker calls it Silver." said nothing (29 Nov 2026).
    r.official_color &&
      !PLAIN_COLOR.test(r.official_color.trim()) &&
      `The maker's colour name is "${r.official_color}" — mention it in the description's Color line only, after the plain colour: "Color: Pink. The maker calls it ${r.official_color}."; never in the title or the Color item specific.`,
    // A store's section ("statement rings") or a phrase like "statement piece
    // design" is no measurement (29 Nov 2026: a Pandora ring 8 mm high was
    // made a statement piece from its page's section).
    `Statement pieces: leave "statement" as "unchanged" unless this page gives the item's measurement. A section or category name ("statement rings") or a description ("statement piece design") is not a measurement.`,
    "Never mention the store, the website or the price in the listing.",
  ].filter(Boolean);
  return lines.join("\n");
}

/** The page's facts as text the eBay pass may quote, like her notes. */
export function lookupEvidence(r: ProductLookup | undefined): string {
  if (!r || r.status !== "found") return "";
  return [r.model_name, r.material, r.dimensions, r.country, ...(r.other_facts ?? [])].filter(Boolean).join("\n");
}

/** One address as the search saw it: no www, no query or hash, no closing slash, any protocol. */
export function urlKey(url: string): string {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\./, "").toLowerCase();
    return `${host}${u.pathname.replace(/\/+$/, "").toLowerCase()}`;
  } catch {
    return "";
  }
}

/**
 * Every address the web search actually returned — its results and the pages
 * its answer cites. A link the model wrote that is not among them was made up
 * (12 Dec 2026: "pandora.net/en-us/products/rings/silver/190986cz" was built
 * by the model and opened Pandora's whole rings section).
 */
export function searchedUrls(content: unknown[]): Map<string, string> {
  const out = new Map<string, string>();
  const add = (u: unknown) => {
    const url = String(u ?? "");
    const k = /^https?:\/\//.test(url) ? urlKey(url) : "";
    if (k && !out.has(k)) out.set(k, url);
  };
  for (const b of content as { type?: string; content?: unknown; citations?: unknown }[]) {
    if (b?.type === "web_search_tool_result" && Array.isArray(b.content))
      for (const r of b.content as { url?: string }[]) add(r?.url);
    if (Array.isArray(b?.citations)) for (const c of b.citations as { url?: string }[]) add(c?.url);
  }
  return out;
}

/** The item's number or name at the end of an address ("190986cz"), to find its real page. */
function lastPart(url: string): string {
  try {
    const parts = new URL(url).pathname.split("/").filter(Boolean);
    return (parts[parts.length - 1] ?? "").replace(/\.html?$/i, "").toLowerCase();
  } catch {
    return "";
  }
}

/**
 * Keeps only links the search returned. A source page with a made-up address
 * takes the real result on the same site that carries the same item number;
 * with none, its facts go too — nothing shows they came from a page.
 */
export function keepSearchedOnly(lookup: ProductLookup, seen: Map<string, string>): ProductLookup {
  const ok = (url: string) => seen.has(urlKey(url));
  const real = (url: string) => (ok(url) ? seen.get(urlKey(url)) ?? url : url);
  lookup.prices = (lookup.prices ?? []).filter((p) => ok(p.url)).map((p) => ({ ...p, url: real(p.url) }));
  lookup.similar = (lookup.similar ?? []).filter((x) => ok(x.url));
  lookup.resale = (lookup.resale ?? []).filter((x) => ok(x.url));
  if (lookup.source && !ok(lookup.source.url)) {
    const host = hostOf(lookup.source.url).split(".").slice(-2).join(".");
    const id = lastPart(lookup.source.url);
    const match =
      id.length >= 4
        ? [...seen.values()].find((u) => hostOf(u).endsWith(host) && u.toLowerCase().includes(id))
        : undefined;
    if (match) {
      const was = lookup.source.url;
      lookup.source = { ...lookup.source, url: match };
      lookup.prices = (lookup.prices ?? []).map((p) => (p.url === was ? { ...p, url: match } : p));
    } else {
      for (const k of ["source", "product_name", "model_name", "official_color", "material", "dimensions", "country", "retail_price", "other_facts"] as const)
        delete (lookup as unknown as Record<string, unknown>)[k];
      lookup.status = lookup.similar.length ? "similar" : "not_found";
      lookup.error = "The search did not return the page the facts were said to come from, so nothing was taken from it.";
    }
  }
  return lookup;
}

/** Every result title the web search returned, by address — the page's own words, not the model's. */
export function searchedTitles(content: unknown[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const b of content as { type?: string; content?: unknown }[])
    if (b?.type === "web_search_tool_result" && Array.isArray(b.content))
      for (const r of b.content as { url?: string; title?: string }[]) {
        const k = /^https?:\/\//.test(String(r?.url ?? "")) ? urlKey(String(r.url)) : "";
        const t = String(r?.title ?? "").replace(/\s+/g, " ").trim();
        if (k && t && !out.has(k)) out.set(k, t.slice(0, 200));
      }
  return out;
}

// Words that name any piece, not this one: they cannot tell two rings apart.
const COMMON = new Set(
  `the and with for from new nwt nwot vintage womens women mens men size sizes ring rings band necklace necklaces bracelet bracelets
  earring earrings pendant charm charms brooch pin jewelry jewellery sterling silver gold rose yellow white plated tone tones metal 925 s925 14k 18k 10k
  clear cubic zirconia stone stones crystal crystals pave halo set authentic genuine original retired rare
  dress shirt top tee blouse sweater jacket coat jeans pants skirt shoes boots bag purse wallet case`.split(/\s+/).filter(Boolean),
);

/** The item's number (190986CZ) and names (Elegant Sparkle), from the listing and the found page. */
export function itemMarks(l: ListingResult, r: ProductLookup): { codes: string[]; names: string[][] } {
  const spec = (l.item_specifics ?? {}) as Record<string, unknown>;
  const val = (k: string) => {
    const v = spec[k];
    return Array.isArray(v) ? v.join(" ") : String(v ?? "");
  };
  const brandWords = new Set(String(l.brand ?? "").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean));
  // A one-word style from eBay's list (Halo, Cocktail, Solitaire) fits many
  // pieces: from her listing a name needs two words; the found page's own
  // name and number count as they are.
  const pieces: [string, number][] = [
    [val("Model"), 2],
    [val("MPN"), 2],
    [val("Style Number"), 2],
    [val("Style"), 2],
    [r.model_name ?? "", 1],
    [r.product_name ?? "", 1],
  ];
  if (r.status === "found" && r.source) pieces.push([lastPart(r.source.url).replace(/[-_]+/g, " "), 1]);
  const codes = new Set<string>();
  const names: string[][] = [];
  for (const [piece, least] of pieces) {
    for (const tok of piece.toUpperCase().split(/[^A-Z0-9-]+/)) {
      const t = tok.replace(/-/g, "");
      if (t.length >= 6 && (t.match(/\d/g) ?? []).length >= 3 && /[A-Z]/.test(t)) codes.add(t);
      else if (t.length >= 6 && /^\d+$/.test(t)) codes.add(t);
    }
    const words = piece
      .toLowerCase()
      .split(/[^a-z]+/)
      .filter((w) => w.length >= 3 && !COMMON.has(w) && !brandWords.has(w));
    if (new Set(words).size >= least) names.push([...new Set(words)]);
  }
  const seen = new Set<string>();
  return {
    codes: [...codes],
    names: names.filter((n) => {
      const k = n.join(" ");
      return !seen.has(k) && Boolean(seen.add(k));
    }),
  };
}

/** Does this listing's title or address name THIS item? */
export function namesTheItem(text: string, marks: { codes: string[]; names: string[][] }, brand = ""): boolean {
  const low = text.toLowerCase().replace(/%20|[-_/.+]/g, " ");
  const flat = low.replace(/[^a-z0-9]/g, "");
  if (marks.codes.some((c) => flat.includes(c.toLowerCase()))) return true;
  const words = new Set(low.split(/[^a-z0-9]+/));
  if (marks.names.some((n) => n.every((w) => words.has(w) || (w.length >= 5 && flat.includes(w))))) return true;
  // Nothing to tell this item by: the brand at least.
  if (!marks.codes.length && !marks.names.length) {
    const b = brand.toLowerCase().replace(/[^a-z0-9]/g, "");
    return !b || flat.includes(b);
  }
  return false;
}

/**
 * The price links she sees (the seller, 12 Dec 2026): each with the title the
 * search result itself gave, and only those whose title or address names this
 * item — its number or its name. Sold ones are marked; activeFirst() then
 * keeps them only when no active one is left.
 */
export function choosePrices(r: ProductLookup, l: ListingResult, titles: Map<string, string>): PriceLink[] {
  const marks = itemMarks(l, r);
  const own = r.status === "found" && r.source ? urlKey(r.source.url) : "";
  const kept = (r.prices ?? [])
    .map((p) => {
      const title = titles.get(urlKey(p.url)) ?? p.title;
      const q: PriceLink = { ...p, title };
      if (/\bsold\b/i.test(title)) q.sold = true;
      return q;
    })
    .filter((p) => {
      if (own && urlKey(p.url) === own) return true;
      let path = "";
      try {
        path = decodeURIComponent(new URL(p.url).pathname);
      } catch {
        path = p.url;
      }
      return namesTheItem(`${p.title} ${path}`, marks, String(l.brand ?? ""));
    });
  return kept;
}

/** Active listings when there are any; sold ones only when nothing is for sale (the seller, 12 Dec 2026). */
export function activeFirst(prices: PriceLink[]): PriceLink[] {
  const active = prices.filter((p) => !p.sold);
  return active.length ? active : prices;
}
