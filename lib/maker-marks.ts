import { brandEverywhere } from "./brand-everywhere";
import { makerSigns } from "./brand-signs";
import type { ListingResult } from "./types";

/**
 * Maker's marks and the brand — the seller's rules (27 Oct 2026).
 *
 * A Premier Designs "Good As Gold" necklace went out as Unbranded with "Crown
 * Charm" in its title: the crown tag at the end of its extender is the maker's
 * sign. But a crown alone proves nothing — Juicy Couture and others use crowns
 * too, every maker changed its marks over the years, and sellers on eBay
 * routinely label a cheaper maker as a pricier one. So:
 *
 *   - a name read on the piece, or written on the seller's note, is the brand;
 *   - otherwise a brand is named only when SEVERAL independent marks agree, and
 *     it waits for the seller's confirmation;
 *   - one mark, or a mark several makers share, names no brand: the possible
 *     makers are offered and the seller picks;
 *   - a piece with any maker's mark is never "Unbranded".
 *
 * There is deliberately no hand-written table of marks: the program learns
 * them from the seller's own confirmations (see brand-memory.ts). The one
 * exception, at her word (Olya, 24 Dec 2026), is the Relios mark of Carolyn
 * Pollack, named in the rules in prompts.ts.
 */

const UNBRANDED = /^\s*unbranded\s*$/i;

export interface BrandCandidate {
  brand: string;
  /** Which marks point to this maker. */
  why: string;
}

/**
 * Guarantees after the model has written: a marked piece is never
 * "Unbranded", and a brand named from marks waits for confirmation.
 */
export function applyMakerMarkRules(l: ListingResult): void {
  // Only marks that say who made the piece count here: a "925", "STERLING",
  // a size or a "Made in …" names no maker (the seller, 10 Nov 2026).
  const marks = makerSigns(l.maker_marks);
  if (marks.length && UNBRANDED.test(l.brand ?? "")) {
    l.brand = "";
    if (l.item_specifics && UNBRANDED.test(l.item_specifics.Brand ?? "")) {
      const { Brand: _drop, ...rest } = l.item_specifics;
      l.item_specifics = rest;
    }
    l.description = String(l.description ?? "")
      .split("\n")
      .filter((line) => !/^\s*brand:\s*unbranded\.?\s*$/i.test(line))
      .join("\n")
      .replace(/\n{3,}/g, "\n\n");
    if (l.brand_source !== "marks") l.brand_source = "none";
  }
  // Candidates: real names only, never the brand already chosen, no repeats.
  const seen = new Set<string>();
  l.brand_candidates = (l.brand_candidates ?? [])
    .map((c) => ({ brand: String(c?.brand ?? "").trim(), why: String(c?.why ?? "").trim() }))
    .filter((c) => {
      const key = c.brand.toLowerCase();
      if (!c.brand || UNBRANDED.test(c.brand) || seen.has(key)) return false;
      if (l.brand && key === l.brand.toLowerCase()) return false;
      seen.add(key);
      return true;
    })
    .slice(0, 5);
  l.brand_confirmed = l.brand_source === "marks" && l.brand ? false : undefined;
  // No sign of a maker at all — no name, logo, signature or maker's tag, and
  // no maker it could be: the brand is eBay's own "Unbranded", in every
  // category (the seller, 10 Nov 2026). A brand read or written anywhere wins.
  if (
    !String(l.brand ?? "").trim() &&
    !String(l.item_specifics?.Brand ?? "").trim() &&
    !marks.length &&
    !l.brand_candidates.length &&
    (l.brand_source ?? "none") === "none"
  ) {
    l.brand = "Unbranded";
    l.item_specifics = { ...(l.item_specifics ?? {}), Brand: "Unbranded" };
  }
}

/** Whether the brand still waits for the seller's word before posting. */
export function brandNeedsConfirmation(l?: ListingResult): boolean {
  return Boolean(
    l && l.brand_source === "marks" && l.brand && l.brand_confirmed === false,
  );
}

/**
 * The seller picked or confirmed the brand: put it everywhere the listing
 * names it — the same way as a brand she types (brand-everywhere.ts). A full
 * title makes room for it by her own order (Olya, 24 Dec 2026; before, it was
 * left without the brand).
 */
export function applyChosenBrand(
  l: ListingResult,
  brand: string,
): { listing: ListingResult; titleUpdated: boolean } {
  const name = brand.trim();
  const texts = brandEverywhere(l, l.item_specifics?.Brand ?? l.brand ?? "", name);
  return {
    listing: {
      ...l,
      ...texts,
      brand: name,
      brand_source: "seller",
      brand_confirmed: true,
      item_specifics: { ...(l.item_specifics ?? {}), Brand: name },
    },
    titleUpdated: texts.title !== l.title,
  };
}

/** "Photo 2: crown tag…" → 2. The photo a mark was seen on, when named. */
export function photoNumberOfMark(mark: string): number | null {
  const m = mark.match(/\bphoto\s*(\d{1,2})\b/i);
  return m ? Number(m[1]) : null;
}
