import { openDb } from "./draft-store";

/**
 * "The lister made a mistake" (12 Dec 2026): the seller writes down what the
 * lister got wrong on a draft, free — no AI. The list is kept beside the
 * drafts under "mistake:" keys (the cloud carries it to her other devices)
 * and read later to fix the rules. Text only, never photos.
 */

const STORE = "workspace";
const KEY = "mistake:";

export const MISTAKE_LOG_EVENT = "mistake-log-changed";

export interface ListerMistake {
  id: string;
  /** What she wrote. */
  text: string;
  /** The draft it was about, as it read then. */
  title: string;
  sku: string;
  category: string;
  savedAt: number;
}

const range = (k: string) => IDBKeyRange.bound(k, `${k}￿`);

function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

function finished(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
    tx.onerror = () => reject(tx.error);
  });
}

function changed() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(MISTAKE_LOG_EVENT));
}

export async function logMistake(m: {
  text: string;
  title?: string;
  sku?: string;
  category?: string;
}): Promise<ListerMistake | null> {
  const text = m.text.replace(/\s+/g, " ").trim().slice(0, 2000);
  if (!text) return null;
  const now = Date.now();
  const entry: ListerMistake = {
    id: `${now.toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    text,
    title: (m.title ?? "").trim().slice(0, 120),
    sku: (m.sku ?? "").trim().slice(0, 60),
    category: (m.category ?? "").trim().slice(0, 200),
    savedAt: now,
  };
  const db = await openDb();
  try {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(entry, KEY + entry.id);
    await finished(tx);
  } finally {
    db.close();
  }
  changed();
  return entry;
}

/** Every mistake written down, newest first. */
export async function loadMistakes(): Promise<ListerMistake[]> {
  const db = await openDb();
  try {
    const all = (await req(db.transaction(STORE).objectStore(STORE).getAll(range(KEY)))) as ListerMistake[];
    return all.sort((a, b) => b.savedAt - a.savedAt);
  } finally {
    db.close();
  }
}

export async function removeMistake(id: string): Promise<void> {
  const db = await openDb();
  try {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).delete(KEY + id);
    await finished(tx);
  } finally {
    db.close();
  }
  changed();
}

/** The whole list as plain text, to copy and send. */
export function mistakesText(list: readonly ListerMistake[]): string {
  return list
    .map(
      (m, i) =>
        `${i + 1}. ${m.text}\n   Draft: ${m.title || "(no title)"}${m.sku ? ` · SKU ${m.sku}` : ""}${
          m.category ? ` · ${m.category}` : ""
        } · ${new Date(m.savedAt).toLocaleDateString()}`,
    )
    .join("\n");
}
