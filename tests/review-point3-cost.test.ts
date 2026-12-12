// Point 3 of the review (the seller, 12 Dec 2026): the same photos no longer
// go to the AI three times at full size, and the long item-specifics rules
// are kept in the AI's memory between items.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FILL_RULES } from "@/lib/ebay/aspectFill";

describe("point 3: cheaper photos and stored rules", () => {
  it("the item-specifics rules are one fixed text, sent as a cached system part", () => {
    expect(FILL_RULES.startsWith("Rules:")).toBe(true);
    expect(FILL_RULES).toContain("NEVER leave Occasion empty when eBay offers it");
    expect(FILL_RULES).not.toContain("${");
    const src = readFileSync("lib/ebay/aspectFill.ts", "utf8");
    expect(src).toContain('system: [{ type: "text", text: FILL_RULES, cache_control: { type: "ephemeral" } }]');
    // The item's own data stays out of the cached part.
    expect(FILL_RULES).not.toContain("ITEM DATA (from earlier photo analysis):");
  });

  it("the category is chosen from the small copies, the specifics from the full photos", () => {
    const route = readFileSync("app/api/ebay/prepare/route.ts", "utf8");
    expect(route).toContain("categoryPhotos(body, images)");
    expect(route).toMatch(/fillRecommendedAspects\([\s\S]{0,120}images,/);
    const page = readFileSync("app/page.tsx", "utf8");
    expect(page).toContain("categoryImages: routerImages");
  });
});
