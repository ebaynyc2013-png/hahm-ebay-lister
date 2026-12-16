import { describe, expect, it } from "vitest";
import { historyPhotoIds, reviewOrphanIds, uploadPagePhotos } from "../lib/work-screen";
import type { ItemGroup, Photo } from "../lib/types";

const photo = (id: string): Photo => ({ id, previewUrl: "", mediaType: "image/jpeg", data: "" });
const group = (id: string, photoIds: string[], extra: Partial<ItemGroup> = {}): ItemGroup =>
  ({ id, sku: id, name: id, photoIds, status: "idle", ...extra }) as ItemGroup;

describe("drafts in History keep their photos off the first page (Olya, 16 Dec)", () => {
  const scissors = { group: group("scissors", ["s1", "s2"], { lostPhotoIds: ["s3"] }) };
  const mirror = { group: group("mirror", ["m1"]) };
  const ids = historyPhotoIds([scissors, mirror]);

  it("collects every photo a History card uses, lost ones too", () => {
    expect([...ids].sort()).toEqual(["m1", "s1", "s2", "s3"]);
  });

  it("the first page and Sort show only photos with no draft anywhere", () => {
    const photos = ["s1", "s2", "s3", "m1", "c1", "c2", "w1"].map(photo);
    const work = [group("written", ["w1"], { listing: {} as ItemGroup["listing"] })];
    expect(uploadPagePhotos(photos, work, ids).map((p) => p.id)).toEqual(["c1", "c2"]);
  });

  it("nothing is deleted: the photo list itself is unchanged", () => {
    const photos = ["s1", "c1"].map(photo);
    uploadPagePhotos(photos, [], ids);
    expect(photos.map((p) => p.id)).toEqual(["s1", "c1"]);
  });

  it("Needs review leaves out History photos", () => {
    expect(reviewOrphanIds(["s1", "c1", "m1", "c2"], ids)).toEqual(["c1", "c2"]);
  });

  it("with an empty History everything stays as before", () => {
    const photos = ["c1", "c2"].map(photo);
    expect(uploadPagePhotos(photos, [])).toEqual(photos);
    expect(reviewOrphanIds(["c1"], new Set())).toEqual(["c1"]);
  });

  it("a History card that is deleted lets its photos come back", () => {
    const photos = ["s1", "c1"].map(photo);
    expect(uploadPagePhotos(photos, [], historyPhotoIds([])).map((p) => p.id)).toEqual(["s1", "c1"]);
  });
});
