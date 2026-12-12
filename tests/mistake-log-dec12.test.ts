import "fake-indexeddb/auto";
import { expect, it } from "vitest";
import { loadMistakes, logMistake, mistakesText, removeMistake } from "@/lib/mistake-log";

// Point 0 (12 Dec 2026): "The lister made a mistake" writes the mistake on a
// free list, read later to fix the rules.

it("keeps, lists and removes her notes, newest first", async () => {
  const a = await logMistake({ text: "  Called a  case a jewelry box ", title: "Tous Case", sku: "S1" });
  await new Promise((r) => setTimeout(r, 2));
  await logMistake({ text: "Wrong brand spelling", title: "Spornette Pins" });
  expect(await logMistake({ text: "   " })).toBeNull();
  const list = await loadMistakes();
  expect(list.map((m) => m.text)).toEqual(["Wrong brand spelling", "Called a case a jewelry box"]);
  expect(mistakesText(list)).toContain("2. Called a case a jewelry box\n   Draft: Tous Case · SKU S1");
  await removeMistake(a!.id);
  expect((await loadMistakes()).length).toBe(1);
});
