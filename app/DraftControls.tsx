"use client";
import { useState, useRef, useEffect } from "react";
import type { CategoryOption, ItemGroup, Photo } from "@/lib/types";
import type { AccountOptions } from "@/lib/ebay/publish";
import { applyShippingDefaults } from "@/lib/shipping-defaults";
import { requestText } from "@/lib/text-dialog";
import { apiPost } from "@/lib/api-client";
import { draftIssues } from "@/lib/client-review";
import { needsFreshFields, withFreshFields } from "@/lib/fresh-fields";
import { gradeChange, gradeForEbayCondition } from "@/lib/condition-sync";
import { stepCostLines } from "@/lib/usage-steps";
import { stepTimeLines } from "@/lib/step-times";
// Fields eBay calls free text but whose answer is one of eBay's own words.
const PICK_FROM_LIST = new Set(["size", "garment care"]);
interface Props {
  group: ItemGroup;
  photoById: (id: string) => Photo | undefined;
  onGroupEdit: (id: string, patch: Partial<ItemGroup>) => void;
  /** Changes when the seller switches eBay accounts: policies reload. */
  accountKey?: number;
}
export function DraftControls({ group: g, photoById, onGroupEdit, accountKey = 0 }: Props) {
  const [busy, setBusy] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [options, setOptions] = useState<AccountOptions>();
  const [error, setError] = useState("");
  const latest = useRef(g);
  latest.current = g;
  // Once per card and eBay account: another account has other policies.
  const defaultsRequested = useRef<number | null>(null);
  useEffect(() => {
    if (g.listing && defaultsRequested.current !== accountKey) {
      defaultsRequested.current = accountKey;
      void loadOptions();
    }
  }, [Boolean(g.listing), accountKey]);
  if (!g.listing) return null;
  const l = g.listing;
  const edit = (patch: Partial<typeof l>) => {
    const next = { ...l, ...patch };
    if (patch.item_specifics) {
      for (const [key, field] of [
        ["Brand", "brand"],
        ["Size", "size"],
        ["Material", "material"],
        ["Type", "item_type"],
      ] as const)
        if (key in patch.item_specifics)
          next[field] = patch.item_specifics[key];
      // The seller typing the brand herself is her word on it.
      if ("Brand" in patch.item_specifics) next.brand_confirmed = true;
      next.evidence = {};
    }
    onGroupEdit(g.id, {
      listing: next,
      compsStatus: "stale",
      comps: undefined,
    });
  };
  const specifics = l.item_specifics ?? {};
  // eBay states per category whether a Department applies and which values it
  // takes — Women/Men for adult clothing and shoes, Boys/Girls/Baby for kids,
  // nothing at all for lighters, art or most jewellery. Surfacing it up top
  // only when eBay actually asks for it keeps a dead "department" control off
  // the screen for everything else.
  const departmentMeta = g.preparation?.aspects.find(
    (a) => a.name === "Department",
  );
  const showDepartmentPicker =
    departmentMeta?.mode === "SELECTION_ONLY" && departmentMeta.values.length > 0;
  const names = [
    ...new Set([
      ...(g.preparation?.aspects ?? [])
        // Theme always shows, optional or not: it is always filled (the
        // seller's rule, 1 Nov 2026), so an empty one must be seen.
        .filter((a) => a.required || a.usage === "RECOMMENDED" || /^theme$/i.test(a.name))
        .map((a) => a.name),
      ...Object.keys(specifics),
    ]),
    // Shown by the picker above; a second control for the same value would
    // only invite the two to look out of step.
  ].filter((name) => !(showDepartmentPicker && name === "Department"));
  // The AI's category pick and its alternates. They come only from the
  // Prepare that searched for the category, so they are carried forward here.
  const choices = g.preparation?.categoryChoices;
  /**
   * Switch to another category and fill its fields at once. The fields start
   * again from what the listing was first written with, so the new category is
   * filled as if it had been the first choice — not from words the old
   * category put there.
   */
  function switchCategory(o: CategoryOption) {
    if (busy || o.id === l.category_id) return;
    const restart = { ...(g.analysisSpecifics ?? l.item_specifics ?? {}) };
    const next: typeof l = {
      ...l,
      category_id: o.id,
      category_path: o.path,
      ebay_condition: "",
      item_specifics: restart,
      evidence: { ...(g.analysisEvidence ?? {}) },
    };
    for (const [key, field] of [
      ["Brand", "brand"],
      ["Size", "size"],
      ["Material", "material"],
      ["Type", "item_type"],
    ] as const)
      if (key in restart) next[field] = restart[key];
    onGroupEdit(g.id, { listing: next, compsStatus: "stale", comps: undefined });
    setSwitching(true);
    void prepare(next).finally(() => setSwitching(false));
  }
  async function prepare(listing: typeof l = l) {
    setBusy(true);
    setError("");
    try {
      // Same category, only the 23-hour stamp is old: renew it free, with no
      // photo pass and no change to the draft (22 Dec 2026).
      if (needsFreshFields({ ...g, listing })) {
        const r = await apiPost("/api/ebay/prepare", { listing, images: [], enrich: false });
        const d = await r.json();
        if (!d.ok) throw new Error(d.error);
        const now = latest.current;
        onGroupEdit(g.id, {
          preparation: withFreshFields(now, d.preparation).preparation,
          preparationError: undefined,
        });
        return;
      }
      const images = (g.analysisPhotoIds ?? g.photoIds)
        .map(photoById)
        .filter((p): p is Photo => Boolean(p) && p!.analysisSelected !== false)
        .map((p) => ({ mediaType: p.mediaType, data: p.data }));
      const r = await apiPost("/api/ebay/prepare", {
        listing,
        images,
        // Every press re-reads the photos, not just the first. The fill only
        // touches aspects that are still empty, so edits already made survive.
        enrich: true,
      });
      const d = await r.json();
      if (!d.ok) throw new Error(d.error);
      if (latest.current.listing !== listing)
        throw new Error(
          "The draft changed while preparing. Prepare it again to keep your edits.",
        );
      onGroupEdit(g.id, {
        listing: d.listing,
        preparation: {
          ...d.preparation,
          categoryChoices:
            d.preparation?.categoryChoices ??
            latest.current.preparation?.categoryChoices,
        },
        preparationError: undefined,
        usage: [...(g.usage ?? []), ...(d.usage ?? [])],
        comps: undefined,
        compsStatus: "stale",
      });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function loadOptions() {
    setBusy(true);
    setError("");
    try {
      const r = await apiPost("/api/ebay/options", {});
      const d = await r.json();
      if (!d.ok) throw new Error(d.error);
      setOptions(d.options);
      const current = latest.current;
      const shipping = applyShippingDefaults(current.shipping ?? {}, d.options);
      if (JSON.stringify(shipping) !== JSON.stringify(current.shipping ?? {}))
        onGroupEdit(g.id, { shipping });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function research() {
    setBusy(true);
    setError("");
    onGroupEdit(g.id, { compsStatus: "loading", comps: undefined });
    try {
      const r = await apiPost("/api/ebay/comps", { listing: l });
      const d = await r.json();
      if (latest.current.listing !== l) return;
      onGroupEdit(g.id, {
        comps: d.comps,
        compsStatus: d.comps?.ok ? "ready" : "unavailable",
      });
      if (!d.ok) throw new Error(d.error);
    } catch (e) {
      setError((e as Error).message);
      onGroupEdit(g.id, { compsStatus: "unavailable" });
    } finally {
      setBusy(false);
    }
  }
  return (
    <fieldset
      disabled={busy || g.postStatus === "posted" || g.postStatus === "posting"}
      className="draft-controls"
    >
      <legend>Review eBay details</legend>
      {choices && choices.options.length > 0 && (
        <div className="category-choices" role="radiogroup" aria-label="Category">
          <p className="category-choices-title">
            Category — tap another one to switch; its fields are filled again
          </p>
          {choices.options.map((o) => {
            const current = o.id === l.category_id;
            return (
              <label
                key={o.id}
                className={`category-option${current ? " current" : ""}`}
              >
                <input
                  type="radio"
                  name={`category-${g.id}`}
                  checked={current}
                  onChange={() => switchCategory(o)}
                />
                <span className="category-option-text">
                  <span>
                    {o.path} <span className="category-id">({o.id})</span>
                    {o.id === choices.aiPick && (
                      <span className="category-ai-tag">AI&rsquo;s choice</span>
                    )}
                  </span>
                  {o.warning && (
                    <span className="category-warning">⚠️ {o.warning}</span>
                  )}
                </span>
              </label>
            );
          })}
          {choices.reason && (
            <p className="category-reason">
              Why the AI chose it ({choices.confidence} confidence):{" "}
              {choices.reason}
            </p>
          )}
          {switching && (
            <p className="category-reason">Filling the fields for this category…</p>
          )}
        </div>
      )}
      {showDepartmentPicker && departmentMeta && (
        <label>
          Department{departmentMeta.required ? " *" : ""}
          <select
            aria-label="Department"
            value={specifics.Department ?? ""}
            onChange={(e) => {
              const value = e.target.value;
              // Every option here is one eBay already allows for the chosen
              // category, so the category stays put — unlike the old picker,
              // which cleared it on every change.
              const family = (l.category || "clothing").replace(
                /^(womens|mens)_/,
                "",
              );
              edit({
                // Package profiles and aspect mapping key off this prefix.
                // Boys, Girls, Baby and the rest have no prefix of their own,
                // so the family is left exactly as it was.
                category:
                  value === "Women"
                    ? `womens_${family}`
                    : value === "Men"
                      ? `mens_${family}`
                      : l.category,
                item_specifics: { ...specifics, Department: value },
              });
            }}
          >
            <option value="">Not established / other</option>
            {departmentMeta.values.map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </label>
      )}
      <label>
        Category ID{" "}
        <input
          aria-label="Category ID"
          value={l.category_id ?? ""}
          onChange={(e) =>
            // A hand-typed ID makes any kept path stale — it belonged to the
            // old category — so it is cleared rather than trusted.
            edit({
              category_id: e.target.value,
              category_path: "",
              ebay_condition: "",
            })
          }
        />
      </label>
      <button type="button" onClick={() => void prepare()}>
        {busy ? "Working…" : "Prepare category and specifics"}
      </button>
      {g.preparation && <p>{g.preparation.categoryName}</p>}
      {(error || g.preparationError) && (
        <p role="alert">{error || g.preparationError}</p>
      )}
      {g.preparation && (
        <label>
          eBay condition{" "}
          <select
            aria-label="eBay condition"
            value={l.ebay_condition ?? ""}
            onChange={(e) => {
              // The grade and both texts follow her choice in eBay's menu —
              // Pre-owned Excellent is Excellent, not Good (31 Oct 2026).
              const accepted = g.preparation!.conditions.map((c) => c.value);
              if (!e.target.value) return edit({ ebay_condition: "" });
              const grade = gradeForEbayCondition(e.target.value, accepted);
              edit({ ...gradeChange(l, grade, accepted), ebay_condition: e.target.value });
            }}
          >
            <option value="">Choose condition</option>
            {g.preparation.conditions.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
        </label>
      )}
      <label>
        Condition / testing notes
        <textarea
          value={l.condition_notes ?? ""}
          onChange={(e) => edit({ condition_notes: e.target.value })}
        />
      </label>
      <details open>
        <summary>
          Editable item specifics — fill only what you can verify
        </summary>
        {names.map((name) => {
          const meta = g.preparation?.aspects.find((a) => a.name === name);
          return (
            <label key={name} className="specific-edit">
              {name}
              {l.evidence?.[name]?.length
                ? ` (AI cites photo ${l.evidence[name]
                    .map((n) => {
                      const id = g.evidencePhotoIds?.[n - 1];
                      return id ? g.photoIds.indexOf(id) + 1 : n;
                    })
                    .join(", ")}; verify)`
                : ""}
              {meta?.required ? " *" : ""}
              {meta &&
              meta.cardinality !== "MULTI" &&
              (meta.mode === "SELECTION_ONLY" ||
                // Size and Garment Care are chosen from eBay's list too,
                // though eBay calls them free text (the seller's rule,
                // 31 Oct 2026).
                (PICK_FROM_LIST.has(name.toLowerCase()) && meta.values.length > 0)) ? (
                <select
                  aria-label={name}
                  value={specifics[name] ?? ""}
                  onChange={(e) =>
                    edit({
                      item_specifics: { ...specifics, [name]: e.target.value },
                    })
                  }
                >
                  <option value="">Unknown — leave empty</option>
                  {specifics[name] && !meta.values.includes(specifics[name]) && (
                    <option value={specifics[name]}>
                      {specifics[name]} — not on eBay&apos;s list
                    </option>
                  )}
                  {meta.values.map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              ) : (
                <input
                  aria-label={name}
                  value={specifics[name] ?? ""}
                  placeholder={
                    /^theme$/i.test(name) && meta?.values.length
                      ? `Nothing fits — choose yourself, e.g. ${meta.values.filter((v) => /^(?:Preppy|Retro|Bohemian|Grunge|Western|Classic)$/i.test(v)).slice(0, 3).join(" | ") || meta.values.slice(0, 3).join(" | ")}`
                      : meta?.cardinality === "MULTI"
                        ? "Separate multiple values with |"
                        : "Unknown — leave empty"
                  }
                  onChange={(e) =>
                    edit({
                      item_specifics: { ...specifics, [name]: e.target.value },
                    })
                  }
                />
              )}
            </label>
          );
        })}
        <button
          type="button"
          onClick={async () => {
            const name = await requestText("Specific name, such as Model");
            if (name?.trim())
              edit({ item_specifics: { ...specifics, [name.trim()]: "" } });
          }}
        >
          Add a specific
        </button>
      </details>
      <details>
        <summary>Photos and analysis evidence ({g.photoIds.length})</summary>
        <p>
          All item photos publish. Choose which photos the AI reads; include
          labels and defects. Originals are saved on this device.
        </p>
        {g.photoIds.map((id, i) => {
          const p = photoById(id);
          return p ? (
            <div key={id}>
              <label>
                <input
                  type="checkbox"
                  checked={(g.analysisPhotoIds ?? g.photoIds).includes(id)}
                  onChange={(e) =>
                    onGroupEdit(g.id, {
                      analysisPhotoIds: e.target.checked
                        ? [...(g.analysisPhotoIds ?? g.photoIds), id]
                        : (g.analysisPhotoIds ?? g.photoIds).filter(
                            (x) => x !== id,
                          ),
                    })
                  }
                />
                Use photo {i + 1} for analysis
              </label>
              <img src={p.previewUrl} width={80} alt={`Item photo ${i + 1}`} />
              {p.original && (
                <button
                  type="button"
                  onClick={() => {
                    const u = URL.createObjectURL(p.original!);
                    const a = document.createElement("a");
                    a.href = u;
                    a.download = `${g.sku}-${i + 1}-original`;
                    a.click();
                    setTimeout(() => URL.revokeObjectURL(u), 1000);
                  }}
                >
                  Save original
                </button>
              )}
            </div>
          ) : null;
        })}
      </details>
      <details open>
        <summary>Shipping and returns</summary>
        <p className="note">
          USPS Ground Advantage · flat buyer charge · 2 business days handling.
          Usually $7.95 for tees, shirts, blouses, lightweight pants, sandals
          and light shoes without boxes; $9.95 for heavier shoes, sweaters,
          jackets and jeans. Select the existing eBay policy you want for this
          item.
        </p>
        <p className="note">
          Your usual $7.95 shipping, Managed Payments, returns-accepted policy
          and shipping origin are selected automatically when available. Change
          any selection for this item.
        </p>
        {options && options.returns.length === 0 && (
          <p className="note-error">
            No returns-accepted policy was found. Check your eBay return policy,
            then reload policies here.
          </p>
        )}
        <button type="button" onClick={loadOptions}>
          Load my eBay policies and locations
        </button>
        {(
          [
            ["fulfillment", "fulfillmentPolicyId", "Shipping policy"],
            ["payment", "paymentPolicyId", "Payment policy"],
            ["returns", "returnPolicyId", "Return policy"],
            ["locations", "locationKey", "Shipping origin"],
          ] as const
        ).map(([kind, key, label]) => (
          <label key={key}>
            {label}
            <select
              aria-label={label}
              value={g.shipping?.[key] ?? ""}
              onChange={(e) =>
                onGroupEdit(g.id, {
                  shipping: { ...g.shipping, [key]: e.target.value },
                })
              }
            >
              <option value="">Select…</option>
              {!options && g.shipping?.[key] && (
                <option value={g.shipping[key]}>
                  {g.shipping[key]} (saved)
                </option>
              )}
              {options?.[kind].map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          </label>
        ))}
        <details>
          <summary>Package weight and dimensions (optional)</summary>
          <p className="note">
            Leave blank for your flat-fee shipping. No package measurements will
            be sent unless you enter them.
          </p>
          {(
            [
              ["weightOz", "Packed weight (oz)"],
              ["lengthIn", "Length (in)"],
              ["widthIn", "Width (in)"],
              ["heightIn", "Height (in)"],
            ] as const
          ).map(([key, label]) => (
            <label key={key}>
              {label}
              <input
                aria-label={label}
                type="number"
                min="0.01"
                step="0.01"
                value={g.shipping?.[key] ?? ""}
                onChange={(e) =>
                  onGroupEdit(g.id, {
                    shipping: {
                      ...g.shipping,
                      [key]:
                        e.target.value === ""
                          ? undefined
                          : Number(e.target.value),
                    },
                  })
                }
              />
            </label>
          ))}
        </details>
        {!options?.locations.length && options && (
          <p>
            Create an inventory location with your real address in eBay before
            publishing.
          </p>
        )}
      </details>
      <button type="button" onClick={research}>
        Refresh comparable asking prices
      </button>
      {g.compsStatus && g.compsStatus !== "ready" && (
        <p>
          Market research: {g.compsStatus}. The AI price is an unverified
          estimate.
        </p>
      )}
      {g.comps?.sources && (
        <details>
          <summary>Inspect comparable sources · {g.comps.matchBasis}</summary>
          <p>
            Checked {g.comps.checkedAt}. Asking prices are not sold prices.
            Verify identity, condition and accessories.
          </p>
          {g.comps.sources.map((s) => (
            <p key={s.id}>
              <a href={s.url} target="_blank" rel="noreferrer">
                {s.title}
              </a>{" "}
              — ${s.price.toFixed(2)} +{" "}
              {s.shipping === undefined
                ? "unknown shipping"
                : `$${s.shipping.toFixed(2)} shipping`}
            </p>
          ))}
        </details>
      )}
      {!!g.usage?.length && (
        <p>
          AI usage so far:{" "}
          {g.usage
            .reduce((n, u) => n + u.input + u.cacheRead + u.cacheWrite, 0)
            .toLocaleString()}{" "}
          input tokens ·{" "}
          {g.usage.reduce((n, u) => n + u.output, 0).toLocaleString()} output ·
          estimated $
          {g.usage.reduce((n, u) => n + (u.estimatedUsd ?? 0), 0).toFixed(4)}{" "}
          (recorded calls; bulk sorting separate).
        </p>
      )}
      {!!g.usage?.length && (
        <ul aria-label="AI cost by step">
          {stepCostLines(g.usage).map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      )}
      {!!stepTimeLines(g.timing).length && (
        <ul aria-label="Time of each step">
          {stepTimeLines(g.timing).map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      )}
      {g.preparation?.fill && (
        <p
          aria-label="Photo analysis"
          style={{ fontSize: 13, color: "var(--color-ink-soft)" }}
        >
          Photo analysis: {g.preparation.fill}
        </p>
      )}
      {draftIssues(g).length > 0 && (
        <ul aria-label="Review issues">
          {draftIssues(g).map((i) => (
            <li key={i}>{i}</li>
          ))}
        </ul>
      )}
    </fieldset>
  );
}
