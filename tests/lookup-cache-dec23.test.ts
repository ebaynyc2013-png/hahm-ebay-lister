// The online search re-reads its own results at every step; the cache mark
// makes those re-reads a tenth of the price (Olya, 23 Dec 2026).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { usageRow } from "@/lib/ai-usage";

describe("the online search keeps what it has read", () => {
  it("the item's message carries the one cache mark; model, tool and search limit are as before", () => {
    const src = readFileSync("app/api/lookup/route.ts", "utf8");
    expect(src).toContain('text: lookupMessage(listing), cache_control: { type: "ephemeral" }');
    expect(src.match(/cache_control:/g)).toHaveLength(1);
    expect(src).toContain('LOOKUP_MODEL = "claude-sonnet-4-6"');
    expect(src).toContain('type: "web_search_20250305", name: "web_search", max_uses: MAX_SEARCHES');
    expect(src).toContain("const MAX_SEARCHES = 3;");
  });

  it("the card prices stored and re-read tokens of the search", () => {
    const row = usageRow("lookup", "claude-sonnet-4-6", {
      input_tokens: 1_000,
      output_tokens: 1_000,
      cache_creation_input_tokens: 10_000,
      cache_read_input_tokens: 10_000,
    } as never);
    // 0.003 + 0.015 + 0.0375 + 0.003
    expect(row.estimatedUsd).toBeCloseTo(0.0585, 6);
  });
});
