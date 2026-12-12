import { afterEach, describe, expect, it, vi } from "vitest";
import {
  activeFirst,
  checkLookup,
  choosePrices,
  itemMarks,
  LOOKUP_RULES,
  namesTheItem,
  searchedTitles,
  urlKey,
  type ProductLookup,
} from "@/lib/product-lookup";
import { linkState, saysNotFound } from "@/lib/link-check";
import type { ListingResult } from "@/lib/types";

// The seller, 12 Dec 2026 15:01: her Pandora ring's prices showed other
// rings (the last Poshmark one), and the brand link opened "page not found".
// 15:09: active listings from any platform first; sold ones only when there
// are none, marked SOLD.

const pandora = {
  brand: "Pandora",
  item_type: "Ring",
  title: "Pandora Clear CZ Sterling Silver Elegant Sparkle Ring Double Halo Size 56 US 7.5",
  item_specifics: { Style: "Halo", Model: "190986CZ" },
} as unknown as ListingResult;

const found: ProductLookup = {
  status: "found",
  source: { site: "Pandora", title: "Elegant Sparkle Ring", url: "https://us.pandora.net/en/rings/elegant-sparkle-ring/190986CZ.html" },
  product_name: "Elegant Sparkle Ring",
  model_name: "Elegant Sparkle",
  prices: [
    { site: "eBay", price: "$45", title: "Pandora Halo Ring Size 7", url: "https://www.ebay.com/itm/111" },
    { site: "eBay", price: "$66.99", title: "x", url: "https://www.ebay.com/itm/222" },
    { site: "Poshmark", price: "$45", title: "Pandora Elegant Sparkle Ring Size 7", url: "https://poshmark.com/listing/Pandora-Elegant-Silver-Crown-Rinf-abc" },
    { site: "Poshmark", price: "$35", title: "Pandora ring", url: "https://poshmark.com/listing/Pandora-Elegant-Sparkle-Ring-Size-6-def" },
  ],
};

const titles = new Map([
  [urlKey("https://www.ebay.com/itm/111"), "Pandora Sterling Silver Sparkling Halo Ring 198421C01 Size 58"],
  [urlKey("https://www.ebay.com/itm/222"), "PANDORA Elegant Sparkle Ring 190986CZ Size 60 S925 ALE"],
  [urlKey("https://poshmark.com/listing/Pandora-Elegant-Silver-Crown-Rinf-abc"), "Pandora Elegant Silver Crown Rinf | Poshmark"],
]);

describe("only listings of her own item", () => {
  it("knows the ring by its number and its name", () => {
    const m = itemMarks(pandora, found);
    expect(m.codes).toContain("190986CZ");
    expect(m.names).toContainEqual(["elegant", "sparkle"]);
    // A one-word eBay style (Halo) tells no two rings apart.
    expect(m.names.some((n) => n.length === 1 && n[0] === "halo")).toBe(false);
  });
  it("drops another ring, keeps hers, and shows the search result's own title", () => {
    const kept = choosePrices(found, pandora, titles);
    expect(kept.map((p) => p.url)).toEqual([
      "https://www.ebay.com/itm/222",
      "https://poshmark.com/listing/Pandora-Elegant-Sparkle-Ring-Size-6-def",
    ]);
    expect(kept[0].title).toBe("PANDORA Elegant Sparkle Ring 190986CZ Size 60 S925 ALE");
  });
  it("an item with nothing to tell it by needs its brand at least", () => {
    expect(namesTheItem("Gap Blue Shirt", { codes: [], names: [] }, "Gap")).toBe(true);
    expect(namesTheItem("Old Navy Blue Shirt", { codes: [], names: [] }, "Gap")).toBe(false);
  });
});

describe("active first, sold only when nothing is for sale", () => {
  it("keeps the active ones and leaves the sold out", () => {
    const r = checkLookup({ status: "not_found", prices: [
      { site: "eBay", price: "$50", title: "Ring (SOLD)", url: "https://www.ebay.com/itm/1" },
      { site: "Mercari", price: "$40", title: "Ring", url: "https://www.mercari.com/us/item/m2" },
    ] });
    expect(r.prices?.[0].sold).toBe(true);
    expect(activeFirst(r.prices ?? []).map((p) => p.site)).toEqual(["Mercari"]);
  });
  it("shows sold ones, marked, when there is no active one", () => {
    const sold = [{ site: "Poshmark", price: "$45", title: "Ring", url: "https://poshmark.com/listing/1", sold: true }];
    expect(activeFirst(sold)).toEqual(sold);
  });
  it("the search is told the same", () => {
    expect(LOOKUP_RULES).toContain("ACTIVE listings first");
    expect(LOOKUP_RULES).toContain('"sold":true');
    expect(LOOKUP_RULES).toContain("its US site");
  });
  it("search result titles are read from the search itself", () => {
    const t = searchedTitles([
      { type: "web_search_tool_result", content: [{ type: "web_search_result", url: "https://www.ebay.com/itm/9", title: "Real  title" }] },
    ]);
    expect(t.get(urlKey("https://www.ebay.com/itm/9"))).toBe("Real title");
  });
});

describe("a page that says not found is dead, a shop that refuses us is unsure", () => {
  afterEach(() => vi.unstubAllGlobals());
  const page = (status: number, html: string) => {
    const bytes = new TextEncoder().encode(html);
    return {
      status,
      body: new ReadableStream<Uint8Array>({
        start(c) {
          c.enqueue(bytes);
          c.close();
        },
      }),
    } as unknown as Response;
  };
  it("reads the title", () => {
    expect(saysNotFound("<html><title>Page Not Found | Pandora</title>")).toBe(true);
    expect(saysNotFound("<title>Elegant Sparkle Ring | Pandora US</title>")).toBe(false);
  });
  it("200 with a not-found title is dead; a real page is open; 403 is unsure", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => page(200, "<title>Page not found</title>")));
    expect(await linkState("https://sg.pandora.net/en/x/190986CZ.html")).toBe("dead");
    vi.stubGlobal("fetch", vi.fn(async () => page(200, "<title>Elegant Sparkle Ring</title>")));
    expect(await linkState("https://us.pandora.net/en/x/190986CZ.html")).toBe("open");
    vi.stubGlobal("fetch", vi.fn(async () => page(403, "<title>Access denied</title>")));
    expect(await linkState("https://sg.pandora.net/en/x/190986CZ.html")).toBe("unsure");
  });
});
