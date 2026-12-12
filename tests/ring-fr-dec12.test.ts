import { expect, it } from "vitest";
import { parseRingSize, ringSizeInDescription, ringSizeInTitle } from "@/lib/ring-size";
import type { ListingResult } from "@/lib/types";

// Point 7 (12 Dec 2026): a French ring size is read like a European one
// ("FR (как EU)"), and keeps its mark in the description.

const ring = (size: string, title = "Sterling Silver Ring Size FR 54"): ListingResult =>
  ({ item_type: "ring", size, title, description: "Lovely ring.\n\nSize: FR 54" }) as ListingResult;

it("reads FR like EU", () => {
  expect(parseRingSize("FR 54")).toEqual({ system: "FR", value: "54", us: parseRingSize("EU 54")!.us });
  expect(parseRingSize("French 56")?.system).toBe("FR");
  expect(parseRingSize("EU 54")?.system).toBe("EU");
});

it("keeps FR in the description and writes the title like EU", () => {
  const l = ring("FR 54");
  const us = parseRingSize("EU 54")!.us;
  expect(ringSizeInDescription(l.description!, l)).toContain(`Size: FR 54 (US ${us})`);
  expect(ringSizeInTitle(l.title, l)).toBe(`Sterling Silver Ring Size 54 US ${us}`);
});
