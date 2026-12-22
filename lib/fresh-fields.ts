import type { ItemGroup, PreparedCategory } from "./types";
import { isPublished } from "./history-store";

/**
 * eBay's fields for a draft are signed for 23 hours (app/api/ebay/prepare).
 * A draft left on the drafts screen overnight then showed "The eBay fields are
 * out of date" and could not be posted until the seller pressed "Prepare the
 * fields again" — a paid photo pass, for a category that had not changed
 * (her Carbo Inox scissors, 22 Dec 2026). The lister now renews them by itself
 * an hour before they run out, with no AI call, and keeps her draft as it is.
 */
export const RENEW_BEFORE_MS = 60 * 60_000;

/** The category is the same and only the 23-hour stamp is old (or nearly). */
export function needsFreshFields(g: ItemGroup, now = Date.now()): boolean {
  const l = g.listing;
  const p = g.preparation;
  return Boolean(
    l?.category_id &&
      p &&
      p.categoryId === l.category_id &&
      p.expiresAt < now + RENEW_BEFORE_MS &&
      !isPublished(g),
  );
}

/**
 * The new eBay stamp, fields and conditions, and nothing else: the title,
 * description, specifics and condition she has stay exactly as they are.
 */
export function withFreshFields(
  g: ItemGroup,
  fresh: PreparedCategory,
): ItemGroup {
  const old = g.preparation;
  return {
    ...g,
    preparation: {
      ...fresh,
      categoryChoices: fresh.categoryChoices ?? old?.categoryChoices,
      suggestions: fresh.suggestions?.length ? fresh.suggestions : old?.suggestions,
      fill: old?.fill ?? fresh.fill,
    },
    preparationError: undefined,
  };
}
