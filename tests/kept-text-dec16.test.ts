import { describe, expect, it } from "vitest";
import { canShowKeptText, showKeptText } from "@/lib/previous-version";
import type { ItemGroup } from "@/lib/types";

const g = (extra: Partial<ItemGroup>) =>
  ({ id: "box", name: "box", photoIds: ["a"], status: "done", ...extra }) as ItemGroup;

describe("«↩ Показать прежний текст» after a failed Re-analyze", () => {
  it("shows the kept text again, with no error", () => {
    const failed = g({ status: "error", error: "Too small", listing: { title: "Toast box", description: "d" } });
    expect(canShowKeptText(failed)).toBe(true);
    const back = showKeptText(failed);
    expect(back.status).toBe("done");
    expect(back.error).toBeUndefined();
    expect(back.listing?.title).toBe("Toast box");
  });
  it("is not offered when there is no text to show", () => {
    expect(canShowKeptText(g({ status: "error", error: "x" }))).toBe(false);
    expect(canShowKeptText(g({ status: "done", listing: { title: "t", description: "d" } }))).toBe(false);
    const none = g({ status: "error" });
    expect(showKeptText(none)).toBe(none);
  });
});
