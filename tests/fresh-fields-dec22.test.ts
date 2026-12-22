import { describe, expect, it } from "vitest";
import { needsFreshFields, withFreshFields } from "@/lib/fresh-fields";
import type { ItemGroup, PreparedCategory } from "@/lib/types";

const prep = (categoryId: string, expiresAt: number, extra: Partial<PreparedCategory> = {}): PreparedCategory => ({
  categoryId,
  categoryName: "Medical Scissors & Shears",
  aspects: [],
  conditions: [],
  expiresAt,
  signature: "s",
  issues: [],
  ...extra,
});
const group = (p?: PreparedCategory, cat = "123", status?: string): ItemGroup =>
  ({
    id: "g1",
    photoIds: ["a"],
    listing: { title: "Carbo Inox scissors", category_id: cat, item_specifics: { Brand: "Carbo Inox" } },
    preparation: p,
    postStatus: status,
  }) as unknown as ItemGroup;

describe("eBay fields renewed before they run out (22 Dec 2026)", () => {
  const now = 1_000_000_000;
  it("renews an old stamp for the same category", () => {
    expect(needsFreshFields(group(prep("123", now - 1)), now)).toBe(true);
    expect(needsFreshFields(group(prep("123", now + 30 * 60_000)), now)).toBe(true);
  });
  it("leaves a fresh stamp, a new category, an unprepared or a posted draft alone", () => {
    expect(needsFreshFields(group(prep("123", now + 5 * 3600_000)), now)).toBe(false);
    expect(needsFreshFields(group(prep("999", now - 1)), now)).toBe(false);
    expect(needsFreshFields(group(undefined), now)).toBe(false);
    expect(needsFreshFields(group(prep("123", now - 1), "123", "posted"), now)).toBe(false);
  });
  it("changes only the eBay stamp, never the draft", () => {
    const g = group(prep("123", now - 1, { fill: "added Blade Type", categoryChoices: { aiPick: "123", options: [], reason: "r", confidence: "high" } }));
    g.preparationError = "old error";
    const out = withFreshFields(g, prep("123", now + 23 * 3600_000, { signature: "new" }));
    expect(out.listing).toBe(g.listing);
    expect(out.preparation?.expiresAt).toBe(now + 23 * 3600_000);
    expect(out.preparation?.signature).toBe("new");
    expect(out.preparation?.fill).toBe("added Blade Type");
    expect(out.preparation?.categoryChoices?.aiPick).toBe("123");
    expect(out.preparationError).toBeUndefined();
  });
});
