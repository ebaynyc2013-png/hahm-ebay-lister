import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { draftPhotosToFind, putBackFound } from "@/lib/photo-repair";
import { smallCopiesNote, smallCopyCount } from "@/lib/full-photos";
import { keepBigPhotos, mergeWorkScreens } from "@/lib/cloud-records";
import type { ItemGroup } from "@/lib/types";

const group = (id: string, photoIds: string[], lostPhotoIds?: string[]) =>
  ({ id, name: id, photoIds, lostPhotoIds, status: "done" }) as unknown as ItemGroup;
const photo = (id: string, data: string) => ({ id, data, previewUrl: `pic-${id}`, mediaType: "image/jpeg" });
const screen = (photos: unknown[], updatedAt: number) => ({
  version: 1,
  photos,
  groups: [group("lancome", ["a", "b"])],
  orphanIds: [],
  updatedAt,
});

describe("drafts take their photos from this browser's History (23 Dec)", () => {
  it("names only the drafts' photos this screen lacks", () => {
    const groups = [group("lancome", ["a", "b", "c"]), group("pandora", ["d"], ["e"])];
    expect(draftPhotosToFind(["b"], groups)).toEqual(["a", "c", "d", "e"]);
  });

  it("counts small copies and explains in plain words, free", () => {
    expect(smallCopyCount([{ data: "" }, { data: "x" }, { data: "" }])).toBe(2);
    expect(smallCopiesNote(7)).toContain("7 фото");
    expect(smallCopiesNote(7)).toContain("500 px");
    expect(smallCopiesNote(1)).toContain("1 фото");
  });
});

describe("a lost small copy never comes back among her originals", () => {
  const small = new Set(["a", "b"]);

  it("comes back when the draft has no big photo", () => {
    const [g] = putBackFound([group("l", [], ["a", "b"])], small, 12, small, new Set());
    expect(g.photoIds).toEqual(["a", "b"]);
    expect(g.lostPhotoIds).toBeUndefined();
  });

  it("stays aside, and is still remembered, once she added a big photo", () => {
    const groups = [group("l", ["mine"], ["a", "b"])];
    const out = putBackFound(groups, small, 12, small, new Set(["mine"]));
    expect(out[0].photoIds).toEqual(["mine"]);
    expect(out[0].lostPhotoIds).toEqual(["a", "b"]);
  });

  it("a big copy that turned up still comes back", () => {
    const [g] = putBackFound([group("l", ["mine"], ["a"])], new Set(["a"]), 12, new Set(), new Set(["mine", "a"]));
    expect(g.photoIds).toEqual(["mine", "a"]);
  });
});

describe("a small copy never replaces a big one between browsers", () => {
  it("this browser keeps its big copy when the cloud's screen has a small one", () => {
    const out = keepBigPhotos(
      screen([photo("a", ""), photo("b", "")], 2),
      screen([photo("a", "BIG")], 1),
    ) as { photos: { id: string; data: string }[] };
    expect(out.photos.map((p) => [p.id, p.data])).toEqual([["a", "BIG"], ["b", ""]]);
  });

  it("changes nothing when there is nothing to keep", () => {
    const incoming = screen([photo("a", "")], 2);
    expect(keepBigPhotos(incoming, screen([], 1))).toBe(incoming);
    expect(keepBigPhotos(incoming, undefined)).toBe(incoming);
  });

  it("two merged screens keep the big copy, whichever is newer", () => {
    for (const [here, there] of [[1, 2], [2, 1]]) {
      const out = mergeWorkScreens(screen([photo("a", "BIG")], here), screen([photo("a", "")], there)) as {
        photos: { data: string }[];
      };
      expect(out.photos).toHaveLength(1);
      expect(out.photos[0].data).toBe("BIG");
    }
  });
});

describe("the lister page uses it", () => {
  const page = readFileSync(new URL("../app/page.tsx", import.meta.url), "utf8");

  it("shows History's copies first, then asks the cloud", () => {
    const start = page.indexOf("const putOnScreen");
    const body = page.slice(start, start + 2500);
    expect(body.indexOf("historyPhotos(")).toBeGreaterThan(0);
    expect(body.indexOf("historyPhotos(")).toBeLessThan(body.indexOf("photosFromCloud("));
  });

  it("locks the card, then checks for small copies, before anything is sent to eBay", () => {
    const start = page.indexOf("const postGroup = useCallback(");
    const body = page.slice(start, page.indexOf("const postAll", start));
    const lock = body.indexOf('postStatus: "posting", postError: undefined');
    const check = body.indexOf("smallCopiesNote(still)");
    expect(lock).toBeGreaterThan(0);
    expect(check).toBeGreaterThan(lock);
    expect(check).toBeLessThan(body.indexOf("/api/ebay/upload-photos"));
  });
});
