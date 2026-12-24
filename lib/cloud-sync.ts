"use client";
// The lister's cloud sync (11 Nov 2026): the same work screen, History,
// learned marks and tags in every Chrome profile and on every device.
//
// The browser database stays the working copy — the lister reads and writes it
// exactly as before, so nothing slows down and nothing breaks when the network
// does. This module mirrors it:
//   pull — when the lister opens (and when it comes back into view): fetch
//          every record that changed elsewhere, with its photos;
//   push — a few seconds after anything is saved: send the changed records,
//          and any photo the cloud does not have yet.
//
//   look — every few seconds while the lister is on the screen, and at once
//          when she comes back to its window: has another browser saved
//          something? (Olya, 23 Dec 2026: Chrome and Edge must show the same.)
//
// One record per saved key. The work screen is brought together item by item
// (work-merge.ts): what changed since both browsers last agreed is kept from
// each side. A History card changed in both: the later one stays, and one that
// is on eBay always stays on eBay. A browser never writes over a revision it
// has not seen: the cloud refuses, and the browser brings that one in first.

import { accessHeaders, apiPost } from "./api-client";
import { cardPhotoIds, withNamedPhotoRefs } from "./photo-repair";
import {
  base64ToBytes,
  fingerprint,
  isEmptyWorkScreen,
  isPhotoRef,
  isWorkScreen,
  packRecord,
  photoIdsInUse,
  refsIn,
  revDeleted,
  revTime,
  unpackRecord,
  type PhotoRef,
} from "./cloud-records";
import { clearDirty, dirtyKeys, isLocalOnly, markDirty, onDirty, stampOf } from "./cloud-dirty";
import { forgetSavedWork, openRawDb } from "./draft-store";
import {
  baseOf,
  emptiedHere,
  isPostedGroup,
  mergeSince,
  saysMore,
  withPointers,
  type WorkBase,
} from "./work-merge";
import { derivedCopies } from "./resize";
import type { ItemGroup, Photo } from "./types";

const STORE = "workspace";
const META = "cloud:meta";
const WORK = "current";

interface Meta {
  v: 1;
  /** The cloud revision this browser last had for each key. */
  revs: Record<string, string>;
  /** Fingerprint of what this browser last sent or received for each key. */
  sigs: Record<string, string>;
  /** Photos known to be in the photo store. */
  photos: Record<string, 1>;
  /** Everything in this browser has been offered to the cloud once. */
  joined?: boolean;
  lastGc?: number;
  /** The cloud's work screen, as this browser last knew it, has items. */
  cloudWorkFull?: boolean;
  /** The last work screen this browser and the cloud both had. */
  workBase?: WorkBase;
  /** Photos of the work screen the cloud points at but could not give. */
  workMissing?: string[];
}

export interface SyncState {
  phase: "off" | "needsCode" | "idle" | "pulling" | "pushing" | "error";
  message: string;
}

let state: SyncState = { phase: "off", message: "" };
const watchers = new Set<(s: SyncState) => void>();
function set(s: Partial<SyncState>) {
  state = { ...state, ...s };
  watchers.forEach((w) => w(state));
}
export const syncState = () => state;

// The screen listens here: work from another profile or device arrived after
// the lister opened, and is already in this browser's database.
const changeWatchers = new Set<() => void | Promise<void>>();
export function onCloudChanges(fn: () => void | Promise<void>): () => void {
  changeWatchers.add(fn);
  return () => changeWatchers.delete(fn);
}
// Before the sync writes to this browser's database, the screen saves what she
// has typed and waits: so nothing on the screen is ever written over what just
// arrived, nor the other way round. Returns how to let it go on.
let holdScreen: (() => Promise<() => void>) | null = null;
export function onBeforeCloudWrites(fn: () => Promise<() => void>): () => void {
  holdScreen = fn;
  return () => {
    if (holdScreen === fn) holdScreen = null;
  };
}
export function onSyncState(fn: (s: SyncState) => void): () => void {
  watchers.add(fn);
  fn(state);
  return () => watchers.delete(fn);
}

// ---------- browser database ----------

function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
    tx.onerror = () => reject(tx.error);
  });
}
async function withDb<T>(fn: (db: IDBDatabase) => Promise<T>): Promise<T> {
  const db = await openRawDb();
  try {
    return await fn(db);
  } finally {
    db.close();
  }
}
const readKey = (key: string) =>
  withDb((db) => req(db.transaction(STORE).objectStore(STORE).get(key)) as Promise<unknown>);
const allKeys = () =>
  withDb(async (db) => (await req(db.transaction(STORE).objectStore(STORE).getAllKeys())).map(String));

async function readMeta(): Promise<Meta> {
  const m = (await readKey(META)) as Meta | undefined;
  return m?.v === 1 ? m : { v: 1, revs: {}, sigs: {}, photos: {} };
}
async function writeMeta(m: Meta): Promise<void> {
  await withDb(async (db) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(m, META);
    await done(tx);
  });
}

// ---------- server ----------

class CloudOff extends Error {}
class NeedsCode extends CloudOff {}

