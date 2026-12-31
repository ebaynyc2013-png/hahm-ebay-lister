import { openDb } from "./draft-store";
import { isUsualField, type RememberedChoice, type UsualField } from "./shipping-defaults";

/**
 * Her own pick in the Returns, Payment or Ship from menu of a draft, kept so
 * every later draft gets it by itself (the seller, 31 Dec 2026). Saved beside
 * the drafts under "policymemory:" keys, one per option, so the cloud carries
 * them to her other browsers like the rules in listing-memory.ts. Only the
 * option's id and the time: no name, no address.
 */

const STORE = "workspace";
const PREFIX = "policymemory:";

/** The cloud takes letters, digits, "_", ".", "-" and ":" in a key. */
export const policyMemoryKey = (field: UsualField, id: string) =>
  `${PREFIX}${field}:${id.replace(/[^\w.\-]/g, "_").slice(0, 120)}`;

const isChoice = (v: unknown): v is RememberedChoice => {
  const c = v as Partial<RememberedChoice> | null;
  return (
    !!c &&
    typeof c === "object" &&
    typeof c.field === "string" &&
    isUsualField(c.field) &&
    typeof c.id === "string" &&
    c.id.length > 0 &&
    typeof c.savedAt === "number"
  );
};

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

/** She picked this option by hand: the newest pick of a menu wins. */
export async function rememberPolicyChoice(field: string, id: string): Promise<void> {
  if (!isUsualField(field) || !id) return;
  const choice: RememberedChoice = { field, id, savedAt: Date.now() };
  const db = await openDb();
  try {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(choice, policyMemoryKey(field, id));
    await finished(tx);
  } finally {
    db.close();
  }
}

/** Every pick she made in the three menus, in any order. */
export async function loadPolicyChoices(): Promise<RememberedChoice[]> {
  const db = await openDb();
  try {
    const all = (await req(
      db
        .transaction(STORE)
        .objectStore(STORE)
        .getAll(IDBKeyRange.bound(PREFIX, `${PREFIX}\uffff`)),
    )) as unknown[];
    return all.filter(isChoice);
  } finally {
    db.close();
  }
}
