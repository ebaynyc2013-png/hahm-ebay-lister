/**
 * eBay's Fine Jewelry categories take only a natural main stone. A ring whose
 * main stone is man-made — cubic zirconia, simulated, lab-created — belongs in
 * Fashion Jewelry, and eBay refuses the listing otherwise (the seller,
 * 10 Dec 2026: her Pandora CZ ring was rejected with error 25019 after the
 * draft was moved to Fine Jewelry; the lister's own note had said "no blocking
 * issue").
 *
 * Client-safe: no server imports.
 */

import type { ListingResult } from "./types";

const FINE = /(?:^|>\s*)fine jewell?ry\s*(?:>|$)/i;

/** The man-made stones, as a buyer or a tag writes them. */
const MAN_MADE: [string, RegExp][] = [
  ["Cubic Zirconia", /\bcubic zirconias?\b|\bczs?\b|\bzirconias?\b/i],
  ["Moissanite", /\bmoissanites?\b/i],
  ["Rhinestone", /\brhinestones?\b/i],
  ["Crystal", /\bcrystals?\b/i],
  ["Glass", /\bglass\b/i],
  ["Simulated stone", /\bsimulated\b|\bimitation\b|\bfaux\b/i],
  ["Lab-created stone", /\blab[\s-]?(?:created|grown|made)\b|\bsynthetic\b|\bcultured\b(?!\s+pearl)/i],
];

const specific = (l: ListingResult, name: string): string => {
  const s = l.item_specifics ?? {};
  const key = Object.keys(s).find((k) => k.toLowerCase() === name.toLowerCase());
  return key ? String(s[key] ?? "") : "";
};

/** The man-made main stone this listing names, or "" when the stone is natural. */
export function manMadeMainStone(l: ListingResult): string {
  const stone = `${specific(l, "Main Stone")} ${specific(l, "Main Stone Creation")}`.trim();
  const named = MAN_MADE.find(([, re]) => re.test(stone));
  if (named) return named[0];
  // No Main Stone field (or a natural one named there): the title decides,
  // because that is what eBay reads.
  if (stone.trim()) return "";
  const title = l.title ?? "";
  return MAN_MADE.find(([, re]) => re.test(title))?.[0] ?? "";
}

/**
 * What stops this draft from being posted in this category, or null.
 * `categoryPath` is eBay's own path ("Jewelry & Watches > Fine Jewelry > Rings").
 */
export function fineJewelryProblem(categoryPath: string, l: ListingResult): string | null {
  if (!FINE.test(String(categoryPath ?? ""))) return null;
  const stone = manMadeMainStone(l);
  if (!stone) return null;
  return `eBay's Fine Jewelry takes only a natural main stone — this one is ${stone}. Choose Fashion Jewelry, or eBay will refuse the listing.`;
}
