import type { AccountOptions } from "./ebay/publish";
import type { ShippingSelection } from "./validation";
const keys = {
  fulfillmentPolicyId: "fulfillment",
  paymentPolicyId: "payment",
  returnPolicyId: "returns",
  locationKey: "locations",
} as const;
const names = {
  fulfillmentPolicyId: "USPS Ground Advantage ($7.95), 2 day handling",
  paymentPolicyId: "Managed Payments",
  returnPolicyId: "Returns Accepted,Seller,30 Days,Money Back#1",
  locationKey: "Hustle at Home Mom HQ",
};
const normalize = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "");

/**
 * Returns, Payment and Ship from are the same for every item of a seller, so
 * the draft fills them by itself; Shipping differs from item to item and stays
 * hers to pick (the seller, 31 Dec 2026).
 */
export const USUAL_FIELDS = ["returnPolicyId", "paymentPolicyId", "locationKey"] as const;
export type UsualField = (typeof USUAL_FIELDS)[number];
export const isUsualField = (key: string): key is UsualField =>
  (USUAL_FIELDS as readonly string[]).includes(key);

/** A choice she made by hand in one of those three menus (lib/policy-memory.ts). */
export interface RememberedChoice {
  field: UsualField;
  id: string;
  savedAt: number;
}

/** Where her usual choice is read from, besides the eBay account itself. */
export interface UsualChoices {
  /** Her own picks in the menus, in any order. */
  remembered?: RememberedChoice[];
  /** What her other items have in the menus, in the order of the screen. */
  others?: (Partial<ShippingSelection> | undefined)[];
}

/**
 * The option one of the three menus gets by itself, or nothing:
 *   1. the account has only one: that one;
 *   2. the one she picked by hand last, if this account has it;
 *   3. the one most of her other items have, if this account has it.
 * Policies and locations belong to one eBay account, so an id of another
 * account never matches and is passed over.
 */
function usualChoice(
  field: UsualField,
  rows: { id: string }[],
  usual: UsualChoices,
): string | undefined {
  if (rows.length === 1) return rows[0].id;
  const has = new Set(rows.map((r) => r.id));
  const picked = (usual.remembered ?? [])
    .filter((c) => c.field === field && has.has(c.id))
    .sort((a, b) => b.savedAt - a.savedAt)[0];
  if (picked) return picked.id;
  const count = new Map<string, number>();
  let best: string | undefined;
  for (const other of usual.others ?? []) {
    const id = other?.[field];
    if (!id || !has.has(id)) continue;
    const n = (count.get(id) ?? 0) + 1;
    count.set(id, n);
    // On a tie the later item of the screen wins.
    if (best === undefined || n >= (count.get(best) ?? 0)) best = id;
  }
  return best;
}

export function applyShippingDefaults(
  current: Partial<ShippingSelection>,
  options: AccountOptions,
  usual: UsualChoices = {},
): Partial<ShippingSelection> {
  const next = { ...current };
  for (const key of Object.keys(keys) as (keyof typeof keys)[]) {
    if (next[key]) continue;
    const rows = options[keys[key]];
    const hers = isUsualField(key) ? usualChoice(key, rows, usual) : undefined;
    if (hers) {
      next[key] = hers;
      continue;
    }
    const matches = rows.filter((o) =>
      key === "locationKey"
        ? normalize(o.name.split("·")[0]) === normalize(names[key])
        : normalize(o.name) === normalize(names[key]),
    );
    if (matches.length === 1) next[key] = matches[0].id;
  }
  return next;
}
