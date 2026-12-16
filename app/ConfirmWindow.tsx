"use client";
import { useEffect, useRef } from "react";

interface Props {
  /** The question, e.g. «Вы точно хотите это стереть навсегда?» */
  question: string;
  /** One more line under the question, if needed. */
  detail?: string;
  onYes: () => void;
  onNo: () => void;
}

/**
 * A window over the page that asks Да / Нет before something is removed
 * (Olya, 16 Dec 2026: "If I press Delete by mistake, a window should ask:
 * are you sure? with yes or no"). It is part of the page, not the browser's
 * own pop-up, which would freeze automated sessions. Нет is the button that
 * has focus, and Escape or a click outside the window also means Нет.
 */
export function ConfirmWindow({ question, detail, onYes, onNo }: Props) {
  const noRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    noRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onNo();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onNo]);
  return (
    <div className="confirm-backdrop" onClick={onNo}>
      <div
        className="confirm-window"
        role="dialog"
        aria-modal="true"
        aria-label={question}
        onClick={(e) => e.stopPropagation()}
      >
        <p className="confirm-question">{question}</p>
        {detail && <p className="confirm-detail">{detail}</p>}
        <div className="confirm-buttons">
          <button type="button" className="confirm-yes" onClick={onYes}>
            Да
          </button>
          <button type="button" className="confirm-no" ref={noRef} onClick={onNo}>
            Нет
          </button>
        </div>
      </div>
    </div>
  );
}
