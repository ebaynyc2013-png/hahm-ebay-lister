import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  MissingFullPhotosError,
  missingFullPhotosNote,
  needsFullCopy,
  withFullCopies,
} from "../lib/full-photos";
import { imagesSchema } from "../lib/validation";
import type { Photo } from "../lib/types";

const small = (id: string, extra: Partial<Photo> = {}): Photo => ({
  id,
  previewUrl: `data:image/jpeg;base64,small-${id}`,
  mediaType: "image/jpeg",
  data: "",
  ...extra,
});
const big = (id: string, extra: Partial<Photo> = {}): Photo => ({
  id,
  previewUrl: `data:image/jpeg;base64,cloud-${id}`,
  mediaType: "image/jpeg",
  data: `BIG-${id}`,
  uploadData: `EBAY-${id}`,
  ...extra,
});

describe("Re-analyze on a draft back from History (Olya, 16 Dec 2026)", () => {
  it("the old failure: a small copy alone is refused as 'Too small'", () => {
    const r = imagesSchema.safeParse([{ mediaType: "image/jpeg", data: "" }]);
    expect(r.success).toBe(false);
    expect(r.error?.issues[0].message).toMatch(/Too small/);
  });

  it("knows a small copy from a big one", () => {
    expect(needsFullCopy(small("a"))).toBe(true);
    expect(needsFullCopy(big("a"))).toBe(false);
  });

  it("puts the cloud's big copy in place of the small one, in the same place", () => {
    const out = withFullCopies([big("a"), small("b"), small("c")], [big("b")]);
    expect(out.map((p) => p.id)).toEqual(["a", "b", "c"]);
    expect(out[1].data).toBe("BIG-b");
    expect(out[1].uploadData).toBe("EBAY-b");
    expect(needsFullCopy(out[2])).toBe(true);
  });

  it("keeps her choice of photos for writing", () => {
    const out = withFullCopies([small("b", { analysisSelected: false })], [big("b")]);
    expect(out[0].analysisSelected).toBe(false);
    expect(out[0].data).toBe("BIG-b");
  });

  it("never touches a photo that already has its big copy", () => {
    const mine = big("a", { data: "MINE" });
    const out = withFullCopies([mine], [big("a")]);
    expect(out[0]).toBe(mine);
  });

  it("ignores an empty copy from the cloud", () => {
    const out = withFullCopies([small("a")], [small("a")]);
    expect(needsFullCopy(out[0])).toBe(true);
  });

  it("adds nothing and removes nothing", () => {
    const list = [small("a"), big("b")];
    expect(withFullCopies(list, [big("z")])).toHaveLength(2);
    expect(withFullCopies(list, [])).toBe(list);
  });

  it("says plainly what is missing, and that the old text stayed", () => {
    expect(missingFullPhotosNote(1, true)).toContain("1 фото");
    expect(missingFullPhotosNote(6, true)).toContain("6 фото");
    expect(missingFullPhotosNote(6, true)).toContain("Текст остался прежний");
    expect(missingFullPhotosNote(6, false)).not.toContain("Текст остался прежний");
    const e = new MissingFullPhotosError(3);
    expect(e).toBeInstanceOf(Error);
    expect(e.count).toBe(3);
    expect(e.message).toContain("3 фото");
  });
});

describe("the lister page uses it", () => {
  const page = readFileSync(new URL("../app/page.tsx", import.meta.url), "utf8");

  it("asks the cloud for big copies before writing, and stops before any AI call if missing", () => {
    const start = page.indexOf("const writingInputs = useCallback(");
    const end = page.indexOf("return { imgs, routerImages, body };", start);
    const inputs = page.slice(start, end);
    expect(inputs).toMatch(/chosen\.filter\(needsFullCopy\)/);
    expect(inputs).toMatch(/photosFromCloud\(smallOnly/);
    expect(inputs).toMatch(/throw new MissingFullPhotosError/);
    // The stop comes before the photos are prepared for the AI.
    expect(inputs.indexOf("MissingFullPhotosError")).toBeLessThan(
      inputs.indexOf("fitPhotosForAnalysis("),
    );
  });

  it("a draft with text keeps it and shows the plain note", () => {
    expect(page).toMatch(/e instanceof MissingFullPhotosError\s*\?\s*missingFullPhotosNote\(e\.count, true\)/);
  });

  it("Return to work asks the cloud for photos held only as small copies", () => {
    const start = page.indexOf("const returnToWork = async");
    const body = page.slice(start, start + 4000);
    expect(body).toMatch(/needsFullCopy\(p\)/);
    expect(body).toMatch(/!found\.has\(id\) \|\| smallHere\.has\(id\)/);
  });
});
