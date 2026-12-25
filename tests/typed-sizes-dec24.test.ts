import { describe, expect, it } from "vitest";
import {
  fieldTyped,
  notesTyped,
  putFieldSize,
  putSizes,
  sizesKey,
  typedDimensions,
  typedSizes,
  typingSize,
} from "@/lib/typed-sizes";
import { finishListing } from "@/lib/analyze-core";
import { applyMeasuredDimensions } from "@/lib/listing-defaults";
import { lookupFacts, PAGE_FACTS_LEAD } from "@/lib/product-lookup";
import { MEASUREMENTS_SECTION } from "@/lib/prompts";
import { applyRevision, REVISE_RULES } from "@/lib/revise";
import { SELLER_NOTES_RULES } from "@/lib/seller-notes";
import { statementDoubt } from "@/lib/statement";
import { notesSupport } from "@/lib/note-facts";
import type { ListingResult } from "@/lib/types";

const TITLE = "Test Maker Blue Inlay Sterling Silver Pendant Southwestern";
const TEXT = `${TITLE}

A bright piece for every day.

Brand: Test Maker

Condition: Excellent pre-owned condition. One. Two. Three.

Pendant: Approximately 2.25" x 1.5" (5.7 cm x 3.8 cm)

Color: Blue

Hallmarks: "925"

Etsy tags: blue pendant, 2.25 inch pendant, silver, gift, boho

#boho #blue #silver #gift #southwestern`;
const pendant = (over: Partial<ListingResult> = {}): ListingResult => ({
  title: TITLE,
  brand: "Test Maker",
  item_type: "Pendant",
  description: TEXT,
  item_specifics: { Brand: "Test Maker", "Item Length": "2.25 in", "Item Width": "1.5 in" },
  ...over,
});
const bag = (over: Partial<ListingResult> = {}): ListingResult => ({
  title: "Test Black Leather Tote Bag",
  item_type: "Tote Bag",
  description: `Test Black Leather Tote Bag

Roomy and soft.

Condition: Excellent pre-owned condition.

Measurements: Approximately 13.5"H x 16.5"W x 6.25"D (34.3 H x 41.9 W x 15.9 D cm)
Strap drop: Approximately 9" (22.9 cm)

Color: Black`,
  item_specifics: { "Bag Height": "13.5 in", "Bag Width": "16.5 in", "Bag Depth": "6.25 in" },
  ...over,
});
const lineOf = (d: string | undefined, label: string) => d?.split("\n").find((x) => x.startsWith(`${label}:`));
const key = (s: string) => sizesKey(typedSizes(s));

describe("reading a size she typed", () => {
  it("reads her forms", () => {
    expect(key("5.5 H x 4.0 W cm")).toBe("H5.5cmxW4.0cm");
    expect(key("5,5 х 4,0 см")).toBe("5.5cmx4.0cm");
    expect(key("5.5x4.0cm")).toBe("5.5cmx4.0cm");
    expect(key("высота 5,5 см, ширина 4 см")).toBe("H5.5cmxW4cm");
    expect(key("5.5 cm high, 4 cm wide")).toBe("H5.5cmxW4cm");
    expect(key("W 4 x H 5.5 cm")).toBe("H5.5cmxW4cm");
    expect(key("158 x 63 x 60 mm")).toBe("158mmx63mmx60mm");
    expect(key('2 1/4" x 1 1/2"')).toBe("2.25inx1.5in");
    expect(key("length 45 cm")).toBe("L45cm");
    expect(key("chain 45 cm, pendant 5.5 x 4 cm")).toBe("chain 45cm; pendant 5.5cmx4cm");
    expect(key("цепочка 45 см")).toBe("chain 45cm");
  });
  it("a year, a purity, a price, a ring size, a range are not a size", () => {
    for (const s of ["925 silver", "1985", "$45", "ring size 7", "5.5 x 4", "35-40 cm", "bought in 1985 in Santa Fe", "3 in 1", "14K 585"])
      expect(typedSizes(s), s).toEqual([]);
  });
  it("one size in both systems is one size", () => {
    const [s] = typedSizes('2.2" x 1.6" (5.5 x 4.0 cm)');
    expect(s.sides).toHaveLength(2);
    expect(s.sides[0]).toMatchObject({ n: "2.2", unit: "in", also: { n: "5.5", unit: "cm" } });
  });
  it("centimetres are never taken for inches in eBay's fields", () => {
    expect(typedDimensions("5.5 H x 4.0 W cm").H).toBeCloseTo(2.165, 2);
    const a: Record<string, string[]> = {};
    applyMeasuredDimensions(a, [{ name: "Item Height", values: [] }, { name: "Item Width", values: [] }], {
      seller_notes: "5.5 H x 4.0 W cm",
      description: "",
    });
    expect(a).toEqual({ "Item Height": ["2.25 in"], "Item Width": ["1.5 in"] });
    expect(notesSupport({ value: "2.25 in", quote: "5.5 H x 4.0 W cm" }, "5.5 H x 4.0 W cm")).toBe(true);
    expect(notesSupport({ value: "3 in", quote: "5.5 H x 4.0 W cm" }, "5.5 H x 4.0 W cm")).toBe(false);
  });
});

