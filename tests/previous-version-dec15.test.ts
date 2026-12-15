import { describe, expect, it } from "vitest";
import { canRestorePrevious, snapshotVersion, swapToPrevious } from "@/lib/previous-version";
import type { ItemGroup, ListingResult } from "@/lib/types";

const listing = (title: string) => ({ title }) as unknown as ListingResult;
const base: ItemGroup = { id: "g", sku: "S", name: "n", photoIds: ["p"], status: "done" };

describe("one spare copy on Re-analyze (Olya, 15 Dec 2026)", () => {
  it("nothing to keep before the first writing", () => {
    expect(snapshotVersion(base)).toBeUndefined();
  });

  it("bringing the spare back keeps the newer version as the spare", () => {
    const old = { ...base, listing: listing("old"), comps: undefined };
    const spare = snapshotVersion(old, 1)!;
    const now: ItemGroup = { ...base, listing: listing("new"), previousVersion: spare };
    expect(canRestorePrevious(now)).toBe(true);

    const back = swapToPrevious(now, 2);
    expect(back.listing?.title).toBe("old");
    expect(back.previousVersion?.fields.listing?.title).toBe("new");
    expect(back.previousVersion?.savedAt).toBe(2);

    const again = swapToPrevious(back, 3);
    expect(again.listing?.title).toBe("new");
    expect(again.previousVersion?.fields.listing?.title).toBe("old");
  });

  it("fields the old version did not have are cleared, not mixed in", () => {
    const old = { ...base, listing: listing("old") };
    const now: ItemGroup = {
      ...base,
      listing: listing("new"),
      evidencePhotoIds: ["p"],
      previousVersion: snapshotVersion(old, 1),
    };
    expect(swapToPrevious(now).evidencePhotoIds).toBeUndefined();
  });

  it("never changes a draft that is on eBay, or one without a spare", () => {
    const posted: ItemGroup = {
      ...base,
      listing: listing("new"),
      postStatus: "posted",
      previousVersion: snapshotVersion({ ...base, listing: listing("old") }, 1),
    } as ItemGroup;
    expect(canRestorePrevious(posted)).toBe(false);
    expect(swapToPrevious(posted)).toBe(posted);
    const none = { ...base, listing: listing("new") };
    expect(canRestorePrevious(none)).toBe(false);
    expect(swapToPrevious(none)).toBe(none);
  });
});
