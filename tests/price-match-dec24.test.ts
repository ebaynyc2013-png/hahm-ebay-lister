import { describe, expect, it } from "vitest";
import { closest, matchLevel, matchProfile } from "@/lib/ebay/price-match";
import type { ListingResult } from "@/lib/types";

// The seller, 24 Dec 2026: "чтобы он находил больше цен". The free eBay check
// found nothing for any of her 26 cards; a looser one must still never price
// another item as hers.
const card = (l: Partial<ListingResult>) => ({ description: "", ...l }) as ListingResult;
const level = (l: ListingResult, title: string) => matchLevel(title, matchProfile(l));

const ring = card({
  title: "Pandora Clear CZ Sterling Silver Radiant Elegance Ring Size 56 US 7.5 Coquette",
  brand: "Pandora",
  item_type: "Ring",
  search_terms: ["Pandora Radiant Elegance ring", "Pandora double halo CZ ring"],
  item_specifics: { Model: "190986CZ" },
});
const pumps = card({
  title: "Casadei Black Bronze Suede Peep Toe Pumps Stiletto Heels Size 6.5 EU 37",
  brand: "Casadei",
  item_type: "Peep Toe Pumps",
  search_terms: ["Casadei suede pumps", "Casadei peep toe heels", "black suede bronze trim pumps"],
});
const choker = card({
  title: "David Yurman Black Onyx Sterling Silver 14K Gold Station Choker Necklace",
  brand: "David Yurman",
  item_type: "Necklace",
  search_terms: ["David Yurman onyx necklace", "sterling silver station necklace", "black onyx bead necklace"],
});

describe("eBay's free price check", () => {
  it("knows the same ring by its name or number, and no other ring", () => {
    expect(level(ring, "PANDORA Radiant Elegance Halo Sterling Silver Ring")).toBe("same");
    expect(level(ring, "Pandora ring size 7 190986CZ")).toBe("same");
    expect(level(ring, "Pandora Sparkling Halo Ring 180986CZ")).toBe(null);
    expect(level(ring, "Pandora Silver Halo CZ Ring Size 56")).toBe(null);
  });
  it("never calls a stone or a kind of heel the item's own name", () => {
    expect(level(choker, "David Yurman Hampton 14K Gold Black Onyx Sterling Silver Choker Necklace 15.25\" Retired")).toBe("similar");
    expect(level(pumps, "Casadei Pumps Heels Black Suede Peep Toe Size 38.5")).toBe("similar");
  });
  it("leaves out pieces of another worth", () => {
    expect(level(choker, "David Yurman Sterling Silver Black Onyx Bead Station Chain Necklace")).toBe(null);
    expect(level(pumps, "CASADEI Black Suede Pointed Toe Pumps")).toBe(null);
    expect(level(pumps, "Casadei Black Suede Block Heel Sandals Peep Toe")).toBe(null);
    expect(level(pumps, "Casadei Black Patent Leather Peep Toe Pumps Bronze")).toBe(null);
    expect(level(pumps, "Casadei Burgundy Suede Peep Toe Pumps")).toBe(null);
  });
  it("keeps to her shade when three listings name it", () => {
    const palette = card({
      title: "Lancome Color Design Eye Brightening 5 Shadow Liner Palette 100 Taupe Craze",
      brand: "Lancome",
      item_type: "Palette",
      search_terms: ["Lancome Color Design", "Taupe Craze 100", "eye brightening palette"],
    });
    const p = matchProfile(palette);
    const found = [
      "Lancome Color Design Palette 100 Taupe Craze SEALED",
      "Lancome Color Design Palette 100 Taupe Craze New in Box",
      "Taupe Craze Lancome Color Design Palette NIB",
      "Lancome Color Design Eye Brightening Palette Rosy Flush",
    ].map((title) => ({ item: title, title, level: matchLevel(title, p) }));
    expect(closest(found, p)).toHaveLength(3);
  });
});
