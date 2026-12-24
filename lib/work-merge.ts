// The work screen in two browsers at once (Olya, 23 Dec 2026: "Chrome shows
// one thing, Edge shows another; I want them to stay the same").
//
// Two things used to go wrong. Just opening the lister counted as a change, so
// a browser that had not been opened for days sent its old drafts over the
// newer ones (three items already on eBay turned back into unposted drafts).
// And two screens were only ever added together, so items moved to History in
// one browser came back from the other.
//
// Now every browser remembers the last screen it shared with the cloud (the
// "base") and looks at what each side changed SINCE then, item by item. Plain
// functions, no browser storage, so they can be tested on their own.

import { isFullPhoto, isPhotoRef, isWorkScreen, type PhotoRef } from "./cloud-records";
import { mergeErased } from "./erase-card";
import { snapshotVersion } from "./previous-version";
import type { ItemGroup } from "./types";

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

/** An item as it comes back when the lister opens. */
export function restoredGroup(g: ItemGroup): ItemGroup {
  const status = restoredStatus(g);
  return {
    ...g,
    status,
    error: status === "done" ? undefined : g.error,
    postStatus: g.postStatus === "posting" ? "error" : g.postStatus,
    postError:
      g.postStatus === "posting"
        ? "Publication was interrupted. Retry to check eBay before posting again."
        : g.postError,
  };
}

/** JSON with the fields always in the same order; empty fields left out. */
export function stableJson(v: unknown): string {
  return (
    JSON.stringify(v, (_k, x) =>
      x && typeof x === "object" && !Array.isArray(x)
        ? Object.fromEntries(
            Object.entries(x as Record<string, unknown>)
              .filter(([, y]) => y !== undefined)
              .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
          )
        : x,
    ) ?? "null"
  );
}

function hash(s: string): string {
  let a = 0x811c9dc5;
  let b = 0x1b873593;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193);
    b = Math.imul(b ^ c, 0x5bd1e995) ^ (b >>> 15);
  }
  return `${s.length.toString(36)}.${(a >>> 0).toString(36)}.${(b >>> 0).toString(36)}`;
}

/**
 * What an item says, as a short mark. "Being written" and "not written yet"
 * give the same mark: another browser only ever sees the second.
 */
export const groupMark = (g: ItemGroup): string => hash(stableJson(restoredGroup(g)));

const idOf = (p: unknown): string =>
  p && typeof p === "object" ? String((p as { id?: unknown }).id ?? "") : "";
const flagOf = (p: unknown): string => {
  const f = (p as { analysisSelected?: boolean } | undefined)?.analysisSelected;
  return f === undefined ? "" : String(f);
};

/**
 * Photos she erased forever (×, then Yes) stay erased (Olya, 23 Dec 2026: Edge
 * showed 16 photos of a compact that Chrome no longer had). She had erased
 * them one by one; an old browser then brought back the unwritten item they
 * once belonged to. An unwritten item now lets go of erased photos, and one
 * that has none left goes too. A written draft never loses a photo this way,
 * nor does an item being written right now (`keep`).
 */
export function withoutErasedItems<T>(work: T, keep: ReadonlySet<string> = new Set()): T {
  if (!isWorkScreen(work)) return work;
  const erased = new Set((work.erasedPhotoIds as string[] | undefined) ?? []);
  if (!erased.size) return work;
  let changed = false;
  const groups: ItemGroup[] = [];
  for (const g of work.groups) {
    if (g.listing || keep.has(g.id) || !g.photoIds.some((id) => erased.has(id))) {
      groups.push(g);
      continue;
    }
    changed = true;
    const left = (ids: string[]) => ids.filter((id) => !erased.has(id));
    const photoIds = left(g.photoIds);
    if (!photoIds.length) continue;
    groups.push({
      ...g,
      photoIds,
      ...(g.analysisPhotoIds ? { analysisPhotoIds: left(g.analysisPhotoIds) } : {}),
    });
  }
  const used = new Set(groups.flatMap((g) => [...g.photoIds, ...(g.lostPhotoIds ?? [])]));
  const stays = (id: string) => !erased.has(id) || used.has(id);
  const photos = work.photos.filter((p) => stays(idOf(p)));
  const orphanIds = (work.orphanIds ?? []).filter(stays);
  if (!changed && photos.length === work.photos.length && orphanIds.length === (work.orphanIds ?? []).length)
    return work;
  return { ...work, groups, photos, orphanIds };
}

/** The last screen this browser and the cloud both had, in short. */
export interface WorkBase {
  groups: Record<string, string>;
  /** photo id → whether she ticked it for the AI */
  photos: Record<string, string>;
  orphans: string[];
  bin: string;
  sku: string;
}

export const NO_BASE: WorkBase = { groups: {}, photos: {}, orphans: [], bin: "", sku: "" };

