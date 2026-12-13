"use client";
// One photo, big, over the whole page: ‹ › and the ← → keys go through the
// item's photos, ✕ or Esc closes (Olya, 13 Dec 2026: "нажимаю фотографию, она
// не кликается ... чтобы она кликнулась и увеличилась, и чтобы я по ней могла
// еще пролистать"). Used on the photo screen, the items board and the draft.
//
// It is drawn straight into <body>, outside the draft's <fieldset>: that
// fieldset is switched off while eBay work runs or after posting, and it
// switched off these buttons too, so the photo would not open or turn.

import { useEffect, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import type { Photo } from "@/lib/types";

/** The biggest copy of a photo the page has. */
export function bigPhotoSrc(p: Photo): string {
  return p.uploadData ? `data:${p.mediaType};base64,${p.uploadData}` : p.previewUrl;
}

/** Click or Enter/Space on a thumbnail opens it (keyboard too). */
export function openOnKey(open: () => void) {
  return (e: KeyboardEvent) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      open();
    }
  };
}

export function PhotoViewer({
  photos,
  index,
  onIndex,
  onClose,
}: {
  photos: Photo[];
  index: number | null;
  onIndex: (i: number) => void;
  onClose: () => void;
}) {
  const open = index !== null && index >= 0 && index < photos.length;
  const count = photos.length;

  useEffect(() => {
    if (!open) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      } else if (e.key === "ArrowRight" && index! < count - 1) {
        e.preventDefault();
        onIndex(index! + 1);
      } else if (e.key === "ArrowLeft" && index! > 0) {
        e.preventDefault();
        onIndex(index! - 1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, index, count, onIndex, onClose]);

  // A photo that was removed while open: close instead of showing nothing.
  useEffect(() => {
    if (index !== null && !open) onClose();
  }, [index, open, onClose]);

  const [zoomIn, setZoomIn] = useState(false);
  useEffect(() => setZoomIn(false), [index]);

  if (!open || typeof document === "undefined") return null;
  const p = photos[index!];

  return createPortal(
    <div className="zoom" role="dialog" aria-modal="true" aria-label={`Photo ${index! + 1} of ${count}`} onClick={onClose}>
      <button
        type="button"
        className="zoom-close"
        aria-label="Close"
        title="Close (Esc)"
        onClick={(e) => {
          e.stopPropagation();
          onClose();
        }}
      >
        ✕
      </button>
      {index! > 0 && (
        <button
          type="button"
          className="zoom-arrow left"
          aria-label="Previous photo"
          onClick={(e) => {
            e.stopPropagation();
            onIndex(index! - 1);
          }}
        >
          <svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true">
            <path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      )}
      {index! < count - 1 && (
        <button
          type="button"
          className="zoom-arrow right"
          aria-label="Next photo"
          onClick={(e) => {
            e.stopPropagation();
            onIndex(index! + 1);
          }}
        >
          <svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true">
            <path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      )}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        key={p.id}
        src={bigPhotoSrc(p)}
        alt={`Photo ${index! + 1}`}
        className={zoomIn ? "zoom-in" : undefined}
        draggable={false}
        onClick={(e) => {
          e.stopPropagation();
          setZoomIn((z) => !z);
        }}
      />
      <p>
        Photo {index! + 1} of {count} · click the photo to zoom in · ← → for the next · ✕ or Esc to close
      </p>
    </div>,
    document.body,
  );
}
