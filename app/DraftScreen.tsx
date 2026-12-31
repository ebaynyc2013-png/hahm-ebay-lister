"use client";
// The drafts, one at a time, full screen (the seller's design, 11 Nov 2026):
//   row 1 — ← back, "Draft 3 of 24", ‹ Previous · Next ›   (navigation only)
//   row 2 — Post now / Schedule (date, time in Pacific time) and the big green
//           Post to eBay — apart from Next, so the two are never confused
//   bar   — Check before posting: what stops this draft, each a link to its field
import { useEffect, useMemo, useState } from "react";
import { draftIssueItems, draftIssues } from "@/lib/client-review";
import { downloadFile, listingsToCsv, listingsToJson } from "@/lib/export";
import { showPacific } from "@/lib/pacific-time";
import type { EbayAccountInfo, ItemGroup, ListingResult, Photo } from "@/lib/types";
import { DraftCard, fieldAnchor } from "./DraftCard";
import { ConfirmWindow } from "./ConfirmWindow";
import { draftOpenIndex } from "@/lib/erase-card";
import { allDoubts, alreadySettled } from "@/lib/listing-mismatch";
import { settleStatement } from "@/lib/statement";
import { requestText } from "@/lib/text-dialog";
import { reviseListing, showCost } from "./reviseClient";
import { hostOf, type LookupLink, type ProductLookup } from "@/lib/product-lookup";

interface Props {
  groups: ItemGroup[];
  photoById: (id: string) => Photo | undefined;
  ebayConnected: boolean;
  ebayAccount?: EbayAccountInfo;
  onGroupEdit: (id: string, patch: Partial<ItemGroup>) => void;
  onEdit: (groupId: string, patch: Partial<ListingResult>) => void;
  onRenameSku: (groupId: string, sku: string) => void;
  onRetry: (groupId: string) => void;
  /** Swap the draft with its one spare copy (15 Dec 2026). */
  onRestorePrevious?: (groupId: string) => void;
  onAddPhotos: (groupId: string, files: FileList | null) => Promise<number>;
  photoLimit: number;
  onPost: (groupId: string) => void;
  onPostAll: () => void;
  onSaveHistory: (groupId: string) => Promise<boolean>;
  onBack: () => void;
  /** Start writing the items that wait here unwritten (13 Dec 2026). */
  onWriteWaiting?: () => void;
  /** The draft "Return to work" asked for: the screen opens on it (16 Dec 2026). */
  focus?: { id: string; at: number };
  /** "Удалить черновик": erase this draft and its photos forever (16 Dec 2026). */
  onDeleteDraft?: (groupId: string) => Promise<boolean>;
}

/** Jump to a field, light it up for a moment, and put the cursor in it. */
function jumpTo(id: string) {
  const el = document.getElementById(id);
  if (!el) return;
  el.scrollIntoView({ behavior: "smooth", block: "center" });
  el.classList.add("flash");
  setTimeout(() => el.classList.remove("flash"), 1800);
  const input = el.querySelector<HTMLElement>("input, select, textarea");
  setTimeout(() => input?.focus({ preventScroll: true }), 350);
}

