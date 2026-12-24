"use client";
import { useState } from "react";
import type { HistoryEntry } from "@/lib/history-store";
import { draftStateText, type DraftRow } from "@/lib/work-screen";
import { ConfirmWindow } from "./ConfirmWindow";

type Row = DraftRow<HistoryEntry>;

interface Props {
  rows: Row[];
  /** False until the saved cards are read: no count is shown before that. */
  ready: boolean;
  open: boolean;
  onToggle: () => void;
  /** The small picture of a row's cover photo. */
  thumbOf: (row: Row) => string | undefined;
  /** The card being opened right now, if any. */
  busyId?: string;
  error?: string;
  onOpen: (row: Row) => void;
  onDelete: (entry: HistoryEntry) => void;
}

/**
 * The big "Drafts" button at the top of every screen, above the photos, and
 * under it the list of everything not on eBay yet (Olya, 24 Dec 2026: the
 * button was "tiny, after the photos"). One click on an item opens it.
 */
export function DraftsButton({ rows, ready, open, onToggle, thumbOf, busyId, error, onOpen, onDelete }: Props) {
  const [askingId, setAskingId] = useState<string>();
  const asking = rows.find((r) => r.id === askingId);
  const title = (r: Row) => r.group.listing?.title || r.group.name;
  return (
    <section className="drafts-top" aria-label="Drafts">
      <button
        type="button"
        className="drafts-button"
        aria-expanded={open}
        onClick={onToggle}
      >
        <span aria-hidden="true">📝</span> Drafts
        {ready && <span className="drafts-count">{rows.length}</span>}
        <span className="drafts-arrow" aria-hidden="true">
          {open ? "▲" : "▼"}
        </span>
      </button>
      {error && (
        <p className="history-error" role="alert">
          {error}
        </p>
      )}
      {open && (
        <div className="drafts-list">
          <p className="history-hint">
            {rows.length
              ? "Everything not on eBay yet. Click an item to open it."
              : ready
                ? "No drafts. Items already on eBay are in History, at the bottom of the page."
                : "Reading your drafts…"}
          </p>
          <ul className="history-list">
            {rows.map((r) => {
              const thumb = thumbOf(r);
              return (
                <li key={r.id} className="history-item">
                  <button
                    type="button"
                    className="drafts-open"
                    disabled={Boolean(busyId)}
                    onClick={() => onOpen(r)}
                  >
                    {thumb ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img className="history-thumb" src={thumb} alt="" />
                    ) : (
                      <span className="history-thumb" aria-hidden="true" />
                    )}
                    <span className="history-text">
                      <strong>{title(r)}</strong>
                      <span className="history-meta">
                        {busyId === r.id ? "Opening…" : draftStateText(r.group, r.onScreen)}
                        {r.card && ` · saved ${new Date(r.card.savedAt).toLocaleString()}`}
                      </span>
                    </span>
                  </button>
                  {/* The same Delete these cards had in History. An item on
                      the drafts screen is deleted there. */}
                  {!r.onScreen && r.card && (
                    <span className="history-actions">
                      <button type="button" disabled={Boolean(busyId)} onClick={() => setAskingId(r.id)}>
                        Delete
                      </button>
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
      {asking?.card && !asking.onScreen && (
        <ConfirmWindow
          question="Вы точно хотите удалить этот черновик?"
          detail={`«${title(asking)}»`}
          onYes={() => {
            const { card } = asking;
            setAskingId(undefined);
            if (card) onDelete(card);
          }}
          onNo={() => setAskingId(undefined)}
        />
      )}
    </section>
  );
}
