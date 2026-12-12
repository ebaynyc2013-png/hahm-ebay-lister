import { describe, expect, it } from "vitest";
import { tagKind } from "@/lib/analyze-core";
import type { ListingResult } from "@/lib/types";

const l = (item_type: string) => ({ item_type, title: item_type, description: "" }) as ListingResult;

describe("which hashtag layout (the seller, 12 Dec 2026)", () => {
  it("clothing and shoes, and hats, scarves and gloves, take a season", () => {
    for (const t of ["Wool Coat", "Ankle Boots", "Knit Beanie", "Silk Scarf", "Wool Hat", "Leather Gloves", "Knit Mittens"]) expect(tagKind(l(t)), t).toBe("clothing");
  });
  it("jewellery", () => {
    for (const t of ["Pendant Necklace", "Cocktail Ring", "Hoop Earrings"]) expect(tagKind(l(t)), t).toBe("jewelry");
  });
  it("everything else: cases, wallets, home goods", () => {
    for (const t of ["Eyeglass Case", "Wallet", "Hand Mirror"]) expect(tagKind(l(t)), t).toBe("other");
  });
});