// A short trail of what the sync did, sent along with the next cloud call so
// a problem on one browser can be looked at from anywhere (test copy, 11 Nov).
const trail: string[] = [];
const browserTag = Math.random().toString(36).slice(2, 7);
export function note(msg: string): void {
  trail.push(`${new Date().toISOString().slice(11, 23)} ${browserTag} ${msg}`);
  if (trail.length > 40) trail.shift();
}

async function call(body: Record<string, unknown>): Promise<any> {
  const log = trail.splice(0);
  const res = await fetch("/api/cloud/records", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...accessHeaders() },
    body: JSON.stringify(log.length ? { ...body, log } : body),
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401) throw new NeedsCode();
  if (res.status === 503 || data?.code === "CLOUD_OFF") throw new CloudOff();
  if (!res.ok || !data?.ok) throw new Error(data?.error || `Cloud error ${res.status}`);
  return data;
}

async function uploadPhoto(p: Photo): Promise<void> {
  const b64 = p.uploadData || p.data;
  const res = await fetch(`/api/cloud/photo?id=${encodeURIComponent(p.id)}`, {
    method: "POST",
    headers: { "Content-Type": "image/jpeg", ...accessHeaders() },
    body: base64ToBytes(b64) as BodyInit,
  });
  if (!res.ok) throw new Error(`A photo could not be saved to the cloud (${res.status}).`);
}

async function blobToBase64(b: Blob): Promise<string> {
  const bytes = new Uint8Array(await b.arrayBuffer());
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000)
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

/** Which of these photos the cloud really holds. */
async function heldByCloud(ids: string[]): Promise<Set<string>> {
  const have = new Set<string>();
  for (let i = 0; i < ids.length; i += 400) {
    const got = (await call({ action: "photos", ids: ids.slice(i, i + 400) })) as { have?: string[] };
    got.have?.forEach((id) => have.add(id));
  }
  return have;
}

class PhotoGone extends Error {}
// Photos the cloud does not have: not asked for again for ten minutes.
const goneAt = new Map<string, number>();
const isGone = (id: string) => Date.now() - (goneAt.get(id) ?? 0) < 10 * 60_000;
// Photos that could not be read (no internet, storage paused), and how often.
const failedPhotos = new Map<string, number>();

async function downloadPhoto(ref: PhotoRef): Promise<Photo> {
  const res = await fetch(`/api/cloud/photo?id=${encodeURIComponent(ref.id)}`, {
    headers: accessHeaders(),
  });
  if (res.status === 404) {
    goneAt.set(ref.id, Date.now());
    throw new PhotoGone();
  }
  if (!res.ok) throw new Error(`A photo could not be read from the cloud (${res.status}).`);
  const jpeg = await res.blob();
  const { data, previewUrl } = await derivedCopies(jpeg);
  return {
    id: ref.id,
    mediaType: "image/jpeg",
    data,
    previewUrl,
    uploadData: await blobToBase64(jpeg),
    original: jpeg,
  };
}

// ---------- pull ----------

/**
 * A photo the cloud could not give back is left out, so the screen never gets
 * a photo without a picture. (A record that IS such a photo is skipped.)
 */
export function withoutMissingPhotos(v: unknown): unknown {
  if (isPhotoRef(v)) return undefined;
  if (Array.isArray(v)) return v.filter((x) => !isPhotoRef(x)).map(withoutMissingPhotos);
  if (v && typeof v === "object" && !(typeof Blob !== "undefined" && v instanceof Blob)) {
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v)) {
      const y = withoutMissingPhotos(x);
      if (y !== undefined) out[k] = y;
    }
    return out;
  }
  return v;
}

async function localPhotos(ids: string[]): Promise<Map<string, Photo>> {
  // A photo this browser already has, under any record, is not downloaded again.
  const want = new Set(ids);
  const found = new Map<string, Photo>();
  if (!want.size) return found;
  await withDb(async (db) => {
    const store = db.transaction(STORE).objectStore(STORE);
    for (const id of want) {
      const p = ((await req(store.get(`history:photo:full:${id}`))) ??
        (await req(store.get(ARRIVED + id)))) as Photo | undefined;
      if (p?.data) found.set(id, p);
    }
    const work = (await req(store.get(WORK))) as { photos?: Photo[] } | undefined;
    for (const p of work?.photos ?? []) if (want.has(p.id) && p.data && !found.has(p.id)) found.set(p.id, p);
  });
  return found;
}

// Photos that arrived wait here until the records that need them are written,
// so a lister closed halfway does not start all over (23 Dec 2026).
const ARRIVED = "cloud:photo:";
const DOWNLOADS = 4;
// Notes between browsers that no screen needs (see claimQueued).
const isSignal = (key: string) => key.startsWith("claim:");
const isCard = (key: string) => key.startsWith("history:card:");
// Records that are a photo the cloud no longer has: not fetched again at this revision.
const uselessAt = new Map<string, string>();

function changedSince(meta: Meta, revs: Record<string, string>): string[] {
  return Object.keys(revs).filter(
    (k) =>
      !isLocalOnly(k) &&
      !isSignal(k) &&
      revs[k] !== meta.revs[k] &&
      revTime(revs[k]) > revTime(meta.revs[k]) &&
      uselessAt.get(k) !== revs[k],
  );
}

