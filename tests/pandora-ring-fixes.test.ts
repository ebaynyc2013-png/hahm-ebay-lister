import { describe, expect, it } from "vitest";
import { applyRevision } from "@/lib/revise";
import { lookupFacts, PAGE_FACTS_LEAD } from "@/lib/product-lookup";
import { applyRingSize } from "@/lib/ring-size";
import { buildProfiledAnalysisPrompt } from "@/lib/prompts";
import type { ListingResult } from "@/lib/types";

// The Pandora ring of 29 Nov 2026 on the test copy.
const ring = (): ListingResult =>
  ({
    title: "Pandora Silver CZ Round Pavé Cluster Ring Size EU 56 US 7.5 Beaded Band",
    description: "Pandora Silver CZ Round Pavé Cluster Ring Size EU 56 US 7.5 Beaded Band\n\nBrand: Pandora",
    brand: "Pandora",
    size: "Size EU 56",
    statement: { answer: "no", measure: "ring top about 8 mm" },
    item_specifics: { Brand: "Pandora", Style: "Cluster" },
  }) as unknown as ListingResult;

describe("a product page cannot make a piece a statement piece by its section name", () => {
  it("page facts without a measurement: statement stays as it was", () => {
    const facts = `${PAGE_FACTS_LEAD} (Pandora Official). x\nAlso: Statement piece design`;
    const { patch, changed } = applyRevision(ring(), { statement: "yes" }, facts);
    expect(patch.statement).toBeUndefined();
    expect(changed).not.toContain("Statement: Yes");
  });
  it("page facts with a measurement may settle it; her own words settle it as before", () => {
    const measured = `${PAGE_FACTS_LEAD} (Pandora Official). x\nMeasurements: 25 mm wide`;
    expect(applyRevision(ring(), { statement: "yes" }, measured).patch.statement?.answer).toBe("yes");
    expect(applyRevision(ring(), { statement: "yes" }, "it is a statement piece").patch.statement?.answer).toBe("yes");
  });
  it("the page facts tell the AI so, and a plain maker colour is not repeated", () => {
    const f = lookupFacts({
      status: "found",
      source: { site: "Pandora Official", title: "t", url: "https://uk.pandora.net/x" },
      official_color: "Silver",
    });
    expect(f.startsWith(PAGE_FACTS_LEAD)).toBe(true);
    expect(f).toContain("is not a measurement");
    expect(f).not.toContain("The maker calls it Silver");
    const g = lookupFacts({
      status: "found",
      source: { site: "Coach", title: "t", url: "https://coach.com/x" },
      official_color: "Chalk",
    });
    expect(g).toContain("The maker calls it Chalk");
  });
});

describe("rings: no generic Size row beside Ring Size", () => {
  it("drops 'Size EU 56' when the category has Ring Size and no Size field", () => {
    const aspects: Record<string, string[]> = { Size: ["Size EU 56"], "Ring Size": ["7.5"] };
    applyRingSize(aspects, [{ name: "Ring Size", values: [] }], ring());
    expect(aspects.Size).toBeUndefined();
    expect(aspects["Ring Size"]).toBeDefined();
  });
});

describe("the title uses its room for true words", () => {
  it("the rule is in the writer's instructions", () => {
    expect(buildProfiledAnalysisPrompt("auto")).toContain("do not leave room unused that a TRUE search word would fill");
  });
});

describe("the online search uses Sonnet (the seller, 29 Nov 2026)", () => {
  it("not the small model that matched the wrong ring", async () => {
    const { readFileSync } = await import("node:fs");
    expect(readFileSync("app/api/lookup/route.ts", "utf8")).toContain('LOOKUP_MODEL = "claude-sonnet-4-6"');
  });
});

describe("sizes under 1 inch: two decimals, millimetres from the real measurement (29 Nov 2026)", () => {
  it("the writer, the update and the online facts all carry the rule", async () => {
    const { REVISE_RULES } = await import("@/lib/revise");
    expect(buildProfiledAnalysisPrompt("auto")).toContain('"Ring top: Approximately 0.31" (8 mm)"');
    expect(REVISE_RULES).toContain('"Ring top: Approximately 0.31" (8 mm)"');
    const f = lookupFacts({
      status: "found",
      source: { site: "Pandora Official", title: "t", url: "https://ca.pandora.net/x" },
      dimensions: "8mm high, 2mm wide",
    });
    expect(f).toContain('8 mm → 0.31" (8 mm)');
  });
  it("an eBay field without a list gets 0.31 in, not 0.25 in", async () => {
    const { applyMeasuredDimensions } = await import("@/lib/listing-defaults");
    const aspects: Record<string, string[]> = {};
    applyMeasuredDimensions(aspects, [{ name: "Item Width", values: [] }], {
      description: 'T\n\nMeasurements: Approximately 0.31"W x 0.08"D (8 W x 2 D mm)',
    } as never);
    expect(aspects["Item Width"]).toEqual(["0.31 in"]);
  });
});
