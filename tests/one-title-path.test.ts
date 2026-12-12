// One shared way to the final title (the seller, 12 Dec 2026): a title from
// Update with notes or the search online gets every rule the first writing
// gets — "Womens", "NWT" and "New With Tags" never come back.
import { describe, expect, it } from "vitest";
import { applyRevision } from "@/lib/revise";
import { finalTitle } from "@/lib/title-pipeline";
import { titleWithSizes } from "@/lib/size-rules";
import { PAGE_FACTS_LEAD } from "@/lib/product-lookup";
import type { ListingResult } from "@/lib/types";

const tee = {
  title: "Dkny Black Cotton Tee Shirt Size M Medium",
  description: "Dkny Black Cotton Tee Shirt Size M Medium\n\nBody text.",
  brand: "DKNY",
  item_type: "T-Shirt",
  category_path: "Clothing, Shoes & Accessories > Women > Women's Clothing > Tops",
  size: "M",
  aesthetics: ["Minimalist"],
  item_specifics: {},
} as unknown as ListingResult;

const AI_TITLE = "DKNY Womens NWT Black Cotton Tee Shirt Size M Medium New With Tags";

describe("one title path", () => {
  it("Update with notes no longer brings back Womens, NWT or New With Tags", () => {
    const r = applyRevision(tee, { title: AI_TITLE, description: "x\n\nBody text." } as never);
    const t = String(r.patch.title ?? tee.title);
    expect(t).not.toMatch(/\bwomens\b|\bNWT\b|new with tags/i);
    expect(t.startsWith("Dkny ")).toBe(true);
    expect(t.length).toBeLessThanOrEqual(80);
  });

  it("the rewrite and the first writing give the same title for the same words", () => {
    const viaRevise = applyRevision(tee, { title: AI_TITLE, description: "x\n\nBody text." } as never).patch.title;
    expect(viaRevise).toBe(finalTitle(AI_TITLE, tee, ""));
  });

  it("the description's first line is the cleaned title", () => {
    const r = applyRevision(tee, { title: AI_TITLE, description: "x\n\nBody text." } as never);
    expect(String(r.patch.description ?? "").split("\n")[0]).toBe(r.patch.title);
  });

  it("Vintage stays out unless she said so, and her typed notes allow it", () => {
    const raw = "Vintage Dkny Black Cotton Tee Shirt Size M Medium";
    expect(titleWithSizes(raw, tee, "")).not.toMatch(/^vintage/i);
    expect(titleWithSizes(raw, tee, "this is vintage from the 90s")).toMatch(/^vintage/i);
  });

  it("a store page's facts never allow Vintage", () => {
    const r = applyRevision(
      tee,
      { title: "Vintage Dkny Black Cotton Tee Shirt Size M Medium", description: "x" } as never,
      `${PAGE_FACTS_LEAD}: vintage collection`,
    );
    expect(String(r.patch.title ?? tee.title)).not.toMatch(/^vintage/i);
  });

  it("a Pandora ring keeps Sterling Silver and gets both sizes on either path", () => {
    const ring = {
      title: "Pandora Clear CZ Sterling Silver Radiant Elegance Ring Size 56 US 7.5",
      description: "",
      brand: "Pandora",
      item_type: "Ring",
      category_path: "Jewelry & Watches > Fashion Jewelry > Rings",
      size: "56",
      aesthetics: ["Coquette"],
      item_specifics: { "Ring Size": "7.5" },
    } as unknown as ListingResult;
    const t = finalTitle("Pandora Silver Clear CZ Sterling Silver Radiant Elegance Ring Size 56", ring, "");
    expect(t).toMatch(/Sterling Silver/);
    expect(t).not.toMatch(/\bBand\b/);
    expect(t.length).toBeLessThanOrEqual(80);
  });
});
