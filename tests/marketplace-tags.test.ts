import { describe, expect, it } from "vitest";
import { cleanEtsyTags, cleanHashtags, etsyTagLine, hashtagLine, tagEvidence } from "@/lib/marketplace-tags";
import { aestheticOfHashtag, isAestheticHashtag, reasonedAesthetics, setWordsOf } from "@/lib/aesthetics";

const NONE = { karat: false, sterling: false };
const KARAT = { karat: true, sterling: false };
const STERLING = { karat: false, sterling: true };

describe("Etsy tags: her rules of 12 Dec 2026", () => {
  it("keeps 13 of at most 20 characters, letters, digits and spaces only", () => {
    const tags = cleanEtsyTags(
      [
        "Cord Necklace",
        "vintage pendant necklace", // 24 characters — Etsy refuses it
        "Tiffany & Co",
        "boho/hippie necklace",
        "Châtelaine chain",
        "mom’s pendant",
        "#boho necklace",
        "a, b",
        "-silver tone cuff",
        "snake_chain",
        ...Array.from({ length: 10 }, (_, i) => `tag ${i}`),
      ],
      NONE,
    );
    expect(tags.slice(0, 9)).toEqual([
      "cord necklace",
      "tiffany and co",
      "boho hippie necklace",
      "chatelaine chain",
      "mom's pendant",
      // "boho necklace" is out: boho is already in "boho hippie necklace" —
      // each aesthetic in one tag only (12 Dec 2026 evening).
      "a b",
      "silver tone cuff",
      "snake chain",
      "tag 0",
    ]);
    expect(tags).toHaveLength(13);
    for (const t of tags) {
      expect(t.length).toBeLessThanOrEqual(20);
      expect(t).toMatch(/^[a-z0-9]+(?:['-][a-z0-9]+)*(?: [a-z0-9]+(?:['-][a-z0-9]+)*)*$/);
    }
    expect(etsyTagLine(tags.slice(0, 2))).toBe("cord necklace, tiffany and co");
  });

  it("no two the same, even in another order or form", () => {
    expect(cleanEtsyTags(["pink barbiecore case", "barbiecore pink case", "eyeglass case", "eyeglass cases"])).toEqual([
      "pink barbiecore case",
      "eyeglass case",
    ]);
    // "glasses" is not a plural to fold.
    expect(cleanEtsyTags(["reading glasses case", "reading glass case"])).toEqual([
      "reading glasses case",
      "reading glass case",
    ]);
  });

  it("an aesthetic never alone as one tag", () => {
    expect(cleanEtsyTags(["barbiecore", "y2k", "old money", "barbiecore case", "old money purse"])).toEqual([
      "barbiecore case",
      "old money purse",
    ]);
  });

  it('"gift" only on a new item', () => {
    expect(cleanEtsyTags(["gift for her", "pink case"])).toEqual(["pink case"]);
    expect(cleanEtsyTags(["gift for her", "pink case"], NONE, { isNew: true })).toEqual(["gift for her", "pink case"]);
  });

  it("says gold tone and silver tone unless a karat or sterling mark is seen", () => {
    expect(cleanEtsyTags(["gold pendant", "silver ring", "gold tone chain", "gold-plated cuff"])).toEqual([
      "gold tone pendant",
      "silver tone ring",
      "gold tone chain",
      "gold-plated cuff",
    ]);
    expect(cleanEtsyTags(["14k gold pendant"], KARAT)).toEqual(["14k gold pendant"]);
    expect(cleanEtsyTags(["sterling silver ring"], STERLING)).toEqual(["sterling silver ring"]);
    expect(cleanEtsyTags(["sterling silver ring"])).toEqual(["silver tone ring"]);
  });

  it("copes with nothing", () => {
    expect(cleanEtsyTags(undefined)).toEqual([]);
    expect(cleanHashtags("not a list")).toEqual([]);
  });
});

