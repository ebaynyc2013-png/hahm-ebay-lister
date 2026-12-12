"use client";
import { useEffect, useState } from "react";
import { CopyButton } from "./CopyButton";
import {
  MISTAKE_LOG_EVENT,
  loadMistakes,
  mistakesText,
  removeMistake,
  type ListerMistake,
} from "@/lib/mistake-log";

/**
 * "Lister mistakes to fix" (12 Dec 2026): what she noted with "The lister
 * made a mistake" on a draft. Free; read later to fix the rules. Copy all
 * sends the list as text; a fixed one is removed here.
 */
export function MistakeLogPanel() {
  const [list, setList] = useState<ListerMistake[]>([]);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const load = () =>
      void loadMistakes()
        .then(setList)
        .catch(() => setError("The list could not be read on this device."));
    load();
    window.addEventListener(MISTAKE_LOG_EVENT, load);
    return () => window.removeEventListener(MISTAKE_LOG_EVENT, load);
  }, []);

  return (
    <section className="history-panel" aria-label="Lister mistakes to fix">
      <details>
        <summary>📝 Lister mistakes to fix — {list.length}</summary>
        <p className="history-hint">
          What you noted with “The lister made a mistake” on a draft. Free —
          nothing is sent to the AI. We use this list to fix the rules.
        </p>
        {error && (
          <p className="history-error" role="alert">
            {error}
          </p>
        )}
        {!list.length ? (
          <p className="history-hint">Nothing yet.</p>
        ) : (
          <>
            <CopyButton text={mistakesText(list)} label="the list" />
            <ul className="history-list">
              {list.map((m) => (
                <li key={m.id} className="history-item">
                  <div className="history-text">
                    <strong>{m.text}</strong>
                    <span className="history-meta">
                      {m.title || "(no title)"}
                      {m.sku ? ` · SKU ${m.sku}` : ""} · {new Date(m.savedAt).toLocaleDateString()}
                    </span>
                    <span className="history-actions">
                      {confirming === m.id ? (
                        <>
                          <span>Remove this?</span>
                          <button
                            type="button"
                            className="history-danger"
                            onClick={() => {
                              setConfirming(null);
                              void removeMistake(m.id).catch((e) => setError((e as Error).message));
                            }}
                          >
                            Yes, remove
                          </button>
                          <button type="button" onClick={() => setConfirming(null)}>
                            Keep it
                          </button>
                        </>
                      ) : (
                        <button type="button" onClick={() => setConfirming(m.id)}>
                          Remove
                        </button>
                      )}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </details>
    </section>
  );
}
