"use client";
import { useState } from "react";
import type { HistoryEntry } from "@/lib/history-store";
import { ConfirmWindow } from "./ConfirmWindow";
import { canErase } from "@/lib/erase-card";

interface Props {
  entries: HistoryEntry[];
  /** The card being returned right now, if any. */
  busyId?: string;
  error?: string;
  onReturn: (entry: HistoryEntry) => void;
  onDelete: (entry: HistoryEntry) => void;
  /** "Уже на eBay, стереть всё": the card and its photos, here and in the cloud. */
  onErase: (entry: HistoryEntry) => void;
  /** A line about what was just erased. */
  note?: string;
}

/**
 * Cards that have left the work screen. Each one can come back to work with
 * its fields and photos, be deleted from History, or — only a card marked
 * Published on eBay — be erased for good with its photos, here and in the
 * cloud (Olya, 16 Dec 2026). Both ask Да / Нет first in a window that is part of the page
 * (a browser confirm() dialog would freeze automated sessions).
 */
export function HistoryPanel({ entries, busyId, error, onReturn, onDelete, onErase, note }: Props) {
  const [asking, setAsking] = useState<{ id: string; kind: "delete" | "erase" } | null>(null);
  if (!entries.length && !error && !note) return null;
  const askingEntry = asking ? entries.find((e) => e.id === asking.id) : undefined;
  return (
    <section className="history-panel" aria-label="History">
      <details>
        <summary>
          🗂 History — {entries.length} saved{" "}
          {entries.length === 1 ? "card" : "cards"}
        </summary>
        <p className="history-hint">
          Every written listing is kept here on this computer after it leaves
          the work screen. Cards not yet on eBay keep their full photos, so you
          can return them to work, finish and publish them.
        </p>
        {note && <p className="history-note" role="status">{note}</p>}
        {error && (
          <p className="history-error" role="alert">
            {error}
          </p>
        )}
        <ul className="history-list">
          {entries.map((e) => (
            <li key={e.id} className="history-item">
              {e.thumb ? (
                <img className="history-thumb" src={e.thumb} alt="" />
              ) : (
                <span className="history-thumb" aria-hidden="true" />
              )}
              <div className="history-text">
                <strong>{e.group.listing?.title || e.group.name}</strong>
                <span className="history-meta">
                  {e.published ? (
                    <>
                      ✅ Published on eBay
                      {e.group.listingId && (
                        <>
                          {" · "}
                          <a
                            href={`https://www.ebay.com/itm/${e.group.listingId}`}
                            target="_blank"
                            rel="noreferrer"
                          >
                            open on eBay
                          </a>
                        </>
                      )}
                    </>
                  ) : (
                    "Not published yet"
                  )}
                  {" · saved "}
                  {new Date(e.savedAt).toLocaleString()}
                </span>
                <span className="history-actions">
                  <button
                    type="button"
                    className="history-return"
                    disabled={busyId === e.id}
                    onClick={() => onReturn(e)}
                  >
                    {busyId === e.id ? "Returning…" : "↩ Return to work"}
                  </button>
                  {/* Only for a card on eBay, so an item not yet posted is
                      never erased by mistake (Olya, 16 Dec 2026). */}
                  {canErase(e) && (
                    <button
                      type="button"
                      className="history-erase"
                      onClick={() => setAsking({ id: e.id, kind: "erase" })}
                    >
                      Уже на eBay, стереть всё
                    </button>
                  )}
                  <button type="button" onClick={() => setAsking({ id: e.id, kind: "delete" })}>
                    Delete
                  </button>
                </span>
              </div>
            </li>
          ))}
        </ul>
      </details>
      {asking && askingEntry && (
        <ConfirmWindow
          question={
            asking.kind === "erase"
              ? "Вы точно хотите это стереть навсегда?"
              : "Вы точно хотите удалить эту карточку из History?"
          }
          detail={
            asking.kind === "erase"
              ? `«${askingEntry.group.listing?.title || askingEntry.group.name}»: описание и фото сотрутся из листера и из облака. Вернуть их будет нельзя.`
              : `«${askingEntry.group.listing?.title || askingEntry.group.name}»`
          }
          onYes={() => {
            const { kind } = asking;
            setAsking(null);
            if (kind === "erase" && canErase(askingEntry)) onErase(askingEntry);
            else if (kind === "delete") onDelete(askingEntry);
          }}
          onNo={() => setAsking(null)}
        />
      )}
    </section>
  );
}
