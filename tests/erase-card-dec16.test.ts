import { describe, expect, it } from "vitest";
import { canErase, ERASED_LIMIT, mergeErased, photosToErase, withoutErased } from "@/lib/erase-card";
import { mergeWorkScreens } from "@/lib/cloud-records";
import type { ItemGroup } from "@/lib/types";

// "Уже на eBay, стереть всё" (Olya, 16 Dec 2026).

const card = (photoIds: string[], lostPhotoIds?: string[]) => ({ group: { photoIds, lostPhotoIds } });

describe("photosToErase", () => {
  it("erases the card's own photos, lost ones too", () => {
    expect(photosToErase(card(["a", "b"], ["c"]), [], [])).toEqual(["a", "b", "c"]);
  });
  it("keeps a photo another card or a work-screen item uses", () => {
    expect(photosToErase(card(["a", "b", "c"]), [card(["b"])], [{ photoIds: ["c"] }])).toEqual(["a"]);
  });
  it("keeps a photo that is a lost photo of another card", () => {
    expect(photosToErase(card(["a", "b"]), [card([], ["a"])], [])).toEqual(["b"]);
  });
});

describe("mergeErased", () => {
  it("joins without repeats and keeps only the newest when too many", () => {
    expect(mergeErased(["a", "b"], ["b", "c"])).toEqual(["a", "b", "c"]);
    const many = Array.from({ length: ERASED_LIMIT + 5 }, (_, i) => `p${i}`);
    const out = mergeErased(many, []);
    expect(out).toHaveLength(ERASED_LIMIT);
    expect(out[out.length - 1]).toBe(`p${ERASED_LIMIT + 4}`);
  });
});

describe("withoutErased", () => {
  it("takes erased photos off the first page and Needs review, never off an item", () => {
    const photos = [{ id: "a" }, { id: "b" }, { id: "c" }];
    const r = withoutErased(new Set(["a", "c"]), photos, ["a", "b", "c"], [{ photoIds: ["c"] }]);
    expect(r.photos.map((p) => p.id)).toEqual(["b", "c"]);
    expect(r.orphanIds).toEqual(["b", "c"]);
  });
});

describe("mergeWorkScreens with erased photos", () => {
  const screen = (orphanIds: string[], updatedAt: number, erasedPhotoIds?: string[], groups: ItemGroup[] = []) => ({
    version: 1 as const,
    photos: orphanIds.map((id) => ({ __photo: 1, id, mediaType: "image/jpeg" })),
    groups,
    orphanIds,
    step: "review",
    updatedAt,
    ...(erasedPhotoIds ? { erasedPhotoIds } : {}),
  });
  it("a photo erased on one screen does not come back from the other", () => {
    const here = screen(["b"], 2, ["a"]);
    const cloud = screen(["a", "b"], 1);
    const m = mergeWorkScreens(here, cloud) as { orphanIds: string[]; photos: { id: string }[]; erasedPhotoIds: string[] };
    expect(m.orphanIds).toEqual(["b"]);
    expect(m.photos.map((p) => p.id)).toEqual(["b"]);
    expect(m.erasedPhotoIds).toEqual(["a"]);
  });
  it("the erased list survives when the older screen is the one that erased", () => {
    const m = mergeWorkScreens(screen(["b"], 1, ["a"]), screen(["a", "b"], 2)) as { orphanIds: string[]; erasedPhotoIds: string[] };
    expect(m.orphanIds).toEqual(["b"]);
    expect(m.erasedPhotoIds).toEqual(["a"]);
  });
  it("an item keeps an erased photo it uses", () => {
    const g = { id: "g1", sku: "S", name: "x", photoIds: ["a"], status: "idle" } as ItemGroup;
    const m = mergeWorkScreens(screen(["b"], 2, ["a"], [g]), screen(["a", "b"], 1)) as { photos: { id: string }[] };
    expect(m.photos.map((p) => p.id).sort()).toEqual(["a", "b"]);
  });
  it("screens with nothing erased carry no erased list", () => {
    const m = mergeWorkScreens(screen(["b"], 2), screen(["a"], 1)) as Record<string, unknown>;
    expect("erasedPhotoIds" in m).toBe(false);
  });
});

describe("canErase (only on Published, 16 Dec 2026)", () => {
  it("is true only for a card published on eBay", () => {
    expect(canErase({ published: true })).toBe(true);
    expect(canErase({ published: false })).toBe(false);
    expect(canErase({})).toBe(false);
  });
});

import { canErasePhoto } from "../lib/erase-card";

describe("× on a loose photo erases it forever, never a draft's (Olya, 16 Dec)", () => {
  const listing = { title: "t" } as ItemGroup["listing"];
  const groups = [
    { id: "A", status: "done" as const, listing, photoIds: ["a1", "a2"], lostPhotoIds: ["a9"] },
    { id: "B", status: "done" as const, listing, photoIds: ["b1"] },
  ];
  const history = new Set(["h1", "h2"]);
  it("a photo no item and no History card uses may be erased", () => {
    expect(canErasePhoto("x1", groups, history)).toBe(true);
  });
  it("a photo a written item on the work screen uses is never erased", () => {
    expect(canErasePhoto("a1", groups, history)).toBe(false);
    expect(canErasePhoto("b1", groups, history)).toBe(false);
  });
  it("a lost photo of an item is never erased", () => {
    expect(canErasePhoto("a9", groups, history)).toBe(false);
  });
  it("a photo a History draft uses is never erased", () => {
    expect(canErasePhoto("h1", groups, history)).toBe(false);
  });
  it("an empty id is refused", () => {
    expect(canErasePhoto("", groups, history)).toBe(false);
  });
});
