import { describe, expect, it, vi } from "vitest";
import type { AiUsage } from "@/lib/ai-usage";
import { costByStep, stepCostLines } from "@/lib/usage-steps";

const row = (stage: string, usd: number, extra: Partial<AiUsage> = {}): AiUsage => ({
  stage,
  model: "claude-sonnet-4-6",
  input: 0,
  output: 0,
  cacheRead: 0,
  cacheWrite: 0,
  ms: 0,
  ok: true,
  estimatedUsd: usd,
  ...extra,
});

describe("AI cost by step (Olya, 13 Dec 2026)", () => {
  it("adds up each step in the lister's order, search fee inside Online search", () => {
    const lines = stepCostLines([
      row("specifics", 0.08),
      row("analysis", 0.17, { model: "claude-opus-4-8" }),
      row("routing", 0.01),
      row("lookup", 0.07),
      row("web search", 0.03),
    ]);
    expect(lines).toEqual([
      "What the item is: 1.0¢",
      "Writing the listing: 17.0¢",
      "Online search: 10.0¢",
      "Item specifics: 8.0¢",
    ]);
  });

  it("shows repeated and failed calls", () => {
    const [writing] = costByStep([
      row("analysis", 0.2, { failed: true }),
      row("analysis", 0.18),
    ]);
    expect(writing).toMatchObject({ step: "Writing the listing", calls: 2, failedCalls: 1 });
    expect(stepCostLines([row("analysis", 0.2, { failed: true }), row("analysis", 0.18)])[0]).toBe(
      "Writing the listing: 38.0¢ (2 calls, 1 failed)",
    );
  });

  it("keeps an unknown stage under its own name", () => {
    expect(stepCostLines([row("sort", 0.02)])).toEqual(["sort: 2.0¢"]);
  });
});

describe("a cut-off writing is not asked again (13 Dec 2026)", () => {
  it("makes one Opus call, then returns its cost with a plain message", async () => {
    let calls = 0;
    vi.resetModules();
    vi.doMock("@/lib/api-guard", async (orig) => ({
      ...(await orig<typeof import("@/lib/api-guard")>()),
      guardApiRequest: () => null,
    }));
    vi.doMock("@/lib/analyze-core", async (orig) => ({
      ...(await orig<typeof import("@/lib/analyze-core")>()),
      startAnalysis: async () => ({
        body: { sellerNotes: "", phrases: [] },
        client: {
          messages: {
            create: async () => {
              calls++;
              return {
                model: "claude-opus-4-8",
                stop_reason: "max_tokens",
                usage: { input_tokens: 10000, output_tokens: 5000 },
                content: [{ type: "text", text: "{" }],
              };
            },
          },
        },
        imageBlocks: [],
        analysisModel: "claude-opus-4-8",
        profile: "hard_goods",
      }),
      buildAnalysisParams: () => ({ model: "claude-opus-4-8", max_tokens: 5000, messages: [] }),
    }));
    const { POST } = await import("@/app/api/analyze/route");
    const { TRUNCATED_WRITING_MESSAGE } = await import("@/lib/ai-usage");
    const res = await POST(new Request("http://x/api/analyze", { method: "POST", body: "{}" }) as any);
    const data = await res.json();
    expect(calls).toBe(1);
    expect(data.ok).toBe(false);
    expect(data.error).toBe(TRUNCATED_WRITING_MESSAGE);
    expect(data.usage).toHaveLength(1);
    expect(data.usage[0].estimatedUsd).toBeCloseTo(0.175, 3);
    vi.doUnmock("@/lib/analyze-core");
    vi.doUnmock("@/lib/api-guard");
  });

  it("other errors are still tried again, and their cost comes back", async () => {
    let calls = 0;
    vi.resetModules();
    vi.doMock("@/lib/api-guard", async (orig) => ({
      ...(await orig<typeof import("@/lib/api-guard")>()),
      guardApiRequest: () => null,
    }));
    vi.doMock("@/lib/analyze-core", async (orig) => ({
      ...(await orig<typeof import("@/lib/analyze-core")>()),
      MIN_CALL_MS: 0,
      startAnalysis: async () => ({
        body: { sellerNotes: "", phrases: [] },
        client: {
          messages: {
            create: async () => {
              calls++;
              throw Object.assign(new Error("overloaded"), { status: 529 });
            },
          },
        },
        imageBlocks: [],
        analysisModel: "claude-opus-4-8",
        profile: "hard_goods",
      }),
      buildAnalysisParams: () => ({ model: "claude-opus-4-8", max_tokens: 5000, messages: [] }),
    }));
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    const { POST } = await import("@/app/api/analyze/route");
    const pending = POST(new Request("http://x/api/analyze", { method: "POST", body: "{}" }) as any);
    await vi.runAllTimersAsync();
    const data = await (await pending).json();
    vi.useRealTimers();
    expect(calls).toBe(3);
    expect(data.ok).toBe(false);
    expect(data.usage).toHaveLength(3);
    vi.doUnmock("@/lib/analyze-core");
    vi.doUnmock("@/lib/api-guard");
  });
});
