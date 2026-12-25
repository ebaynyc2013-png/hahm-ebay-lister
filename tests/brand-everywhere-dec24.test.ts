// Olya, 24 Dec 2026: she typed "Carolyn Pollack" in Brand on a written draft
// and neither the title nor the description followed.
import { describe, expect, it } from "vitest";
import {
  brandEverywhere,
  brandForTitle,
  brandTyped,
  descriptionWithBrand,
  isBrandName,
  titleWithBrand,
  typingBrand,
  type BrandEdit,
} from "@/lib/brand-everywhere";
import { applyChosenBrand } from "@/lib/maker-marks";
import { buildProfiledAnalysisPrompt } from "@/lib/prompts";
import type { ListingResult } from "@/lib/types";

const TITLE = "Blue Lapis Turquoise Sterling Silver Inlay Heart Pendant";
const HASHTAGS = "#southwestern #boho #lapis #westerncore #cowgirl";
const pendant: ListingResult = {
  title: TITLE,
  description: [
    TITLE,
    "A bright mosaic of blue stones in a rope frame.",
    "Condition: Excellent pre-owned condition.",
    'Pendant: Approximately 2.25" x 1.5" (5.7 cm x 3.8 cm)',
    'Hallmarks: R in a crescent, "925", ©',
    HASHTAGS,
  ].join("\n\n"),
  brand: "",
  item_type: "Pendant",
  category_path: "Jewelry & Watches > Fashion Jewelry > Necklaces & Pendants",
  item_specifics: { Color: "Blue" },
};
const withBrand = (l: ListingResult, brand: string): ListingResult => ({
  ...l,
  brand,
  item_specifics: { ...l.item_specifics, Brand: brand },
});
/** She types letter by letter; the texts are looked at only when she stops. */
function type(l: ListingResult, edit: BrandEdit | null, words: string[]) {
  for (const w of words) {
    edit = typingBrand(edit, l);
    l = withBrand(l, w);
  }
  const r = brandTyped(edit, l);
  return { l: { ...l, ...(r.patch ?? {}) }, edit: r.edit, patch: r.patch };
}

describe("a brand she types on a draft with none", () => {
  const { l } = type(pendant, null, ["C", "Ca", "Carolyn", "Carolyn Pollack"]);
  it("opens the title and the description's first line", () => {
    expect(l.title).toBe(`Carolyn Pollack ${TITLE}`);
    expect(l.title.length).toBeLessThanOrEqual(80);
    expect(l.description.split("\n")[0]).toBe(l.title);
  });
  it("puts the Brand line before Condition and leaves every other line", () => {
    const was = pendant.description.split("\n\n");
    expect(l.description.split("\n\n")).toEqual([l.title, was[1], "Brand: Carolyn Pollack", ...was.slice(2)]);
  });
  it("stands after Vintage and the era", () => {
    expect(titleWithBrand({ ...pendant, title: "Vintage 90s Gold Pendant" }, "", "Monet")).toBe("Vintage 90s Monet Gold Pendant");
  });
});

