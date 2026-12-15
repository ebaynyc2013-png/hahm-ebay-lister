import { describe, expect, it } from "vitest";
import { photoIdsInUse } from "@/lib/cloud-records";

// Olya, 15 Dec 2026: a draft came back from History with 0 photos. The cloud
// clean-up must keep every photo any saved record still names.
describe("photoIdsInUse", () => {
  const card = (photoIds: string[], extra: Record<string, unknown> = {}) =>
    JSON.stringify({ id: "c1", savedAt: 1, published: false, group: { id: "g1", photoIds, status: "done", ...extra } });

  it("keeps every photo of a History card not yet on eBay, lost ones too", () => {
    const ids = photoIdsInUse({ "history:card:c1": card(["a1", "a2"], { lostPhotoIds: ["a3"] }) });
    expect([...ids].sort()).toEqual(["a1", "a2", "a3"]);
  });

  it("does not hold on to a published card's full photos", () => {
    const published = JSON.stringify({ id: "c2", published: true, group: { photoIds: ["p1"], postStatus: "posted" } });
    expect(photoIdsInUse({ "history:card:c2": published }).has("p1")).toBe(false);
  });

  it("keeps photos named by the work screen and by photo references", () => {
    const work = JSON.stringify({
      version: 1,
      photos: [{ __photo: 1, id: "w1", mediaType: "image/jpeg" }],
      groups: [{ id: "g", photoIds: ["w2"], lostPhotoIds: ["w3"], status: "idle" }],
      orphanIds: [],
      updatedAt: 1,
    });
    const photoRecord = JSON.stringify({ __photo: 1, id: "h1", mediaType: "image/jpeg" });
    const ids = photoIdsInUse({ current: work, "history:photo:full:h1": photoRecord });
    expect([...ids].sort()).toEqual(["h1", "w1", "w2", "w3"]);
  });

  it("skips records it cannot read instead of failing", () => {
    expect(photoIdsInUse({ "history:card:x": "{not json", "history:card:y": null }).size).toBe(0);
  });
});