interface Card {
  savedAt?: number;
  group?: ItemGroup;
}
const cardPosted = (c: unknown) => isPostedGroup((c as Card | undefined)?.group);

/**
 * Bring this browser up to date with the cloud. Returns how many records
 * changed here.
 */
export async function pull(onProgress?: (msg: string) => void): Promise<number> {
  const first = await readMeta();
  const { revs } = (await call({ action: "revs" })) as { revs: Record<string, string> };
  const changed = changedSince(first, revs);
  note(`pull changed=${changed.length}${changed.includes(WORK) ? " +current" : ""} myRev=${first.revs[WORK] ?? "-"} cloudRev=${revs[WORK] ?? "-"}`);
  if (!changed.length) return 0;

  // Deleted elsewhere: delete here too, unless changed here since.
  const deletions = changed.filter((k) => revDeleted(revs[k]));
  const updates = changed.filter((k) => !revDeleted(revs[k]));

  const values: Record<string, string | null> = {};
  for (let i = 0; i < updates.length; i += 100) {
    const got = await call({ action: "get", keys: updates.slice(i, i + 100) });
    Object.assign(values, got.values ?? {});
  }

  // Photos the incoming records need and this browser does not have.
  const refIds = new Set<string>();
  for (const k of updates) if (values[k]) refsIn(values[k]!).forEach((id) => refIds.add(id));
  const have = await localPhotos([...refIds]);
  const absent = [...refIds].filter((id) => !have.has(id));
  const held = absent.length ? await heldByCloud(absent) : new Set<string>();
  const missing = absent.filter((id) => held.has(id));
  const arrived: string[] = [];
  const unread = new Set<string>();
  let n = 0;
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(DOWNLOADS, missing.length) }, async () => {
      while (next < missing.length) {
        const id = missing[next++];
        try {
          const p = await downloadPhoto({ __photo: 1, id, mediaType: "image/jpeg" });
          have.set(id, p);
          arrived.push(id);
          failedPhotos.delete(id);
          await withDb(async (db) => {
            const tx = db.transaction(STORE, "readwrite");
            tx.objectStore(STORE).put(p, ARRIVED + id);
            await done(tx);
          }).catch(() => {}); // no room to keep it aside: it is still in memory
        } catch (e) {
          // Gone from the cloud: its record keeps the pointer. Anything else
          // (no internet) is tried again before the work screen is touched;
          // after a few tries it counts as missing, and only its pointer stays.
          if (!(e instanceof PhotoGone)) {
            const tries = (failedPhotos.get(id) ?? 0) + 1;
            failedPhotos.set(id, tries);
            if (tries < 3) unread.add(id);
          }
        }
        onProgress?.(`Bringing photos from the cloud… ${++n} of ${missing.length}`);
      }
    }),
  );
  const waits = (json: string) => unread.size > 0 && refsIn(json).some((id) => unread.has(id));

  const letGo = holdScreen && pageOpened ? await holdScreen() : () => {};
  let applied = 0;
  try {
    const meta = await readMeta();
    arrived.forEach((id) => (meta.photos[id] = 1));
    // What changed here — read as late as possible, right before writing. The
    // first time this browser meets the cloud, everything it has counts as
    // changed here: nothing of it is lost, its work screen is merged.
    const dirty = new Set(dirtyKeys());
    if (!meta.joined) for (const k of await allKeys()) if (!isLocalOnly(k)) dirty.add(k);
    const stamps = new Map([...dirty].map((k) => [k, stampOf(k)] as const));
    const sendAgain: string[] = [];
    const settled: [string, number][] = [];
    let heal = false;
    await withDb(async (db) => {
      const tx = db.transaction(STORE, "readwrite");
      const store = tx.objectStore(STORE);
      const finished = done(tx);
      finished.catch(() => {}); // told below, where it is waited for
      for (const k of deletions) {
        if (!dirty.has(k)) {
          store.delete(k);
          delete meta.sigs[k];
          applied++;
        }
        meta.revs[k] = revs[k];
      }
      // The cards first: the work screen looks at which are on eBay.
      for (const k of updates.filter((x) => x !== WORK)) {
        const json = values[k];
        if (json == null || waits(json)) continue;
        const value = withoutMissingPhotos(unpackRecord(json, (ref) => have.get(ref.id)));
        if (value === undefined) {
          uselessAt.set(k, revs[k]); // a photo record whose photo is gone
          continue;
        }
        if (isCard(k)) {
          const here = (await req(store.get(k))) as Card | undefined;
          const later = dirty.has(k) && (!here || (here.savedAt ?? 0) > ((value as Card).savedAt ?? 0));
          if (here && cardPosted(here) !== cardPosted(value) ? cardPosted(here) : later) {
            // This browser's card stays, and goes to the cloud.
            meta.revs[k] = revs[k];
            delete meta.sigs[k];
            if (here) sendAgain.push(k);
            continue;
          }
          if (dirty.has(k)) settled.push([k, stamps.get(k) ?? 0]);
        } else if (dirty.has(k)) {
          // For anything else this browser's change is sent over the cloud's.
          meta.revs[k] = revs[k];
          continue;
        }
        store.put(value, k);
        meta.revs[k] = revs[k];
        meta.sigs[k] = fingerprint(json);
        applied++;
      }
      const workJson = updates.includes(WORK) ? values[WORK] : null;
      if (workJson != null && !waits(workJson)) {
        const cloudWork = JSON.parse(workJson) as unknown;
        const here = (await req(store.get(WORK))) as unknown;
        const marks = isWorkScreen(cloudWork) && Boolean((cloudWork.deletedGroupIds as unknown[] | undefined)?.length);
        note(`pull work: here=${isEmptyWorkScreen(here) ? "empty" : "items"} dirty=${dirty.has(WORK)} cloud=${isEmptyWorkScreen(cloudWork) ? "empty" : "items"} base=${Boolean(meta.workBase)}`);
        meta.revs[WORK] = revs[WORK];
        if (isEmptyWorkScreen(cloudWork) && !marks && here && !isEmptyWorkScreen(here)) {
          // An empty screen from elsewhere never replaces the work here; this
          // browser's screen goes back to the cloud instead.
          delete meta.sigs[WORK]; // the cloud no longer has what this browser has
          delete meta.workBase;
          meta.cloudWorkFull = false;
          sendAgain.push(WORK);
          heal = true;
        } else {
          const mine = withPointers(here, meta.workMissing ?? []);
          // Not changed here, and no base noted yet: this browser's screen is
          // itself the last one both had.
          const base = meta.workBase ?? (dirty.has(WORK) ? undefined : baseOf(mine));
          let merged = mergeSince(base, mine, unpackRecord(workJson, (ref) => have.get(ref.id)));
          if (isWorkScreen(merged)) {
            // An item whose card is on eBay is on eBay on the work screen too.
            const groups: ItemGroup[] = [];
            for (const g of merged.groups) {
              const card = isPostedGroup(g)
                ? undefined
                : ((await req(store.get(`history:card:${g.id}`))) as Card | undefined);
              groups.push(cardPosted(card) ? card!.group! : g);
            }
            merged = { ...merged, groups };
            meta.workMissing = (merged as { photos: unknown[] }).photos.filter(isPhotoRef).map((p) => p.id);
          }
          store.put(withoutMissingPhotos(merged), WORK);
          forgetSavedWork();
          meta.sigs[WORK] = fingerprint(workJson);
          meta.workBase = baseOf(cloudWork);
          meta.cloudWorkFull = !isEmptyWorkScreen(cloudWork);
          if (saysMore(merged, cloudWork)) sendAgain.push(WORK);
          else if (dirty.has(WORK)) settled.push([WORK, stamps.get(WORK) ?? 0]);
          applied++;
        }
      }
      if (!unread.size) store.delete(IDBKeyRange.bound(ARRIVED, `${ARRIVED}\uffff`));
      await finished;
    });
    await writeMeta(meta);
    clearDirty(settled);
    // What this browser has and the cloud lacks goes back with the next push.
    sendAgain.forEach((k) => markDirty(k));
    note(`pull applied=${applied} heal=${heal} again=${sendAgain.length} unread=${unread.size} pageOpened=${pageOpened}`);
    // The screen shows what is in this browser's database: tell it, and let it
    // save again only once it shows what just arrived.
    if (applied && pageOpened)
      await Promise.all([...changeWatchers].map(async (w) => w())).catch(() => {});
  } finally {
    letGo();
  }
  if (unread.size) throw new Error("Some photos could not be read from the cloud yet.");
  return applied;
}

