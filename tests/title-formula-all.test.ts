// Her title formula for every category (the seller, 12 Dec 2026: "сделай
// формулу для всего, что я когда-либо буду выставлять") — the Vendoo formula.
import { describe, expect, it } from "vitest";
import {
  brandCase,
  colorWords,
  fitByFormula,
  isFashion,
  noRepeatedWords,
  symbolsAndMarkers,
  titleFormula,
} from "@/lib/title-formula";
import { fillWithAesthetic } from "@/lib/jewelry-title";
import { titleWithSizes } from "@/lib/size-rules";
import { ANALYSIS_PROMPT } from "@/lib/prompts";
import type { ListingResult } from "@/lib/types";

const L = (x: Partial<ListingResult>) => x as ListingResult;

describe("her colour words", () => {
  it("Gray, Navy Blue, Cream Beige, never Ivory", () => {
    expect(colorWords("Theory Grey Wool Blazer")).toBe("Theory Gray Wool Blazer");
    expect(colorWords("J Crew Navy Cotton Sweater")).toBe("J Crew Navy Blue Cotton Sweater");
    expect(colorWords("Vince Cream Silk Blouse")).toBe("Vince Cream Beige Silk Blouse");
    expect(colorWords("Vince Ivory Silk Blouse")).toBe("Vince Cream Beige Silk Blouse");
    expect(colorWords("Vince Ivory Cream Silk Blouse")).toBe("Vince Cream Beige Silk Blouse");
    expect(colorWords("Navy Blue Dress")).toBe("Navy Blue Dress");
    // Not a colour there.
    expect(colorWords("Old Navy Blue Jeans")).toBe("Old Navy Blue Jeans");
    expect(colorWords("Twinings Earl Grey Tea Tin", "", false)).toBe("Twinings Earl Grey Tea Tin");
    expect(colorWords("Clinique Eye Cream Ivory Jar", "", false)).toBe("Clinique Eye Cream Ivory Jar");
  });
});

describe("symbols and seller markers", () => {
  it("and for &, Pure for 100%, V Neck, no Authentic or Genuine", () => {
    expect(symbolsAndMarkers("Equipment Black 100% Silk V-Neck Blouse")).toBe("Equipment Black Pure Silk V Neck Blouse");
    expect(symbolsAndMarkers("Coach Authentic Genuine Leather Black Wallet")).toBe("Coach Leather Black Wallet");
    expect(symbolsAndMarkers("Paul & Shark Navy Blue Sweater", "Paul & Shark")).toBe("Paul and Shark Navy Blue Sweater");
    expect(symbolsAndMarkers("Levi's Blue Jeans", "Levi's")).toBe("Levis Blue Jeans");
    // A brand word stays.
    expect(symbolsAndMarkers("Original Penguin Blue Polo Shirt", "Original Penguin")).toBe("Original Penguin Blue Polo Shirt");
    // New With Tags is not "Brand New".
    expect(symbolsAndMarkers("Zara Black Dress New With Tags")).toBe("Zara Black Dress New With Tags");
  });
});

describe("each word once", () => {
  it("keeps the first, removes a later repeat, never the brand's", () => {
    expect(noRepeatedWords("Levis Blue Denim Jacket Jeans Jacket")).toBe("Levis Blue Denim Jacket Jeans");
    expect(noRepeatedWords("Set of 2 Lot of 3 Mugs")).toBe("Set of 2 Lot of 3 Mugs");
    expect(noRepeatedWords("Silver Jeans Co Silver Tone Belt", "Silver Jeans Co")).toBe("Silver Jeans Co Silver Tone Belt");
    expect(noRepeatedWords("Nike Shoes Size 9 EU 42.5 Running Shoes")).toBe("Nike Shoes Size 9 EU 42.5 Running");
  });
});

