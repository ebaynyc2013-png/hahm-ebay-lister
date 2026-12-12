import "fake-indexeddb/auto";
import { expect, it } from "vitest";
import { loadDraft, saveDraft, storablePhoto } from "@/lib/draft-store";
import type { Photo } from "@/lib/types";

// Point 2 (12 Dec 2026): a photo picked from a folder is never stored as a
// link to the file on the computer, so moving the folder before posting can
// no longer break saving ("Failed to write blobs").

const photo = (original?: Blob): Photo => ({
  id: "p1",
  data: "aGVsbG8=",
  uploadData: "aGVsbG8=",
  previewUrl: "data:image/jpeg;base64,aGVsbG8=",
  mediaType: "image/jpeg",
  ...(original ? { original } : {}),
});

it("drops a file picked from the computer and keeps the program's own copies", () => {
  const p = storablePhoto(photo(new File(["raw"], "IMG_1.jpg", { type: "image/jpeg" })));
  expect(p.original).toBeUndefined();
  expect(p.uploadData).toBe("aGVsbG8=");
  expect(p.data).toBe("aGVsbG8=");
});

it("keeps a copy that lives in the browser's memory (a photo from the cloud)", () => {
  const blob = new Blob(["jpeg"], { type: "image/jpeg" });
  expect(storablePhoto(photo(blob)).original).toBe(blob);
});

it("saves the work screen without the picked file", async () => {
  await saveDraft({
    version: 1,
    photos: [photo(new File(["raw"], "IMG_1.jpg", { type: "image/jpeg" }))],
    groups: [],
    orphanIds: [],
    binPrefix: "",
    skuStart: 0,
    step: "upload",
    updatedAt: 1,
  });
  const d = await loadDraft();
  expect(d?.photos[0].original).toBeUndefined();
  expect(d?.photos[0].uploadData).toBe("aGVsbG8=");
});