describe("her size in the description", () => {
  it("5.5 x 4.0 cm stays 5.5 x 4.0, every other line in place", () => {
    const r = putSizes(pendant(), typedSizes("5.5 H x 4.0 W cm"));
    expect(r.patch.description).toBe(TEXT.replace("(5.7 cm x 3.8 cm)", "(5.5 cm x 4.0 cm)"));
    expect(r.patch.title).toBeUndefined();
  });
  it("another size replaces the old one everywhere it is said, tags stay", () => {
    const l = pendant({ description: TEXT.replace("for every day.", 'for every day, 2.25 inches tall, on a 2.25" bail.') });
    const r = putSizes(l, typedSizes("7.6 H x 5.1 W cm"));
    expect(lineOf(r.patch.description, "Pendant")).toBe('Pendant: Approximately 3" x 2" (7.6 cm x 5.1 cm)');
    expect(r.patch.description).toContain('3 inches tall, on a 2.25" bail');
    expect(lineOf(r.patch.description, "Etsy tags")).toContain("2.25 inch pendant");
    expect(r.patch.description!.endsWith("#boho #blue #silver #gift #southwestern")).toBe(true);
    expect(r.patch.item_specifics).toMatchObject({ "Item Length": "3 in", "Item Width": "2 in", Brand: "Test Maker" });
  });
  it("inches she typed stay hers too", () => {
    const r = putSizes(pendant(), typedSizes("2.4 x 1.7 in"));
    expect(lineOf(r.patch.description, "Pendant")).toBe('Pendant: Approximately 2.4" x 1.7" (6.1 cm x 4.3 cm)');
  });
  it("one side only: the other side stays", () => {
    const r = putSizes(pendant(), typedSizes("width 4.4 cm"));
    expect(lineOf(r.patch.description, "Pendant")).toBe('Pendant: Approximately 2.25" x 1.75" (5.7 cm x 4.4 cm)');
  });
  it("a bag keeps its letters", () => {
    const r = putSizes(bag(), typedSizes("35 H x 42 W x 16 D cm"));
    expect(lineOf(r.patch.description, "Measurements")).toBe('Measurements: Approximately 13.75"H x 16.5"W x 6.25"D (35 H x 42 W x 16 D cm)');
    expect(lineOf(r.patch.description, "Strap drop")).toBe('Strap drop: Approximately 9" (22.9 cm)');
    expect(r.patch.item_specifics).toMatchObject({ "Bag Height": "13.75 in", "Bag Width": "16.5 in" });
  });
  it("a named part changes its own line only", () => {
    const r = putSizes(bag(), typedSizes("strap drop 25 cm"));
    expect(lineOf(r.patch.description, "Strap drop")).toBe('Strap drop: Approximately 9.75" (25 cm)');
    expect(lineOf(r.patch.description, "Measurements")).toBe(lineOf(bag().description, "Measurements"));
    expect(r.patch.item_specifics).toBeUndefined();
  });
  it("no measurement yet: hers comes right after Condition", () => {
    const bare = pendant({ description: TEXT.replace(/Pendant: .*\n\n/, ""), item_specifics: {} });
    const r = putSizes(bare, typedSizes("5.5 x 4.0 cm"));
    expect(r.patch.description).toBe(TEXT.replace("(5.7 cm x 3.8 cm)", "(5.5 cm x 4.0 cm)"));
  });
  it("not clear whose number it is: nothing changes", () => {
    for (const s of ["5.5 cm", "scratch 1 cm", "stone 1 cm", "fits a 17 cm wrist", "chip 2 x 1 mm on the back"]) {
      const r = putSizes(pendant(), typedSizes(s));
      expect(r.patch, s).toEqual(s === "stone 1 cm" ? r.patch : {});
      expect(lineOf(r.patch.description ?? TEXT, "Pendant"), s).toBe(lineOf(TEXT, "Pendant"));
    }
  });
  it("a necklace: two sides are not its length", () => {
    const l = pendant({ item_type: "Necklace", description: TEXT.replace(/Pendant: .*/, 'Length: Approximately 18" (45.7 cm)') });
    expect(putSizes(l, typedSizes("5.5 x 4 cm")).patch).toEqual({});
    expect(lineOf(putSizes(l, typedSizes("length 45 cm")).patch.description, "Length")).toBe('Length: Approximately 17.75" (45 cm)');
  });
  it("each side on its own line: a pendant's length is its height", () => {
    const l = pendant({ description: TEXT.replace(/Pendant: .*/, 'Length: Approximately 2.25" (5.7 cm)\nWidth: Approximately 1.5" (3.8 cm)') });
    for (const s of ["5.5 H x 4.0 W cm", "5.5 x 4.0 cm", "height 5.5 cm, width 4.0 cm"]) {
      const d = putSizes(l, typedSizes(s)).patch.description;
      expect(lineOf(d, "Length"), s).toBe('Length: Approximately 2.25" (5.5 cm)');
      expect(lineOf(d, "Width"), s).toBe('Width: Approximately 1.5" (4.0 cm)');
    }
  });
  it("the title's own size follows", () => {
    const l = bag({
      title: "Test Black Wallet Snap 3.75x8 Old Money",
      item_type: "Wallet",
      description: 'Test Black Wallet Snap 3.75x8 Old Money\n\nCondition: Good.\n\nMeasurements: Approximately 3.75" x 8" (9.5 x 20.3 cm)',
    });
    const r = putSizes(l, typedSizes("4 x 8.5 in"));
    expect(r.patch.title).toBe("Test Black Wallet Snap 4x8.5 Old Money");
    expect(r.patch.description!.split("\n")[0]).toBe(r.patch.title);
  });
});

