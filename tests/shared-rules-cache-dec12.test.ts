import { describe, expect, it } from "vitest";
import type Anthropic from "@anthropic-ai/sdk";
import { buildAnalysisParams } from "@/lib/analyze-core";
import { analysisPromptParts, buildProfiledAnalysisPrompt, ITEM_PROFILES } from "@/lib/prompts";

// Point 7 of the review (12 Dec 2026): the shared rules are cached apart from
// the short part for each kind of item, and the AI still reads the same words.
const body = { images: [] } as unknown as Parameters<typeof buildAnalysisParams>[0];

describe("the writing rules in two parts", () => {
  for (const profile of [...ITEM_PROFILES, "jewelry", "unknown-kind"]) {
    it(`sends word for word the same instruction for "${profile}"`, () => {
      const p = buildAnalysisParams(body, profile, "claude-opus-4-8", []);
      const system = p.system as Anthropic.TextBlockParam[];
      expect(system.map((b) => b.text).join("")).toBe(buildProfiledAnalysisPrompt(profile));
      expect(system[0].cache_control).toEqual({ type: "ephemeral" });
      expect(system.slice(1).every((b) => !b.cache_control)).toBe(true);
    });
  }

  it("gives every kind of item the very same shared part", () => {
    const shared = new Set([...ITEM_PROFILES, "jewelry"].map((p) => analysisPromptParts(p).shared));
    expect(shared.size).toBe(1);
  });

  it("puts each kind's own lines only in the second block", () => {
    const p = buildAnalysisParams(body, "clothing", "claude-opus-4-8", []);
    const system = p.system as Anthropic.TextBlockParam[];
    expect(system).toHaveLength(2);
    expect(system[0].text).not.toContain("PROFILE: CLOTHING");
    expect(system[1].text).toContain("PROFILE: CLOTHING");
  });
});