describe("aesthetic only on fashion", () => {
  const router = L({
    item_type: "WiFi Router",
    category_path: "Computers/Tablets & Networking > Home Networking & Connectivity > Wireless Routers",
    aesthetics: ["Minimalist"],
  });
  const hook = L({ item_type: "Bath Hook", category_path: "Home & Garden > Bath > Towel Hooks", aesthetics: ["Minimalist"] });
  const dress = L({ item_type: "Dress", category_path: "Clothing, Shoes & Accessories > Women > Women's Clothing > Dresses", aesthetics: ["Old Money"] });
  const bag = L({ item_type: "Wallet", aesthetics: ["Old Money"] });

  it("knows fashion from the category and the item", () => {
    expect(isFashion(dress)).toBe(true);
    expect(isFashion(bag)).toBe(true);
    expect(isFashion(router)).toBe(false);
    expect(isFashion(hook)).toBe(false);
    expect(isFashion(L({ brand: "Supreme", item_type: "Padlock", category_path: "Home & Garden > Tools" }))).toBe(true);
  });

  it("takes the aesthetic off a router or a bath hook", () => {
    expect(titleFormula("Netgear Black Nighthawk R7000 AC1900 WiFi Router Minimalist", router)).toBe(
      "Netgear Black Nighthawk R7000 AC1900 WiFi Router",
    );
    expect(titleFormula("Kohler Brushed Nickel Bath Hook Minimalist", hook)).toBe("Kohler Brushed Nickel Bath Hook");
  });

  it("never adds one to a router; adds one to clothing and bags when it fits", () => {
    expect(fillWithAesthetic("Netgear Black Nighthawk R7000 AC1900 WiFi Router", router)).toBe(
      "Netgear Black Nighthawk R7000 AC1900 WiFi Router",
    );
    expect(fillWithAesthetic("Chloe Black Leather Long Wallet Credit Card Slots Snap Closure 3.75x8", bag)).toBe(
      "Chloe Black Leather Long Wallet Credit Card Slots Snap Closure 3.75x8 Old Money",
    );
    // Already there: not twice.
    expect(fillWithAesthetic("Ralph Lauren Black Silk Dress Old Money", dress)).toBe("Ralph Lauren Black Silk Dress Old Money");
  });

  it("Supreme always takes Streetwear when the model chose none", () => {
    const s = L({ brand: "Supreme", item_type: "Hoodie", aesthetics: [] });
    expect(fillWithAesthetic("Supreme Black Box Logo Hoodie L Large FW20", s)).toBe(
      "Supreme Black Box Logo Hoodie L Large FW20 Streetwear",
    );
  });

  it("after a rewrite too", () => {
    expect(titleWithSizes("Kohler Brushed Nickel Bath Hook Minimalist", hook)).toBe("Kohler Brushed Nickel Bath Hook");
  });
});

describe("the formula is in the writer's instructions", () => {
  it("names the order, the colours, the markers and the aesthetic rule", () => {
    expect(ANALYSIS_PROMPT).toContain("THE SELLER'S TITLE FORMULA FOR EVERY CATEGORY");
    expect(ANALYSIS_PROMPT).toContain("Brand → Lot of N / Set of N → Color → Material → Model");
    expect(ANALYSIS_PROMPT).toContain('"Navy Blue", never Navy alone');
    expect(ANALYSIS_PROMPT).toContain('Never "Ivory"');
    expect(ANALYSIS_PROMPT).toContain("NO aesthetic for anything else");
    expect(ANALYSIS_PROMPT).toContain('"Original", "Authentic", "Genuine"');
    expect(ANALYSIS_PROMPT).toContain('"3.75x8"');
  });
});

describe("her three choices of 12 Dec 2026", () => {
  it("brand in normal case: Dkny, not DKNY", () => {
    expect(brandCase("DKNY Jeans Blue Denim Shirt Dress L Large", "DKNY Jeans")).toBe("Dkny Jeans Blue Denim Shirt Dress L Large");
    expect(brandCase("UGG Chestnut Suede Classic Short Boots Size 8", "UGG")).toBe("Ugg Chestnut Suede Classic Short Boots Size 8");
    // Model numbers and sizes keep their capitals; dotted brands stay.
    expect(brandCase("Netgear Black Nighthawk R7000 AC1900 WiFi Router", "Netgear")).toBe("Netgear Black Nighthawk R7000 AC1900 WiFi Router");
    expect(brandCase("A.P.C. Black Jeans", "A.P.C.")).toBe("A.P.C. Black Jeans");
    expect(titleFormula("DKNY Black Wool Coat XL X-Large", L({ brand: "DKNY", item_type: "Coat" }))).toBe("Dkny Black Wool Coat XL X-Large");
  });

  it("size after the details, in the instructions", () => {
    expect(ANALYSIS_PROMPT).toContain("AFTER the details and the second variant");
    expect(ANALYSIS_PROMPT).toContain('"Dkny Jeans", never "DKNY Jeans"');
    expect(ANALYSIS_PROMPT).not.toContain("ALWAYS right after the item word");
  });

  it("over 80: the aesthetic, then the size word, then details — the size stays", () => {
    const l = L({ brand: "Chloe", item_type: "Long Wallet", aesthetics: ["Old Money"] });
    // 84 characters with the aesthetic: it goes first.
    const t = "Chloe Black Leather Long Wallet Credit Card Slots Snap Closure Zip Pocket 3.75x8 Old Money";
    expect(fitByFormula(t, l)).toBe("Chloe Black Leather Long Wallet Credit Card Slots Snap Closure Zip Pocket 3.75x8");
    // Still over: details just before the size go, never the size.
    const d = L({ brand: "Prada", item_type: "Dress Pants", aesthetics: ["Office Siren"] });
    const p = "Prada Black Virgin Wool Straight Leg Dress Pants Side Trim Pleated Front Trousers L Large Office Siren";
    const out = fitByFormula(p, d);
    expect(out.length).toBeLessThanOrEqual(80);
    expect(out).toMatch(/Dress Pants/);
    expect(out).toMatch(/\bL( Large)?$/);
  });
});
