import { describe, expect, it } from "vitest";
import { applyRevision } from "@/lib/revise";
import { lookupFacts, PAGE_FACTS_LEAD } from "@/lib/product-lookup";
import { applyRingSize } from "@/lib/ring-size";
import { buildProfiledAnalysisPrompt } from "@/lib/prompts";
import type { ListingResult } from "@/lib/types";

// The Pandora ring of 29 Nov 2026 on the test copy.
const ring = (): ListingResult =>
  ({
    title: "Pandora Silver CZ Round Pavé Cluster Ring Size EU 56 US 7.5 Beaded Band",
    description: "Pandora Silver CZ Round Pavé Cluster Ring Size EU 56 US 7.5 Beaded Band\n\nBrand: Pandora",
    brand: "Pandora",
    size: "Size EU 56",
    statement: { answer: "no", measure: "ring top about 8 mm" },
    item_specifics: { Brand: "Pandora", Style: "Cluster" },
  }) as unknown as ListingResult;

describe("a product page cannot make a piece a statement piece by its section name", () => {
  it("page facts without a measurement: statement stays as it was", () => {
    const facts = `${PAGE_FACTS_LEAD} (Pandora Official). x\nAlso: Statement piece design`;
    const { patch, changed } = applyRevision(ring(), { statement: "yes" }, facts);
    expect(patch.statement).toBeUndefined();
    expect(changed).not.toContain("Statement: Yes");
  });
  it("page facts with a measurement may settle it; her own words settle it as before", () => {
    const measured = `${PAGE_FACTS_LEAD} (Pandora Official). x\nMeasurements: 25 mm wide`;
    expect(applyRevision(ring(), { statement: "yes" }, measured).patch.statement?.answer).toBe("yes");
    expect(applyRevision(ring(), { statement: "yes" }, "it is a statement piece").patch.statement?.answer).toBe("yes");
  });
  it("the page facts tell the AI so, and a plain maker colour is not repeated", () => {
    const f = lookupFacts({
      status: "found",
      source: { site: "Pandora Official", title: "t", url: "https://uk.pandora.net/x" },
      official_color: "Silver",
    });
    expect(f.startsWith(PAGE_FACTS_LEAD)).toBe(true);
    expect(f).toContain("is not a measurement");
    expect(f).not.toContain("The maker calls it Silver");
    const g = lookupFacts({
      status: "found",
      source: { site: "Coach", title: "t", url: "https://coach.com/x" },
      official_color: "Chalk",
    });
    expect(g).toContain("The maker calls it Chalk");
  });
});

describe("rings: no generic Size row beside Ring Size", () => {
  it("drops 'Size EU 56' when the category has Ring Size and no Size field", () => {
    const aspects: Record<string, string[]> = { Size: ["Size EU 56"], "Ring Size": ["7.5"] };
    applyRingSize(aspects, [{ name: "Ring Size", values: [] }], ring());
    expect(aspects.Size).toBeUndefined();
    expect(aspects["Ring Size"]).toBeDefined();
  });
});

describe("the title uses its room for true words", () => {
  it("the rule is in the writer's instructions", () => {
    expect(buildProfiledAnalysisPrompt("auto")).toContain("do not leave room unused that a TRUE search word would fill");
  });
});

describe("the online search uses Sonnet (the seller, 29 Nov 2026)", () => {
  it("not the small model that matched the wrong ring", async () => {
    const { readFileSync } = await import("node:fs");
    expect(readFileSync("app/api/lookup/route.ts", "utf8")).toContain('LOOKUP_MODEL = "claude-sonnet-4-6"');
  });
});

describe("sizes under 1 inch: two decimals, millimetres from the real measurement (29 Nov 2026)", () => {
  it("the writer, the update and the online facts all carry the rule", async () => {
    const { REVISE_RULES } = await import("@/lib/revise");
    expect(buildProfiledAnalysisPrompt("auto")).toContain('"Ring top: Approximately 0.31" (8 mm)"');
    expect(REVISE_RULES).toContain('"Ring top: Approximately 0.31" (8 mm)"');
    const f = lookupFacts({
      status: "found",
      source: { site: "Pandora Official", title: "t", url: "https://ca.pandora.net/x" },
      dimensions: "8mm high, 2mm wide",
    });
    expect(f).toContain('8 mm → 0.31" (8 mm)');
  });
  it("an eBay field without a list gets 0.31 in, not 0.25 in", async () => {
    const { applyMeasuredDimensions } = await import("@/lib/listing-defaults");
    const aspects: Record<string, string[]> = {};
    applyMeasuredDimensions(aspects, [{ name: "Item Width", values: [] }], {
      description: 'T\n\nMeasurements: Approximately 0.31"W x 0.08"D (8 W x 2 D mm)',
    } as never);
    expect(aspects["Item Width"]).toEqual(["0.31 in"]);
  });
});

