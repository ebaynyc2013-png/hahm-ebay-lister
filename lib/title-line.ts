// The description starts with the title (the seller, 12 Dec 2026: "если
// обновляется заголовок, должен обновляться и он в description тоже"). When
// she types in the title box, the first line of the description follows.
// Client-safe.

/**
 * The description with its first line changed from `oldTitle` to `newTitle`.
 * The first line counts as the title when it is the old title, or — after an
 * edit somewhere else — a line with no "Label:" that starts with the same
 * word. Anything else is left alone: a description that does not start with
 * the title is hers to fix, never overwritten.
 */
export function descriptionWithTitle(description: string, oldTitle: string, newTitle: string): string {
  const d = String(description ?? "");
  if (!d.trim()) return d;
  const lines = d.split(/\r?\n/);
  const at = lines.findIndex((x) => x.trim().length > 0);
  const first = lines[at].trim();
  const old = String(oldTitle ?? "").trim();
  const word = (s: string) => s.split(/\s+/)[0]?.toLowerCase() ?? "";
  const isTitle = first === old || (!/:/.test(first) && first.length <= 90 && word(first) && word(first) === word(old));
  if (!isTitle) return d;
  lines[at] = String(newTitle ?? "").trim();
  return lines.join("\n");
}