export function baseOf(v: unknown): WorkBase | undefined {
  if (!isWorkScreen(v)) return undefined;
  return {
    groups: Object.fromEntries(v.groups.map((g) => [g.id, groupMark(g)])),
    photos: Object.fromEntries(v.photos.filter(idOf).map((p) => [idOf(p), flagOf(p)])),
    orphans: [...(v.orphanIds ?? [])],
    bin: String(v.binPrefix ?? ""),
    sku: String(v.skuStart ?? ""),
  };
}

/** What the whole screen says, as a short mark — not when, nor which page is open. */
export function workMark(v: unknown): string {
  const b = baseOf(v);
  if (!b || !isWorkScreen(v)) return "";
  return hash(
    stableJson({
      ...b,
      order: v.groups.map((g) => g.id),
      full: v.photos.filter(isFullPhoto).map(idOf),
      erased: v.erasedPhotoIds ?? [],
      deleted: v.deletedGroupIds ?? [],
    }),
  );
}

export const isPostedGroup = (g: Pick<ItemGroup, "postStatus"> | undefined): boolean =>
  g?.postStatus === "posted";

/** The same item changed in both browsers: which copy stays. */
export function laterGroup(a: ItemGroup, b: ItemGroup, aIsLater: boolean, now = Date.now()): ItemGroup {
  // On eBay in one of them: it is on eBay. A written draft is never replaced
  // by the same item not written yet. Otherwise the later change stays.
  let win = aIsLater ? a : b;
  if (isPostedGroup(a) !== isPostedGroup(b)) win = isPostedGroup(a) ? a : b;
  else if (Boolean(a.listing) !== Boolean(b.listing)) win = a.listing ? a : b;
  const lose = win === a ? b : a;
  // The other text is kept as the draft's spare copy ("↩ Вернуть старую").
  if (!isPostedGroup(win) && win.listing && lose.listing && stableJson(win.listing) !== stableJson(lose.listing))
    return { ...win, previousVersion: snapshotVersion(lose, now) };
  return win;
}

/**
 * This browser's screen and the cloud's as one. For each item and each photo:
 * changed on one side since the base → that side's; taken away on one side and
 * not touched on the other → gone; anything new on either side → kept. With
 * no base known, nothing is taken for "gone": both screens are added together.
 * `keep`: items this page is working on right now (being written or posted).
 * Photos without a picture here stay as pointers, for the caller to set aside.
 */
export function mergeSince(
  base: WorkBase | undefined,
  local: unknown,
  remote: unknown,
  keep: ReadonlySet<string> = new Set(),
): unknown {
  if (!isWorkScreen(local)) return remote;
  if (!isWorkScreen(remote)) return local;
  const b = base ?? NO_BASE;
  const localLater = (local.updatedAt ?? 0) > (remote.updatedAt ?? 0);
  const deletedList = mergeErased(
    remote.deletedGroupIds as string[] | undefined,
    local.deletedGroupIds as string[] | undefined,
  );
  const erasedList = mergeErased(
    remote.erasedPhotoIds as string[] | undefined,
    local.erasedPhotoIds as string[] | undefined,
  );
  const deleted = new Set(deletedList);
  const erased = new Set(erasedList);

  // Items
  const mine = new Map(local.groups.map((g) => [g.id, g]));
  const theirs = new Map(remote.groups.map((g) => [g.id, g]));
  const groups: ItemGroup[] = [];
  for (const id of new Set([...theirs.keys(), ...mine.keys()])) {
    if (deleted.has(id)) continue;
    const l = mine.get(id);
    const r = theirs.get(id);
    const was = b.groups[id];
    if (l && r) {
      const lm = groupMark(l);
      const rm = groupMark(r);
      if (lm === rm || (keep.has(id) && !isPostedGroup(r))) groups.push(l);
      else if (isPostedGroup(l) !== isPostedGroup(r)) groups.push(isPostedGroup(l) ? l : r);
      else if (lm === was) groups.push(r);
      else if (rm === was) groups.push(l);
      else groups.push(laterGroup(l, r, localLater));
    } else if (l) {
      if (keep.has(id) || was === undefined || groupMark(l) !== was) groups.push(l);
    } else if (r) {
      if (was === undefined || groupMark(r) !== was) groups.push(r);
    }
  }
  const used = new Set(groups.flatMap((g) => g.photoIds));
  const named = new Set(groups.flatMap((g) => [...g.photoIds, ...(g.lostPhotoIds ?? [])]));

  // Needs review
  const lo = new Set(local.orphanIds ?? []);
  const ro = new Set(remote.orphanIds ?? []);
  const bo = new Set(b.orphans);
  const orphans = [...new Set([...ro, ...lo])].filter(
    (id) => !used.has(id) && !erased.has(id) && ((lo.has(id) && ro.has(id)) || !bo.has(id)),
  );
  orphans.forEach((id) => named.add(id));

  // Photos: the best copy of each — big, then small, then only a pointer.
  const rank = (p: unknown) => (p === undefined ? -1 : isFullPhoto(p) ? 2 : isPhotoRef(p) ? 0 : 1);
  const lp = new Map(local.photos.map((p) => [idOf(p), p]));
  const rp = new Map(remote.photos.map((p) => [idOf(p), p]));
  const photos: unknown[] = [];
  for (const id of new Set([...rp.keys(), ...lp.keys()])) {
    if (!id) continue;
    if (!named.has(id)) {
      if (erased.has(id)) continue;
      if (!(lp.has(id) && rp.has(id)) && id in b.photos) continue; // taken away on one side
    }
    const l = lp.get(id);
    const r = rp.get(id);
    const other = rank(l) >= rank(r) ? r : l;
    let best = rank(l) >= rank(r) ? l : r;
    // The month it was taken (for the SKU) stays, whichever copy knows it.
    const month = (other as { takenMonth?: string } | undefined)?.takenMonth;
    if (month && !(best as { takenMonth?: string }).takenMonth) best = { ...(best as object), takenMonth: month };
    if (l !== undefined && r !== undefined && flagOf(l) !== flagOf(r)) {
      const from = flagOf(l) === b.photos[id] ? r : l;
      photos.push({
        ...(best as object),
        analysisSelected: (from as { analysisSelected?: boolean }).analysisSelected,
      });
    } else photos.push(best);
  }

  const [older, newer] = localLater ? [remote, local] : [local, remote];
  const merged = {
    ...older,
    ...newer,
    photos,
    groups,
    orphanIds: orphans,
    erasedPhotoIds: erasedList.length ? erasedList : undefined,
    deletedGroupIds: deletedList.length ? deletedList : undefined,
    binPrefix: base && String(local.binPrefix ?? "") !== b.bin ? local.binPrefix : (remote.binPrefix ?? local.binPrefix),
    skuStart: base && String(local.skuStart ?? "") !== b.sku ? local.skuStart : (remote.skuStart ?? local.skuStart),
    // The page she has open stays open; an empty browser opens where the work is.
    step: local.groups.length || local.photos.length ? local.step : remote.step,
    updatedAt: Math.max(local.updatedAt ?? 0, remote.updatedAt ?? 0),
  };
  return withoutErasedItems(merged, keep);
}

