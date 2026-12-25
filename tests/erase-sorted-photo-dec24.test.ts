import { describe, expect, it } from "vitest";
import { canErasePhoto, isLoosePhoto, itemsWithoutErased, withoutErased } from "@/lib/erase-card";
import { baseOf, mergeSince, withoutErasedItems } from "@/lib/work-merge";
import type { ItemGroup } from "@/lib/types";

// Olya, 24 Dec 2026: "Не могу стереть карточки. Нажимаю, и фотография не
// стирается." The photos were sorted into items with no text yet.

const item = (id: string, photoIds: string[], extra: Partial<ItemGroup> = {}): ItemGroup => ({
  id,
  sku: id,
  name: id,
  photoIds,
  status: "idle",
  ...extra,
});
const listing = { title: "Written" } as ItemGroup["listing"];
const none = new Set<string>();

describe("the × erases a photo sorted into an item with no text yet", () => {
  it("allowed for a sorted item, one set to Not now, and one whose writing failed", () => {
    expect(canErasePhoto("a1", [item("A", ["a1"])], none)).toBe(true);
    expect(canErasePhoto("a1", [item("A", ["a1"], { writeMode: "later" })], none)).toBe(true);
    expect(canErasePhoto("a1", [item("A", ["a1"], { status: "error" })], none)).toBe(true);
  });

  it("refused for everything written, being written, queued, posted or with an older text", () => {
    const kept: Partial<ItemGroup>[] = [
      { listing, status: "done" },
      { status: "writing" },
      { status: "queued" },
      { queue: {} as ItemGroup["queue"] },
      { previousVersion: {} as ItemGroup["previousVersion"] },
      { postStatus: "posting" },
      { postStatus: "posted" },
      { postStatus: "error" },
    ];
    for (const k of kept) expect(canErasePhoto("a1", [item("A", ["a1"], k)], none)).toBe(false);
    expect(canErasePhoto("a1", [item("A", ["a1"])], new Set(["a1"]))).toBe(false); // History uses it
    expect(canErasePhoto("a1", [item("A", ["a1"])], none, new Set(["A"]))).toBe(false); // its card is in History
    expect(canErasePhoto("a1", [item("A", ["a1"])], none, none, new Set(["A"]))).toBe(false); // started just now
    // Used by a new item and by a draft: the draft wins.
    expect(canErasePhoto("a1", [item("A", ["a1"]), item("B", ["a1"], { listing })], none)).toBe(false);
  });

  it("the photo leaves its item; the others and their order stay; an item with none left goes", () => {
    const groups = [item("A", ["a1", "a2", "a3"]), item("B", ["b1"]), item("C", ["c1"], { listing })];
    const gone = new Set(["a2"]);
    const after = itemsWithoutErased(groups, gone);
    expect(after.map((g) => g.photoIds)).toEqual([["a1", "a3"], ["b1"], ["c1"]]);
    const photos = ["a1", "a2", "a3", "b1", "c1"].map((id) => ({ id }));
    expect(withoutErased(gone, photos, [], after).photos.map((p) => p.id)).toEqual(["a1", "a3", "b1", "c1"]);
    expect(itemsWithoutErased(groups, new Set(["b1"])).map((g) => g.id)).toEqual(["A", "C"]);
    expect(itemsWithoutErased(groups, new Set(["x"]))).toBe(groups);
  });

  it("only photos in no item count for \"all\"", () => {
    const groups = [item("A", ["a1"])];
    expect(isLoosePhoto("a1", groups)).toBe(false);
    expect(isLoosePhoto("x1", groups)).toBe(true);
  });
});

describe("it stays erased", () => {
  const photo = (id: string) => ({ id, mediaType: "image/jpeg", data: "x", previewUrl: "data:x" });
  const screen = (groups: ItemGroup[], updatedAt: number, extra = {}) => ({
    version: 1,
    photos: groups.flatMap((g) => g.photoIds.map(photo)),
    groups,
    orphanIds: [] as string[],
    binPrefix: "",
    skuStart: 0,
    step: "upload",
    updatedAt,
    ...extra,
  });
  const before = screen([item("A", ["a1", "a2"]), item("B", ["b1"])], 1);
  const after = screen([item("A", ["a1"])], 2, { erasedPhotoIds: ["a2", "b1"] });
  type S = typeof before & { erasedPhotoIds?: string[] };
  const ids = (s: unknown) => [(s as S).groups.map((g) => g.photoIds), (s as S).photos.map((p) => p.id)];

  it("after a reload", () => {
    expect(ids(withoutErasedItems(after))).toEqual([[["a1"]], ["a1"]]);
    // Even if the saved items still named them.
    expect(ids(withoutErasedItems({ ...before, erasedPhotoIds: ["a2", "b1"] }))).toEqual([[["a1"]], ["a1"]]);
  });

  it("after a cloud sync, from either side, also when the other browser changed the item later", () => {
    const base = baseOf(before);
    expect(ids(mergeSince(base, after, before))).toEqual([[["a1"]], ["a1"]]);
    expect(ids(mergeSince(base, before, after))).toEqual([[["a1"]], ["a1"]]);
    const renamed = screen([item("A", ["a1", "a2"], { name: "new" }), item("B", ["b1"], { notes: "n" })], 9);
    expect(ids(mergeSince(base, after, renamed))).toEqual([[["a1"]], ["a1"]]);
    expect(ids(mergeSince(undefined, after, renamed))).toEqual([[["a1"]], ["a1"]]);
  });
});