describe("the seller's jewellery decisions of 29 Nov 2026", () => {
  it("jewellery measurement line: no h/w/d letters, the unit after every number", async () => {
    const p = buildProfiledAnalysisPrompt("auto");
    expect(p).toContain('"Ring top: Approximately 0.12" x 0.31" x 0.08" (3 mm x 8 mm x 2 mm)"');
    expect(p).toContain("Bags, boxes, clothing and everything else keep the format with the letters.");
    const { REVISE_RULES } = await import("@/lib/revise");
    expect(REVISE_RULES).toContain('(3 mm x 8 mm x 2 mm)');
    expect(lookupFacts({ status: "found", source: { site: "Pandora", title: "t", url: "https://ca.pandora.net/x" }, dimensions: "Height 3 mm" })).toContain("(3 mm x 8 mm x 2 mm)");
  });
  // Replaced on 12 Dec 2026 by her Vendoo formula: brand, colour, material,
  // model, item, details, size, aesthetic; "Clear CZ" keeps its colour word.
  it("jewellery title order: her Vendoo formula (12 Dec 2026)", () => {
    const p = buildProfiledAnalysisPrompt("auto");
    expect(p).toContain("JEWELLERY TITLE WORD ORDER");
    expect(p).toContain('Example: "Pandora Clear CZ Sterling Silver Radiant Elegance Ring Size EU 56 US 7.5"');
    expect(p).toContain('"Band Ring" ONLY for a thin, plain band or a stackable band');
    expect(p).not.toContain("clear cubic zirconia, clear crystal and white diamonds take no colour word");
  });
  it("stone sizes stay empty: never filled from the piece's measurement, cleared if anything filled them", async () => {
    const { applyMeasuredDimensions, clearStoneSizes } = await import("@/lib/listing-defaults");
    const aspects: Record<string, string[]> = {};
    applyMeasuredDimensions(aspects, [{ name: "Main Stone Width", values: [] }], {
      description: 'T\n\nMeasurements: Approximately 0.31"W x 0.08"D (8 W x 2 D mm)',
    } as never);
    expect(aspects["Main Stone Width"]).toBeUndefined();
    const filled: Record<string, string[]> = { "Main Stone Width": ["0.31 in"], "Main Stone Depth": ["0.08 in"], "Band Width": ["2 mm"] };
    expect(clearStoneSizes(filled)).toBe(true);
    expect(filled).toEqual({ "Band Width": ["2 mm"] });
  });
  it("prices: only the page of one item, never a search or catalogue page", async () => {
    const { checkLookup, isListPage } = await import("@/lib/product-lookup");
    expect(isListPage("https://www.etsy.com/market/pandora_elegance_ring")).toBe(true);
    expect(isListPage("https://www.ebay.com/sch/i.html?_nkw=pandora")).toBe(true);
    expect(isListPage("https://www.ebay.com/p/1075150393")).toBe(true);
    expect(isListPage("https://poshmark.com/search?query=pandora")).toBe(true);
    expect(isListPage("https://www.ebay.com/itm/146525801440")).toBe(false);
    expect(isListPage("https://www.etsy.com/listing/123/pandora-ring")).toBe(false);
    expect(isListPage("https://www.nordstrom.com/s/pandora-ring/123")).toBe(false);
    expect(isListPage("https://www.macys.com/shop/product/pandora-ring?ID=1")).toBe(false);
    expect(isListPage("https://ca.pandora.net/en/radiant-elegance-clear-cz/190986CZ.html")).toBe(false);
    const r = checkLookup({ status: "not_found", prices: [
      { site: "Etsy", price: "$34.95", title: "x", url: "https://www.etsy.com/market/pandora_elegance_ring" },
      { site: "eBay", price: "$19.99", title: "y", url: "https://www.ebay.com/itm/206104057526" },
    ] }, "Pandora");
    expect(r.prices?.map((p) => p.site)).toEqual(["eBay"]);
  });
});

describe("the description's Style line: the piece's own name before its collection (29 Nov 2026)", () => {
  it("writer, update and online facts all say so, and the page's name is passed on", async () => {
    expect(buildProfiledAnalysisPrompt("auto")).toContain("The collection or line name only when the piece's own name is not known");
    const { REVISE_RULES } = await import("@/lib/revise");
    expect(REVISE_RULES).toContain("Style is the piece's own name (without the brand); the collection only when it has no name of its own.");
    const f = lookupFacts({
      status: "found",
      source: { site: "Pandora", title: "t", url: "https://ca.pandora.net/x" },
      product_name: "Elegant Sparkle Ring",
      model_name: "190986CZ",
      other_facts: ["Collection: Pandora Timeless"],
    });
    expect(f).toContain("The piece's own name on the page: Elegant Sparkle Ring");
    expect(f).toContain("the collection or line name only when the piece has no name of its own");
  });
});
