// SKUs in the seller's format (Olya, 23 Dec 2026):
//
//   Dec-2026-1-COG5
//   └month ┘ │  └ what she paid, whole dollars (only when she enters it)
//            └ the item's number, 1, 2, 3… in the order she lists them
//
// The month is the one the photos were taken in (lib/photo-month.ts), or this
// month when the photos do not say. Numbers start at 1 for each month. Nothing
// goes in front: the "Shelf / bin" text that used to is no longer asked for,
// and one saved earlier is not used. Letters, digits and hyphens only — every
// marketplace she crosslists to accepts them.
//
// Items made between 30 Oct and 23 Dec 2026 keep the SKU they have
// (2026-12-13-11-COG5, or sep-2026-2026-12-13-11 with an old shelf text).
// Those never count as numbers of a month.

export function sanitizeSku(value: string): string {
  let sku = String(value ?? "")
    .trim()
    .replace(/[^A-Za-z0-9._-]+/g, "-");
  sku = sku.replace(/-+/g, "-").replace(/^[-._]+|[-._]+$/g, "");
  return sku.slice(0, 50);
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/**
 * What a new SKU starts with, "Dec-2026": the month its photos were taken in
 * ("2026-12"), or this month on this device's clock when that is not known.
 */
export function skuPrefix(takenMonth?: string, now: Date = new Date()): string {
  const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(takenMonth ?? "");
  return m
    ? `${MONTHS[Number(m[2]) - 1]}-${m[1]}`
    : `${MONTHS[now.getMonth()]}-${now.getFullYear()}`;
}

// The Nth item (counting from 0) under a prefix: "Dec-2026" + 0 → "Dec-2026-1".
export function buildSku(prefix: string, index: number): string {
  const clean = sanitizeSku(prefix);
  const n = Math.max(0, Math.floor(index)) + 1;
  return clean ? `${clean}-${n}` : String(n);
}

const COG = /-COG\d+$/i;

/**
 * The SKU with the cost of goods at the end, in whole dollars: "…-1" + 12 →
 * "…-1-COG12". An empty cost takes the part off again; a new cost replaces
 * the old one, so the field can be changed as often as she likes.
 */
export function withCost(sku: string, cost: unknown): string {
  const base = String(sku ?? "").replace(COG, "");
  if (cost === "" || cost === null || cost === undefined) return base;
  const whole = Math.round(Number(cost));
  if (!Number.isFinite(whole) || whole < 0) return base;
  const tail = `-COG${whole}`;
  return `${base.slice(0, 50 - tail.length)}${tail}`;
}

/**
 * Where numbering under this prefix continues, given the SKUs that already
 * exist (on eBay, on the work screen, in History): the index for buildSku.
 * "Dec-2026-1", "Dec-2026-4-COG12" → 4, so the next item is "-5".
 */
export function nextIndexFromSkus(
  existingSkus: string[],
  prefix: string,
): number {
  const clean = sanitizeSku(prefix);
  if (!clean) return 0;
  const escaped = clean.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`^${escaped}-(\\d+)(?:-COG\\d+)?(?:-[a-f0-9]{12})?$`, "i");
  let max = 0;
  for (const sku of existingSkus) {
    const m = re.exec(String(sku || "").trim());
    if (!m) continue;
    const n = Number(m[1]);
    if (Number.isSafeInteger(n) && n > max) max = n;
  }
  return max;
}

/**
 * SKUs for a batch, in its order: each item takes the next number of its own
 * month. `used` is how far each month's numbering already goes.
 */
export function numberBatch(prefixes: string[], used: ReadonlyMap<string, number>): string[] {
  const next = new Map(used);
  return prefixes.map((p) => {
    const i = next.get(p) ?? 0;
    next.set(p, i + 1);
    return buildSku(p, i);
  });
}
