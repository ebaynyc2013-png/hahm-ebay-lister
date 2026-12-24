import { describe, expect, it } from "vitest";
import {
  buildSku,
  nextIndexFromSkus,
  numberBatch,
  sanitizeSku,
  skuPrefix,
  withCost,
} from "@/lib/sku";

// The seller's format, 23 Dec 2026: Dec-2026-1, and -COG5 once she enters the cost.
const DEC = new Date(2026, 11, 23, 22, 21);

describe("SKU: month, year, the item's number, cost of goods", () => {
  it("is exactly the SKU she asked for", () => {
    expect(buildSku(skuPrefix("2026-12", DEC), 0)).toBe("Dec-2026-1");
    expect(buildSku(skuPrefix("2026-12", DEC), 1)).toBe("Dec-2026-2");
    expect(withCost("Dec-2026-1", 5)).toBe("Dec-2026-1-COG5");
    expect(withCost("Dec-2026-1", 38)).toBe("Dec-2026-1-COG38");
  });

  it("starts with the month the photos were taken in", () => {
    expect(skuPrefix("2026-11", DEC)).toBe("Nov-2026");
    expect(skuPrefix("2027-01", new Date(2027, 1, 3))).toBe("Jan-2027");
    expect(skuPrefix("2026-05", DEC)).toBe("May-2026");
  });

  it("starts with this month when the photos do not say", () => {
    expect(skuPrefix(undefined, DEC)).toBe("Dec-2026");
    expect(skuPrefix("", new Date(2027, 0, 1))).toBe("Jan-2027");
    expect(skuPrefix("2026-13", DEC)).toBe("Dec-2026");
  });

  it("has no cost at the end until she enters one, and follows her changes", () => {
    expect(withCost("Dec-2026-1", "")).toBe("Dec-2026-1");
    expect(withCost("Dec-2026-1", undefined)).toBe("Dec-2026-1");
    expect(withCost("Dec-2026-1", 4.6)).toBe("Dec-2026-1-COG5");
    expect(withCost("Dec-2026-1-COG12", 15)).toBe("Dec-2026-1-COG15");
    expect(withCost("Dec-2026-1-COG12", "")).toBe("Dec-2026-1");
    expect(withCost("Dec-2026-1", -3)).toBe("Dec-2026-1");
  });

  it("changes only the cost of an item that already has an old SKU", () => {
    expect(withCost("2026-12-13-11-COG7", 9)).toBe("2026-12-13-11-COG9");
    expect(withCost("sep-2026-2026-12-13-4", 9)).toBe("sep-2026-2026-12-13-4-COG9");
  });

  it("uses only letters, digits and hyphens — what every marketplace takes", () => {
    const sku = withCost(buildSku(skuPrefix("2026-12", DEC), 3), 12);
    expect(sku).toMatch(/^[A-Za-z0-9-]+$/);
    expect(sanitizeSku(sku)).toBe(sku);
  });

  it("never runs past eBay's 50 characters, cost kept", () => {
    const sku = withCost("X".repeat(48), 125);
    expect(sku.length).toBeLessThanOrEqual(50);
    expect(sku.endsWith("-COG125")).toBe(true);
  });

  it("continues after the numbers already used for that month", () => {
    const used = ["Dec-2026-1", "Dec-2026-4-COG12", "Dec-2026-2-COG5", "Nov-2026-9", "A-d550ce345f0d"];
    expect(nextIndexFromSkus(used, "Dec-2026")).toBe(4);
    expect(nextIndexFromSkus(used, "Nov-2026")).toBe(9);
    expect(nextIndexFromSkus(used, "Jan-2027")).toBe(0);
  });

  it("does not take an old SKU for a number of the month", () => {
    const old = [
      "2026-12-13-11",
      "2026-12-13-11-COG5",
      "sep-2026-2026-12-13-7",
      "sep-2026-2026-12-13-7-COG5",
      "dec-2026-2026-12-13-7-COG5",
    ];
    expect(nextIndexFromSkus(old, "Dec-2026")).toBe(0);
    expect(nextIndexFromSkus(old, "Sep-2026")).toBe(0);
  });

  it("numbers a batch in its order, each month on its own", () => {
    expect(
      numberBatch(["Dec-2026", "Nov-2026", "Dec-2026"], new Map([["Dec-2026", 4], ["Nov-2026", 0]])),
    ).toEqual(["Dec-2026-5", "Nov-2026-1", "Dec-2026-6"]);
  });
});