describe("hashtags: her rules of 12 Dec 2026", () => {
  const tous = ["Barbiecore", "Coquette", "Y2K Style", "Preppy"];

  it("clothing: aesthetic, aesthetic, season, aesthetic, aesthetic — no details", () => {
    const tags = cleanHashtags(["#y2k", "#winter", "#barbiecore", "#hotpink", "#preppy", "#coquette", "#wool"], {
      aesthetics: tous,
      kind: "clothing",
    });
    expect(tags).toEqual(["#y2k", "#barbiecore", "#winter", "#preppy", "#coquette"]);
    // Mercari and Poshmark take the first three.
    expect(hashtagLine(tags.slice(0, 3))).toBe("#y2k #barbiecore #winter");
    // A piece worn all year: an aesthetic in the 3rd place.
    expect(cleanHashtags(["#preppy", "#oldmoney", "#coquette"], { aesthetics: ["Preppy", "Old Money", "Coquette"], kind: "clothing" })).toEqual([
      "#preppy",
      "#oldmoney",
      "#coquette",
      "#preppystyle",
      "#ivyleague",
    ]);
  });

  it("clothing: when aesthetics run out, a word from an aesthetic's Vendoo set", () => {
    expect(cleanHashtags(["#barbiecore", "#dollcore", "#hotpink", "#summer"], { aesthetics: ["Barbiecore"], kind: "clothing" })).toEqual([
      "#barbiecore",
      "#dollcore",
      "#summer",
      "#livingdoll",
      "#bubblegum",
    ]);
  });

  it("everything else: the detail 3rd — pattern, then valuable material, then colour", () => {
    expect(
      cleanHashtags(["#barbiecore", "#coquette", "#y2k", "#preppy", "#hotpink", "#winter"], { aesthetics: tous, kind: "other" }),
    ).toEqual(["#barbiecore", "#coquette", "#hotpink", "#y2k", "#preppy"]);
    expect(
      cleanHashtags(["#hotpink", "#wool", "#preppy", "#plaid", "#oldmoney"], { aesthetics: ["Preppy", "Old Money"], kind: "other" }),
    ).toEqual(["#preppy", "#oldmoney", "#plaid", "#wool", "#hotpink"]);
  });

  it("jewellery: the detail 3rd — stone, then motif, then form; never cz, metal or size", () => {
    expect(
      cleanHashtags(["#coquette", "#heart", "#cz", "#sterlingsilver", "#925", "#gold", "#pearl", "#oldmoney", "#size7", "#pavering", "#retroglam"], {
        aesthetics: ["Coquette", "Old Money", "Retro Glam"],
        kind: "jewelry",
        evidence: { karat: true, sterling: true },
      }),
    ).toEqual(["#coquette", "#oldmoney", "#pearl", "#retroglam", "#heart"]);
    // No detail: the 3rd is an aesthetic, then a set word.
    expect(cleanHashtags(["#coquette", "#dollette", "#preppy"], { aesthetics: ["Coquette", "Preppy"], kind: "jewelry" })).toEqual([
      "#coquette",
      "#preppy",
      "#dollette",
      "#angelcore",
      "#dollcore",
    ]);
  });

  it("only an aesthetic the photos show, in the list's own form", () => {
    expect(
      cleanHashtags(["#cottagecore", "#mobwife", "#bohocore", "#boho", "#barbie", "#barbiedoll", "#gypsy", "#mobwifeaesthetic"], {
        aesthetics: ["Bohemian", "Cottagecore"],
      }),
    ).toEqual(["#cottagecore", "#boho", "#bohemianstyle", "#hippie", "#bohofashion"]);
  });

  it("never a brand, what the item is, a size, or a material that is not valuable", () => {
    expect(
      cleanHashtags(["#tous", "#toushandbag", "#eyeglasscase", "#18in", "#leatherette", "#polyester", "#leather", "#velvet"], {
        aesthetics: [],
        brand: "Tous",
      }),
    ).toEqual(["#velvet"]);
  });

  it("leather only when genuine; gold and silver only with a mark", () => {
    const real = tagEvidence("Label: Genuine Leather");
    expect(real.genuineLeather).toBe(true);
    expect(tagEvidence("Faux leather, PU").genuineLeather).toBe(false);
    expect(cleanHashtags(["#leather"], { evidence: real })).toEqual(["#leather"]);
    expect(cleanHashtags(["#leather"], {})).toEqual([]);
    expect(cleanHashtags(["#gold", "#sterlingsilver"], {})).toEqual(["#goldtone", "#silvertone"]);
    expect(cleanHashtags(["#gold", "#sterlingsilver"], { evidence: { karat: true, sterling: true } })).toEqual([
      "#gold",
      "#sterlingsilver",
    ]);
  });

  it("Vendoo set words: no brand, trademark or filler", () => {
    expect(setWordsOf("Barbiecore")).toEqual(expect.arrayContaining(["dollcore", "bubblegum", "livingdoll"]));
    expect(setWordsOf("Barbiecore")).not.toContain("barbiedoll");
    expect(setWordsOf("Preppy")).not.toContain("ralphlauren");
    expect(setWordsOf("Coquette")).toContain("dollette");
  });
});

describe("reading the listing", () => {
  it("finds karat and sterling stamps, not a colour word", () => {
    expect(tagEvidence("Hallmarks: stamped 14K on the clasp")).toMatchObject({ karat: true, sterling: false });
    expect(tagEvidence("Stamped 925 THAILAND")).toMatchObject({ karat: false, sterling: true });
    expect(tagEvidence("Gold tone pendant on a brown cord. Color: Gold")).toMatchObject({ karat: false, sterling: false });
  });

  it("knows the catalogue's aesthetics in their exact forms only", () => {
    for (const t of ["#mobwife", "#lightacademia", "#bohochic", "#y2k", "#boho", "#barbiecore", "#midcenturymodern"])
      expect(isAestheticHashtag(t), t).toBe(true);
    for (const t of ["#pendantnecklace", "#mobwifeaesthetic", "#bohocore", "#barbie", "#westernboots"])
      expect(isAestheticHashtag(t), t).toBe(false);
    expect(aestheticOfHashtag("Boho")).toBe("Bohemian");
  });

  it("keeps an aesthetic only with a visible reason, and drops the reason", () => {
    expect(
      reasonedAesthetics([
        "Barbiecore — hot pink leatherette",
        "Retro Glam: velvet-lined case",
        "Coquette",
        "Y2K Style - glossy pink",
        "Made Up — something",
        "Barbiecore — again",
      ]),
    ).toEqual(["Barbiecore", "Retro Glam", "Y2K Style"]);
  });
});

describe("12 Dec 2026 evening: five hashtags and clothing fabrics", () => {
  it("tops up to five from the Vendoo sets of the aesthetics used", () => {
    expect(
      cleanHashtags(["#athleisure", "#sportswear", "#activewear"], {
        aesthetics: ["Athleisure", "Sportswear"],
        brand: "Reebok",
        kind: "clothing",
      }),
    ).toEqual(["#athleisure", "#sportswear", "#activewear", "#loungewear", "#yoga"]);
  });
  it("clothing Etsy tags name only wool, cashmere or cotton", () => {
    expect(
      cleanEtsyTags(["polyester tank top", "wool blend coat", "cotton tee", "silk blouse", "red tank top"], undefined, {
        kind: "clothing",
      }),
    ).toEqual(["wool blend coat", "cotton tee", "red tank top"]);
  });
  it("other items keep their materials", () => {
    expect(cleanEtsyTags(["silk scarf print"], undefined, { kind: "other" })).toEqual(["silk scarf print"]);
  });
});
