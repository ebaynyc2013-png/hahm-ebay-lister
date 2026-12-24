import { trackWrites } from "./cloud-dirty";
import type { ItemGroup, Photo } from "./types";
import { isEmptyWorkScreen } from "./cloud-records";
import { restoredGroup, withoutErasedItems, workMark } from "./work-merge";
export { restoredStatus } from "./work-merge";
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
          saved = { mark: EMPTY, step: undefined };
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
        d.groups = d.groups.map(restoredGroup);
        remember(d);
        // Not noted as saved: the page saves it, and the other browsers follow.
        resolve(withoutErasedItems(d));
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

// What the browser's storage says now, as far as this page knows. Saving the
// very same work is not a change (Olya, 23 Dec 2026): opening the lister in a
// browser she had not used for days saved its old screen again, stamped as
// new, and the cloud sync then sent the old drafts over the newer ones.
const EMPTY = "empty";
let saved: { mark: string; step: unknown } | undefined;
const markOf = (d: unknown) => (!d || (isEmptyWorkScreen(d) && !hasMarks(d)) ? EMPTY : workMark(d));
const hasMarks = (d: unknown) => {
  const w = d as Partial<WorkspaceDraft>;
  return Boolean(w.erasedPhotoIds?.length || w.deletedGroupIds?.length || w.binPrefix || w.skuStart);
};
function remember(d: WorkspaceDraft): void {
  saved = { mark: markOf(d), step: d.step };
}
/** The cloud sync wrote the work screen itself: look at the storage again. */
export function forgetSavedWork(): void {
  saved = undefined;
}

let queue: Promise<void> = Promise.resolve();
export function saveDraft(draft: WorkspaceDraft): Promise<void> {
  queue = queue
    .catch(() => {})
    .then(async () => {
      const mark = markOf(draft);
      const raw = await openRawDb();
      try {
        if (!saved) {
          const now = await new Promise<WorkspaceDraft | undefined>((resolve, reject) => {
            const r = raw.transaction("workspace").objectStore("workspace").get("current");
            r.onsuccess = () => resolve(r.result);
            r.onerror = () => reject(r.error);
          });
          saved = { mark: markOf(now), step: now?.step };
        }
        const same = saved.mark === mark;
        if (same && saved.step === draft.step) return;
        // Only the open page changed: kept here, and not news for the cloud.
        const db = same ? raw : trackWrites(raw);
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
        saved = { mark, step: draft.step };
      } catch (e) {
        saved = undefined;
        throw e;
      } finally {
        raw.close();
      }
    });
  return queue;
}
