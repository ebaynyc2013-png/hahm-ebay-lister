// The seller's fixes of 12 Dec 2026: Minimum offer 30% below the price (recalculated
// when the price changes), a condition in every category, Vintage/Antique only
// from her, no steel stamp as a brand, and many photos made to fit one request.
import { describe, it, expect } from "vitest";
import { autoMinOffer, effectiveMinOffer, offerChoice, typedMinOffer } from "@/lib/offers";
import { pickEbayCondition } from "@/lib/condition-sync";
import { ageWordsOut, finishWithoutAntique, titleWithoutStampLead } from "@/lib/age-words";
import { photoScaleFor } from "@/lib/resize";
import { notesLeadAge } from "@/lib/vintage";

describe("12 Dec 2026 fixes: offers, condition, age words, photo size", () => {
  it("offers", () => {
    expect(autoMinOffer(22.5)).toBe(16);
    expect(autoMinOffer(25)).toBe(18);
    expect(autoMinOffer(1)).toBe(null);
    expect(autoMinOffer(2)).toBe(1);
    expect(autoMinOffer("")).toBe(null);
    expect(effectiveMinOffer({}, 30)).toBe(21);
    const typed = typedMinOffer("15", 30);
    expect(effectiveMinOffer(typed, 30)).toBe(15);
    expect(effectiveMinOffer(typed, 40)).toBe(28);
    expect(effectiveMinOffer({ ...typedMinOffer("", 30) }, 30)).toBe("");
    expect(offerChoice({}, 30)).toEqual({ allow: true, minimum: 21 });
    expect(offerChoice({ allowOffers: false }, 30)).toEqual({ allow: false, minimum: null });
  });
  it("condition", () => {
    expect(pickEbayCondition("", "VERY_GOOD", ["NEW","NEW_OTHER","USED_EXCELLENT","FOR_PARTS_OR_NOT_WORKING"])).toBe("USED_EXCELLENT");
    expect(pickEbayCondition("", "EXCELLENT", ["NEW","USED_EXCELLENT"])).toBe("USED_EXCELLENT");
    expect(pickEbayCondition("", "GOOD", ["NEW","NEW_OTHER"])).toBe("");
    expect(pickEbayCondition("NEW", "GOOD", ["NEW","USED_EXCELLENT"])).toBe("NEW");
    expect(pickEbayCondition(undefined, undefined, ["PRE_OWNED_EXCELLENT","USED_EXCELLENT"])).toBe("PRE_OWNED_EXCELLENT");
  });
  it("age words", () => {
    expect(finishWithoutAntique("Antique Gold Cream Pink")).toBe("Gold Tone Cream Pink");
    expect(finishWithoutAntique("antique gold tone flower")).toBe("gold tone flower");
    const l: any = { title: "Antique Gold Cream Pink Stone Daisy Floral Oval Hand Mirror Vanity Cottagecore", condition_notes: "Excellent pre-owned condition: • Antique gold tone flower frame is clean", description: "Antique Gold Cream Pink Stone Daisy\n\nThis antique mirror is lovely.", hashtags: ["#handmirror", "#antiquemirror"], item_specifics: {} };
    ageWordsOut(l, "");
    expect(l.title).toBe("Gold Tone Cream Pink Stone Daisy Floral Oval Hand Mirror Vanity Cottagecore");
    expect(l.condition_notes).toBe("Excellent pre-owned condition: • Gold tone flower frame is clean");
    expect(l.description).toBe("Gold Tone Cream Pink Stone Daisy\n\nThis mirror is lovely.");
    expect(l.hashtags).toEqual(["#handmirror", "#mirror"]);
    const c: any = { title: "Mother of Pearl White Mosaic Gold Tone Round Powder Compact Vintage Retro Glam", condition_notes: "Good vintage condition: • Lid bright", description: "x\n\nVintage charm in a compact. A vintage treasure.", vintage: { source: "clues", era: "", reasons: "r", confirmed: false }, item_specifics: {} };
    ageWordsOut(c, "");
    expect(c.title).toBe("Mother of Pearl White Mosaic Gold Tone Round Powder Compact Retro Glam");
    expect(c.condition_notes).toBe("Good pre-owned condition: • Lid bright");
    expect(c.description).toBe("x\n\nCharm in a compact. A treasure.");
    const ok: any = { title: "Vintage 90s Dress", vintage: { source: "note", era: "90s" }, item_specifics: {} };
    ageWordsOut(ok, "");
    expect(ok.title).toBe("Vintage 90s Dress");
    const n: any = { title: "Gold Compact Vintage", item_specifics: {} };
    ageWordsOut(n, "vintage compact");
    expect(n.title).toBe("Gold Compact Vintage");
    expect(titleWithoutStampLead("Carbo Inox Silver Stainless Steel Surgical Scissors", "")).toBe("Silver Stainless Steel Surgical Scissors");
    expect(titleWithoutStampLead("Inox Scissors", "Solingen")).toBe("Inox Scissors");
  });
  it("notes lead", () => {
    expect(notesLeadAge("Excellent pre-owned condition: • A", "vintage")).toBe("Excellent vintage condition: • A");
    expect(notesLeadAge("Excellent vintage condition: • pre-owned condition stays", "pre-owned")).toBe("Excellent pre-owned condition: • pre-owned condition stays");
    expect(photoScaleFor(3_908_140, 3_200_000)).toBeLessThan(0.85);
    expect(photoScaleFor(1_000_000, 3_200_000)).toBe(1);
  });
});