describe("while she is typing", () => {
  it("changes nothing until she stops, and nothing when she only clicks in the field", () => {
    const edit = typingBrand(null, pendant);
    expect(edit.before.title).toBe(TITLE);
    expect(brandTyped(null, pendant).patch).toBeNull();
  });
  it("a half-typed name put in at a pause is gone when she finishes", () => {
    const half = type(pendant, null, ["Carol"]);
    expect(half.l.title).toBe(`Carol ${TITLE}`);
    const done = type(half.l, half.edit, ["Carolyn Pollack"]);
    expect(done.l.title).toBe(`Carolyn Pollack ${TITLE}`);
    expect(done.l.description).toContain("Brand: Carolyn Pollack");
    expect(done.l.description).not.toMatch(/Carol\b/);
  });
  it("words that made room for a longer name come back", () => {
    const full = { ...pendant, title: "Blue Lapis Turquoise Sterling Silver Inlay Heart Pendant Rope Mosaic Large Boho" };
    const a = type(full, null, ["Carolyn Pollack"]);
    expect(a.l.title.length).toBeLessThanOrEqual(80);
    const b = type(a.l, a.edit, [""]);
    expect(b.l.title).toBe(full.title);
    expect(b.l.description).not.toContain("Brand:");
  });
  it("what she wrote in the title in between stays", () => {
    const a = type(pendant, null, ["Carol"]);
    const hers = { ...a.l, title: "Carol Blue Mosaic Pendant" };
    const b = type(hers, a.edit, ["Carolyn Pollack"]);
    expect(b.l.title).toBe("Carolyn Pollack Blue Mosaic Pendant");
  });
  it("the same brand typed again fills a title that never had it", () => {
    const stuck = withBrand(pendant, "Carolyn Pollack");
    const { l } = type(stuck, null, ["Carolyn Pollac", "Carolyn Pollack"]);
    expect(l.title).toBe(`Carolyn Pollack ${TITLE}`);
    expect(l.description).toContain("\n\nBrand: Carolyn Pollack\n\n");
  });
});

describe("one brand for another", () => {
  const tiffany: ListingResult = {
    title: "Tiffany and Co Sterling Silver Heart Pendant",
    description:
      "Tiffany and Co Sterling Silver Heart Pendant\n\nA Tiffany & Co heart for every day.\n\nBrand: Tiffany & Co\n\nCondition: Good.\n\nHallmarks: \"Tiffany & Co\" on the bail\n\n#heart #classiccore",
    brand: "Tiffany & Co",
    item_type: "Pendant",
    item_specifics: { Brand: "Tiffany & Co" },
  };
  it("takes its place in the title, the Brand line and the sentences — not in what is stamped", () => {
    const r = brandEverywhere(tiffany, "Tiffany & Co", "Anne Klein");
    expect(r.title).toBe("Anne Klein Sterling Silver Heart Pendant");
    expect(r.description).toBe(
      "Anne Klein Sterling Silver Heart Pendant\n\nAn Anne Klein heart for every day.\n\nBrand: Anne Klein\n\nCondition: Good.\n\nHallmarks: \"Tiffany & Co\" on the bail\n\n#heart #classiccore",
    );
  });
  it("a longer or a shorter form of the same name is not written twice", () => {
    const l = { ...pendant, title: "Tiffany Silver Heart Pendant" };
    expect(titleWithBrand(l, "Tiffany", "Tiffany & Co")).toBe("Tiffany and Co Silver Heart Pendant");
    expect(titleWithBrand({ ...l, title: "Tiffany and Co Silver Pendant" }, "Tiffany", "Tiffany & Co")).toBe("Tiffany and Co Silver Pendant");
    expect(titleWithBrand({ ...l, title: "Pollack Relios Silver Pendant" }, "Pollack Relios", "Pollack")).toBe("Pollack Silver Pendant");
  });
  it("a brand already in the title is left where it is", () => {
    const l = { ...pendant, title: "Blue Lapis Carolyn Pollack Pendant" };
    expect(titleWithBrand(l, "", "Carolyn Pollack")).toBe(l.title);
  });
  it("is part of no other word", () => {
    expect(titleWithBrand({ ...pendant, title: "Blue Guessing Game" }, "Guess", "Gap")).toBe("Gap Blue Guessing Game");
  });
});

