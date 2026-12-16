import { describe, expect, it } from "vitest";
import { cardPhotoIds, namedPhotoIds, photosToFetch, putBackFound, withNamedPhotoRefs } from "@/lib/photo-repair";
import type { ItemGroup } from "@/lib/types";

// Olya, 16 Dec 2026: "Needs review (44)" showed no pictures and a draft came
// back with 0 photos, though the cloud held them. The cloud's work screen named
// the photos without pointing at them.
const g = (id: string, photoIds: string[], lostPhotoIds?: string[]): ItemGroup =>
  ({ id, sku: id, name: id, photoIds, status: "idle", ...(lostPhotoIds ? { lostPhotoIds } : {}) }) as ItemGroup;

describe("photosToFetch", () => {
  it("asks for every named photo with no picture: Needs review, item photos, lost photos", () => {
    const want = photosToFetch(["a1"], [g("g1", ["a1", "a2"], ["a3"])], ["o1", "o2"], new Set());
    expect(want.sort()).toEqual(["a2", "a3", "o1", "o2"]);
  });

  it("does not ask twice in one visit", () => {
    expect(photosToFetch([], [], ["o1", "o2"], new Set(["o1"]))).toEqual(["o2"]);
  });
});

describe("putBackFound", () => {
  it("puts a found lost photo back onto its item while there is room", () => {
    const [out] = putBackFound([g("g1", ["a1"], ["a2", "a3"])], new Set(["a2"]), 12);
    expect(out.photoIds).toEqual(["a1", "a2"]);
    expect(out.lostPhotoIds).toEqual(["a3"]);
  });

  it("keeps a found photo lost when the item is full", () => {
    const [out] = putBackFound([g("g1", ["a1", "a2"], ["a3"])], new Set(["a3"]), 2);
    expect(out.photoIds).toEqual(["a1", "a2"]);
    expect(out.lostPhotoIds).toEqual(["a3"]);
  });

  it("changes nothing when nothing was found", () => {
    const groups = [g("g1", ["a1"], ["a2"])];
    expect(putBackFound(groups, new Set(["x"]), 12)).toBe(groups);
  });
});

describe("withNamedPhotoRefs", () => {
  const screen = (photos: unknown[], groups: ItemGroup[], orphanIds: string[]) =>
    JSON.stringify({ version: 1, photos, groups, orphanIds, step: "review" });

  it("adds a pointer for every named photo the screen lacks, and keeps the rest", () => {
    const json = screen([{ __photo: 1, id: "a1", mediaType: "image/jpeg" }], [g("g1", ["a1", "a2"])], ["o1"]);
    const out = JSON.parse(withNamedPhotoRefs(json));
    expect(out.photos.map((p: { id: string }) => p.id).sort()).toEqual(["a1", "a2", "o1"]);
    expect(out.photos.every((p: { __photo: number }) => p.__photo === 1)).toBe(true);
    expect(out.orphanIds).toEqual(["o1"]);
  });

  it("leaves a screen that names nothing missing exactly as it was", () => {
    const json = screen([{ __photo: 1, id: "a1", mediaType: "image/jpeg" }], [g("g1", ["a1"])], []);
    expect(withNamedPhotoRefs(json)).toBe(json);
  });

  it("leaves anything that is not a work screen alone", () => {
    expect(withNamedPhotoRefs('{"x":1}')).toBe('{"x":1}');
    expect(withNamedPhotoRefs("not json")).toBe("not json");
  });
});

describe("cardPhotoIds / namedPhotoIds", () => {
  it("reads a History card's photos and lost photos", () => {
    const card = JSON.stringify({ id: "c1", savedAt: 1, published: false, group: g("g1", ["a1"], ["a2"]) });
    expect(cardPhotoIds(card).sort()).toEqual(["a1", "a2"]);
    expect(cardPhotoIds(null)).toEqual([]);
    expect(cardPhotoIds("{bad")).toEqual([]);
  });

  it("names each photo once", () => {
    expect(namedPhotoIds([g("g1", ["a1"]), g("g2", ["a1"])], ["a1"])).toEqual(["a1"]);
  });
});
