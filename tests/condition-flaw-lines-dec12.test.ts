import { expect, it } from "vitest";
import { flawLines, isFlawLine } from "@/lib/condition-sync";

// Point 36 (12 Dec 2026): "no scratches" anywhere in a point is not a flaw,
// and a real flaw beside a "no …" is not hidden by it.

it.each([
  "Light surface scratches on the lid, no chips",
  "Small scuff on the heel; no stains",
  "Faint wear without fading",
  "Minor tarnish, free of dents",
  "No major flaws, just light wear on the soles",
  "No stains but light pilling under the arms",
  "In great shape with light wear on the corners",
  "Light pilling under the arms",
])("a flaw: %s", (line) => expect(isFlawLine(line)).toBe(true));

it.each([
  "Glass is clear with no scratches",
  "Mirror has no visible scratches or chips",
  "No stains, holes or pulls",
  "Clasp works well, no scratches or dents",
  "Clean inside with no odor",
  "Scratch-free mirror glass",
  "Faded print is part of the design",
  "All stones intact",
  "Zipper works smoothly",
])("not a flaw: %s", (line) => expect(isFlawLine(line)).toBe(false));

it("reads the notes point by point", () => {
  expect(
    flawLines("Good pre-owned condition: • No chips or cracks • Light scratches on the back, no dents"),
  ).toEqual(["Light scratches on the back, no dents"]);
});
