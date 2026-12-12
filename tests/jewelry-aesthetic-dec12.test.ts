import { describe, expect, it } from "vitest";
import { fillWithAesthetic, withoutJewelryDetails } from "@/lib/jewelry-title";
import { fitByFormula } from "@/lib/title-formula";
import type { ListingResult } from "@/lib/types";

// The seller, 12 Dec 2026 15:30: "в jewelry aesthetics важнее, чем в одежде.
// И в одежде, в вещах, в туфлях, в сумках и аксессуарах детали важнее
// эстетики." Nobody searches "Double Halo".

const ring = { brand: "Pandora", item_type: "Ring", aesthetics: ["Coquette", "Old Money"] } as unknown as ListingResult;
const test80 = "Pandora Clear CZ Sterling Silver Elegant Sparkle Ring Double Halo Size 56 US 7.5";

describe("jewellery: the aesthetic before the details", () => {
  it("her Pandora draft: Double Halo goes, Coquette comes in", () => {
    expect(test80.length).toBe(80);
    expect(fillWithAesthetic(test80, ring)).toBe("Pandora Clear CZ Sterling Silver Elegant Sparkle Ring Size 56 US 7.5 Coquette");
  });
  it("Coquette does not fit: a shorter aesthetic that does", () => {
    const l = { ...ring, aesthetics: ["Coquette", "Y2K"] } as unknown as ListingResult;
    const t = "Pandora Clear CZ Sterling Silver Elegant Sparkle Ring Double Halo Size EU 56 US 7.5";
    const out = fillWithAesthetic(t, l);
    expect(out.length).toBeLessThanOrEqual(80);
    expect(out).toMatch(/Size EU 56 US 7.5 (?:Coquette|Y2K)$/);
    expect(out).not.toContain("Double Halo");
  });
  it("no aesthetic fits even without details: the title stays as it was", () => {
    const l = { ...ring, aesthetics: ["Romantic Whimsigoth Fairycore"] } as unknown as ListingResult;
    expect(fillWithAesthetic(test80, l)).toBe(test80);
  });
  it("never the brand, the item word or the size", () => {
    const out = withoutJewelryDetails("Pandora Sterling Silver Ring Double Halo Pave Size 7", ring, () => false);
    expect(out).toBe("Pandora Sterling Silver Ring Double Halo Pave Size 7");
    expect(withoutJewelryDetails("Pandora Sterling Silver Ring Double Halo Pave Size 7", ring, (t) => t.length <= 35)).toBe(
      "Pandora Sterling Silver Ring Size 7",
    );
  });
  it("over 80: the details go before the aesthetic", () => {
    const t = "Pandora Clear CZ Sterling Silver Elegant Sparkle Ring Double Halo Size 56 US 7.5 Coquette";
    expect(fitByFormula(t, ring)).toBe("Pandora Clear CZ Sterling Silver Elegant Sparkle Ring Size 56 US 7.5 Coquette");
  });
});

describe("clothing, shoes, bags: the details before the aesthetic, as before", () => {
  const dress = { brand: "Zara", item_type: "Dress", aesthetics: ["Coquette"] } as unknown as ListingResult;
  it("a full title keeps its details and takes no aesthetic", () => {
    const t = "Zara Black Pure Silk Slip Midi Dress Sheer Back Lace Trim Adjustable Straps Size M Medium";
    expect(fillWithAesthetic(t, dress)).toBe(t);
  });
  it("over 80: the aesthetic goes first", () => {
    const t = "Zara Black Pure Silk Slip Midi Dress Sheer Back Lace Trim Adjustable Straps Size M Medium Coquette";
    expect(fitByFormula(t, dress)).not.toContain("Coquette");
    expect(fitByFormula(t, dress)).toContain("Sheer Back");
  });
});