// ---------- push ----------

const BATCH_CHARS = 3_000_000; // under Vercel's 4.5 MB request limit

/** Send everything changed here. Returns how many records were sent. */
export async function push(onProgress?: (msg: string) => void, pulledFirst = false, tries = 0): Promise<number> {
  const meta = await readMeta();
  const present = new Set((await allKeys()).filter((k) => !isLocalOnly(k)));
  // First time in this browser: offer everything it has.
  const keys = meta.joined ? dirtyKeys() : [...new Set([...present, ...dirtyKeys()])];
  // The work screen changed in the cloud since this browser last saw it:
  // bring that in (merged) before sending, so one screen never wipes another.
  if (!pulledFirst && keys.includes(WORK)) {
    const { revs } = (await call({ action: "revs" })) as { revs: Record<string, string> };
    if (revs[WORK] && revs[WORK] !== meta.revs[WORK]) {
      await pull(onProgress);
      return push(onProgress, true, tries);
    }
  }
  if (!keys.length) {
    if (!meta.joined) {
      meta.joined = true;
      await writeMeta(meta);
    }
    return 0;
  }

  const stamps = keys.map((k) => [k, stampOf(k)] as [string, number]);
  let refetchWork = false;
  const puts: { key: string; value: string; base: string; emptied?: boolean }[] = [];
  const stale = new Set<string>();
  const deletes: string[] = [];
  const photos = new Map<string, Photo>();
  for (const k of keys) {
    if (!present.has(k)) {
      if (meta.revs[k] && !revDeleted(meta.revs[k])) deletes.push(k);
      continue;
    }
    const value = k === WORK ? withPointers(await readKey(k), meta.workMissing ?? []) : await readKey(k);
    // She deleted the last item herself: then an empty screen is the work.
    const emptied = k === WORK && emptiedHere(value, meta.workBase);
    // An empty work screen (a browser that just opened) is never sent over a
    // cloud screen that has items.
    if (k === WORK) note(`push work: here=${isEmptyWorkScreen(value) ? "empty" : "items"} cloudFull=${meta.cloudWorkFull}`);
    if (k === WORK && isEmptyWorkScreen(value) && meta.cloudWorkFull && !emptied) {
      // ...and the cloud's screen is brought back here instead.
      delete meta.revs[k];
      delete meta.workBase;
      refetchWork = true;
      continue;
    }
    const packed = packRecord(value);
    const inside = packed.photos;
    // The work screen keeps a pointer to every photo it names, even one this
    // browser has no copy of (Olya, 16 Dec 2026: the cloud's screen named 44
    // photos it no longer pointed at, so no browser could fetch them).
    const json = k === WORK ? withNamedPhotoRefs(packed.json) : packed.json;
    const sig = fingerprint(json);
    if (meta.sigs[k] === sig && meta.revs[k]) continue; // same as the cloud has
    inside.forEach((p, id) => photos.set(id, p));
    puts.push({ key: k, value: json, base: meta.revs[k] ?? "", ...(emptied ? { emptied } : {}) });
  }

  // Photos first, so no record ever points at a photo the cloud lacks.
  const toSend = [...photos.values()].filter((p) => !meta.photos[p.id]);
  let n = 0;
  for (const p of toSend) {
    onProgress?.(`Saving photos to the cloud… ${++n} of ${toSend.length}`);
    await uploadPhoto(p);
    meta.photos[p.id] = 1;
    if (n % 10 === 0) await writeMeta(meta); // progress survives a closed tab
  }

  let batch: typeof puts = [];
  let size = 0;
  const flush = async () => {
    if (!batch.length) return;
    const { revs, refused, stale: old } = (await call({ action: "put", items: batch })) as {
      revs: Record<string, string>;
      refused?: string[];
      stale?: string[];
    };
    // Another browser saved these since: nothing was written. Its copy is
    // brought in below, then this browser's change is sent.
    old?.forEach((k) => stale.add(k));
    for (const k of refused ?? []) {
      // The cloud kept its work screen with items: bring it back here.
      delete meta.revs[k];
      delete meta.sigs[k];
      delete meta.workBase;
      refetchWork = true;
    }
    for (const it of batch.filter((b) => !refused?.includes(b.key) && !stale.has(b.key))) {
      meta.revs[it.key] = revs[it.key];
      meta.sigs[it.key] = fingerprint(it.value);
      if (it.key === WORK) {
        meta.cloudWorkFull = !isEmptyWorkScreen(JSON.parse(it.value));
        meta.workBase = baseOf(JSON.parse(it.value));
      }
    }
    batch = [];
    size = 0;
  };
  for (const it of puts) {
    if (size + it.value.length > BATCH_CHARS) await flush();
    batch.push(it);
    size += it.value.length;
  }
  await flush();
  if (deletes.length) {
    const { revs } = await call({ action: "delete", keys: deletes });
    for (const k of deletes) {
      meta.revs[k] = revs[k];
      delete meta.sigs[k];
    }
  }

  meta.joined = true;
  await writeMeta(meta);
  clearDirty(stamps.filter(([k]) => !stale.has(k)));
  const sent = puts.length - stale.size + deletes.length;
  if (stale.size) {
    if (tries >= 4) throw new Error("Another browser is saving at the same moment.");
    await pull(onProgress);
    return sent + (await push(onProgress, true, tries + 1));
  }
  if (refetchWork) await pull(onProgress);
  return sent;
}

