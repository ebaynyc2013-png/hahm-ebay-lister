"use client";
import { useEffect, useState } from "react";

/**
 * Copying must never fail in silence (the seller, 10 Dec 2026: the tag copy
 * buttons "do not press"). Chrome refuses the modern clipboard in some
 * windows, so there is a second way — a hidden box and the old copy command —
 * and when both fail the button says so instead of looking dead.
 */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    /* blocked — try the old way below */
  }
  try {
    const box = document.createElement("textarea");
    box.value = text;
    box.setAttribute("readonly", "");
    box.style.cssText = "position:fixed;top:0;left:0;opacity:0;pointer-events:none";
    document.body.appendChild(box);
    box.select();
    box.setSelectionRange(0, text.length);
    const ok = document.execCommand("copy");
    box.remove();
    return ok;
  } catch {
    return false;
  }
}

export function CopyButton({ text, label }: { text: string; label: string }) {
  const [state, setState] = useState<"" | "copied" | "failed">("");
  useEffect(() => {
    if (!state) return;
    const t = setTimeout(() => setState(""), state === "copied" ? 1600 : 6000);
    return () => clearTimeout(t);
  }, [state]);
  return (
    <>
      <button
        type="button"
        className="btn-ghost"
        // Keep the focus where it is: the box below loses it on a press, and
        // the re-drawing that follows used to move the button under the mouse.
        onMouseDown={(e) => e.preventDefault()}
        onClick={async () => setState((await copyText(text)) ? "copied" : "failed")}
      >
        {state === "copied" ? "✓ Copied" : `📋 Copy ${label}`}
      </button>
      {state === "failed" && (
        <span className="field-note warn" role="alert">
          ⚠️ This browser would not let the page copy. Select the line and press Ctrl+C.
        </span>
      )}
    </>
  );
}
