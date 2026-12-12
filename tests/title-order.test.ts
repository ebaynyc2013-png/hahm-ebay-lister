import { titleFormula } from "@/lib/title-formula";
import { describe, expect, it } from "vitest";
import { AI_LISTING_SCHEMA, FACTS_BEFORE_TITLE } from "@/lib/ai-schema";
import { buildProfiledAnalysisPrompt } from "@/lib/prompts";

const order = Object.keys(AI_LISTING_SCHEMA.properties);

describe("the order the analysis model writes in", () => {
  it("settles every fact before it writes the title", () => {
    // The model writes fields in schema order and cannot look ahead. With the
    // title first, a denim shirt dress was titled "Dress Shirt" while its own
    // item_type, written a line later, said Dress.
    const title = order.indexOf("title");
    for (const fact of FACTS_BEFORE_TITLE)
      expect(order.indexOf(fact), fact).toBeLessThan(title);
  });

  it("writes the description after the title it opens with", () => {
    expect(order.indexOf("description")).toBeGreaterThan(order.indexOf("title"));
  });

  it("still requires every field it declares", () => {
    expect([...AI_LISTING_SCHEMA.required].sort()).toEqual([...order].sort());
  });
});

describe("the title rules in the prompt", () => {
  const prompt = buildProfiledAnalysisPrompt("clothing");

  it("carries the seller's word order", () => {
    const at = (s: string) => prompt.indexOf(s);
    // Her Vendoo formula (12 Dec 2026): vintage+era, brand, colour, material,
    // model, item word, details, second variant, size, damaged, aesthetic.
    const steps = [
      "1. Vintage and era",
      "2. Brand",
      "3. Color",
      "4. Material",
      "5. Model, style, collection or line name",
      "6. The item word",
      "7. Construction details",
      "8. A second variant",
      "9. Size or measurement",
      '10. "Damaged" or "For Parts"',
      "11. Aesthetic, last",
    ];
    for (const s of steps) expect(at(s), s).toBeGreaterThan(-1);
    for (let i = 1; i < steps.length; i++)
      expect(at(steps[i])).toBeGreaterThan(at(steps[i - 1]));
  });

  it("carries the trimming order, which the program owns (12 Dec 2026)", () => {
    const block = prompt.slice(prompt.indexOf("OVER 80 CHARACTERS: the program shortens"));
    const at = (s: string) => block.indexOf(s);
    expect(at("the program shortens")).toBeGreaterThan(-1);
    // Her Vendoo formula: a repeat, the aesthetic, the size word, the details.
    expect(at("a repeated word")).toBeLessThan(at("the aesthetic"));
    expect(at("the aesthetic")).toBeLessThan(at('the word "Size"'));
    expect(at('the word "Size"')).toBeLessThan(at("the construction details"));
    expect(block).toContain("the second variant of the item word");
  });

  it("the program, not the prompt, trims a repeated word and keeps the second variant", () => {
    // "Denim Jacket Jeans Jacket" loses the second Jacket, not "Jeans Jacket".
    const l = { brand: "Levis", item_type: "Jacket", category_path: "Clothing, Shoes & Accessories > Women > Women's Clothing > Coats" } as never;
    expect(titleFormula("Levis Blue Denim Jacket Jeans Jacket", l)).toBe("Levis Blue Denim Jacket Jeans");
  });

  it("asks for both shoe sizes and never for gender or condition", () => {
    // The seller's forms of 21 Nov 2026: title "Size 6.5 EU 37" (it was
    // "6.5 37"), description "Size: 6.5 (EU 37)" (it was "Size: 37"); room
    // left for what the program adds.
    expect(prompt).toContain('"Size 6.5 EU 37" or "Size 7M EU 37.5"');
    expect(prompt).not.toContain('"6.5 37"');
    expect(prompt).toContain("never a bare \"37\"");
    expect(prompt).toContain("keep a shoe title to 70 characters or fewer");
    expect(prompt).toContain('"Size: 6.5 (EU 37)"');
    expect(prompt).not.toContain('never carry the word "EU"');
    expect(prompt).toContain('gender words ("Womens", "Mens", "Ladies")');
    expect(prompt).toContain('"Barbie" and "Gypsy"');
  });

  it("no longer tells the model to avoid a fixed order", () => {
    // The old section said the opposite of the seller's rules.
    expect(prompt).not.toContain("Do not use one fixed title formula");
    expect(prompt).not.toContain("universal field order");
  });
});
