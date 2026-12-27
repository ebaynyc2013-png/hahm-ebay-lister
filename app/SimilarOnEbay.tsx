// Listings on eBay right under Price, each with its asking price, its picture
// and a link (Olya, 24 Dec 2026). To look at, never a price by itself, and no
// buttons. First her very model, when its name or number is known and stands
// in the title; then what eBay finds by her photo, with pictures to compare,
// never called the same (26 Dec 2026: "чтобы на такую же модель находил").
import type { CompsSource, ItemGroup } from "@/lib/types";

/** Enough to compare with, short enough to take in at a glance. */
const SHOWN = 12;
const FILL_TO = 8;
const NEW = new Set(["1000", "1500", "1750"]);

const Card = ({ s }: { s: CompsSource }) => (
  <li>
    <a href={s.url} target="_blank" rel="noopener noreferrer" title={s.title}>
      {s.image ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={s.image} alt="" loading="lazy" referrerPolicy="no-referrer" />
      ) : (
        <span className="no-picture">No picture</span>
      )}
      <b>${s.price.toFixed(2)}</b>
      {NEW.has(s.condition) ? " · new" : ""}
      <span className="ship">{s.shipping ? `+ $${s.shipping.toFixed(2)} shipping` : s.shipping === 0 ? "free shipping" : ""}</span>
      <span className="name">{s.title} ↗</span>
    </a>
  </li>
);

const Row = ({ label, list }: { label: string; list: CompsSource[] }) =>
  list.length ? (
    <>
      <p className="hint">{label}</p>
      <ul>
        {list.map((s) => (
          <Card key={s.id} s={s} />
        ))}
      </ul>
    </>
  ) : null;

export function SimilarOnEbay({ group: g, looking, failed }: { group: ItemGroup; looking: boolean; failed: boolean }) {
  const c = g.comps;
  const same = (c?.same ?? []).slice(0, FILL_TO);
  const looks = (c?.looks ?? []).slice(0, SHOWN - same.length);
  const shown = new Set([...same, ...looks].map((s) => s.id));
  const byWords = [...(c?.sources ?? []), ...(c?.more ?? [])].filter((s) => !shown.has(s.id)).slice(0, Math.max(0, FILL_TO - shown.size));
  const model = (c?.model ?? []).map((m) => `“${m}”`).join(" or ");
  const branded = Boolean(g.listing?.brand?.trim()) && !/^(?:no\s?brand|unbranded|unknown|handmade)$/i.test(g.listing!.brand!.trim());
  if (!same.length && !looks.length && !byWords.length) {
    const text = looking
      ? "Looking for similar items on eBay…"
      : failed
        ? "eBay did not answer about similar items. Open the draft again to ask once more."
        : c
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
      {same.length > 0 ? (
        <Row label={`Same model by ${model ? `name or number: ${model} is in the title` : "product code"}. Color, size or version may differ.`} list={same} />
      ) : c?.model && branded ? (
        <p className="hint">
          {model
            ? `Same model: no other listing says ${model} on eBay right now.`
            : "Same model: its name is not known yet. If you see your model below, add its name to your title, and this list will look for it."}
        </p>
      ) : null}
      <Row label="Looks like your photo: compare the pictures, it may be another model" list={looks} />
      <Row label="Similar by words only" list={byWords} />
    </div>
  );
}
