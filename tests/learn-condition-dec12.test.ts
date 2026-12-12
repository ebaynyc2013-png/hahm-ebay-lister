import { expect, it } from "vitest";
import { baselineOf, cardChanges, needsRules, ruleLine } from "@/lib/learn-diff";
import { learnMessage, learnRequestSchema } from "@/lib/learn";
import type { ListingResult } from "@/lib/types";

// Point 3 (12 Dec 2026): what she changes in the condition notes is learned
// too, like the title, the description and the item specifics.

const written = {
  title: "Ring",
  description: "Nice.",
  condition_notes: "Excellent pre-owned condition: • Looks great",
  item_specifics: {},
} as ListingResult;

it("sees a change in the condition notes", () => {
  const base = baselineOf(written);
  const c = cardChanges(base, { ...written, condition_notes: "Excellent pre-owned condition: • Clean, no flaws" });
  expect(c?.condition).toEqual({
    before: "Excellent pre-owned condition: • Looks great",
    after: "Excellent pre-owned condition: • Clean, no flaws",
  });
  expect(needsRules(c!)).toBe(true);
});

it("does not compare cards written before the condition was kept", () => {
  const { condition_notes: _old, ...oldBase } = baselineOf(written);
  void _old;
  expect(cardChanges(oldBase, { ...written, condition_notes: "changed" })).toBeNull();
});

it("sends the condition change to the learning AI and labels its rules", () => {
  const body = learnRequestSchema.parse({
    kind: "jewelry",
    item: "ring",
    notes: "",
    changes: { condition: { before: "A", after: "B" } },
    known: [],
  });
  expect(learnMessage(body)).toContain("CONDITION NOTES\nProgram: A\nHers:    B");
  expect(ruleLine({ kind: "jewelry", field: "condition", rule: "Say 'no flaws'." })).toContain("Condition notes:");
});
