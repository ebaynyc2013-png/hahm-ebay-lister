import { describe, expect, it } from "vitest";
import { bandBeforeRing, jewelryTitleRules, withoutClearStone, withoutExtraMetalColor } from "@/lib/jewelry-title";
import { keepSearchedOnly, searchedUrls, urlKey, type ProductLookup } from "@/lib/product-lookup";
import { lostTheItem } from "@/lib/link-check";
import type { ListingResult } from "@/lib/types";

const ring = { item_type: "Ring", brand: "Pandora" } as ListingResult;

describe("jewellery title rules (12 Dec 2026)", () => {
  it("fixes the Pandora test title", () => {
    expect(
      jewelryTitleRules("Pandora Silver Clear CZ Sterling Silver Halo Ring EU 56 US 7.5 Pave Beaded Band", ring),
    ).toBe("Pandora CZ Sterling Silver Halo Band Ring EU 56 US 7.5 Pave Beaded");
  });
  it("keeps the metal and drops only the lone colour word", () => {
    expect(withoutExtraMetalColor("Gold Blue Topaz 14K Yellow Gold Ring")).toBe("Blue Topaz 14K Yellow Gold Ring");
    expect(withoutExtraMetalColor("Sterling Silver Ring")).toBe("Sterling Silver Ring");
    expect(withoutExtraMetalColor("Silver Jeans Co. Silver Denim Sterling Silver", "Silver Jeans Co.")).toBe(
      "Silver Jeans Co. Denim Sterling Silver",
    );
  });
  it("keeps Clear Quartz, drops Clear before CZ", () => {
    expect(withoutClearStone("Clear Quartz Clear CZ Ring")).toBe("Clear Quartz CZ Ring");
  });
  it("puts Band right before Ring", () => {
    expect(bandBeforeRing("Tiffany Band Sterling Silver Ring Size 7")).toBe("Tiffany Sterling Silver Band Ring Size 7");
    expect(bandBeforeRing("Pandora Band Ring Beaded Band")).toBe("Pandora Band Ring Beaded");
    expect(bandBeforeRing("Pandora Halo Ring")).toBe("Pandora Halo Ring");
  });
  it("leaves clothing alone", () => {
    const shirt = { item_type: "Shirt", brand: "Gap" } as ListingResult;
    expect(jewelryTitleRules("Gap Silver Shirt Silver Tone Buttons", shirt)).toBe("Gap Silver Shirt Silver Tone Buttons");
  });
});

describe("price links only from the search (12 Dec 2026)", () => {
  const blocks = [
    {
      type: "web_search_tool_result",
      content: [
        { type: "web_search_result", url: "https://us.pandora.net/en/rings/radiant-elegance-ring/190986CZ.html" },
        { type: "web_search_result", url: "https://www.ebay.com/itm/206104057526" },
      ],
    },
    { type: "text", text: "x", citations: [{ url: "https://www.etsy.com/listing/123456/pandora-ring" }] },
  ];
  const seen = searchedUrls(blocks);
  it("collects results and citations", () => {
    expect(seen.has(urlKey("https://ebay.com/itm/206104057526?x=1"))).toBe(true);
    expect(seen.has(urlKey("https://www.etsy.com/listing/123456/pandora-ring"))).toBe(true);
  });
  it("drops a made-up price link, moves a made-up source to the real page", () => {
    const lk: ProductLookup = {
      status: "found",
      source: { site: "pandora.net", title: "Ring", url: "http://www.pandora.net/en-us/products/rings/silver/190986cz" },
      product_name: "Elegant Sparkle Ring",
      similar: [],
      resale: [],
      prices: [
        { site: "pandora.net", price: "$60", title: "", url: "http://www.pandora.net/en-us/products/rings/silver/190986cz" },
        { site: "eBay", price: "$19.99", title: "", url: "https://www.ebay.com/itm/206104057526" },
        { site: "Poshmark", price: "$30", title: "", url: "https://poshmark.com/listing/made-up-1" },
      ],
    };
    const out = keepSearchedOnly(lk, seen);
    expect(out.source?.url).toBe("https://us.pandora.net/en/rings/radiant-elegance-ring/190986CZ.html");
    expect(out.prices?.map((p) => p.site)).toEqual(["eBay"]);
  });
  it("drops the facts when the source page was never returned", () => {
    const lk: ProductLookup = {
      status: "found",
      source: { site: "x", title: "", url: "https://brand.com/p/zz999" },
      product_name: "Thing",
      similar: [],
      resale: [],
      prices: [],
    };
    const out = keepSearchedOnly(lk, seen);
    expect(out.source).toBeUndefined();
    expect(out.product_name).toBeUndefined();
    expect(out.status).toBe("not_found");
  });
});

describe("a redirect that lost the item (12 Dec 2026)", () => {
  it("counts a category or home page as lost", () => {
    expect(
      lostTheItem(
        "http://www.pandora.net/en-us/products/rings/silver/190986cz",
        "https://us.pandora.net/en/charms/sterling-silver/?site=us",
      ),
    ).toBe(true);
    expect(lostTheItem("https://shop.com/products/ring-abc", "https://shop.com/")).toBe(true);
  });
  it("keeps the same item at a new address", () => {
    expect(lostTheItem("http://www.ebay.com/itm/206104057526", "https://www.ebay.com/itm/206104057526?x=1")).toBe(false);
  });
});