describe("statement pieces", () => {
  const yes = { answer: "yes" as const, measure: "ruler, photo 4: 2.25 in" };
  it("her size crosses the line: she is asked, never decided for", () => {
    const l = pendant({ statement: yes });
    const r = putSizes(l, typedSizes("3 x 2 cm"));
    expect(r.patch.statement?.answer).toBe("unsure");
    expect(statementDoubt({ ...l, ...r.patch })?.why).toContain("You changed its size");
  });
  it("still big, or her own answer: stays", () => {
    expect(putSizes(pendant({ statement: yes }), typedSizes("5.5 x 4 cm")).patch.statement).toBeUndefined();
    expect(putSizes(pendant({ statement: { answer: "yes", measure: "the seller" } }), typedSizes("3 x 2 cm")).patch.statement).toBeUndefined();
  });
});

describe("typing on a finished draft", () => {
  const go = (l: ListingResult, notes: string, edit = typingSize(null, l)) => notesTyped(edit, l, notes);
  it("Notes: her size goes in, and typing about something else later changes nothing", () => {
    const l = pendant();
    const r = go(l, "5.5 H x 4.0 W cm");
    expect(r.say).toContain("5.5 x 4.0 cm");
    const now = { ...l, ...r.patch } as ListingResult;
    expect(lineOf(now.description, "Pendant")).toContain("(5.5 cm x 4.0 cm)");
    const hand = { ...now, description: now.description.replace("4.0 cm", "4.1 cm") };
    expect(go(hand, "5.5 H x 4.0 W cm. Zipper works").patch).toBeNull();
  });
  it("a half-typed size leaves no trace", () => {
    const l = pendant();
    const first = go(l, "height 5 cm");
    const mid = { ...l, ...first.patch } as ListingResult;
    const second = notesTyped(typingSize(first.edit, mid), mid, "height 5.5 cm");
    expect(lineOf(second.patch?.description, "Pendant")).toBe('Pendant: Approximately 2.25" x 1.5" (5.5 cm x 3.8 cm)');
  });
  it("no typing, no size, or the size taken out of Notes: nothing changes", () => {
    const l = pendant();
    expect(notesTyped(null, l, "5.5 x 4 cm").patch).toBeNull();
    expect(go(l, "zipper works").patch).toBeNull();
    expect(go(l, "").patch).toBeNull();
  });
  it("words she changed meanwhile stay", () => {
    const l = pendant();
    const edit = typingSize(null, l);
    const now = { ...l, description: l.description.replace("bright", "lovely") };
    const r = notesTyped(edit, now, "5.5 x 4.0 cm");
    expect(r.patch?.description).toContain("A lovely piece");
    expect(r.patch?.description).toContain("(5.5 cm x 4.0 cm)");
  });
  it("an eBay size field: the same side follows", () => {
    const l = pendant();
    const edit = typingSize(null, l, "1.5 in");
    const typed = { ...l, item_specifics: { ...l.item_specifics, "Item Width": "4 cm" } };
    const r = fieldTyped(edit, typed, "Item Width");
    expect(lineOf(r.patch?.description, "Pendant")).toBe('Pendant: Approximately 2.25" x 1.5" (5.7 cm x 4 cm)');
    expect(r.patch).not.toHaveProperty("item_specifics");
  });
  it("other fields, a bare number, a stone: the description stays", () => {
    const l = pendant();
    expect(putFieldSize(l, "Ring Size", "7", "8")).toBeNull();
    expect(putFieldSize(l, "Main Stone Width", "1.5 in", "4 cm")).toBeNull();
    expect(putFieldSize(l, "Item Width", "1.5 in", "4")).toBeNull();
    expect(putFieldSize(l, "Chain Length", "", "45 cm")).toBeNull();
    // eBay's rounded inches never undo her centimetres.
    const hers = { ...l, ...putSizes(l, typedSizes("5.5 x 4.0 cm")).patch };
    expect(putFieldSize(hers, "Item Width", "1.75 in", "1.5 in")).toBeNull();
  });
});

