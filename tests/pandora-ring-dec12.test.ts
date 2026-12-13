import { describe, expect, it } from "vitest";
import { cleanEtsyTags, cleanHashtags, etsySpareTags } from "@/lib/marketplace-tags";
import { withoutMinimalistSparkle } from "@/lib/aesthetics";
import { withPieceName } from "@/lib/jewelry-title";
import { applyRevision } from "@/lib/revise";
import { lookupFacts, PAGE_FACTS_LEAD } from "@/lib/product-lookup";
import type { ListingResult } from "@/lib/types";

// The Pandora ring of 12 Dec 2026 (the seller): "silver tone ring" on a 925
// ring, #capsulewardrobe and #minimalist on a pave double-halo ring, the
// official name "Elegant Sparkle" missing from the title, and Etsy tags that
// said the same thing twice.

const STERLING = { karat: false, sterling: true, genuineLeather: false };
const ring = {
  title: "Pandora Clear CZ Sterling Silver Double Halo Pave Ring Size 56 US 7.5 Coquette",
  description: "",
  brand: "Pandora",
  item_type: "Ring",
  category_path: "Jewelry & Watches > Fashion Jewelry > Rings",
  size: "56",
  aesthetics: ["Coquette"],
  item_specifics: { "Ring Size": "7.5" },
} as unknown as ListingResult;

describe("Pandora ring, 12 Dec 2026 evening", () => {
  it("a 925 piece is never silver tone, a karat piece never gold tone", () => {
    expect(cleanEtsyTags(["silver tone ring", "sterling silver ring"], STERLING)).toEqual(["sterling silver ring"]);
    expect(cleanEtsyTags(["gold tone ring", "14k gold ring"], { karat: true, sterling: false, genuineLeather: false })).toEqual([
      "14k gold ring",
    ]);
    const tags = cleanHashtags(["#coquette", "#silvertone"], { evidence: STERLING, aesthetics: ["Coquette"], kind: "jewelry" });
    expect(tags).not.toContain("#silvertone");
  });

  it("each aesthetic, sterling and cz in one Etsy tag only", () => {
    const tags = cleanEtsyTags(
      [
        "pandora ring",
        "sterling silver ring",
        "cubic zirconia ring",
        "coquette jewelry",
        "coquette ring",
        "925 silver ring",
        "cz cluster ring",
        "minimalist ring",
        "minimalist jewelry",
      ],
      STERLING,
    );
    expect(tags).toEqual(["pandora ring", "sterling silver ring", "cubic zirconia ring", "coquette jewelry", "minimalist ring"]);
  });

  it("no wardrobe words on jewellery; clothing keeps them", () => {
    const j = cleanHashtags(["#minimalist", "#capsulewardrobe"], { evidence: STERLING, aesthetics: ["Minimalist"], kind: "jewelry" });
    expect(j).not.toContain("#capsulewardrobe");
    const c = cleanHashtags(["#minimalist", "#capsulewardrobe"], { aesthetics: ["Minimalist"], kind: "clothing" });
    expect(c).toContain("#capsulewardrobe");
  });

  it("a pave or halo piece of jewellery is never Minimalist", () => {
    expect(withoutMinimalistSparkle(["Coquette", "Minimalist"], "Double Halo Pave Ring", true)).toEqual(["Coquette"]);
    expect(withoutMinimalistSparkle(["Minimalist"], "Plain thin band ring", true)).toEqual(["Minimalist"]);
    expect(withoutMinimalistSparkle(["Minimalist"], "Halo print dress", false)).toEqual(["Minimalist"]);
  });

  it("the official name takes the model place; the old model words become details", () => {
    expect(withPieceName("Pandora Clear CZ Sterling Silver Double Halo Pave Ring Size 56", ring, "Pandora Elegant Sparkle Ring")).toBe(
      "Pandora Clear CZ Sterling Silver Elegant Sparkle Ring Double Halo Pave Size 56",
    );
    expect(withPieceName(ring.title, ring, "Elegant Sparkle Ring")).toContain("Elegant Sparkle Ring");
    // Already there: unchanged.
    const t = "Pandora Sterling Silver Elegant Sparkle Ring";
    expect(withPieceName(t, ring, "Elegant Sparkle")).toBe(t);
  });

  it("the search online puts it in the final title, within 80, details dropped first", () => {
    const facts = lookupFacts({
      status: "found",
      source: { site: "Pandora", title: "Elegant Sparkle Ring", url: "https://sg.pandora.net/x" },
      product_name: "Elegant Sparkle Ring",
      model_name: "190986CZ",
    } as never);
    expect(facts.startsWith(PAGE_FACTS_LEAD)).toBe(true);
    const r = applyRevision(ring, { title: ring.title, description: "" } as never, facts);
    const title = String(r.patch.title ?? ring.title);
    expect(title).toMatch(/Sterling Silver Elegant Sparkle Ring/);
    expect(title).toMatch(/56/);
    expect(title.length).toBeLessThanOrEqual(80);
  });

  it("after the duplicates go, the listing's own facts fill the tags back to exactly 13", () => {
    const model = [
      "pandora ring", "sterling silver ring", "cubic zirconia ring", "pave halo ring", "coquette jewelry",
      "minimalist ring", "coquette ring", "925 silver ring", "cz cluster ring", "dainty halo ring",
      "silver tone ring", "minimalist jewelry", "womens ring",
    ];
    const l = {
      brand: "Pandora",
      item_type: "Ring",
      category_path: "Jewelry & Watches > Fashion Jewelry > Rings",
      size: "56",
      item_specifics: { "Ring Size": "7.5", Color: "Clear", Metal: "Sterling Silver", "Main Stone": "Cubic Zirconia", Style: "Elegant Sparkle", Type: "Ring", Model: "190986CZ" },
    };
    const tags = cleanEtsyTags(model, STERLING, { spares: etsySpareTags(l), aesthetics: ["Coquette"] });
    expect(tags).toHaveLength(13);
    expect(new Set(tags).size).toBe(13);
    expect(tags).not.toContain("silver tone ring");
    expect(tags).toContain("elegant sparkle ring");
    expect(tags).not.toContain("minimalist ring");
    expect(tags).not.toContain("dainty halo ring");
    expect(tags).toContain("ring size 56");
    expect(tags.join(" ")).not.toMatch(/7 5/);
  });
});
