// The paid search check never passes 60¢ and never runs twice (Olya, 23 Dec 2026).
import { describe, expect, it } from "vitest";
import { fullPrice, mayRunNext, spent } from "@/lib/search-check";

const row = (x: object) =>
  ({ stage: "lookup", model: "claude-sonnet-4-6", input: 0, output: 0, cacheRead: 0, cacheWrite: 0, ms: 0, ok: true, ...x }) as never;

describe("the paid search check", () => {
  it("stops before the limit could be passed", () => {
    expect(mayRunNext(0, 0)).toBe(true);
    expect(mayRunNext(0.4, 2)).toBe(true);
    expect(mayRunNext(0.41, 2)).toBe(false);
    expect(mayRunNext(0.1, 3)).toBe(false);
  });
  it("prices the same search as if nothing had been stored", () => {
    const usage = [
      row({ input: 1_000, cacheRead: 20_000, cacheWrite: 10_000, output: 1_000, estimatedUsd: 0.0615 }),
      row({ stage: "web search", estimatedUsd: 0.03 }),
    ];
    expect(fullPrice(usage)).toBeCloseTo(0.093 + 0.015 + 0.03, 6);
    expect(spent(usage)).toBeCloseTo(0.0915, 6);
  });
});
