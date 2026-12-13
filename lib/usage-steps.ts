import type { AiUsage } from "./ai-usage";

/**
 * Where one draft's AI money went, step by step (Olya, 13 Dec 2026: "record
 * the price of each step"). Vercel keeps its logs for one hour only, so the
 * card itself is where the real numbers live.
 */
export interface StepCost {
  step: string;
  usd: number;
  /** How many AI calls the step made — more than one means it was repeated. */
  calls: number;
  /** Calls that were part of a run that ended in an error (still paid for). */
  failedCalls: number;
}

// Shown in the order the lister runs them.
const STEPS: [string, string[]][] = [
  ["What the item is", ["routing"]],
  ["Writing the listing", ["analysis"]],
  ["Online search", ["lookup", "web search"]],
  // The same text-only call fixes the listing after the search and runs
  // "Update with notes" and the Not sure "Apply" buttons.
  ["Text fixes (after search, notes, Apply)", ["revise"]],
  ["eBay category", ["category"]],
  ["Item specifics", ["specifics"]],
  ["Learning from your edits", ["learning"]],
];

export function costByStep(usage: readonly AiUsage[] | undefined): StepCost[] {
  const out = new Map<string, StepCost>();
  const label = (stage: string) =>
    STEPS.find(([, stages]) => stages.includes(stage))?.[0] ?? stage;
  for (const [name] of STEPS) out.set(name, { step: name, usd: 0, calls: 0, failedCalls: 0 });
  for (const u of usage ?? []) {
    const name = label(u.stage);
    const row = out.get(name) ?? { step: name, usd: 0, calls: 0, failedCalls: 0 };
    row.usd += u.estimatedUsd ?? 0;
    // The search fee row is not an AI call of its own.
    if (u.stage !== "web search") {
      row.calls += 1;
      if (u.failed) row.failedCalls += 1;
    }
    out.set(name, row);
  }
  return [...out.values()].filter((r) => r.calls > 0 || r.usd > 0);
}

/** "17.2¢" under a dollar, "$1.05" above. */
export function centsLabel(usd: number): string {
  return usd < 1 ? `${(usd * 100).toFixed(1)}¢` : `$${usd.toFixed(2)}`;
}

/** One line per step, e.g. "Writing the listing: 17.2¢ (2 tries, 1 failed)". */
export function stepCostLines(usage: readonly AiUsage[] | undefined): string[] {
  return costByStep(usage).map((r) => {
    const extra: string[] = [];
    if (r.calls > 1) extra.push(`${r.calls} calls`);
    if (r.failedCalls) extra.push(`${r.failedCalls} failed`);
    return `${r.step}: ${centsLabel(r.usd)}${extra.length ? ` (${extra.join(", ")})` : ""}`;
  });
}
