import { afterEach, describe, expect, it, vi } from "vitest";
import { searchComps } from "@/lib/ebay/comps";
import { rankByLook } from "@/lib/ebay/photo-match";
import { brandSpellings, matchLevel, matchProfile, matchQueries, otherLabel } from "@/lib/ebay/price-match";
import { similarKey, similarPhotos, similarToSearch } from "@/lib/similar-listings";
import type { ItemGroup, ListingResult } from "@/lib/types";

// The seller, 26 Dec 2026, of her Michael Kors pumps: "он мне просто дает на
// черные замшевые туфли, но не именно на эту модель". Titles are eBay's own.
const pumps = {
  title: "MICHAEL Michael Kors Black Suede Studded Buckle Pointed Pumps 7M Heels Western",
  description:
    "MICHAEL Michael Kors Black Suede Studded Buckle Pointed Pumps 7M Heels Western\n\nBrand: MICHAEL Michael Kors\n\nDesign: Black suede upper with a decorative strap, an oval buckle and small studs.\n\n#y2k #western",
  brand: "MICHAEL Michael Kors",
  item_type: "Heel",
  category_id: "55793",
  condition: "EXCELLENT",
  size: "7M",
  material: "Suede",
  search_terms: ["Michael Kors suede pumps", "MK buckle pointed toe heels", "Michael Kors d'Orsay heels", "black suede studded pumps"],
  item_specifics: { Brand: "MICHAEL Michael Kors", Type: "Heel", Style: "Western" },
} as unknown as ListingResult;
const named = { ...pumps, title: "MICHAEL Michael Kors Horton Black Suede Studded Buckle Pumps 7M" } as ListingResult;
const HORTON = "MICHAEL Michael Kors Horton Pump Chocolate Suede Studded Buckle Heels Sz 7.5";

describe("her model by its name", () => {
  it("is not made up when nothing names it", () => {
    expect(matchProfile(pumps).model).toEqual([]);
    expect(matchLevel(HORTON, matchProfile(pumps))).not.toBe("same");
  });
  it("is the word she types into the title", () => {
    const p = matchProfile(named);
    expect(p.model).toEqual(["Horton"]);
    expect(matchLevel(HORTON, p)).toBe("same");
    expect(matchLevel("Michael Kors Shirley Black Suede D'Orsay Pumps Crystal Buckle", p)).toBe(null);
    expect(matchQueries(named, p)[0]).toMatch(/kors horton$/i);
  });
  it("shows the name and the number when both are known", () => {
    const ring = { title: "Pandora Clear CZ Radiant Elegance Ring", description: "", brand: "Pandora", item_type: "Ring", search_terms: ["Pandora Radiant Elegance ring"], item_specifics: { Model: "190986CZ" } } as unknown as ListingResult;
    expect(matchProfile(ring).model).toEqual(["Radiant Elegance", "190986CZ"]);
  });
  it("is never the RN number of a care label", () => {
    const top = { title: "Sledge Black Crown Top", description: "", brand: "Sledge", item_type: "T-Shirt", search_terms: ["Sledge crown top"], item_specifics: { MPN: "RN 45136" } } as unknown as ListingResult;
    expect(matchProfile(top).model).toEqual([]);
  });
  it("is never an aesthetic at the end of a title", () => {
    expect(matchProfile({ ...pumps, title: `${pumps.title.replace(" Western", "")} Coquette` } as ListingResult).model).toEqual([]);
  });
});

describe("eBay's search by photo", () => {
  it("brings the shoe with her studs and buckle up from the 36th place", () => {
    // eBay's order for her photo, 26 Dec 2026; the gaps are other plain pumps.
    const named: Record<number, string> = {
      0: "Michael Kors Shirley Suede D'Orsay Crystal Buckle Pumps Black Old Money 8",
      1: "Michael Kors Women's Size 6M Black Suede Beaded Slip on Pump Heels Shoes",
      2: "Michael Michael Kors Women’s Black Shirley Suede Mid Heel Pumps - Size 8",
      3: 'Michael Michael Kors "Viola"Black Suede w/Crystal Brooch Accent Pumps Sz.10 $160',
      4: "Michael Kors Shirley Black Suede D'Orsay Pumps Crystal Buckle Holiday EUC 8",
      9: "Michael Kors Dorothy Flex D'orsay Glitter Chain Mesh",
      10: "GUC Michael Kors Black Suede Ava Pumps With Gold Studded Detail 9.5.  Sharp!",
      35: HORTON,
    };
    const hits = Array.from({ length: 60 }, (_, rank) => {
      const title = named[rank] ?? `Michael Kors Flex Black Suede Pointed Toe Pumps ${rank}`;
      return { item: title, title, rank };
    });
    expect(rankByLook(hits, matchProfile(pumps)).slice(0, 4).map((h) => h.title)).toContain(HORTON);
  });
  it("uses eBay's own spelling of the brand", () => {
    const list = ["Chloé", "See by Chloé", "Michael Kors", "MICHAEL Michael Kors", "Michael Stars", "Emilio Pucci", "Coach", "Coach New York"];
    expect(brandSpellings(list, "Chloe")).toEqual(["Chloé"]);
    expect(brandSpellings(list, "MICHAEL Michael Kors")).toEqual(["Michael Kors", "MICHAEL Michael Kors"]);
    expect(brandSpellings(list, "Pucci")).toEqual(["Emilio Pucci"]);
    expect(brandSpellings(list, "Coach")).toEqual(["Coach"]);
    expect(brandSpellings(list, "Unknown Label")).toEqual([]);
    expect(brandSpellings(["Chase + Chloe", "Chase and Chloe"], "Chloe")).toEqual([]);
    const chloe = matchProfile({ title: "Chloe Yellow Leather Sandals", description: "", brand: "Chloe", item_type: "Sandals" } as unknown as ListingResult);
    expect(otherLabel("Chase + Chloe Yellow Block Heel Sandals 6.5", chloe)).toBe(true);
    expect(otherLabel("Chase and Chloe Women's T-Strap Cutout Shoes", chloe)).toBe(true);
    expect(otherLabel("New Chloé Brown Leather Sandals", chloe)).toBe(false);
  });
});

