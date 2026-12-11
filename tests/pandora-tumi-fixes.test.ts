import { describe, expect, it } from "vitest";
import { fineJewelryProblem, manMadeMainStone } from "@/lib/fine-jewelry";
import { applyNamedStyle, clearUncountedStones } from "@/lib/listing-defaults";
import { draftIssueItems } from "@/lib/client-review";
import type { ItemGroup, ListingResult } from "@/lib/types";

// The Pandora CZ ring and the Tumi case of 10 Dec 2026.
const ring = (): ListingResult =>
  ({
    title: "Pandora Radiant Elegance CZ Halo Sterling Silver Band Ring Size EU 56 US 7.5",
    description: "…\n\nStones: Clear cubic zirconia, round cut.",
    item_specifics: { Brand: "Pandora", "Main Stone": "Cubic Zirconia", Style: "Cocktail" },
  }) as unknown as ListingResult;

describe("eBay's Fine Jewelry takes only a natural main stone (10 Dec 2026)", () => {
  it("a cubic zirconia ring in Fine Jewelry is stopped before eBay refuses it", () => {
    const p = fineJewelryProblem("Jewelry & Watches > Fine Jewelry > Rings", ring());
    expect(p).toContain("Cubic Zirconia");
    expect(p).toContain("Fashion Jewelry");
  });
  it("Fashion Jewelry is fine, and a natural stone in Fine Jewelry is fine", () => {
    expect(fineJewelryProblem("Jewelry & Watches > Fashion Jewelry > Rings", ring())).toBeNull();
    const sapphire = { ...ring(), item_specifics: { "Main Stone": "Sapphire" } } as ListingResult;
    expect(fineJewelryProblem("Jewelry & Watches > Fine Jewelry > Rings", sapphire)).toBeNull();
    expect(fineJewelryProblem("", ring())).toBeNull();
  });
  it("reads the stone from the field, and from the title when there is no field", () => {
    expect(manMadeMainStone(ring())).toBe("Cubic Zirconia");
    const noField = { title: "Silver Moissanite Solitaire Ring", item_specifics: {} } as unknown as ListingResult;
    expect(manMadeMainStone(noField)).toBe("Moissanite");
    const pearl = { title: "Cultured Pearl Necklace", item_specifics: {} } as unknown as ListingResult;
    expect(manMadeMainStone(pearl)).toBe("");
  });
  it("the check bar stops the draft and points at the category", () => {
    const g = {
      sku: "SKU-1",
      photoIds: ["p1"],
      listing: { ...ring(), suggested_price: 40, description: "x", category_id: "261994", ebay_condition: "3000" },
      preparation: {
        categoryId: "261994",
        categoryName: "Jewelry & Watches > Fine Jewelry > Rings",
        aspects: [],
        conditions: [{ value: "3000", label: "Pre-owned" }],
        expiresAt: Date.now() + 3600_000,
        signature: "x",
      },
    } as unknown as ItemGroup;
    const texts = draftIssueItems(g);
    const hit = texts.find((i) => i.text.includes("Fine Jewelry"));
    expect(hit?.field).toBe("category");
  });
});

describe("the fields expire — the draft must still be preparable (10 Dec 2026)", () => {
  const base = (expiresAt: number) =>
    ({
      sku: "SKU-1",
      photoIds: ["p1"],
      listing: { ...ring(), suggested_price: 40, description: "x", category_id: "67681", ebay_condition: "3000" },
      preparation: {
        categoryId: "67681",
        categoryName: "Jewelry & Watches > Fashion Jewelry > Rings",
        aspects: [],
        conditions: [{ value: "3000", label: "Pre-owned" }],
        expiresAt,
        signature: "x",
      },
    }) as unknown as ItemGroup;
  it("an expired preparation says what to press", () => {
    const issue = draftIssueItems(base(Date.now() - 1000)).find((i) => i.field === "category");
    expect(issue?.text).toContain("Prepare the fields again");
  });
  it("a fresh one raises nothing about the category", () => {
    expect(draftIssueItems(base(Date.now() + 3600_000)).some((i) => i.field === "category")).toBe(false);
  });
});

describe("no counting stones off a photo (10 Dec 2026)", () => {
  it("a number no source states is removed; a stated one stays", () => {
    const a: Record<string, string[]> = { "Number of Gemstones": ["37"], Brand: ["Pandora"] };
    expect(clearUncountedStones(a, { description: "Stones: clear cubic zirconia.", title: "" } as never)).toBe(true);
    expect(a["Number of Gemstones"]).toBeUndefined();
    expect(a.Brand).toEqual(["Pandora"]);
    const b: Record<string, string[]> = { "Number of Gemstones": ["68"] };
    expect(clearUncountedStones(b, { web_facts: "68 pavé-set round brilliant-cut stones", title: "" } as never)).toBe(false);
    expect(b["Number of Gemstones"]).toEqual(["68"]);
  });
});

describe("Style takes the word the title uses (10 Dec 2026)", () => {
  const meta = [{ name: "Style", values: ["Band", "Cluster", "Cocktail", "Halo", "Solitaire"] }];
  it("a halo ring titled Halo is Style Halo, not Cocktail", () => {
    const a: Record<string, string[]> = { Style: ["Cocktail"] };
    expect(applyNamedStyle(a, meta, { title: "Pandora CZ Halo Sterling Silver Band Ring" } as never)).toBe(false);
    // "Band" and "Halo" both appear — two words, so the program keeps out of it.
    const b: Record<string, string[]> = { Style: ["Cocktail"] };
    expect(applyNamedStyle(b, meta, { title: "Pandora CZ Halo Sterling Silver Ring" } as never)).toBe(true);
    expect(b.Style).toEqual(["Halo"]);
  });
  it("leaves a Style the title also names, and fields with no list", () => {
    const a: Record<string, string[]> = { Style: ["Halo"] };
    expect(applyNamedStyle(a, meta, { title: "CZ Halo Ring" } as never)).toBe(false);
    const b: Record<string, string[]> = { Style: ["Cocktail"] };
    expect(applyNamedStyle(b, [{ name: "Style", values: [] }], { title: "CZ Halo Ring" } as never)).toBe(false);
    expect(b.Style).toEqual(["Cocktail"]);
  });
});