/**
 * Pictures this browser has and the cloud lost (Olya, 23 Dec 2026): this
 * browser had noted them as sent, so it never sent them again, and the other
 * browsers showed the item without them. They are sent once more, and the
 * records that name them are saved again, so the others fetch them. Photos
 * she erased are not sent.
 */
async function sendLostPhotos(): Promise<void> {
  const meta = await readMeta();
  const work = (await readKey(WORK)) as { photos?: Photo[]; erasedPhotoIds?: string[] } | undefined;
  const erased = new Set([...(work?.erasedPhotoIds ?? []), ...Object.keys(readErase())]);
  const FULL = "history:photo:full:";
  const inWork = new Map((work?.photos ?? []).filter((p) => p?.data && !erased.has(p.id)).map((p) => [p.id, p]));
  const inHistory = (await allKeys())
    .filter((k) => k.startsWith(FULL))
    .map((k) => k.slice(FULL.length))
    .filter((id) => !erased.has(id));
  const ids = [...new Set([...inWork.keys(), ...inHistory])].filter((id) => meta.photos[id]);
  if (!ids.length) return;
  const held = await heldByCloud(ids);
  const lost = ids.filter((id) => !held.has(id));
  if (!lost.length) return;
  note(`cloud lost photos=${lost.length}`);
  const again: string[] = [];
  for (const id of lost) {
    const p = inWork.get(id) ?? ((await readKey(FULL + id)) as Photo | undefined);
    if (!p?.data) continue;
    await uploadPhoto(p);
    if (inHistory.includes(id)) again.push(FULL + id);
    if (inWork.has(id)) again.push(WORK);
  }
  const now = await readMeta();
  for (const k of new Set(again)) delete now.sigs[k];
  await writeMeta(now);
  new Set(again).forEach((k) => markDirty(k));
}

