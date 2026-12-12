import { describe, expect, it } from "vitest";
import { namesThing, notesIdentityFix, notesIsThing, notThings } from "@/lib/seller-notes";
import { AI_LISTING_SCHEMA } from "@/lib/ai-schema";
import { ANALYSIS_PROMPT } from "@/lib/prompts";

const notes = "TOUS eyeglass case, not a jewelry box";

describe("her Notes decide what the item is (TOUS, 12 Dec 2026)", () => {
  it("item_type is the first field the AI writes, and no field was added", () => {
    expect(Object.keys(AI_LISTING_SCHEMA.properties)[0]).toBe("item_type");
    expect(AI_LISTING_SCHEMA.required[0]).toBe("item_type");
    expect(Object.keys(AI_LISTING_SCHEMA.properties)).not.toContain("what_it_is");
    expect(ANALYSIS_PROMPT).toContain('"item_type" is the FIRST field');
  });

  it("reads what it is and what it is not", () => {
    expect(notThings(notes)).toEqual(["jewelry box"]);
    expect(notesIsThing(notes, "TOUS")).toBe("eyeglass case");
    expect(notThings("zipper works, not sure of the year")).toEqual([]);
    expect(notThings("copper flower")).toEqual([]);
  });

  it("matches the thing in tags and searches", () => {
    expect(namesThing("#jewelrygiftbox", "jewelry box")).toBe(true);
    expect(namesThing("TOUS jewellery gift box", "jewelry box")).toBe(true);
    expect(namesThing("pink eyeglass case", "jewelry box")).toBe(false);
  });

  it("fixes the TOUS card as it came back", () => {
    const l = {
      brand: "TOUS",
      category_hint: "TOUS jewelry gift box presentation box",
      item_type: "Jewelry Gift Box",
      item_specifics: { Brand: "TOUS", Type: "Jewelry Box" },
      search_terms: ["TOUS jewelry box", "pink TOUS gift box", "TOUS presentation box", "TOUS packaging"],
      seo_keywords: ["TOUS box", "pink jewelry box", "magnetic box"],
      hashtags: ["#tous", "#jewelrygiftbox", "#pinkbox", "#barbiecore", "#gift"],
      etsy_tags: ["pink jewelry box", "tous", "velvet lined"],
    };
    const changed = notesIdentityFix(l, notes, "eyeglass case");
    expect(changed).toEqual(expect.arrayContaining(["item_type", "category_hint", "Type", "search_terms", "seo_keywords", "hashtags", "etsy_tags"]));
    expect(l.item_type).toBe("Eyeglass Case");
    expect(l.category_hint).toBe("TOUS eyeglass case");
    expect(l.item_specifics.Type).toBe("Eyeglass Case");
    expect(l.search_terms[0]).toBe("TOUS eyeglass case");
    expect(l.search_terms).not.toContain("TOUS jewelry box");
    expect(l.hashtags).toContain("#eyeglasscase");
    expect(l.hashtags).not.toContain("#jewelrygiftbox");
    expect(l.hashtags.length).toBe(5);
    expect(l.etsy_tags).toContain("eyeglass case");
    expect(l.etsy_tags).not.toContain("pink jewelry box");
  });

  it("uses her own words when the AI's answer still names the wrong thing", () => {
    const l = { brand: "TOUS", item_type: "Jewelry Box" };
    notesIdentityFix(l, notes, "jewelry box");
    expect(l.item_type).toBe("Eyeglass Case");
  });

  it("changes nothing without a 'not' in her Notes", () => {
    const l = { item_type: "Jewelry Box", hashtags: ["#jewelrybox"] };
    expect(notesIdentityFix(l, "pink velvet inside", "jewelry box")).toEqual([]);
    expect(l.item_type).toBe("Jewelry Box");
  });
});
