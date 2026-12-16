import { trackWrites } from "./cloud-dirty";
import type { ItemGroup, Photo } from "./types";
export interface WorkspaceDraft {
  version: 1;
  photos: Photo[];
  groups: ItemGroup[];
  orphanIds: string[];
  /** Photos erased with "Уже на eBay, стереть всё": never shown again (16 Dec 2026). */
  erasedPhotoIds?: string[];
  /** Drafts deleted with "Удалить черновик": never come back (16 Dec 2026). */
  deletedGroupIds?: string[];
  binPrefix: string;
  skuStart: number;
  step: "upload" | "review" | "listings";
  updatedAt: number;
}
const DB = "listing-writer-drafts";
/** The database exactly as the browser has it — for the cloud sync itself. */
export function openRawDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore("workspace");
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
/**
 * The database for the rest of the program. Every key it writes or deletes is
 * noted, so the cloud sync sends exactly what changed (11 Nov 2026).
 */
export async function openDb(): Promise<IDBDatabase> {
  return trackWrites(await openRawDb());
}
/**
 * The status an item comes back with after the page was closed: work that
 * was running is not running any more. One waiting for the cheap queue goes
 * back to waiting — its answer is kept there for 29 days, so nothing is lost;
 * one that was still being put into the queue is written again (18 Nov 2026).
 */
export function restoredStatus(
  g: Pick<ItemGroup, "status" | "queue"> & Partial<Pick<ItemGroup, "listing">>,
): ItemGroup["status"] {
  // A writing that failed never replaced the text: the draft shows that text
  // again, not the error (Olya, 16 Dec 2026: "мне нужно, чтобы вернулись мои
  // листинги" — a failed Re-analyze hid her box's listing).
  if (g.status === "writing" && g.queue) return "queued";
  if (g.listing?.title && (g.status === "error" || g.status === "writing")) return "done";
  if (g.status === "writing") return "idle";
  if (g.status === "queued" && !g.queue) return "idle";
  return g.status;
}
export async function loadDraft(): Promise<WorkspaceDraft | null> {
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const r = db
        .transaction("workspace")
        .objectStore("workspace")
        .get("current");
      r.onsuccess = () => {
        const d = r.result;
        if (!d) {
          resolve(null);
          return;
        }
        if (
          d.version !== 1 ||
          !Array.isArray(d.photos) ||
          !Array.isArray(d.groups)
        ) {
          reject(new Error("Saved draft version cannot be restored."));
          return;
        }
        d.groups = d.groups.map((g: ItemGroup) => ({
          ...g,
          status: restoredStatus(g),
          error: restoredStatus(g) === "done" ? undefined : g.error,
          postStatus: g.postStatus === "posting" ? "error" : g.postStatus,
          postError:
            g.postStatus === "posting"
              ? "Publication was interrupted. Retry to check eBay before posting again."
              : g.postError,
        }));
        resolve(d);
      };
      r.onerror = () => reject(r.error);
    });
  } finally {
    db.close();
  }
}
/**
 * A photo as it is kept in the browser's storage: never a link to a file on
 * the computer. A photo picked from a folder used to keep that file itself, so
 * moving the folder before posting broke every save ("Failed to write blobs",
 * 11 Nov 2026). The program has its own copies (the eBay-size JPEG and the
 * analysis copy), so the link to the file is simply dropped (12 Dec 2026).
 */
export function storablePhoto(p: Photo): Photo {
  if (typeof File !== "undefined" && p.original instanceof File) {
    const { original: _file, ...rest } = p;
    void _file;
    return rest;
  }
  return p;
}

let queue: Promise<void> = Promise.resolve();
export function saveDraft(draft: WorkspaceDraft): Promise<void> {
  queue = queue
    .catch(() => {})
    .then(async () => {
      const db = await openDb();
      try {
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction("workspace", "readwrite");
          tx.objectStore("workspace").put(
            { ...draft, photos: draft.photos.map(storablePhoto) },
            "current",
          );
          tx.oncomplete = () => resolve();
          tx.onabort = () => reject(tx.error);
          tx.onerror = () => reject(tx.error);
        });
      } finally {
        db.close();
      }
    });
  return queue;
}
