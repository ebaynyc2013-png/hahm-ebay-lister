"use client";
// Calls "Update with notes" (/api/revise): text only, a few cents (12 Nov 2026).
import { apiPost } from "@/lib/api-client";
import type { ListingResult } from "@/lib/types";
import type { AiUsage } from "@/lib/ai-usage";
import type { AspectMeta } from "@/lib/ebay/taxonomy";
import { snapRevisionToLists } from "@/lib/revise";
import { itemKind, rulesFor } from "@/lib/learn-diff";
import { loadRules, rulesToSend } from "@/lib/listing-memory";

export interface ReviseResult {
  patch: Partial<ListingResult>;
  changed: string[];
  /** What the call cost, in US dollars, when known. */
  usd?: number;
  /** The call's own cost lines, for the card's total. */
  usage: AiUsage[];
}

/**
 * `aspects`: the category's eBay fields, when the draft is prepared — a field
 * with eBay's list then takes a word from it (13 Nov 2026).
 */
export async function reviseListing(
  listing: ListingResult,
  facts: string,
  aspects?: AspectMeta[],
): Promise<ReviseResult> {
  // Her rules for this kind of item go along (18 Nov 2026); if they cannot
  // be read the update simply runs without.
  const rules = await loadRules()
    .then((all) => rulesToSend(rulesFor(all, itemKind(listing.category_path, listing))))
    .catch(() => []);
  const res = await apiPost("/api/revise", { listing, facts, rules });
  let data: { ok?: boolean; error?: string; patch?: Partial<ListingResult>; changed?: string[]; usage?: AiUsage[] };
  try {
    data = await res.json();
  } catch {
    // Not the program's own answer: the server stopped it. Say why, so the
    // seller knows whether pressing again can help (29 Nov 2026).
    throw new Error(noAnswerMessage(res.status));
  }
  if (!res.ok || !data.ok || !data.patch) throw new Error(data.error || "Could not update the listing — please try again.");
  const usd = (data.usage ?? []).reduce((n, u) => n + (u.estimatedUsd ?? 0), 0);
  const { patch, changed } = snapRevisionToLists(listing, { patch: data.patch, changed: data.changed ?? [] }, aspects);
  return { patch, changed, usd: usd || undefined, usage: data.usage ?? [] };
}

/** What to tell the seller when the server sent no answer of the program's own. */
export function noAnswerMessage(status: number): string {
  if (status === 504 || status === 408)
    return "The update took too long and the server stopped it. Nothing was changed — press it again.";
  if (status === 413) return "This draft is too large to send for an update. Nothing was changed.";
  if (status === 429) return "Too many requests right now. Nothing was changed — wait a minute and press it again.";
  if (status >= 500) return `The server had a problem (error ${status}). Nothing was changed — press it again.`;
  return `The update did not answer (error ${status || "no connection"}). Nothing was changed — press it again.`;
}

/** "2¢" / "$0.12" — what an update cost, for the line under it. */
export const showCost = (usd?: number) =>
  usd === undefined ? "" : usd < 0.1 ? `${Math.max(1, Math.round(usd * 100))}¢` : `$${usd.toFixed(2)}`;