/** Does `merged` say anything the cloud's copy does not? Then it has to be sent. */
export function saysMore(merged: unknown, cloud: unknown): boolean {
  if (!isWorkScreen(merged)) return false;
  if (!isWorkScreen(cloud)) return true;
  const a = baseOf(merged)!;
  const c = baseOf(cloud)!;
  const same = (x: unknown, y: unknown) => stableJson(x) === stableJson(y);
  const sorted = (x: unknown) => [...((x as string[] | undefined) ?? [])].sort();
  if (!same(a.groups, c.groups) || !same(a.photos, c.photos)) return true;
  if (!same(sorted(a.orphans), sorted(c.orphans)) || a.bin !== c.bin || a.sku !== c.sku) return true;
  if (!same(sorted(merged.erasedPhotoIds), sorted(cloud.erasedPhotoIds))) return true;
  if (!same(sorted(merged.deletedGroupIds), sorted(cloud.deletedGroupIds))) return true;
  // The cloud knows only a small copy of a photo this browser has big.
  const big = new Set(merged.photos.filter(isFullPhoto).map(idOf));
  return cloud.photos.some((p) => !isPhotoRef(p) && !isFullPhoto(p) && big.has(idOf(p)));
}

/** Pointers for photos a screen has no picture for, so the cloud never forgets them. */
export function withPointers(work: unknown, ids: readonly string[]): unknown {
  if (!isWorkScreen(work) || !ids.length) return work;
  const have = new Set(work.photos.map(idOf));
  const erased = new Set((work.erasedPhotoIds as string[] | undefined) ?? []);
  const refs: PhotoRef[] = ids
    .filter((id) => id && !have.has(id) && !erased.has(id))
    .map((id) => ({ __photo: 1, id, mediaType: "image/jpeg" }));
  return refs.length ? { ...work, photos: [...work.photos, ...refs] } : work;
}

/** She emptied the screen herself: everything the cloud still has was deleted here. */
export function emptiedHere(work: unknown, base: WorkBase | undefined): boolean {
  if (!isWorkScreen(work) || !base || work.photos.length || work.groups.length) return false;
  const deleted = new Set((work.deletedGroupIds as string[] | undefined) ?? []);
  const erased = new Set((work.erasedPhotoIds as string[] | undefined) ?? []);
  const groups = Object.keys(base.groups);
  const photos = Object.keys(base.photos);
  return (
    groups.length + photos.length > 0 &&
    groups.every((id) => deleted.has(id)) &&
    photos.every((id) => erased.has(id))
  );
}
