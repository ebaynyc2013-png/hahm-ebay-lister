// The category menu follows a corrected title (Olya, 24 Dec 2026): hairdresser's
// shears first written as embroidery scissors were offered sewing categories only.
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import type { CategorySuggestion } from "@/lib/ebay/taxonomy";
import { categorySearchFrom, categoryWords, restartForCategory, typeIsStale, wordsToSearch } from "@/lib/category-words";
import { baselineOf } from "@/lib/learn-diff";
import type { ItemGroup, ListingResult } from "@/lib/types";

const SALON: CategorySuggestion = {
  id: "101915",
  name: "Scissors & Shears",
  path: "Health & Beauty > Salon & Spa Equipment > Scissors & Shears",
};
const DRESS: CategorySuggestion = {
  id: "113354",
  name: "Dressmaker's Scissors & Shears",
  path: "Crafts > Sewing > Cutting Tools > Dressmaker's Scissors & Shears",
};
const asked: string[] = [];
vi.mock("@/lib/ebay/taxonomy", () => ({
  suggestLeafCategories: async (q: string) => {
    asked.push(q);
    return /hair/i.test(q) ? [SALON, DRESS] : [DRESS, SALON];
  },
  categoryAspects: async () => [],
}));

const FIRST = {
  title: "Sportnette Gold Ice Tempered Steel Embroidery Scissors Fine Point Sewing",
  description: "Sportnette Gold Ice Tempered Steel Embroidery Scissors Fine Point Sewing\n\nEmbroidery scissors.",
  brand: "Sportnette",
  item_type: "Embroidery Scissors",
  category_hint: "embroidery scissors",
  category_id: "113354",
  category_path: DRESS.path,
  item_specifics: { Brand: "Sportnette", Type: "Embroidery Scissors", Material: "Stainless Steel", Color: "Gold" },
} as unknown as ListingResult;

const FIXED = {
  ...FIRST,
  title: "Spornette Steel Nogent Ice Tempered Hair Cutting Scissors Shears",
  description:
    "Spornette Steel Nogent Ice Tempered Hair Cutting Scissors Shears\n\nHair cutting shears for a salon.\n\n#embroidery #scissors",
  brand: "Spornette",
  item_specifics: { Brand: "Spornette", Type: "Embroidery Scissors", Material: "Steel", Color: "Gold" },
} as unknown as ListingResult;

const draft = (listing: ListingResult, more: Partial<ItemGroup> = {}): ItemGroup =>
  ({
    id: "g1",
    sku: "x",
    name: "x",
    photoIds: [],
    status: "done",
    listing,
    analysisSpecifics: { ...FIRST.item_specifics },
    learnBase: baselineOf(FIRST),
    preparation: { categoryId: "113354", suggestions: [DRESS] },
    ...more,
  }) as unknown as ItemGroup;

describe("the words eBay's categories are searched for", () => {
  it("are the title as it reads now, never the first reading", () => {
    const q = categoryWords(FIXED);
    expect(q[0]).toBe(FIXED.title);
    expect(q[1]).toBe("Steel Nogent Ice Tempered Hair Cutting Scissors Shears");
    expect(q.join(" ")).not.toMatch(/embroidery|sportnette/i);
  });
  it("include the Type while the listing still speaks of it", () => {
    expect(categoryWords(FIRST)).toContain("Embroidery Scissors");
  });
});

describe("when the menu is searched again", () => {
  it("not for a draft that reads as first written and has eBay's list", () => {
    expect(wordsToSearch(draft(FIRST))).toBeNull();
  });
  it("after the title changed, once", () => {
    const g = draft(FIXED);
    const s = wordsToSearch(g)!;
    expect(s.queries[0]).toBe(FIXED.title);
    expect(wordsToSearch({ ...g, categorySearch: categorySearchFrom(s.key, [SALON]) })).toBeNull();
  });
  it("for a draft corrected and saved before this fix, whose first list was lost", () => {
    const g = draft(FIXED, { learnBase: baselineOf(FIXED) });
    g.preparation!.suggestions = [];
    expect(wordsToSearch(g)).not.toBeNull();
  });
  it("for a corrected Type too", () => {
    const l = { ...FIRST, item_specifics: { ...FIRST.item_specifics, Type: "Hair Shears" } } as ListingResult;
    expect(wordsToSearch(draft(l))).not.toBeNull();
  });
  it("never for a listing already on eBay", () => {
    expect(wordsToSearch(draft(FIXED, { postStatus: "posted" }))).toBeNull();
  });
});

describe("eBay's answer", () => {
  it("puts the hairdressing category first, with no AI", async () => {
    const { categoriesForWords } = await import("@/lib/ebay/categorySelect");
    asked.length = 0;
    const got = await categoriesForWords(categoryWords(FIXED));
    expect(got[0].id).toBe("101915");
    expect(asked).toEqual(categoryWords(FIXED));
    const route = readFileSync("app/api/ebay/category-words/route.ts", "utf8");
    expect(route).toContain("guardApiRequest(req)");
    expect(route).not.toMatch(/anthropic|selectBestLeafCategory/i);
  });
  it("joins the menu and never moves the draft by itself", () => {
    const hook = readFileSync("app/useDraftEbay.ts", "utf8");
    const effect = hook.slice(hook.indexOf("const search = wordsToSearch"), hook.indexOf("const l = g.listing!"));
    expect(effect).toContain("categorySearch:");
    expect(effect).not.toMatch(/category_id|switchCategory|prepare\(/);
    expect(readFileSync("app/DraftCard.tsx", "utf8")).toContain("g.categorySearch?.options");
  });
});

describe("the fields another category starts from", () => {
  it("keep her corrections: brand, material; the wrong Type is read again", () => {
    const { specifics, itemType } = restartForCategory(draft(FIXED));
    expect(specifics).toEqual({ Brand: "Spornette", Material: "Steel", Color: "Gold" });
    expect(itemType).toBe("");
  });
  it("keep the brand after the draft was saved and its corrections learned", () => {
    expect(restartForCategory(draft(FIXED, { learnBase: baselineOf(FIXED) })).specifics.Brand).toBe("Spornette");
  });
  it("keep a Type she typed", () => {
    const l = { ...FIXED, item_specifics: { ...FIXED.item_specifics, Type: "Hair Shears" } } as ListingResult;
    expect(restartForCategory(draft(l)).specifics.Type).toBe("Hair Shears");
  });
  it("are the first ones on a draft she did not touch", () => {
    const r = restartForCategory(draft(FIRST));
    expect(r.specifics).toEqual(FIRST.item_specifics);
    expect(r.itemType).toBe("Embroidery Scissors");
  });
  it("do not take words the old category put there", () => {
    const filled = { ...FIRST, item_specifics: { ...FIRST.item_specifics, "Blade Type": "Pinking" } } as ListingResult;
    expect(restartForCategory(draft(filled, { learnBase: baselineOf(filled) })).specifics).not.toHaveProperty("Blade Type");
  });
});

describe("a Type the listing no longer speaks of", () => {
  it("is told by its own words, singular or plural", () => {
    expect(typeIsStale(FIXED)).toBe(true);
    expect(typeIsStale(FIRST)).toBe(false);
    expect(typeIsStale({ title: "Silver Dangle Earrings", description: "" } as ListingResult, "Drop/Dangle")).toBe(false);
    expect(typeIsStale({ title: "Round Boar Hair Brush", description: "" } as ListingResult, "Brushes")).toBe(false);
  });
});
