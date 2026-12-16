// How long each step of writing one draft took (Olya, 16 Dec 2026: "время
// каждого шага на карточке, чтобы мы видели, что и как"). Measured on her
// own screen, from pressing Write to a ready draft, so waiting on eBay and on
// the network counts too — not only the AI's own time.

export interface StepTiming {
  /** The main writing (photos → listing text). */
  writingMs?: number;
  /** The writing came back from the half-price queue: not timed here. */
  queued?: boolean;
  /** Online search plus the text fix after it. */
  searchMs?: number;
  /** The eBay category, chosen while the search ran. */
  categoryMs?: number;
  /** Prepare used that early category choice (no second choice needed). */
  categoryReused?: boolean;
  /** Prepare: eBay fields and item specifics (and the category, when chosen there). */
  prepareMs?: number;
  /** From the start to a ready draft. */
  totalMs?: number;
}

/** "8.4 s" under 10 seconds, "41 s" under a minute, "1 min 5 s" above. */
export function secondsLabel(ms: number): string {
  const s = Math.max(0, ms) / 1000;
  if (s < 10) return `${s.toFixed(1)} s`;
  if (s < 60) return `${Math.round(s)} s`;
  const whole = Math.round(s);
  return `${Math.floor(whole / 60)} min ${whole % 60} s`;
}

/** One short line per step, in the order the lister runs them. */
export function stepTimeLines(t: StepTiming | undefined): string[] {
  if (!t) return [];
  const lines: string[] = [];
  if (t.queued) lines.push("Writing the listing: in the half-price queue (not timed)");
  else if (t.writingMs !== undefined) lines.push(`Writing the listing: ${secondsLabel(t.writingMs)}`);
  if (t.searchMs !== undefined) lines.push(`Online search and text fix: ${secondsLabel(t.searchMs)}`);
  if (t.categoryMs !== undefined)
    lines.push(
      `eBay category: ${secondsLabel(t.categoryMs)}, at the same time as the search${
        t.categoryReused === false ? " (chosen again after the search)" : ""
      }`,
    );
  if (t.prepareMs !== undefined)
    lines.push(
      `${t.categoryReused ? "Item specifics" : "eBay category and item specifics"}: ${secondsLabel(t.prepareMs)}`,
    );
  if (t.totalMs !== undefined) lines.push(`Whole draft: ${secondsLabel(t.totalMs)}`);
  return lines;
}
