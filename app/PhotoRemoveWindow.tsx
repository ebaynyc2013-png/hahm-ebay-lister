"use client";
import { useEffect, useRef } from "react";

interface Props {
  /**
   * "erase": a loose photo is gone for good, from the cloud too.
   * "take-off": a draft's photo leaves the draft and shows on the first page.
   */
  kind: "erase" | "take-off";
  /** How many photos "all" means in this place. */
  count: number;
  onOne: () => void;
  onAll: () => void;
  onCancel: () => void;
}

const WORDS = {
  erase: {
    question: "Стереть фото навсегда?",
    detail: "Из листера и из облака. Вернуть будет нельзя.",
    one: "Стереть это фото",
    all: "Стереть все фото",
  },
  "take-off": {
    question: "Убрать фото из черновика?",
    detail: "Фото не сотрутся, они вернутся на первую страницу.",
    one: "Убрать это фото",
    all: "Убрать все фото",
  },
};

/**
 * The window the × on a photo opens (Olya, 23 Dec 2026, after Vendoo's):
 * this one photo, all the photos of this place, or cancel. "All" says how
 * many, and is not shown when there is only one. As in ConfirmWindow, the
 * safe button has focus, and Escape or a click outside means cancel.
 */
export function PhotoRemoveWindow({ kind, count, onOne, onAll, onCancel }: Props) {
  const words = WORDS[kind];
  const cancelRef = useRef<HTMLButtonElement>(null);
  const cancel = useRef(onCancel);
  cancel.current = onCancel;
  useEffect(() => {
    cancelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") cancel.current();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);
  return (
    <div className="confirm-backdrop" onClick={onCancel}>
      <div
        className="confirm-window photo-remove-window"
        role="dialog"
        aria-modal="true"
        aria-label={words.question}
        onClick={(e) => e.stopPropagation()}
      >
        <p className="confirm-question">{words.question}</p>
        <p className="confirm-detail">{words.detail}</p>
        <div className="confirm-buttons">
          <button type="button" className="confirm-yes" onClick={onOne}>
            {words.one}
          </button>
          {count > 1 && (
            <button type="button" className="confirm-yes" onClick={onAll}>
              {words.all} ({count})
            </button>
          )}
          <button type="button" className="confirm-no" ref={cancelRef} onClick={onCancel}>
            Отмена
          </button>
        </div>
      </div>
    </div>
  );
}