/** Ask the photo store to drop photos no record uses — at most once a day. */
async function cleanUpPhotos(): Promise<void> {
  const meta = await readMeta();
  if (meta.lastGc && Date.now() - meta.lastGc < 24 * 60 * 60 * 1000) return;
  const keep = new Set<string>();
  for (const k of await allKeys()) {
    if (k.startsWith("history:photo:full:")) keep.add(k.slice("history:photo:full:".length));
  }
  const work = (await readKey(WORK)) as { photos?: { id: string; data?: string }[] } | undefined;
  for (const p of work?.photos ?? []) if (p.data || isPhotoRef(p)) keep.add(p.id);
  // Every photo a draft here still names, even one this browser has no copy
  // of (Olya, 15 Dec 2026): the cloud may hold the only copy. The cloud also
  // checks its own records before removing anything.
  const cards: Record<string, string> = {};
  for (const k of await allKeys()) {
    if (k === WORK || k.startsWith("history:card:")) {
      const v = await readKey(k);
      if (v) cards[k] = JSON.stringify(v);
    }
  }
  photoIdsInUse(cards).forEach((id) => keep.add(id));
  meta.workMissing?.forEach((id) => keep.add(id));
  const res = await fetch("/api/cloud/photo", {
    method: "DELETE",
    headers: { "Content-Type": "application/json", ...accessHeaders() },
    body: JSON.stringify({ keep: [...keep] }),
  });
  if (!res.ok) return;
  for (const id of Object.keys(meta.photos)) if (!keep.has(id)) delete meta.photos[id];
  meta.lastGc = Date.now();
  await writeMeta(meta);
}

/**
 * Photos a draft names that this browser does not have, brought from the
 * cloud (Olya, 15 Dec 2026: a draft came back from History with 0 photos).
 * Only what the cloud really has comes back; nothing is sent or deleted. When
 * the cloud is off or a photo is not there, that photo is simply not returned.
 */
export async function photosFromCloud(ids: string[]): Promise<Photo[]> {
  if (!ids.length || state.phase === "off" || state.phase === "needsCode") return [];
  const got: Photo[] = [];
  const ask = ids.filter((id) => !isGone(id)); // not twice in a row for what is not there
  if (!ask.length) return got;
  const held = await heldByCloud(ask).catch(() => new Set(ask));
  for (const id of ask) {
    if (!held.has(id)) {
      goneAt.set(id, Date.now());
      continue;
    }
    try {
      got.push(await downloadPhoto({ __photo: 1, id, mediaType: "image/jpeg" }));
    } catch {
      /* not in the cloud */
    }
  }
  if (got.length) {
    // The cloud has these: never send them back again. Written after any
    // running sync, which shares this bookkeeping.
    await running?.catch(() => {});
    try {
      const meta = await readMeta();
      got.forEach((p) => (meta.photos[p.id] = 1));
      await writeMeta(meta);
    } catch {
      /* at worst a photo is sent to the cloud once more */
    }
  }
  return got;
}

/**
 * The photo ids the cloud's copy of a History card names (Olya, 16 Dec 2026):
 * "Return to work" looks for these too, in case this browser's copy of the
 * card lists fewer. Reads only; an empty list when the cloud is off or fails.
 */
export async function cloudCardPhotoIds(cardId: string): Promise<string[]> {
  if (!cardId || state.phase === "off" || state.phase === "needsCode") return [];
  const key = `history:card:${cardId}`;
  try {
    const got = (await call({ action: "get", keys: [key] })) as { values?: Record<string, string | null> };
    return cardPhotoIds(got.values?.[key]);
  } catch {
    return [];
  }
}

// ---------- the loop ----------
// Pulls and pushes run strictly one after another (they share the bookkeeping).

let running: Promise<void> | null = null;
let again = false;
let wantPull = false;
let started = false;
let failures = 0;
let triedAt = 0;
let onPulled: ((n: number) => void) | null = null;
/** The screen has read its saved work; from now on it is told of every change. */
let pageOpened = false;

const LOOK_MS = 15_000; // while she works in this window
const LOOK_IDLE_MS = 60_000; // on the screen, but not touched for ten minutes
const IDLE_AFTER_MS = 10 * 60_000;
let lookedAt = 0;
let touchedAt = 0;
let looking = false;

/**
 * Has another browser saved something? One small question to the cloud; the
 * screen shows nothing of it. Only when something is there does the sync run.
 */
export async function lookForChanges(force = false): Promise<void> {
  const now = Date.now();
  if (!started || running || looking) return;
  if (state.phase === "off" || state.phase === "needsCode") return;
  if (typeof document !== "undefined" && document.hidden) return;
  // Something did not get through: tried again by itself, less and less often.
  if (state.phase === "error") {
    const wait = Math.min(LOOK_MS * 2 ** Math.min(failures - 1, 5), 5 * 60_000);
    if (force ? now - triedAt > 5_000 : now - triedAt >= wait) {
      triedAt = now;
      await run(true);
    }
    return;
  }
  const every = now - touchedAt > IDLE_AFTER_MS ? LOOK_IDLE_MS : LOOK_MS;
  if (now - lookedAt < (force ? 1_500 : every)) return;
  lookedAt = now;
  looking = true;
  let news = false;
  try {
    const { revs } = (await call({ action: "revs" })) as { revs: Record<string, string> };
    news = changedSince(await readMeta(), revs).length > 0;
  } catch {
    /* no internet for a moment: nothing here is unsaved, the next look tells */
  } finally {
    looking = false;
  }
  if (news) await run(true);
}

