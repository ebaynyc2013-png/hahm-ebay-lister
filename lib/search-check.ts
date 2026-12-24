// A paid check of the online search on up to 3 items (Olya, 23 Dec 2026: "go"
// to at most 60¢ in all). Test copy only. Plain functions: no storage, no
// network.
import type { AiUsage } from "./ai-usage";
import type { ProductLookup } from "./product-lookup";
import type { ListingResult } from "./types";

export const CHECK_KEY = "search-check:items";
export const RESULT_KEY = "search-check:results";
export const CHECK_LIMIT_USD = 0.6;
/** The dearest search seen so far, with every result stored but never re-read. */
export const WORST_SEARCH_USD = 0.2;
export const MAX_ITEMS = 3;

export interface CheckItem {
  name: string;
  /** What the search cost and found before the change, from her own card. */
  oldUsd: number;
  old: Pick<ProductLookup, "status" | "model_name" | "material" | "official_color"> & { site: string; prices: number };
  listing: ListingResult;
  images: { mediaType: string; data: string }[];
}

export interface CheckResult {
  name: string;
  oldUsd: number;
  old: CheckItem["old"];
  /** What this very search cost, and what it would have cost at full price. */
  usd: number;
  fullPriceUsd: number;
  usage: AiUsage[];
  lookup: ProductLookup;
}

/** Sonnet 4.6 at full price for every token read, plus the search fee. */
export function fullPrice(usage: AiUsage[]): number {
  return usage.reduce(
    (n, u) =>
      n +
      (u.stage === "web search"
        ? (u.estimatedUsd ?? 0)
        : ((u.input + u.cacheRead + u.cacheWrite) * 3 + u.output * 15) / 1e6),
    0,
  );
}

export const spent = (usage: AiUsage[]) => usage.reduce((n, u) => n + (u.estimatedUsd ?? 0), 0);

/** One more search only when even the dearest one stays within the limit. */
export const mayRunNext = (spentUsd: number, done: number) =>
  done < MAX_ITEMS && spentUsd + WORST_SEARCH_USD <= CHECK_LIMIT_USD + 1e-9;