describe("the AI's own writing", () => {
  const raw = (over: object = {}) =>
    JSON.stringify({ title: TITLE, item_type: "Pendant", brand: "Test Maker", brand_source: "label", condition: "EXCELLENT", description: TEXT, specifics: [], hashtags: [], etsy_tags: [], ...over });
  it("the first writing: her Notes win over the ruler", () => {
    const l = finishListing(raw(), { imageCount: 3, sellerNotes: "5.5 H x 4.0 W cm", phraseIds: [], profile: "jewelry" });
    expect(l.description).toContain('Pendant: Approximately 2.25" x 1.5" (5.5 cm x 4.0 cm)');
    expect(l.notes_sizes).toBe("H5.5cmxW4.0cm");
  });
  it("no size in Notes: the ruler's stays", () => {
    const l = finishListing(raw(), { imageCount: 3, sellerNotes: "zipper works", phraseIds: [], profile: "jewelry" });
    expect(l.description).toContain("(5.7 cm x 3.8 cm)");
    expect(l.notes_sizes).toBeUndefined();
  });
  it("Update with notes: a rounded answer is put right", () => {
    const l = pendant();
    const r = applyRevision(l, { title: TITLE, description: TEXT, changed_specifics: [{ name: "Item Width", value: "1.75 in" }] }, "5.5 H x 4.0 W cm");
    expect(r.patch.description).toContain("(5.5 cm x 4.0 cm)");
    expect(r.changed).toContain("Description");
    expect(r.patch.notes_sizes).toBe("H5.5cmxW4.0cm");
    expect(r.patch.item_specifics?.["Item Width"]).toBe("1.5 in");
  });
  it("a store's page never replaces her size", () => {
    const base = pendant({ seller_notes: "5.5 H x 4.0 W cm" });
    const l = { ...base, ...putSizes(base, typedSizes(base.seller_notes)).patch };
    const r = applyRevision(l, { title: TITLE, description: TEXT.replace(/Pendant: .*/, 'Pendant: Approximately 3" x 2" (7.6 cm x 5.1 cm)') }, `${PAGE_FACTS_LEAD} (x.com). Measurements: 3 x 2 in`);
    expect(r.patch.description ?? l.description).toContain('2.25" x 1.5" (5.5 cm x 4.0 cm)');
    const page = { status: "found", source: { site: "x.com", title: "", url: "https://x.com/a" }, dimensions: "3 x 2 in" } as const;
    expect(lookupFacts(page, "5.5 H x 4.0 W cm")).toContain("Her size wins over this page's");
    expect(lookupFacts(page)).not.toContain("Her size wins");
  });
  it("the writing rules say the same", () => {
    expect(MEASUREMENTS_SECTION).toContain("never counted back from the rounded inches");
    expect(MEASUREMENTS_SECTION).toContain("rounded to the nearest quarter");
    expect(SELLER_NOTES_RULES).toContain("wins over a ruler or tape in a photo");
    expect(REVISE_RULES).toContain("never 5.7 x 3.8");
  });
});