function run(withPull = false): Promise<void> {
  if (withPull) wantPull = true;
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    try {
      do {
        again = false;
        const pulling = wantPull;
        wantPull = false;
        if (pulling) {
          set({ phase: "pulling", message: "Checking the cloud…" });
          const n = await pull((m) => set({ message: m }));
          onPulled?.(n);
        }
        set({ phase: "pushing", message: "Saving to the cloud…" });
        await push((m) => set({ message: m }));
        // Pictures the cloud lost and this browser still has: sent once more.
        if (pulling) {
          await sendLostPhotos().catch(() => {});
          if (dirtyKeys().length) await push((m) => set({ message: m }));
        }
        // After the records no longer name them: erase photos the seller erased.
        await erasePending().catch(() => {});
        // Only right after a pull: this browser then knows every photo in use.
        if (pulling) await cleanUpPhotos().catch(() => {});
        failures = 0;
        set({ phase: "idle", message: "Saved in the cloud" });
      } while (again);
    } catch (e) {
      failures++;
      if (e instanceof NeedsCode) set({ phase: "needsCode", message: "Cloud: needs the access code" });
      else if (e instanceof CloudOff) set({ phase: "off", message: "" });
      else set({ phase: "error", message: `Cloud: ${(e as Error).message} Your work is saved on this device.` });
    } finally {
      running = null;
    }
  })();
  return running;
}

/**
 * Before the lister reads its saved work: bring in what changed elsewhere.
 * Waits at most `waitMs` (a few seconds): then the lister opens with what this
 * browser has, and work from elsewhere appears on the screen as soon as it has
 * arrived (onCloudChanges). Saving to the cloud runs in the background. When
 * the cloud is not connected, returns at once.
 */
export async function startCloudSync(
  onProgress?: (msg: string) => void,
  waitMs = 3_000,
): Promise<void> {
  if (started) return;
  started = true;
  let status: { records?: boolean; photos?: boolean } = {};
  try {
    status = await call({ action: "status" });
  } catch (e) {
    // A new Chrome profile has no access code yet: the screen offers to enter it.
    // The cloud did not answer (no internet for a moment): this used to switch
    // the sync off until the next reload. Now it goes on and tries again.
    if (e instanceof NeedsCode) {
      set({ phase: "needsCode", message: "Cloud: needs the access code" });
      return;
    }
    if (e instanceof CloudOff) {
      set({ phase: "off" });
      return;
    }
    status = { records: true, photos: true };
  }
  if (!status.records || !status.photos) {
    set({ phase: "off" });
    return;
  }

  let opened = false;
  const firstPull = new Promise<void>((resolve) => {
    onPulled = () => {
      if (!opened) {
        opened = true;
        resolve();
      }
    };
  });
  const unsub = onSyncState((s) => {
    if (s.phase === "pulling") onProgress?.(s.message);
  });

  // Push a few seconds after anything is saved.
  let timer: ReturnType<typeof setTimeout> | undefined;
  onDirty(() => {
    clearTimeout(timer);
    timer = setTimeout(() => void run(false), 4000);
  });
  // Leaving this window: send now. Coming back to it, or simply having it on
  // the screen: look for what another browser saved.
  touchedAt = Date.now();
  const touched = () => (touchedAt = Date.now());
  const back = () => {
    touched();
    void lookForChanges(true);
    // The other window sends its last change as she leaves it.
    setTimeout(() => void lookForChanges(true), 2_500);
  };
  const leaving = () => {
    if (dirtyKeys().length) void run(false);
    else setTimeout(() => dirtyKeys().length && void run(false), 500); // just typed, saved in a moment
  };
  document.addEventListener("visibilitychange", () => (document.hidden ? leaving() : back()));
  if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
    window.addEventListener("focus", back);
    window.addEventListener("blur", leaving);
    window.addEventListener("online", back);
    window.addEventListener("pointerdown", touched, { passive: true });
    window.addEventListener("keydown", touched, { passive: true });
  }
  setInterval(() => void lookForChanges(), 5_000);

  // The first time with this version: what this browser and the cloud last
  // both had is what is saved here, unless something waits to be sent.
  try {
    const meta = await readMeta();
    if (meta.joined && !meta.workBase && meta.revs[WORK] && !dirtyKeys().includes(WORK)) {
      const base = baseOf(await readKey(WORK));
      if (base) await writeMeta({ ...meta, workBase: base });
    }
  } catch {
    /* without it, two screens are added together, as before */
  }

  const finished = run(true);
  await Promise.race([firstPull, finished, new Promise((r) => setTimeout(r, waitMs))]);
  opened = true;
  pageOpened = true; // from here on, changes that arrive go straight onto the screen
  unsub();
}

