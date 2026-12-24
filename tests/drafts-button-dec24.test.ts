import { describe, expect, it } from "vitest";
import { draftStateText, draftsAndPublished } from "../lib/work-screen";
import type { ItemGroup, ItemStatus, PostStatus } from "../lib/types";

const listing = { title: "t" } as ItemGroup["listing"];
const group = (id: string, extra: Partial<ItemGroup> = {}): ItemGroup =>
  ({ id, sku: id, name: id, photoIds: [`${id}-1`], status: "done", listing, ...extra }) as ItemGroup;
const card = (g: ItemGroup, savedAt = 1) => ({
  id: g.id,
  savedAt,
  published: g.postStatus === "posted",
  group: g,
});
const ids = (xs: { id: string }[]) => xs.map((x) => x.id).sort();

describe("one Drafts list for everything not on eBay (Olya, 24 Dec)", () => {
  it("joins the drafts screen and the saved cards; History keeps only what is on eBay", () => {
    const work = [group("a"), group("b", { postStatus: "posted" })];
    const cards = [
      card(work[0], 5),
      card(work[1], 4),
      card(group("c"), 3),
      card(group("d", { postStatus: "posted" }), 2),
    ];
    const { drafts, published } = draftsAndPublished(work, cards);
    expect(drafts.map((r) => [r.id, r.onScreen])).toEqual([["a", true], ["c", false]]);
    expect(published.map((r) => [r.id, r.onScreen])).toEqual([["b", true], ["d", false]]);
  });

  it("an item still posting, or whose posting failed, is a draft wherever it is", () => {
    for (const postStatus of ["idle", "posting", "error", undefined] as (PostStatus | undefined)[]) {
      expect(ids(draftsAndPublished([group("a", { postStatus })], []).drafts)).toEqual(["a"]);
      expect(ids(draftsAndPublished([], [card(group("a", { postStatus }))]).drafts)).toEqual(["a"]);
    }
  });

  it("every written item is in exactly one list, whatever its state", () => {
    const statuses: ItemStatus[] = ["idle", "writing", "queued", "done", "error"];
    const posts: (PostStatus | undefined)[] = [undefined, "idle", "posting", "posted", "error"];
    const copies: (ItemGroup | undefined)[] = [undefined];
    for (const status of statuses)
      for (const postStatus of posts)
        for (const l of [listing, undefined]) copies.push(group("x", { status, postStatus, listing: l }));
    for (const onWork of copies)
      for (const saved of copies) {
        // A saved card always has a text: nothing else is ever saved as one.
        if (saved && !saved.listing) continue;
        if (!onWork?.listing && !saved) continue;
        const { drafts, published } = draftsAndPublished(onWork ? [onWork] : [], saved ? [card(saved)] : []);
        expect(drafts.length + published.length).toBe(1);
        const live = onWork?.postStatus === "posted" || saved?.postStatus === "posted";
        expect(published.length).toBe(live ? 1 : 0);
      }
  });

  it("a card on eBay is not turned into a draft by an older copy on the work screen", () => {
    const { drafts, published } = draftsAndPublished([group("a")], [card(group("a", { postStatus: "posted" }))]);
    expect(drafts).toEqual([]);
    // It opens from the card, so the older copy cannot be posted twice.
    expect(published[0]).toMatchObject({ id: "a", onScreen: false, inWork: true });
    expect(published[0].group.postStatus).toBe("posted");
  });

  it("an item that lost its text on the items screen is listed from its card", () => {
    const work = [group("a", { listing: undefined, status: "idle" })];
    const { drafts } = draftsAndPublished(work, [card(group("a"))]);
    expect(drafts).toHaveLength(1);
    expect(drafts[0].onScreen).toBe(false);
    expect(drafts[0].group.listing).toBe(listing);
  });

  it("items nobody started writing stay on the items screen; ones being written show", () => {
    const bare = { listing: undefined };
    const work = [
      group("idle", { ...bare, status: "idle" }),
      group("writing", { ...bare, status: "writing" }),
      group("queued", { ...bare, status: "queued" }),
      group("failed", { ...bare, status: "error" }),
    ];
    expect(ids(draftsAndPublished(work, []).drafts)).toEqual(["failed", "queued", "writing"]);
  });

  it("changes nothing it is given", () => {
    const work = [group("a"), group("b", { postStatus: "posted" })];
    const cards = [card(group("c")), card(group("b", { postStatus: "posted" }))];
    const before = JSON.stringify([work, cards]);
    draftsAndPublished(work, cards);
    expect(JSON.stringify([work, cards])).toBe(before);
  });

  it("says what state a draft is in", () => {
    expect(draftStateText(group("a"), true)).toBe("Not on eBay yet");
    expect(draftStateText(group("a", { postStatus: "posting" }), true)).toBe("Posting…");
    expect(draftStateText(group("a", { postStatus: "posting" }), false)).toContain("did not finish");
    expect(draftStateText(group("a", { postStatus: "error" }), true)).toContain("did not finish");
    expect(draftStateText(group("a", { status: "error", listing: undefined }), true)).toContain("Not written");
  });
});
