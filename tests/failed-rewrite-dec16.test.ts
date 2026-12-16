import { describe, expect, it } from "vitest";
import { restoredStatus } from "@/lib/draft-store";

describe("a failed Re-analyze never hides the draft's text (Olya, 16 Dec)", () => {
  const listing = { title: "Toast box", description: "d" };
  it("a draft with text comes back as done, not as an error", () => {
    expect(restoredStatus({ status: "error", listing })).toBe("done");
    expect(restoredStatus({ status: "writing", listing })).toBe("done");
  });
  it("a draft with no text keeps its error", () => {
    expect(restoredStatus({ status: "error" })).toBe("error");
    expect(restoredStatus({ status: "writing" })).toBe("idle");
  });
});
