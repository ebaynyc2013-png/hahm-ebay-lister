import { describe, expect, it } from "vitest";
import { DESCRIPTION_LIMIT, hasHashtagLine, syncHashtagLine, withHashtagLine } from "@/lib/description-format";
import { applyRevision } from "@/lib/revise";
import type { ListingResult } from "@/lib/types";

// Her "вариант 2" (12 Dec 2026): the eBay description ends with the same 5
// hashtags as Depop, Poshmark and Mercari — one line, space-separated, no
// label — and the whole stays within 1000 so she never has to cut.

const tags = ["#coquette", "#dollette", "#heart", "#angelcore", "#balletcore"];

describe("the hashtag line at the end of the eBay description", () => {
  it("is the last line, space-separated, no label", () => {
    const d = withHashtagLine("Pandora Heart Ring\n\nBrand: Pandora\n\nCondition: Excellent.", tags, "Pandora").text;
    expect(d.split("\n").pop()).toBe("#coquette #dollette #heart #angelcore #balletcore");
    expect(d).toMatch(/Condition: Excellent\.\n\n#coquette/);
    expect(hasHashtagLine(d)).toBe(true);
  });

  it("leaves room for the line: only the closing line goes when the body is too long", () => {
    const body = `Title\n\nA warm opening.\n\nBrand: X\n\nDetails: ${"a".repeat(880)}.\n\nA closing line that can go.`;
    const r = withHashtagLine(body, tags, "X");
    expect(r.dropped).toEqual(["the closing line"]);
    expect(r.text.length).toBeLessThanOrEqual(DESCRIPTION_LIMIT);
    expect(r.text.endsWith("#balletcore")).toBe(true);
  });

  it("follows the hashtags when they change, and is never written twice", () => {
    const d = withHashtagLine("T\n\nBrand: X", tags).text;
    const again = syncHashtagLine(d, ["#coquette", "#y2k"]);
    expect(again).toBe("T\n\nBrand: X\n\n#coquette #y2k");
    expect(syncHashtagLine(again, ["#coquette", "#y2k"])).toBe(again);
  });

  it("an older draft without the line gets none; Update with notes keeps it on a new one", () => {
    expect(hasHashtagLine("T\n\nBrand: X")).toBe(false);
    const l = {
      title: "Acme Shirt",
      description: withHashtagLine("Acme Shirt\n\nBrand: Acme", tags).text,
      brand: "Acme",
      item_type: "Shirt",
      hashtags: tags,
    } as unknown as ListingResult;
    const r = applyRevision(l, { title: l.title, description: "Acme Shirt\n\nBrand: Acme\n\nColor: Blue" } as never, "it is blue");
    expect(String(r.patch.description)).toMatch(/Color: Blue\n\n#coquette #dollette #heart #angelcore #balletcore$/);
  });
});
