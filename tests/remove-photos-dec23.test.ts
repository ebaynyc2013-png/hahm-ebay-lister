import { describe, expect, it } from "vitest";
import { withoutPhotos } from "@/lib/remove-photos";

describe("× on a draft's photo: one or all leave the draft (Olya, 23 Dec)", () => {
  it("takes one photo off, order kept", () => {
    expect(withoutPhotos({ photoIds: ["a", "b", "c"] }, ["b"])).toEqual({ photoIds: ["a", "c"] });
  });
  it("keeps the photos picked for Re-analyze in step", () => {
    expect(
      withoutPhotos({ photoIds: ["a", "b", "c"], analysisPhotoIds: ["a", "b"] }, ["b"]),
    ).toEqual({ photoIds: ["a", "c"], analysisPhotoIds: ["a"] });
  });
  it("takes off all she sees; one not found yet stays named, so it can come back", () => {
    expect(withoutPhotos({ photoIds: ["a", "b", "waiting"] }, ["a", "b"])).toEqual({
      photoIds: ["waiting"],
    });
  });
});
