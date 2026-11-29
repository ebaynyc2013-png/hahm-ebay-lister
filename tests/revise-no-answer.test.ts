import { describe, expect, it } from "vitest";
import { noAnswerMessage } from "@/app/reviseClient";
import { readFileSync } from "node:fs";

// 29 Nov 2026: Apply on a Pandora ring showed only "The update did not answer".
describe("Apply / Update with notes: when the server sends no answer of ours", () => {
  it("says why, and that nothing was changed", () => {
    expect(noAnswerMessage(504)).toContain("took too long");
    expect(noAnswerMessage(500)).toContain("error 500");
    expect(noAnswerMessage(413)).toContain("too large");
    for (const s of [0, 413, 429, 500, 502, 504]) expect(noAnswerMessage(s)).toContain("Nothing was changed");
  });
  it("two tries of the AI fit inside the route's own time limit", () => {
    const src = readFileSync("app/api/revise/route.ts", "utf8");
    const limit = Number(/maxDuration = (\d+)/.exec(src)?.[1]);
    const timeout = Number(/timeout: ([\d_]+)/.exec(src)?.[1].replace(/_/g, ""));
    const retries = Number(/maxRetries: (\d+)/.exec(src)?.[1]);
    expect(((retries + 1) * timeout) / 1000).toBeLessThan(limit);
  });
});