describe("no brand", () => {
  const branded = type(pendant, null, ["Carolyn Pollack"]).l;
  it("an emptied field takes the name and the line out", () => {
    const r = brandEverywhere(branded, "Carolyn Pollack", "");
    expect(r).toEqual({ title: pendant.title, description: pendant.description });
  });
  it("Unbranded is never in the title", () => {
    const r = brandEverywhere(branded, "Carolyn Pollack", "Unbranded");
    expect(r.title).toBe(TITLE);
    expect(r.description).toContain("Brand: Unbranded");
    expect(applyChosenBrand(pendant, "Unbranded").listing.title).toBe(TITLE);
  });
  it("Handmade goes in only when there is room", () => {
    expect(titleWithBrand(pendant, "", "Handmade")).toBe(`Handmade ${TITLE}`);
    const full = { ...pendant, title: `${TITLE} Rope Mosaic Large Boho` };
    expect(titleWithBrand(full, "", "Handmade")).toBe(full.title);
    expect(titleWithBrand({ ...pendant, title: "Handmade Silver Pendant" }, "Handmade", "Monet")).toBe("Monet Silver Pendant");
  });
  it("knows a name from a non-name", () => {
    for (const b of ["", " ", "Unbranded", "handmade", "Hand Made", "No Brand", "N/A"]) expect(isBrandName(b)).toBe(false);
    expect(isBrandName("Carolyn Pollack")).toBe(true);
  });
});

describe("a full title", () => {
  it("loses details and the aesthetic, never the item word, the size or the brand", () => {
    const l: ListingResult = {
      ...pendant,
      title: "Blue Lapis Turquoise Sterling Silver Inlay Ring Rope Mosaic Size 7 Boho",
      item_type: "Ring",
      aesthetics: ["Boho"],
      size: "7",
    };
    const t = titleWithBrand(l, "", "Carolyn Pollack");
    expect(t.length).toBeLessThanOrEqual(80);
    expect(t).toMatch(/^Carolyn Pollack Blue/);
    expect(t).toMatch(/\bRing\b.*\b7\b/);
  });
  it("gives up describing words before an item word that stands last", () => {
    const l = { ...pendant, title: "Blue Lapis Turquoise Sterling Silver Hinged Inlay Mosaic Twisted Rope Pendant" };
    const t = titleWithBrand(l, "", "Carolyn Pollack");
    expect(t.length).toBeLessThanOrEqual(80);
    expect(t).toMatch(/^Carolyn Pollack Blue Lapis .*Sterling Silver .*Pendant$/);
  });
  it("never leaves half of a pair: a long-sleeve tee is not a long tee", () => {
    const l: ListingResult = {
      ...pendant,
      title: "Sledge Black Gray Cotton Rhinestone Crown V Neck Long Sleeve T-Shirt Tee M Goth",
      brand: "Sledge",
      item_type: "T-Shirt",
      category_path: "Clothing, Shoes & Accessories > Women > Women's Clothing > Tops",
      aesthetics: ["Goth"],
      size: "M",
    };
    const t = titleWithBrand(l, "Sledge", "Carolyn Pollack");
    expect(t).toBe("Carolyn Pollack Black Gray Cotton Rhinestone Crown V Neck T-Shirt Tee M Goth");
  });
  it("one she left over 80 herself is not cut", () => {
    const hers = `${TITLE} Rope Mosaic Large Boho Southwestern`;
    expect(titleWithBrand({ ...pendant, title: hers }, "", "Monet")).toBe(`Monet ${hers}`);
  });
});

describe("the texts around it", () => {
  it("writes the brand in a title as her titles do", () => {
    expect(brandForTitle("DKNY")).toBe("Dkny");
    expect(brandForTitle("Tiffany & Co.")).toBe("Tiffany and Co.");
    expect(brandForTitle("Levi's")).toBe("Levis");
  });
  it("an empty description stays empty; one with no Condition gets the line under the title", () => {
    expect(descriptionWithBrand("", { old: "A", now: "B A" }, "", "B")).toBe("");
    expect(descriptionWithBrand("A Pin\n\nNice.", { old: "A Pin", now: "Monet A Pin" }, "", "Monet")).toBe("Monet A Pin\n\nBrand: Monet\n\nNice.");
  });
});

describe("the Relios mark", () => {
  it("is in the rules once, waits for her word, and is not every Relios piece", () => {
    const p = buildProfiledAnalysisPrompt("jewelry");
    expect(p.split("is Relios, the company behind Carolyn Pollack").length).toBe(2);
    expect(p).toContain('brand "Carolyn Pollack", brand_source "marks"');
    expect(p).toMatch(/"RMT" is Roderick and Marilyn Tenorio/);
  });
});