export function DraftScreen(p: Props) {
  const { groups } = p;
  // Open on the draft "Return to work" asked for, else the first not posted
  // (Olya, 16 Dec 2026: the scissors opened on a Pandora draft).
  const [spot, setSpot] = useState(() => {
    const i = draftOpenIndex(groups, p.focus?.id);
    return { i, id: groups[i]?.id };
  });
  // The screen stays on the same draft when the list changes around it: work
  // from another browser may add or take away one before it (23 Dec 2026).
  const at = groups.findIndex((x) => x.id === spot.id);
  const index = at >= 0 ? at : Math.max(0, Math.min(spot.i, groups.length - 1));
  const setIndex = (i: number) => setSpot({ i, id: groups[i]?.id });
  const focusAt = p.focus?.at;
  const focusId = p.focus?.id;
  useEffect(() => {
    if (!focusId) return;
    const i = groups.findIndex((g) => g.id === focusId);
    if (i >= 0) setIndex(i);
    // Only when a new "Return to work" asks, not on every change of the list.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusAt, focusId]);
  const [askDelete, setAskDelete] = useState<string>();
  const [deleting, setDeleting] = useState(false);
  const [deletedNote, setDeletedNote] = useState("");
  useEffect(() => {
    const id = groups[index]?.id;
    if (spot.i !== index || spot.id !== id) setSpot({ i: index, id });
  }, [groups, index, spot]);
  const g = groups[Math.min(index, groups.length - 1)];

  const issues = useMemo(() => (g ? draftIssueItems(g) : []), [g]);
  const posted = groups.filter((x) => x.postStatus === "posted").length;
  const readyToPost = groups.filter((x) => x.status === "done" && x.postStatus !== "posted" && !draftIssues(x).length).length;
  const posting = groups.some((x) => x.postStatus === "posting");
  const done = groups.filter((x) => x.status === "done").length;
  // Items waiting in the cheap queue (18 Nov 2026).
  const queued = groups.filter((x) => x.status === "queued").length;
  // Items here that nobody started writing yet (13 Dec 2026).
  const waiting = groups.filter((x) => x.status === "idle").length;

  if (!g) return null;
  const go = (i: number) => {
    setIndex(i);
    window.scrollTo({ top: 0 });
  };
  const scheduling = g.scheduleStart === true;
  const [date, time] = (g.scheduleAt ?? "T").split("T");
  const setWhen = (d: string, t: string) => p.onGroupEdit(g.id, { scheduleAt: d && t ? `${d}T${t}` : d ? `${d}T` : "" });

  return (
    <section className="draft-screen" aria-label="Your listings">
      <div className="draft-nav">
        <button type="button" className="btn" onClick={p.onBack}>
          ← Back to items
        </button>
        <span className="hint">
          Draft {index + 1} of {groups.length}
          {posted ? ` · ${posted} posted` : ""}
          {queued
            ? ` · Ready ${done} of ${groups.length} · 🌙 ${queued} in the cheap queue`
            : done < groups.length
              ? ` · ${groups.length - done} not written yet`
              : ""}
        </span>
        <span className="grow" />
        <button type="button" className="btn" disabled={index === 0} onClick={() => go(index - 1)}>
          ‹ Previous
        </button>
        <button type="button" className="btn" disabled={index >= groups.length - 1} onClick={() => go(index + 1)}>
          Next ›
        </button>
      </div>

      {g.postStatus === "posted" ? (
        <div className="draft-post posted">
          <span>
            {g.scheduledFor
              ? `✅ Scheduled on eBay — goes live ${showPacific(g.scheduledFor)}.`
              : `✅ Posted to eBay${g.postedAccount ? ` (${g.postedAccount})` : ""}.`}{" "}
            {g.listingId && (
              <a href={`https://www.ebay.com/itm/${g.listingId}`} target="_blank" rel="noopener noreferrer">
                View listing ↗
              </a>
            )}
          </span>
          {(g.postWarnings ?? []).map((w) => (
            <span key={w} className="hint warn">
              ⚠️ {w}
            </span>
          ))}
        </div>
      ) : p.ebayConnected ? (
        <div className="draft-post">
          {p.ebayAccount?.label && (
            <span className="hint">
              Posts to <strong>{p.ebayAccount.label}</strong>
            </span>
          )}
          <span className="grow" />
          <div className="when">
            <label>
              <input
                type="radio"
                name={`when-${g.id}`}
                checked={!scheduling}
                onChange={() => p.onGroupEdit(g.id, { scheduleStart: false })}
              />{" "}
              Post now
            </label>
            <label>
              <input
                type="radio"
                name={`when-${g.id}`}
                checked={scheduling}
                onChange={() => p.onGroupEdit(g.id, { scheduleStart: true })}
              />{" "}
              Schedule
            </label>
            {scheduling && (
              <>
                <input type="date" aria-label="Start date (Pacific time)" value={date ?? ""} onChange={(e) => setWhen(e.target.value, time ?? "")} />
                <input type="time" aria-label="Start time (Pacific time)" value={time ?? ""} onChange={(e) => setWhen(date ?? "", e.target.value)} />
                <span className="hint">PST · up to 3 weeks ahead</span>
              </>
            )}
          </div>
          <button
            type="button"
            className="btn-post"
            onClick={() => p.onPost(g.id)}
            disabled={g.status !== "done" || g.postStatus === "posting" || issues.length > 0 || (scheduling && !/T\d\d:\d\d$/.test(g.scheduleAt ?? ""))}
          >
            {g.postStatus === "posting" ? (
              <>
                <span className="spinner" aria-hidden="true" /> Posting…
              </>
            ) : scheduling ? (
              "Schedule on eBay"
            ) : (
              "Post to eBay"
            )}
          </button>
          {g.postStatus === "error" && g.postError && <p className="note-error">⚠️ {g.postError}</p>}
        </div>
      ) : (
        <div className="draft-post">
          <span className="hint">Connect eBay at the top of the page to post.</span>
        </div>
      )}

      {g.status === "done" && g.postStatus !== "posted" && (
        <div className={`check-bar${issues.length ? "" : " ready"}`}>
          {issues.length ? (
            <>
              <b>
                Check before posting · {issues.length} problem{issues.length > 1 ? "s" : ""}
              </b>
              <ul>
                {issues.map((i) => (
                  <li key={i.text}>
                    {i.field ? (
                      <a
                        href={`#${fieldAnchor(g.id, i.field)}`}
                        onClick={(e) => {
                          e.preventDefault();
                          jumpTo(fieldAnchor(g.id, i.field!));
                        }}
                      >
                        {i.text}
                      </a>
                    ) : (
                      i.text
                    )}
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <b>✓ Ready to post</b>
          )}
        </div>
      )}

      {g.status === "done" && g.lookup && g.lookup.status !== "searching" && g.postStatus !== "posted" && (
        <LookupBox lookup={g.lookup} />
      )}

      {g.status === "done" && g.listing && g.postStatus !== "posted" && (
        <DoubtsBox key={`doubts-${g.id}`} group={g} onEdit={p.onEdit} />
      )}

      <DraftCard
        key={g.id}
        group={g}
        photoById={p.photoById}
        accountKey={p.ebayAccount?.key ?? 0}
        onGroupEdit={p.onGroupEdit}
        onEdit={p.onEdit}
        onRenameSku={p.onRenameSku}
        onRetry={p.onRetry}
        onRestorePrevious={p.onRestorePrevious}
        onAddPhotos={p.onAddPhotos}
        photoLimit={p.photoLimit}
        onWriteWaiting={p.onWriteWaiting}
        waitingCount={waiting}
        otherShipping={() => groups.filter((x) => x.id !== g.id).map((x) => x.shipping)}
      />

      <SaveToHistory key={`save-${g.id}`} onSave={() => p.onSaveHistory(g.id)} />

      {p.onDeleteDraft && (
        <div className="draft-delete">
          <button
            type="button"
            className="btn danger"
            disabled={deleting || g.status === "writing" || g.postStatus === "posting"}
            onClick={() => setAskDelete(g.id)}
          >
            🗑 Удалить черновик
          </button>
          {deletedNote && <span className="hint">{deletedNote}</span>}
        </div>
      )}
      {askDelete && p.onDeleteDraft && (
        <ConfirmWindow
          question="Вы точно хотите это стереть навсегда?"
          detail="Черновик, его описание и его фото сотрутся из листера и из облака. Вернуть их будет нельзя. Фото, которое нужно другому черновику, останется."
          onNo={() => setAskDelete(undefined)}
          onYes={() => {
            const id = askDelete;
            const title = groups.find((x) => x.id === id)?.listing?.title;
            setAskDelete(undefined);
            setDeleting(true);
            void p.onDeleteDraft!(id)
              .then((ok) =>
                setDeletedNote(
                  !ok
                    ? "Не получилось стереть черновик. Попробуй ещё раз."
                    : title
                      ? `Стёрто навсегда: «${title}».`
                      : "Черновик стёрт навсегда.",
                ),
              )
              .finally(() => setDeleting(false));
          }}
        />
      )}

      <div className="draft-footer">
        <button type="button" className="btn" disabled={index === 0} onClick={() => go(index - 1)}>
          ‹ Previous
        </button>
        <button type="button" className="btn" disabled={index >= groups.length - 1} onClick={() => go(index + 1)}>
          Next ›
        </button>
        <span className="grow" />
        {p.ebayConnected && readyToPost > 1 && (
          <button type="button" className="btn" disabled={posting} onClick={p.onPostAll}>
            Post all {readyToPost} ready drafts
          </button>
        )}
        <button
          type="button"
          className="btn"
          disabled={done === 0}
          onClick={() => downloadFile("ebay-listings.csv", listingsToCsv(groups), "text/csv")}
        >
          ⬇️ Spreadsheet (CSV)
        </button>
        <button
          type="button"
          className="btn"
          disabled={done === 0}
          onClick={() => downloadFile("ebay-listings.json", listingsToJson(groups), "application/json")}
        >
          ⬇️ All drafts (JSON)
        </button>
      </div>
    </section>
  );
}

/**
 * What the writer was not sure of, and where the title, the description and
 * the item specifics disagree — at the top, with a button for each choice
 * (12 Nov 2026). The first choice is the main one (Metal); a second is named
 * in the title and the description. Apply corrects the listing everywhere,
 * text only, a few cents.
 */
function DoubtsBox({
  group: g,
  onEdit,
}: {
  group: ItemGroup;
  onEdit: (groupId: string, patch: Partial<ListingResult>) => void;
}) {
  const l = g.listing!;
  const doubts = allDoubts(l);
  const [picked, setPicked] = useState<Record<string, string[]>>({});
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);
  if (!doubts.length && !msg) return null;

  const toggle = (field: string, option: string) =>
    setPicked((prev) => {
      const now = prev[field] ?? [];
      return { ...prev, [field]: now.includes(option) ? now.filter((o) => o !== option) : [...now, option] };
    });
  const other = async (field: string) => {
    const typed = (await requestText(`${field} — type the right value`))?.trim();
    if (typed) setPicked((prev) => ({ ...prev, [field]: [...(prev[field] ?? []), typed] }));
  };
  // "Statement? Yes / No" (15 Nov 2026): the program sets Style and the tags
  // itself, free; only big-piece words in the text need the few-cent update.
  const applyStatement = async (field: string, yes: boolean) => {
    const s = settleStatement(l, yes, g.preparation?.aspects?.find((a) => /^style$/i.test(a.name.trim())));
    setBusy(field);
    setMsg(null);
    try {
      let patch = s.patch;
      let changed = s.changed;
      let usd: number | undefined;
      if (s.facts) {
        const r = await reviseListing({ ...l, ...s.patch }, s.facts, g.preparation?.aspects);
        patch = { ...s.patch, ...r.patch };
        changed = [...new Set([...s.changed, ...r.changed])];
        usd = r.usd;
      }
      onEdit(g.id, {
        ...patch,
        doubts: (l.doubts ?? []).filter((d) => d.field.toLowerCase() !== field.toLowerCase()),
        doubts_resolved: [...new Set([...(l.doubts_resolved ?? []), field])],
      });
      setMsg({ text: `Updated: ${changed.join(" · ")}${usd ? ` · ${showCost(usd)}` : ""}` });
    } catch (e) {
      setMsg({ text: (e as Error).message, error: true });
    } finally {
      setBusy("");
    }
  };
  const apply = async (field: string) => {
    const choice = picked[field] ?? [];
    if (!choice.length) return;
    if (/^statement$/i.test(field)) return applyStatement(field, /^y/i.test(choice[0].trim()));
    // Already so everywhere: close the question, no AI call (29 Nov 2026).
    const asked = doubts.find((d) => d.field === field);
    if (alreadySettled(l, field, choice, asked?.options ?? [])) {
      onEdit(g.id, {
        doubts: (l.doubts ?? []).filter((d) => d.field.toLowerCase() !== field.toLowerCase()),
        doubts_resolved: [...new Set([...(l.doubts_resolved ?? []), field])],
      });
      setMsg({ text: `${field} is already ${choice[0]} everywhere — nothing to change · free` });
      return;
    }
    const facts =
      choice.length === 1
        ? `${field}: ${choice[0]}. Use exactly this in the item specifics, the title and the description.`
        : `${field}: ${choice[0]} is the main one — it goes in ${field}${/metal/i.test(field) ? " and Base Metal" : ""}. The item also has ${choice
            .slice(1)
            .join(" and ")} — name it in the title and the description too. Use exactly these words.`;
    setBusy(field);
    setMsg(null);
    try {
      const r = await reviseListing(l, facts, g.preparation?.aspects);
      onEdit(g.id, {
        ...r.patch,
        doubts: (l.doubts ?? []).filter((d) => d.field.toLowerCase() !== field.toLowerCase()),
        doubts_resolved: [...new Set([...(l.doubts_resolved ?? []), field])],
      });
      setMsg({
        text: r.changed.length
          ? `Updated: ${r.changed.join(" · ")}${r.usd ? ` · ${showCost(r.usd)}` : ""}`
          : `Nothing needed to change${r.usd ? ` · ${showCost(r.usd)}` : ""}`,
      });
    } catch (e) {
      setMsg({ text: (e as Error).message, error: true });
    } finally {
      setBusy("");
    }
  };

  return (
    <div className="doubts-box">
      {doubts.map((d) => {
        const sel = picked[d.field] ?? [];
        return (
          <div key={d.field} className="doubt">
            <span>
              <b>Not sure — {d.field}:</b> {d.why}
            </span>
            <div className="doubt-options">
              {[...d.options, ...sel.filter((o) => !d.options.includes(o))].map((o) => {
                const at = sel.indexOf(o);
                return (
                  <button
                    key={o}
                    type="button"
                    className={`btn btn-small${at >= 0 ? " picked" : ""}`}
                    aria-pressed={at >= 0}
                    disabled={Boolean(busy)}
                    onClick={() => toggle(d.field, o)}
                  >
                    {at >= 0 ? `${at + 1}. ` : ""}
                    {o}
                  </button>
                );
              })}
              <button type="button" className="btn btn-small" disabled={Boolean(busy)} onClick={() => void other(d.field)}>
                Other…
              </button>
              <button
                type="button"
                className="btn btn-small btn-apply"
                disabled={!sel.length || Boolean(busy)}
                onClick={() => void apply(d.field)}
              >
                {busy === d.field ? (
                  <>
                    <span className="spinner small" aria-hidden="true" /> Updating…
                  </>
                ) : (
                  "Apply"
                )}
              </button>
            </div>
          </div>
        );
      })}
      {msg && <p className={`hint${msg.error ? " warn" : ""}`}>{msg.text}</p>}
    </div>
  );
}

/** What the online search found, what it changed, where from (12 Nov 2026). */
function LookupBox({ lookup: r }: { lookup: ProductLookup }) {
  const links = (xs: LookupLink[] | undefined) =>
    (xs ?? []).map((x, i) => (
      <span key={x.url}>
        {i ? " · " : ""}
        <a href={x.url} target="_blank" rel="noopener noreferrer">
          {x.title || hostOf(x.url)} ↗
        </a>
      </span>
    ));
  const cost = r.usd ? ` · ${showCost(r.usd)}` : "";
  return (
    <div className={`lookup-box ${r.status}`}>
      {r.status === "found" && r.source && (
        <p>
          <b>Found online:</b>{" "}
          {r.source.url ? (
            <a href={r.source.url} target="_blank" rel="noopener noreferrer">
              {r.product_name || r.source.title} — {r.source.site} ↗
            </a>
          ) : (
            // The page would not open for a check, so no link she cannot open (12 Dec 2026).
            <span>
              {r.product_name || r.source.title} — {r.source.site} (the page did not open for a check, so no link)
            </span>
          )}
          {r.changed?.length ? ` · Updated: ${r.changed.join(" · ")}` : " · Nothing needed to change"}
          {cost}
        </p>
      )}
      {r.status === "similar" && (
        <p>
          <b>Not found exactly online.</b> Similar (not used): {links(r.similar)}
          {cost}
        </p>
      )}
      {r.status === "not_found" && (
        <p>
          <b>Not found online.</b>
          {cost}
        </p>
      )}
      {r.status === "skipped" && (
        <p className="hint">
          {r.brandOff
            ? "Paid online search is off for this brand — it runs only for Pandora."
            : "Not searched online — there was no brand when it was written."}
        </p>
      )}
      {r.status === "error" && <p className="warn">Online search did not work: {r.error}</p>}
    </div>
  );
}

/** "Save draft" at the bottom of the draft, then "Saved ✓" (12 Nov 2026; called
 *  "Save to History" until 24 Dec 2026, when History became the items on eBay). */
function SaveToHistory({ onSave }: { onSave: () => Promise<boolean> }) {
  const [state, setState] = useState<"" | "saving" | "saved" | "failed">("");
  return (
    <div className="draft-save">
      <button
        type="button"
        className="btn"
        disabled={state === "saving"}
        onClick={async () => {
          setState("saving");
          setState((await onSave()) ? "saved" : "failed");
        }}
      >
        {state === "saving" ? (
          <>
            <span className="spinner small" aria-hidden="true" /> Saving…
          </>
        ) : (
          "Save draft"
        )}
      </button>
      {state === "saved" && <span className="saved-mark">Saved ✓</span>}
      {state === "failed" && <span className="hint warn">Not saved — check your internet.</span>}
    </div>
  );
}
