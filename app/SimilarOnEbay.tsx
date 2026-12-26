// Similar items on eBay, right under Price: each with its asking price and a
// link (Olya, 24 Dec 2026). To look at, never a price by itself: no buttons.
import type { CompsSource, ItemGroup } from "@/lib/types";

/** Enough to compare with, short enough to take in at a glance. */
const SHOWN = 8;

const Row = ({ s }: { s: CompsSource }) => (
  <li>
    <b>${s.price.toFixed(2)}</b>
    {s.shipping ? ` + $${s.shipping.toFixed(2)} shipping` : s.shipping === 0 ? " free shipping" : ""}{" "}
    <a href={s.url} target="_blank" rel="noopener noreferrer">
      {s.title} ↗
    </a>
  </li>
);

export function SimilarOnEbay({ group: g, looking, failed }: { group: ItemGroup; looking: boolean; failed: boolean }) {
  const near = (g.comps?.sources ?? []).slice(0, SHOWN);
  const more = (g.comps?.more ?? []).slice(0, SHOWN - near.length);
  if (!near.length && !more.length) {
    const text = looking
      ? "Looking for similar items on eBay…"
      : failed
        ? "eBay did not answer about similar items. Open the draft again to ask once more."
        : g.comps
          ? "No similar items on eBay right now."
          : "";
    return text ? (
      <p className="hint similar-ebay" aria-live="polite">
        {text}
      </p>
    ) : null;
  }
  return (
    <div className="similar-ebay" role="group" aria-label="Similar items on eBay">
      <p className="similar-head">
        On eBay now: asking prices, not sold prices
        {looking ? " (looking again…)" : failed ? " (eBay did not answer after your last change)" : ""}
      </p>
      {near.length > 0 && (
        <>
          <p className="hint">{g.comps?.level === "same" ? "This item" : "Very similar"}</p>
          <ul>
            {near.map((s) => (
              <Row key={s.id} s={s} />
            ))}
          </ul>
        </>
      )}
      {more.length > 0 && (
        <>
          <p className="hint">Same brand and kind, another model, color or size</p>
          <ul>
            {more.map((s) => (
              <Row key={s.id} s={s} />
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
