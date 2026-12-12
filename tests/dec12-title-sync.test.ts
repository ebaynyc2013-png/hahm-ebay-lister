// 12 Dec 2026, from her look at the Pandora draft: "Sterling Silver" must
// keep its Silver, a halo ring never gets "Band", and the description's first
// line follows the title.
import { describe, expect, it } from "vitest";
import { titleWithSizes } from "@/lib/size-rules";
import { bandBeforeRing } from "@/lib/jewelry-title";
import { descriptionWithTitle } from "@/lib/title-line";
import type { ListingResult } from "@/lib/types";

const ring = {
  item_type: "Ring",
  brand: "Pandora",
  size: "EU 56",
  aesthetics: ["Minimalist", "Classiccore", "Coquette"],
  category_path: "Jewelry & Watches > Fine Jewelry > Rings",
} as unknown as ListingResult;

describe("the old Pandora title, cleaned by the rules", () => {
  it("keeps Sterling Silver whole and drops the lone Silver and the Band", () => {
    const out = titleWithSizes("Pandora Silver Clear CZ Sterling Silver Halo Ring EU 56 US 7.5 Pave Beaded Band", ring);
    expect(out).toContain("Sterling Silver");
    expect(out).not.toMatch(/Pandora Silver/);
    expect(out).not.toMatch(/\bBand\b/);
    expect(out).toContain("Size 56 US 7.5");
    expect(out.length).toBeLessThanOrEqual(80);
  });
});

describe("Band only in Band Ring", () => {
  it("never adds Band; keeps a Band Ring the writer chose", () => {
    expect(bandBeforeRing("Pandora Clear CZ Halo Ring Size 56 Beaded Band")).toBe("Pandora Clear CZ Halo Ring Size 56 Beaded");
    expect(bandBeforeRing("Tiffany Sterling Silver Band Ring Size 7")).toBe("Tiffany Sterling Silver Band Ring Size 7");
  });
});

describe("the description's first line follows the title", () => {
  const d = "Old Title Here\n\nCondition: Pre-owned.\nMetal: Sterling silver.";
  it("changes the first line when it is the title", () => {
    expect(descriptionWithTitle(d, "Old Title Here", "Old Title Here New")).toBe(
      "Old Title Here New\n\nCondition: Pre-owned.\nMetal: Sterling silver.",
    );
  });
  it("leaves a description that does not start with the title", () => {
    const other = "Condition: Pre-owned.\nMetal: Sterling silver.";
    expect(descriptionWithTitle(other, "Old Title Here", "New")).toBe(other);
    expect(descriptionWithTitle("", "Old", "New")).toBe("");
  });
});
