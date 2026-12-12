// "Allow offers" — the seller's request of 1 Nov 2026: on by default for every
// item, with a "Minimum offer amount" she can type; eBay declines lower offers
// by itself (its auto-decline). Client-safe.

export interface OfferChoice {
  allow: boolean;
  /** Offers below this are declined by eBay; empty = no minimum. */
  minimum: number | null;
}

type OfferGroup = {
  allowOffers?: boolean;
  minOffer?: number | "" | null;
  /** The price the minimum she typed was meant for (12 Dec 2026). */
  minOfferPrice?: number;
};

function priceOf(price: unknown): number | null {
  const p = typeof price === "string" ? parseFloat(price) : Number(price);
  return Number.isFinite(p) && p > 0 ? Math.round(p * 100) / 100 : null;
}

/**
 * The automatic minimum offer: 30% below the price, in whole dollars (the
 * seller, 12 Dec 2026). Rounded to the nearest dollar; when that would not
 * be below the price (a $1 item), rounded down; nothing under $1.
 */
export function autoMinOffer(price: unknown): number | null {
  const p = priceOf(price);
  if (p === null) return null;
  let m = Math.round(p * 0.7);
  if (m >= p) m = Math.floor(p * 0.7);
  return m >= 1 ? m : null;
}

/**
 * The minimum offer the card shows and eBay gets. What she typed stands
 * while the price stays the one she typed it for; any change of the price,
 * up or down, by her hand or the AI's, brings back 30% below the new price
 * (the seller, 12 Dec 2026).
 */
export function effectiveMinOffer(g: OfferGroup, price: unknown): number | "" {
  const p = priceOf(price);
  const typedForThisPrice =
    g.minOffer !== undefined && g.minOffer !== null && g.minOfferPrice !== undefined && g.minOfferPrice === p;
  if (typedForThisPrice) return g.minOffer as number | "";
  return autoMinOffer(price) ?? "";
}

/** What a hand edit of the minimum stores: the value, and the price it was meant for. */
export function typedMinOffer(value: string, price: unknown): { minOffer: number | ""; minOfferPrice?: number } {
  const p = priceOf(price);
  return {
    minOffer: value === "" ? "" : Number(value),
    ...(p !== null ? { minOfferPrice: p } : {}),
  };
}

/** The card's choice: offers on unless she turned them off; the minimum as above. */
export function offerChoice(g: OfferGroup, price?: unknown): OfferChoice {
  const allow = g.allowOffers !== false;
  const value = price === undefined ? g.minOffer : effectiveMinOffer(g, price);
  const n = Number(value);
  const minimum = allow && value !== "" && value != null && Number.isFinite(n) && n > 0
    ? Math.round(n * 100) / 100
    : null;
  return { allow, minimum };
}

/** Why the minimum cannot go to eBay as it is, or "" — it must be below the price. */
export function offerProblem(choice: OfferChoice, price: unknown): string {
  if (!choice.allow || choice.minimum === null) return "";
  const p = typeof price === "string" ? parseFloat(price) : Number(price);
  if (Number.isFinite(p) && p > 0 && choice.minimum >= p)
    return `Minimum offer amount ($${choice.minimum.toFixed(2)}) must be less than the price ($${p.toFixed(2)}).`;
  return "";
}
