import { afterEach, describe, expect, it, vi } from "vitest";
import { searchComps } from "@/lib/ebay/comps";
import { orderFinds, type PhotoHit } from "@/lib/ebay/photo-match";
import { isOtherBox, matchProfile, otherWorthSeen } from "@/lib/ebay/price-match";
import type { ListingResult } from "@/lib/types";

// The seller, 26 Dec 2026: "многие туфли не были похожи на мои туфли", then
// "Да, сделай": her first photo is looked for in all of eBay. Titles are eBay's.
const listing = (o: Record<string, unknown>) => ({ description: "", condition: "EXCELLENT", item_specifics: {}, ...o }) as unknown as ListingResult;
const pumps = listing({
  title: "MICHAEL Michael Kors Black Suede Studded Buckle Pointed Pumps 7M Heels Western",
  brand: "MICHAEL Michael Kors",
  item_type: "Heel",
  category_id: "55793",
  search_terms: ["Michael Kors suede pumps", "MK buckle pointed toe heels", "Michael Kors d'Orsay heels", "black suede studded pumps"],
});
const pendant = listing({
  title: "Blue Lapis Turquoise Sterling Silver Inlay Heart Pendant Twisted Rope",
  brand: "",
  item_type: "Pendant",
  category_id: "13756",
  search_terms: ["lapis turquoise inlay pendant", "sterling silver inlay pendant", "Southwestern heart pendant", "925 rope border pendant"],
});
const necklace = listing({
  title: "David Yurman Black Onyx Sterling Silver 14K Gold Station Choker Necklace",
  brand: "David Yurman",
  item_type: "Necklace",
  category_id: "261993",
  search_terms: ["David Yurman onyx necklace"],
});
const HORTON = "MICHAEL Michael Kors Horton Pump Chocolate Suede Studded Buckle Heels Sz 7.5";
const hit = (title: string, rank: number, price = String(rank + 10), seller = `s${rank}`): PhotoHit<{ itemId: string; title: string; price: { value: string }; seller: { username: string } }> => ({
  item: { itemId: `${title}-${rank}`, title, price: { value: price }, seller: { username: seller } },
  title,
  rank,
  first: rank,
});

describe("the order of what her photo finds", () => {
  it("starts with the nearest of all eBay and keeps the studded buckle pump second", () => {
    const near = Array.from({ length: 60 }, (_, i) => hit(i === 35 ? HORTON : `Michael Kors Flex Black Suede Pointed Toe Pumps ${i}`, i));
    const wide = ["Shirley Suede D'Orsay Crystal Buckle", "Black Suede Beaded", '"Viola" Black Suede', "Embellished", "Maxine Crystal", "Ava"].map((t, i) => hit(`Michael Kors ${t} Pumps`, i + 3));
    const order = orderFinds({ wide, near }, matchProfile(pumps)).map((h) => h.title);
    expect(order[0]).toMatch(/Shirley/);
    expect(order[1]).toBe(HORTON);
    expect(order.slice(2, 6).join()).toMatch(/Beaded.*Viola.*Embellished.*Maxine/);
  });
  it("is not led by one rare word", () => {
    const wide = [
      hit("Large vintage sterling silver inlaid turquoise and lapis pendant Carolyn Pollack", 0),
      hit("Vintage Carolyn Pollack Turquoise & Lapis Inlay Sterling Silver Pendant", 1),
      hit("Carolyn Pollack Blue Lapis Turquoise Sterling Silver Inlay Heart Pendant 13g", 2),
      ...Array.from({ length: 40 }, (_, i) => hit(`Turquoise Lapis Sterling Silver Pendant ${i}`, i + 5)),
    ];
    const near = [hit("VTG STERLING SILVER NATIVE AMERICAN DAINTY OPAL PENDANT TWISTED ROPE", 6)];
    const order = orderFinds({ wide, near }, matchProfile(pendant)).map((h) => h.title);
    expect(order.slice(0, 3).every((t) => /Pollack/.test(t))).toBe(true);
  });
  it("fills up from her category when all of eBay gives little", () => {
    const near = [hit("Emilio Pucci short knee-length skirt black", 0), hit("Emilio Pucci Pencil Skirt", 1)];
    expect(orderFinds({ wide: [], near }, matchProfile(listing({ title: "Emilio Pucci Black Wool Pencil Skirt", brand: "Emilio Pucci", item_type: "Pencil Skirt" }))).length).toBe(2);
  });
  it("shows one seller's pair put up three times once, and two sellers' pairs twice", () => {
    const p = matchProfile(pumps);
    const a = hit("Michael Kors Shirley Suede D'Orsay Crystal Buckle Pumps Black Old Money 8", 0, "65", "one");
    const b = hit("Michael Michael Kors Women's Black Shirley Suede Mid Heel Pumps - Size 8", 1, "65", "one");
    const c = hit("Michael Michael Kors Women's Black Shirley Suede Mid Heel Pumps - Size 7", 2, "50", "two");
    expect(orderFinds({ wide: [a, b, c], near: [] }, p).length).toBe(2);
  });
});

