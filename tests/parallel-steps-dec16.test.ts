// Steps at the same time and the time of each step on the card
// (Olya, 16 Dec 2026: "Шаги одновременно и время каждого шага на карточке").
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { categoryPickSchema, reusablePick, sameCandidates, type CategoryPick } from "@/lib/category-pick";
import { secondsLabel, stepTimeLines } from "@/lib/step-times";
import { snapshotVersion, VERSION_FIELDS } from "@/lib/previous-version";
import type { ItemGroup, ListingResult } from "@/lib/types";

const ring = { id: "164330", name: "Rings", path: "Jewelry & Watches > Fashion Jewelry > Rings" };
const fine = { id: "164343", name: "Rings", path: "Jewelry & Watches > Fine Jewelry > Rings" };
const box = { id: "3820", name: "Jewelry Boxes", path: "Jewelry & Watches > Jewelry Boxes" };

const pick: CategoryPick = {
  queries: ["sterling ring", "Pandora ring", "Pandora Elegant Sparkle Ring Size 7"],
  selection: {
    selected: ring,
    suggestions: [ring, fine],
    alternatives: [{ ...fine, warning: "" }],
    confidence: "high",
    reason: "A CZ ring.",
  },
};

const listing = (title: string, item_type = "ring") =>
  ({ title, item_type, brand: "Pandora", category_hint: "sterling ring" }) as unknown as ListingResult;
const queriesOf = (l: ListingResult) => [
  String(l.category_hint),
  `${l.brand} ${l.item_type}`,
  String(l.title),
];

describe("the eBay category chosen during the online search", () => {
  it("is used as it is when the search changed nothing the category is chosen from", async () => {
    const candidates = vi.fn();
    const got = await reusablePick(pick, listing("Pandora Elegant Sparkle Ring Size 7"), queriesOf, candidates);
    expect(got?.selected.id).toBe("164330");
    // No eBay call needed.
    expect(candidates).not.toHaveBeenCalled();
  });

  it("is still used when a new title gives eBay's same candidates", async () => {
    const candidates = vi.fn(async () => [fine, ring]);
    const got = await reusablePick(pick, listing("Pandora Elegant Sparkle 190986CZ Ring Size 7"), queriesOf, candidates);
    expect(got?.selected.id).toBe("164330");
    expect(candidates).toHaveBeenCalledTimes(1);
  });

  it("is not used when the search changed eBay's candidates: the category is chosen again", async () => {
    const candidates = vi.fn(async () => [box, ring]);
    expect(await reusablePick(pick, listing("TOUS Eyeglass Case", "eyeglass case"), queriesOf, candidates)).toBeNull();
  });

  it("is not used when eBay could not be asked", async () => {
    const candidates = vi.fn(async () => {
      throw new Error("eBay down");
    });
    expect(await reusablePick(pick, listing("Pandora ring new title"), queriesOf, candidates)).toBeNull();
  });

  it("nothing sent means the category is chosen as before", async () => {
    expect(await reusablePick(undefined, listing("x"), queriesOf, vi.fn())).toBeNull();
  });

  it("a pick outside eBay's own candidates is refused", () => {
    expect(categoryPickSchema.safeParse(pick).success).toBe(true);
    const bad = { ...pick, selection: { ...pick.selection, selected: box } };
    expect(categoryPickSchema.safeParse(bad).success).toBe(false);
  });

  it("compares candidates in any order", () => {
    expect(sameCandidates([ring, fine], [fine, ring])).toBe(true);
    expect(sameCandidates([ring, fine], [ring])).toBe(false);
    expect(sameCandidates([ring], [box])).toBe(false);
  });

  it("the screen starts the category with the search, and Prepare tries the early choice first", () => {
    const page = readFileSync("app/page.tsx", "utf8");
    const start = page.indexOf('apiPost("/api/ebay/category"');
    const search = page.indexOf('apiPost("/api/lookup"');
    expect(start).toBeGreaterThan(0);
    // Started before the search is awaited, not after.
    expect(start).toBeLessThan(search);
    expect(page).toContain("categoryPick: pick");
    const route = readFileSync("app/api/ebay/prepare/route.ts", "utf8");
    expect(route.indexOf("reusablePick(")).toBeLessThan(route.indexOf("selectBestLeafCategory("));
    expect(route).toContain("earlierPick ?? await selectBestLeafCategory(");
    expect(route).toContain("categoryReused,");
  });

  it("the early choice uses the same model and photos as before (no model change)", () => {
    const route = readFileSync("app/api/ebay/category/route.ts", "utf8");
    expect(route).toContain("selectBestLeafCategory(");
    expect(route).toContain("guardApiRequest(req)");
    const select = readFileSync("lib/ebay/categorySelect.ts", "utf8");
    expect(select).toContain('const CATEGORY_MODEL = "claude-sonnet-4-6";');
  });
});

describe("time of each step on the card", () => {
  it("writes seconds simply", () => {
    expect(secondsLabel(8_440)).toBe("8.4 s");
    expect(secondsLabel(41_300)).toBe("41 s");
    expect(secondsLabel(65_200)).toBe("1 min 5 s");
    expect(secondsLabel(-5)).toBe("0.0 s");
  });

  it("one line per step, in the lister's order", () => {
    expect(
      stepTimeLines({
        writingMs: 41_000,
        searchMs: 18_000,
        categoryMs: 6_200,
        categoryReused: true,
        prepareMs: 12_000,
        totalMs: 71_000,
      }),
    ).toEqual([
      "Writing the listing: 41 s",
      "Online search and text fix: 18 s",
      "eBay category: 6.2 s, at the same time as the search",
      "Item specifics: 12 s",
      "Whole draft: 1 min 11 s",
    ]);
  });

  it("says when the category had to be chosen again", () => {
    expect(stepTimeLines({ categoryMs: 5_000, categoryReused: false, prepareMs: 20_000 })).toEqual([
      "eBay category: 5.0 s, at the same time as the search (chosen again after the search)",
      "eBay category and item specifics: 20 s",
    ]);
  });

  it("no search: the category is part of Prepare, as before", () => {
    expect(stepTimeLines({ writingMs: 30_000, prepareMs: 15_000, totalMs: 45_000 })).toEqual([
      "Writing the listing: 30 s",
      "eBay category and item specifics: 15 s",
      "Whole draft: 45 s",
    ]);
  });

  it("a half-price writing is not timed", () => {
    expect(stepTimeLines({ queued: true, prepareMs: 9_000 })[0]).toBe(
      "Writing the listing: in the half-price queue (not timed)",
    );
    expect(stepTimeLines(undefined)).toEqual([]);
  });

  it("the times go with their version of the draft", () => {
    expect(VERSION_FIELDS).toContain("timing");
    const g = {
      id: "a",
      photoIds: [],
      listing: { title: "x" },
      timing: { totalMs: 1000 },
    } as unknown as ItemGroup;
    expect(snapshotVersion(g, 1)?.fields.timing).toEqual({ totalMs: 1000 });
  });

  it("the card shows them inside More, next to the AI cost", () => {
    const card = readFileSync("app/DraftCard.tsx", "utf8");
    expect(card).toContain("time of each step</summary>");
    expect(card).toContain('aria-label="Time of each step"');
  });
});
