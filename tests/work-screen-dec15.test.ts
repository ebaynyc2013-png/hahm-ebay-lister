import { describe, expect, it } from "vitest";
import {
  itemsScreenGroups,
  photosWithout,
  uploadPagePhotos,
  writtenPhotoIds,
  writtenToMove,
} from "@/lib/work-screen";
import type { ItemGroup, ListingResult, Photo } from "@/lib/types";

const photo = (id: string): Photo => ({ id, previewUrl: "", mediaType: "image/jpeg", data: "" });
const group = (id: string, photoIds: string[], written: boolean, extra: Partial<ItemGroup> = {}): ItemGroup => ({
  id,
  sku: id,
  name: id,
  photoIds,
  status: written ? "done" : "idle",
  ...(written ? { listing: { title: id } as unknown as ListingResult } : {}),
  ...extra,
});

describe("work screen after writing (Olya, 15 Dec 2026)", () => {
  const photos = ["a1", "a2", "b1", "c1"].map(photo);
  const groups = [
    group("A", ["a1", "a2"], true, { lostPhotoIds: ["a9"] }),
    group("B", ["b1"], false),
  ];

  it("the first page shows no photo of a written draft", () => {
    expect(uploadPagePhotos(photos, groups).map((p) => p.id)).toEqual(["b1", "c1"]);
    expect([...writtenPhotoIds(groups)].sort()).toEqual(["a1", "a2", "a9"]);
  });

  it("with nothing written, every photo stays", () => {
    expect(uploadPagePhotos(photos, [group("B", ["b1"], false)])).toHaveLength(4);
  });

  it("the items screen shows only unwritten items", () => {
    expect(itemsScreenGroups(groups).map((g) => g.id)).toEqual(["B"]);
  });

  it("a written draft leaves the work screen only when History holds all its photos", () => {
    const g2 = [group("A", ["a1", "a2"], true), group("D", ["d1"], true), group("B", ["b1"], false)];
    const { leave, stay } = writtenToMove(g2, new Set(["a1", "a2"]));
    expect(leave.map((g) => g.id)).toEqual(["A"]);
    expect(stay.map((g) => g.id)).toEqual(["D"]);
  });

  it("photos of a draft that stays are never dropped", () => {
    const all = ["a1", "s1", "d1", "b1"].map(photo);
    const leaving = [group("A", ["a1", "s1"], true)];
    const staying = [group("D", ["d1", "s1"], true)];
    expect(photosWithout(all, leaving, staying).map((p) => p.id)).toEqual(["s1", "d1", "b1"]);
  });
});
