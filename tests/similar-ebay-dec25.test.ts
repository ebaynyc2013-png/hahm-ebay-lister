import { afterEach, describe, expect, it } from "vitest";
import { searchComps } from "@/lib/ebay/comps";
import { looseScore, matchLevel, matchProfile, matchQueries } from "@/lib/ebay/price-match";
import { similarKey, similarToSearch } from "@/lib/similar-listings";
import type { ItemGroup, ListingResult } from "@/lib/types";

// The seller, 24 Dec 2026: "он мне не дает ссылки на похожие вещи, и тем более
// не дает на eBay". The Bvlgari key holder was the draft on her screen.
const card = (l: Partial<ListingResult>) => ({ description: "", ...l }) as ListingResult;
const keys = card({
  title: "Bvlgari Red Grained Calfskin BVLGARI BVLGARI Keyholder 6 Hook Logo Clasp",
  brand: "Bvlgari",
  item_type: "Key Case",
  condition: "GOOD",
  search_terms: ["Bvlgari 6 hook key holder", "Bvlgari Bvlgari keyholder", "red leather key case"],
});
const p = matchProfile(keys);

describe("a key holder finds key holders", () => {
  it("shows every way sellers write it, Bulgari too", () => {
    for (const t of [
      "BVLGARI Key Case 6 Hooks Leather Red Logo Clip",
      "Bvlgari Key Holder Leather Black",
      "Bulgari 6-Key Case Brown Leather Men Women",
      "BVLGARI Keyholder Blue",
    ])
      expect(looseScore(t, p), t).not.toBe(null);
    expect(matchLevel("BVLGARI Key Case 6 Hooks Leather Red Logo Clip", p)).toBe("similar");
  });
  it("still leaves out another brand and another kind of item", () => {
    for (const t of [
      "Gucci Key Case 6 Hooks Red Leather",
      "BVLGARI Bifold Wallet Red Grained Leather Logo Clasp",
      "Bvlgari Key Pendant Necklace Silver",
      "Bvlgari Red Phone Case",
      "Bvlgari Red Leather Wallet with Key Case",
    ]) {
      expect(looseScore(t, p), t).toBe(null);
      expect(matchLevel(t, p), t).toBe(null);
    }
  });
  it("asks eBay for the words apart, and for the brand and kind alone last", () => {
    const q = matchQueries(keys, p);
    expect(q.length).toBeLessThanOrEqual(5);
    expect(q.slice(-2)).toEqual(["Bvlgari key holder", "Bvlgari key"]);
    expect(q.join(" ")).not.toMatch(/keyholder/i);
  });
});

describe("looser listings", () => {
  const silver = matchProfile(
    card({ title: "Judith Ripka Sterling Silver Gray Pearl Drop Earrings", brand: "Judith Ripka", item_type: "Earrings", search_terms: ["Judith Ripka pearl earrings"] }),
  );
  it("never sets gold or diamonds beside silver", () => {
    expect(looseScore("Judith Ripka Sterling Silver Blue Quartz Earrings", silver)).not.toBe(null);
    expect(looseScore("Judith Ripka 18K Gold Pearl Earrings", silver)).toBe(null);
    expect(looseScore("Judith Ripka Sterling Silver Diamond Earrings", silver)).toBe(null);
  });
  it("a dress is never shown for scissors", () => {
    const scissors = matchProfile(card({ title: "Carolina Silver Surgical Scissors", brand: "Carolina", item_type: "Surgical Scissors", search_terms: ["surgical scissors"] }));
    expect(looseScore("Carolina Dress Room Edward Scissor Hands Dress Full Circle", scissors)).toBe(null);
    expect(looseScore("Carolina Biological Dissecting Scissors", scissors)).not.toBe(null);
  });
  it("without a brand need half of her words", () => {
    const mirror = matchProfile(card({ title: "Pink Rhinestone Compact Mirror Gold Tone", item_type: "Compact Mirror", search_terms: ["pink rhinestone mirror"] }));
    expect(looseScore("Pink Crystal Compact Mirror Purse Size", mirror)).not.toBe(null);
    expect(looseScore("Large Wall Mirror Wood Frame", mirror)).toBe(null);
  });
});

describe("the answer for the draft", () => {
  const real = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = real;
  });
  it("gives links but no figures when only looser listings exist", async () => {
    const item = (id: string, title: string, price: string, url = `https://www.ebay.com/itm/${id}`) => ({
      itemId: id,
      title,
      itemWebUrl: url,
      conditionId: "3000",
      price: { value: price, currency: "USD" },
    });
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          itemSummaries: [
            item("1", "Bvlgari Key Holder Leather Black", "120"),
            item("2", "Bvlgari Key Case Brown Leather Logo", "95"),
            item("3", "Gucci Key Case Red Leather", "80"),
            item("4", "Bvlgari Key Ring Silver", "60", "https://example.com/itm/4"),
          ],
        }),
      )) as unknown as typeof fetch;
    const r = await searchComps("token", keys);
    expect(r.ok).toBe(false);
    expect(r.median).toBe(undefined);
    expect(r.sources).toEqual([]);
    expect(r.more?.map((x) => x.id).sort()).toEqual(["1", "2"]);
    expect(r.more?.[0].url).toContain("https://www.ebay.com/itm/");
  });
});

describe("the list stays while she edits", () => {
  const comps = { ok: false, query: "", count: 0, confidence: 0, basis: "" };
  const g = { id: "a", photoIds: [], sku: "", status: "done", listing: keys, comps, compsFor: similarKey(keys) } as unknown as ItemGroup;
  const edited = (patch: Partial<ListingResult>) => ({ ...g, listing: { ...keys, ...patch } }) as ItemGroup;
  it("another price, text or grade of pre-owned keeps it", () => {
    expect(similarToSearch(g)).toBe(null);
    expect(similarToSearch(edited({ suggested_price: 150, description: "New words", condition: "EXCELLENT" }))).toBe(null);
  });
  it("another title or brand asks again; a draft from before asks once", () => {
    expect(similarToSearch(edited({ title: "Bvlgari Red Wallet" }))).not.toBe(null);
    expect(similarToSearch(edited({ brand: "Gucci" }))).not.toBe(null);
    expect(similarToSearch({ ...g, comps: undefined, compsFor: undefined })).not.toBe(null);
  });
  it("a card already on eBay is left alone", () => {
    expect(similarToSearch({ ...g, comps: undefined, postStatus: "posted" })).toBe(null);
  });
});