describe("what may stand beside hers", () => {
  it("is her necklace with 18K or with no gold in the title, not a diamond one", () => {
    const p = matchProfile(necklace);
    expect(otherWorthSeen('DAVID YURMAN FACETED ONYX STATION NECKLACE STERLING 925/18KYG 16.5" TOGGLE CLASP', p)).toBe(false);
    expect(otherWorthSeen("David Yurman Sterling Silver Onyx Station Necklace", p)).toBe(false);
    expect(otherWorthSeen("David Yurman Onyx Diamond Station Necklace", p)).toBe(true);
  });
  it("is no solid gold cameo for a gold tone one", () => {
    const p = matchProfile(listing({ title: "Gold Tone Carved Lady Cameo Pendant", brand: "", item_type: "Cameo Pendant" }));
    expect(otherWorthSeen("Vintage 14 Karat Yellow Gold Cameo Pendant #4072", p)).toBe(true);
    expect(otherWorthSeen("14KT Cameo Pendant", p)).toBe(true);
    expect(otherWorthSeen("Vintage 1/20 12K GF Shell Cameo Pendant", p)).toBe(false);
  });
  it("is no pill box for a powder compact", () => {
    const p = matchProfile(listing({ title: "Purple Millefiori Gold Tone Round Powder Compact Mirror", brand: "Unbranded", item_type: "Powder Compact" }));
    expect(isOtherBox("Gold Tone Metal Pill Box Pink Flowers Compact Case", p)).toBe(true);
    expect(isOtherBox("Vintage Stratton Powder Compact in Box", p)).toBe(false);
  });
});

describe("the searches by photo", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("ask all of eBay by the first photo only, and her category by both", async () => {
    const asked: { url: string; image: string }[] = [];
    const item = (id: string, title: string) => ({ itemId: id, title, itemWebUrl: `https://www.ebay.com/itm/${id}`, conditionId: "3000", price: { value: id, currency: "USD" }, image: { imageUrl: `https://i.ebayimg.com/images/g/${id}/s-l225.jpg` } });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        const u = String(url);
        if (!u.includes("search_by_image")) return Response.json({ itemSummaries: [] });
        asked.push({ url: u, image: JSON.parse(String(init?.body)).image });
        return Response.json({
          itemSummaries: u.includes("category_ids")
            ? [item("31", "Pete Sierra Navajo sterling silver Denim Lapis cobblestone inlay pendant")]
            : [item("41", "CAROLYN POLLACK RELIOS Southwest Sterling Turquoise Lapis Mosaic Inlay Pendant"), item("42", "Blue Glass Ring")],
        });
      }),
    );
    const r = await searchComps("token", pendant, ["FRONT", "BACK"]);
    expect(asked.filter((x) => !x.url.includes("category_ids")).map((x) => x.image)).toEqual(["FRONT"]);
    expect(asked.filter((x) => x.url.includes("category_ids")).map((x) => x.image)).toEqual(["FRONT", "BACK"]);
    expect(r.looks?.map((x) => x.id)).toEqual(["41", "31"]);
    // Never part of the price figures.
    expect(r.count).toBe(0);
  });
});
