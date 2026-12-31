// The paid online search runs only for Pandora; the free eBay search stays for
// every item (the seller, 31 Dec 2026: "Все, кроме Pandora").
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { needsLookup, skippedLookup } from "@/lib/product-lookup";

describe("the paid online search", () => {
  it("runs for Pandora, however the brand is written", () => {
    for (const brand of ["Pandora", "PANDORA", " pandora ", "Pandora Jewelry", "Disney x Pandora"])
      expect(needsLookup({ brand })).toBe(true);
  });

  it("does not run for any other brand, nor without one", () => {
    for (const brand of [
      "Judith Ripka", "David Yurman", "Tiffany & Co.", "Lancome", "Bvlgari", "Morteks", "Theory", "Stella & Dot",
      "Pandoras Box Vintage", "", "Unbranded", "Handmade", undefined,
    ])
      expect(needsLookup({ brand } as { brand?: string })).toBe(false);
  });

  it("the card says why: the brand is off, or there was no brand", () => {
    expect(skippedLookup({ brand: "Bvlgari" })).toEqual({ status: "skipped", brandOff: true });
    for (const brand of ["", "Unbranded", "Handmade"]) expect(skippedLookup({ brand })).toEqual({ status: "skipped" });
  });

  it("the server refuses to search before any paid call", () => {
    const route = readFileSync("app/api/lookup/route.ts", "utf8");
    const check = route.indexOf("if (!needsLookup(listing))");
    expect(check).toBeGreaterThan(0);
    expect(check).toBeLessThan(route.indexOf("getClient()"));
    expect(check).toBeLessThan(route.indexOf("measuredMessage("));
  });

  it("the free eBay search is asked for every written item, whatever the search did", () => {
    const page = readFileSync("app/page.tsx", "utf8");
    const from = page.indexOf("const finishWritten = useCallback(");
    const body = page.slice(from, page.indexOf('apiPost("/api/ebay/comps"', from));
    const free = body.slice(body.lastIndexOf("void (async () => {"));
    expect(body.length).toBeGreaterThan(0);
    expect(free).not.toMatch(/needsLookup|lookup/);
  });
});