/** "Turn on cloud" in a profile without the access code: ask for it, then reload. */
export async function enterCodeForCloud(): Promise<void> {
  const res = await apiPost("/api/cloud/records", { action: "status" });
  if (res.ok) location.reload();
}

// ── "Уже на eBay, стереть всё" (Olya, 16 Dec 2026) ─────────
// Photos the seller erased wait here (kept across a closed tab) until the
// cloud has the records without them; then the cloud erases them. One that a
// record in the cloud still names (another Chrome not caught up yet) is kept
// and tried again after the next save, for up to two weeks.
const ERASE_KEY = "listing-writer:cloud-erase";
const ERASE_DAYS = 14;
type EraseQueue = Record<string, number>; // photo id → when it was erased

function readErase(): EraseQueue {
  try {
    return JSON.parse(localStorage.getItem(ERASE_KEY) || "{}") as EraseQueue;
  } catch {
    return {};
  }
}
function writeErase(q: EraseQueue): void {
  try {
    if (Object.keys(q).length) localStorage.setItem(ERASE_KEY, JSON.stringify(q));
    else localStorage.removeItem(ERASE_KEY);
  } catch {
    /* storage blocked: the clean-up removes them within a week */
  }
}

export interface EraseResult {
  /** Photos erased from the cloud just now. */
  removed: number;
  /** Photos still waiting (another draft or Chrome still names them). */
  waiting: number;
}
const eraseWatchers = new Set<(r: EraseResult) => void>();
/** Told each time the cloud erased photos, or kept some for later. */
export function onCloudErased(fn: (r: EraseResult) => void): () => void {
  eraseWatchers.add(fn);
  return () => eraseWatchers.delete(fn);
}

async function erasePending(): Promise<void> {
  const q = readErase();
  const cutoff = Date.now() - ERASE_DAYS * 24 * 60 * 60 * 1000;
  for (const [id, at] of Object.entries(q)) if (at < cutoff) delete q[id];
  const ids = Object.keys(q);
  if (!ids.length) {
    writeErase(q);
    return;
  }
  const meta = await readMeta();
  let removed = 0;
  const kept = new Set<string>();
  for (let i = 0; i < ids.length; i += 500) {
    const batch = ids.slice(i, i + 500);
    const res = await fetch("/api/cloud/photo", {
      method: "DELETE",
      headers: { "Content-Type": "application/json", ...accessHeaders() },
      body: JSON.stringify({ erase: batch }),
    });
    if (!res.ok) return; // nothing changes here: tried again after the next save
    const d = (await res.json()) as { removed?: number; kept?: string[] };
    removed += d.removed ?? 0;
    (d.kept ?? []).forEach((id) => kept.add(id));
  }
  for (const id of ids) {
    if (kept.has(id)) continue;
    delete q[id];
    delete meta.photos[id];
  }
  writeErase(q);
  await writeMeta(meta);
  note(`erase photos removed=${removed} waiting=${kept.size}`);
  eraseWatchers.forEach((fn) => fn({ removed, waiting: kept.size }));
}

/**
 * Erase these photos from the cloud as soon as the cloud has the records
 * without them (the next save, a few seconds later).
 */
export function eraseFromCloud(ids: string[]): void {
  if (!ids.length) return;
  const q = readErase();
  const now = Date.now();
  ids.forEach((id) => (q[id] = q[id] ?? now));
  writeErase(q);
  if (started) void run(false);
}

/** This browser's own name, the same after a reload. */
function browserId(): string {
  const at = "listing-writer:browser-id";
  try {
    const have = localStorage.getItem(at);
    if (have) return have;
    localStorage.setItem(at, browserTag);
  } catch {
    /* storage blocked: the name lasts until the reload */
  }
  return browserTag;
}

/**
 * One browser finishes a listing that came back from the cheap queue (its
 * online search costs money): with the lister open in Chrome and in Edge, both
 * would do it. The first to say so gets it; the other waits for the result to
 * arrive. One that said so and was closed loses its turn after 15 minutes.
 * Without the cloud there is no other browser to ask.
 */
export async function claimQueued(groupId: string, token: string): Promise<boolean> {
  if (!started || state.phase === "off" || state.phase === "needsCode") return true;
  const key = `claim:${groupId}`;
  const me = browserId();
  const say = async (base: string) => {
    const value = JSON.stringify({ by: me, token, at: Date.now() });
    const got = (await call({ action: "put", items: [{ key, value, base }] })) as { stale?: string[] };
    return !got.stale?.length;
  };
  try {
    if (await say("")) return true;
    const { values } = (await call({ action: "get", keys: [key] })) as { values?: Record<string, string | null> };
    const { revs } = (await call({ action: "revs" })) as { revs: Record<string, string> };
    const held = JSON.parse(values?.[key] ?? "{}") as { by?: string; token?: string; at?: number };
    if (held.by === me && held.token === token) return true;
    if (held.token === token && Date.now() - (held.at ?? 0) < 15 * 60_000) return false;
    return await say(revs[key] ?? "");
  } catch {
    return false; // asked again at the next look, two minutes later
  }
}

/** "Sync now" from the screen. */
export const syncNow = () => run(true);
/** Where the cloud stands now — after syncNow(), whether it saved. */
export const syncStateNow = (): SyncState => state;