describe("the answer for the draft", () => {
  afterEach(() => vi.unstubAllGlobals());
  const item = (id: string, title: string, price: string, conditionId = "3000") => ({
    itemId: id,
    title,
    itemWebUrl: `https://www.ebay.com/itm/${id}`,
    conditionId,
    price: { value: price, currency: "USD" },
    image: { imageUrl: `https://i.ebayimg.com/images/g/${id}/s-l225.jpg` },
  });
  const stub = (photoAnswer: () => Response) => {
    const asked: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        const u = String(url);
        asked.push(u);
        if (u.includes("search_by_image")) {
          expect(JSON.parse(String(init?.body)).image).toBe("A".repeat(200));
          return photoAnswer();
        }
        if (u.includes("item_summary/search?")) return Response.json({ itemSummaries: [item("11", "Michael Kors Black Suede Pointed Pumps Heels", "30")] });
        return Response.json({});
      }),
    );
    return asked;
  };
  const byPhoto = () =>
    Response.json({
      itemSummaries: [
        item("21", "Michael Kors Shirley Suede D'Orsay Crystal Buckle Pumps Black", "65"),
        item("22", HORTON, "35", "1000"),
        item("23", "Vince Camuto Black Suede Studded Pumps", "25"),
        item("24", pumps.title, "80"),
      ],
    });
  it("shows what looks like hers with pictures, and calls none the same model", async () => {
    stub(byPhoto);
    const r = await searchComps("token", { ...pumps, title: `${pumps.title} A` }, ["A".repeat(200)]);
    expect(r.model).toEqual([]);
    expect(r.same).toEqual([]);
    // Another brand and her own live listing stay out.
    expect(r.looks?.map((x) => x.id).sort()).toEqual(["21", "22"]);
    expect(r.looks?.[0].image).toMatch(/^https:\/\/i\.ebayimg\.com\/images\/g\/2[12]\/s-l225\.jpg$/);
    // The photo finds never move the price figures.
    expect(r.sources?.some((x) => ["21", "22"].includes(x.id))).toBe(false);
  });
  it("puts her model first once its name is in the title, new or pre-owned", async () => {
    stub(byPhoto);
    const r = await searchComps("token", named, ["A".repeat(200)]);
    expect(r.model).toEqual(["Horton"]);
    expect(r.same?.map((x) => x.id)).toEqual(["22"]);
    expect(r.looks?.map((x) => x.id)).toContain("21");
    expect(r.looks?.map((x) => x.id)).not.toContain("22");
  });
  it("keeps the search by words when the search by photo does not answer", async () => {
    stub(() => new Response("no", { status: 500 }));
    const r = await searchComps("token", { ...pumps, title: `${pumps.title} B` }, ["A".repeat(200)]);
    expect(r.looks).toEqual([]);
    expect([...(r.sources ?? []), ...(r.more ?? [])].map((x) => x.id)).toContain("11");
  });
});

describe("the photos asked by", () => {
  const photo = (id: string, data: string, previewUrl = "") => ({ id, data, previewUrl });
  const photos: Record<string, ReturnType<typeof photo>> = { a: photo("a", "BIG"), b: photo("b", "", "data:image/jpeg;base64,SMALL"), c: photo("c", "THIRD") };
  const g = { photoIds: ["a", "b", "c"], listing: pumps, status: "done" } as unknown as ItemGroup;
  it("are her first two, small copies included", () => {
    expect(similarPhotos(g, (id) => photos[id])).toEqual([
      { id: "a", image: "BIG" },
      { id: "b", image: "SMALL" },
    ]);
  });
  it("another first photo asks again, another price does not", () => {
    const now = similarPhotos(g, (id) => photos[id]);
    const done = { ...g, comps: { ok: false, query: "", count: 0, confidence: 0, basis: "" }, compsFor: similarKey(pumps, now) } as ItemGroup;
    expect(similarToSearch(done, now)).toBe(null);
    expect(similarToSearch({ ...done, listing: { ...pumps, suggested_price: 99 } } as ItemGroup, now)).toBe(null);
    expect(similarToSearch(done, [{ id: "c" }])).not.toBe(null);
  });
});
