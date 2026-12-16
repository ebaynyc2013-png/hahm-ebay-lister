import { describe, expect, it } from "vitest";
import { draftOpenIndex, draftPhotosToErase, withoutDeletedGroups } from "@/lib/erase-card";
import { mergeWorkScreens } from "@/lib/cloud-records";
import type { ItemGroup } from "@/lib/types";

const g = (id: string, photoIds: string[], extra: Partial<ItemGroup> = {}) =>
  ({ id, name: id, photoIds, status: "done", ...extra }) as ItemGroup;

describe("Удалить черновик: photos to erase", () => {
  it("erases the draft's own photos, its History card's and lost ones", () => {
    const draft = g("pandora", ["a", "b"], { lostPhotoIds: ["c"] });
    const cards = [{ id: "pandora", group: g("pandora", ["a", "b", "d"]) }];
    expect(draftPhotosToErase(draft, cards, [draft]).sort()).toEqual(["a", "b", "c", "d"]);
  });
  it("keeps a photo another draft or History card uses", () => {
    const draft = g("pandora", ["a", "b", "c"]);
    const cards = [{ id: "ring", group: g("ring", ["b"]) }];
    const work = [draft, g("scissors", ["c"])];
    expect(draftPhotosToErase(draft, cards, work)).toEqual(["a"]);
  });
});

describe("Удалить черновик: deleted drafts stay deleted", () => {
  it("drops deleted groups", () => {
    expect(withoutDeletedGroups([g("a", []), g("b", [])], ["a"]).map((x) => x.id)).toEqual(["b"]);
    expect(withoutDeletedGroups([g("a", [])], undefined).map((x) => x.id)).toEqual(["a"]);
  });
  const screen = (groups: ItemGroup[], updatedAt: number, extra: Record<string, unknown> = {}) => ({
    version: 1,
    photos: groups.flatMap((x) => x.photoIds).map((id) => ({ id })),
    groups,
    orphanIds: [],
    step: "listings",
    updatedAt,
    ...extra,
  });
  it("the other Chrome's copy does not bring a deleted draft back", () => {
    const here = screen([g("ring", ["r"])], 20, { deletedGroupIds: ["pandora"], erasedPhotoIds: ["p1"] });
    const cloud = screen([g("ring", ["r"]), g("pandora", ["p1"])], 10);
    const m = mergeWorkScreens(here, cloud) as { groups: ItemGroup[]; deletedGroupIds: string[]; photos: { id: string }[] };
    expect(m.groups.map((x) => x.id)).toEqual(["ring"]);
    expect(m.deletedGroupIds).toEqual(["pandora"]);
    expect(m.photos.map((p) => p.id)).toEqual(["r"]);
    // Also when the cloud's copy is the newer one.
    const m2 = mergeWorkScreens(cloud, { ...here, updatedAt: 5 }) as { groups: ItemGroup[] };
    expect(m2.groups.map((x) => x.id)).toEqual(["ring"]);
  });
  it("an empty screen that deleted its last draft still wins over the cloud's copy", () => {
    const here = screen([], 20, { deletedGroupIds: ["pandora"], erasedPhotoIds: ["p1"] });
    const cloud = screen([g("pandora", ["p1"])], 10);
    const m = mergeWorkScreens(here, cloud) as { groups: ItemGroup[]; photos: unknown[] };
    expect(m.groups).toEqual([]);
    expect(m.photos).toEqual([]);
  });
  it("a fresh empty screen still takes the cloud's work", () => {
    const cloud = screen([g("ring", ["r"])], 10);
    expect(mergeWorkScreens(screen([], 20), cloud)).toBe(cloud);
  });
});

describe("Return to work opens the clicked draft", () => {
  const list = [g("pandora", []), g("scissors", []), g("old", [], { postStatus: "posted" })];
  it("opens the asked-for draft", () => {
    expect(draftOpenIndex(list, "scissors")).toBe(1);
  });
  it("else the first not posted", () => {
    expect(draftOpenIndex([g("old", [], { postStatus: "posted" }), ...list.slice(0, 2)])).toBe(1);
    expect(draftOpenIndex(list, "gone")).toBe(0);
    expect(draftOpenIndex([])).toBe(0);
  });
});
