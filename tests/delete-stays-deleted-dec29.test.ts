import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { setRedisForTests, K } from "@/lib/cloud/redis";
import * as recordsRoute from "@/app/api/cloud/records/route";
import * as photoRoute from "@/app/api/cloud/photo/route";
import { mergeErased, withoutDeletedGroups, workAfterCardDeleted } from "@/lib/erase-card";
import { draftsAndPublished } from "@/lib/work-screen";

// Olya, 29 Dec 2026: "кольцо Пандора я удалила. Но оно все еще в моих драфтах.
// Мне нужно, чтобы когда я удаляю, оно уходило." "Delete" in the Drafts list
// took the card out of one browser and remembered nothing: a browser that
// still had the item on its work screen wrote the card again. Two whole
// browsers, each with its own storage, through the real cloud routes.

const blobs = new Map<string, Uint8Array>();
vi.mock("@vercel/blob", () => ({
  put: async (path: string, body: Buffer) => void blobs.set(path, new Uint8Array(body)),
  get: async (path: string) => {
    const b = blobs.get(path);
    return b ? { stream: new Blob([b as BlobPart]).stream() } : null;
  },
  del: async (paths: string[]) => paths.forEach((p) => blobs.delete(p)),
}));
vi.mock("@/lib/resize", () => ({
  derivedCopies: async () => ({ data: "ZGVyaXZlZA==", previewUrl: "data:image/jpeg;base64,c21hbGw=" }),
}));
const h = new Map<string, Map<string, string>>();
const m = (k: string) => (h.has(k) ? h.get(k)! : (h.set(k, new Map()), h.get(k)!));
const fake = {
  hgetall: async (k: string) => (h.get(k)?.size ? [...h.get(k)!].flat() : []),
  hget: async (k: string, f: string) => h.get(k)?.get(f) ?? null,
  hkeys: async (k: string) => [...(h.get(k)?.keys() ?? [])],
  hmget: async (k: string, ...f: string[]) => f.map((x) => h.get(k)?.get(x) ?? null),
  hset: async (k: string, o: Record<string, string>) => {
    for (const [a, b] of Object.entries(o)) m(k).set(a, b);
  },
  hdel: async (k: string, ...f: string[]) => f.forEach((x) => m(k).delete(x)),
  pipeline() {
    const ops: (() => Promise<unknown>)[] = [];
    const p = {
      hset: (k: string, o: Record<string, string>) => (ops.push(() => fake.hset(k, o)), p),
      hdel: (k: string, ...f: string[]) => (ops.push(() => fake.hdel(k, ...f)), p),
      exec: async () => {
        for (const o of ops) await o();
      },
    };
    return p;
  },
};
const CODE = "test-code";
const storage = () => {
  const s = new Map<string, string>();
  return {
    getItem: (k: string) => s.get(k) ?? null,
    setItem: (k: string, v: string) => void s.set(k, v),
    removeItem: (k: string) => void s.delete(k),
  } as unknown as Storage;
};
function use(b: any) {
  (globalThis as any).indexedDB = b.idb;
  (globalThis as any).localStorage = b.ls;
  (globalThis as any).window = globalThis;
}
async function load(b: any) {
  vi.resetModules();
  use(b);
  b.sync = await import("@/lib/cloud-sync");
  b.drafts = await import("@/lib/draft-store");
  b.history = await import("@/lib/history-store");
  b.dirty = await import("@/lib/cloud-dirty");
  return b;
}
async function browser() {
  const b: any = { idb: new IDBFactory(), ls: storage() };
  b.ls.setItem("listing-writer:access-code", CODE);
  return load(b);
}
const b64 = (s: string) => Buffer.from(s).toString("base64");
const photo = (id: string) => ({
  id,
  mediaType: "image/jpeg",
  data: b64("a" + id),
  uploadData: b64("BIG" + id),
  previewUrl: "data:x",
});
const item = (id: string, title = `Title ${id}`, extra: object = {}) => ({
  id,
  sku: id,
  name: id,
  photoIds: [`photo-${id}`],
  status: "done",
  listing: { title, description: "d" },
  ...extra,
});
let clock = 1_000;
const screen = (groups: any[], extra: any = {}) => ({
  version: 1 as const,
  photos: groups.flatMap((g) => g.photoIds.map(photo)),
  groups,
  orphanIds: [],
  binPrefix: "",
  skuStart: 0,
  step: "listings" as const,
  updatedAt: ++clock,
  ...extra,
});
const work = async (b: any) => {
  use(b);
  return b.drafts.loadDraft();
};
/**
 * What the page does with the saved work, on opening and on every change that
 * arrives (app/page.tsx): items deleted for good are not shown, the screen is
 * saved, its written items are copied into History, and a card that was
 * deleted for good leaves History.
 */
async function page(b: any, d?: any) {
  use(b);
  const now = d ?? (await b.drafts.loadDraft());
  if (!now) return;
  const groups = withoutDeletedGroups(now.groups, now.deletedGroupIds);
  await b.drafts.saveDraft({ ...now, groups, updatedAt: ++clock });
  await b.history.saveToHistory(groups, now.photos);
  const gone = new Set<string>(now.deletedGroupIds ?? []);
  for (const c of await b.history.loadHistory()) if (gone.has(c.id)) await b.history.deleteFromHistory(c.id);
}
/** She closed the lister here and opens it again. */
const reopen = async (b: any) => {
  await load(b);
  await page(b);
};
let ids = 0;
/** "Delete" beside a card in the Drafts list or in History, then Да (removeFromHistory). */
async function pressDelete(b: any, id: string) {
  use(b);
  await b.history.deleteFromHistory(id);
  const now = await b.drafts.loadDraft();
  await page(b, { ...now, ...workAfterCardDeleted(now, id, () => `new-${++ids}`) });
}
/** How "Delete" worked before: the card went, and nothing was remembered. */
async function pressOldDelete(b: any, id: string) {
  use(b);
  await b.history.deleteFromHistory(id);
}
/** "Уже на eBay, стереть всё", then Да (eraseEverywhere). */
async function pressEraseAll(b: any, id: string) {
  use(b);
  const card = (await b.history.loadHistory()).find((c: any) => c.id === id);
  await b.history.deleteFromHistory(id);
  const now = await b.drafts.loadDraft();
  const erased = new Set<string>(card.group.photoIds);
  await page(b, {
    ...now,
    groups: now.groups.filter((g: any) => g.id !== id),
    photos: now.photos.filter((p: any) => !erased.has(p.id)),
    erasedPhotoIds: mergeErased(now.erasedPhotoIds, [...erased]),
    deletedGroupIds: mergeErased(now.deletedGroupIds, [id]),
  });
}
const pull = async (b: any) => (use(b), b.sync.pull());
const push = async (b: any) => (use(b), b.sync.push());
/** The sync as it runs in an open lister: bring in, show, send. */
const sync = async (b: any) => {
  await pull(b);
  await page(b);
  await push(b);
};
/** Both browsers open side by side until nothing more goes across. */
async function settle(...browsers: any[]) {
  for (let round = 0; round < 4; round++) for (const b of browsers) await sync(b);
}
const groupIds = async (b: any) => ((await work(b))?.groups ?? []).map((g: any) => g.id);
const cardIds = async (b: any) => (use(b), (await b.history.loadHistory()).map((c: any) => c.id).sort());
const cloudWork = () => JSON.parse(h.get(K.rec)!.get("current")!);
const cloudCard = (id: string) => h.get(K.rec)?.get(`history:card:${id}`) ?? null;

beforeAll(() => {
  process.env.APP_SECRET = CODE;
  process.env.UPSTASH_REDIS_REST_URL = "https://x";
  process.env.UPSTASH_REDIS_REST_TOKEN = "x";
  process.env.BLOB_STORE_ID = "x";
  setRedisForTests(fake as any);
  (globalThis as any).fetch = async (url: string, init: RequestInit = {}) => {
    const req = new NextRequest(new URL(url, "http://localhost"), init as any);
    if (req.nextUrl.pathname === "/api/cloud/records") return recordsRoute.POST(req);
    const method = (init.method ?? "GET").toUpperCase();
    return (photoRoute as any)[method](req);
  };
});
beforeEach(() => {
  h.clear();
  blobs.clear();
});

/** Chrome and Edge, both showing the same items, each with its saved cards. */
async function pair(...groups: any[]) {
  const chrome = await browser();
  await pull(chrome);
  await page(chrome, screen(groups));
  await push(chrome);
  const edge = await browser();
  await sync(edge);
  return { chrome, edge };
}
/**
 * Her morning: the Pandora ring is a card in Chrome's Drafts list (a new batch
 * took it off the work screen), while Edge, not opened since, still has it on
 * its work screen with words of its own.
 */
async function pandoraLeftInEdge() {
  const { chrome, edge } = await pair(item("pandora"), item("two"));
  await page(edge, screen([item("pandora", "Words from Edge"), item("two")]));
  await page(chrome, screen([item("two")]));
  await push(chrome);
  expect(await groupIds(chrome)).toEqual(["two"]);
  expect(await cardIds(chrome)).toEqual(["pandora", "two"]);
  return { chrome, edge };
}

describe("Delete in the Drafts list", () => {
  it("before: the draft came back from the browser that still had it on its screen", async () => {
    const { chrome, edge } = await pandoraLeftInEdge();
    await pressOldDelete(chrome, "pandora");
    await push(chrome);
    expect(cloudCard("pandora")).toBeNull();
    await reopen(edge);
    await settle(edge, chrome);
    expect(await cardIds(chrome)).toContain("pandora");
    expect(await groupIds(chrome)).toContain("pandora");
  });

  it("now: it is gone in both browsers and in the cloud, and stays gone", async () => {
    const { chrome, edge } = await pandoraLeftInEdge();
    await pressDelete(chrome, "pandora");
    expect(await cardIds(chrome)).toEqual(["two"]);
    await push(chrome);
    await reopen(edge);
    await settle(edge, chrome);
    for (const b of [chrome, edge]) {
      expect(await groupIds(b)).toEqual(["two"]);
      expect(await cardIds(b)).toEqual(["two"]);
      expect((await work(b)).deletedGroupIds).toEqual(["pandora"]);
    }
    expect(cloudWork().groups.map((g: any) => g.id)).toEqual(["two"]);
    expect(cloudCard("pandora")).toBeNull();
    expect(cloudCard("two")).not.toBeNull();
    // Closed and opened again, in both: still gone.
    await reopen(chrome);
    await reopen(edge);
    await settle(chrome, edge);
    for (const b of [chrome, edge]) {
      expect(await groupIds(b)).toEqual(["two"]);
      expect(await cardIds(b)).toEqual(["two"]);
    }
    expect(cloudCard("pandora")).toBeNull();
  });

  it("both browsers open side by side: the other one saves at that very moment, and it still goes", async () => {
    const { chrome, edge } = await pandoraLeftInEdge();
    // Edge is open: it sends its screen, so the ring is on every screen again.
    await settle(edge, chrome);
    expect(await groupIds(chrome)).toContain("pandora");
    // A new batch in Chrome takes it off the screen once more; Edge rewords it.
    const now = await work(chrome);
    await page(chrome, { ...now, groups: now.groups.filter((g: any) => g.id !== "pandora") });
    await pressDelete(chrome, "pandora");
    const there = await work(edge);
    await page(edge, {
      ...there,
      groups: there.groups.map((g: any) => (g.id === "pandora" ? item("pandora", "Reworded this second") : g)),
    });
    await push(edge);
    await push(chrome);
    await settle(chrome, edge);
    for (const b of [chrome, edge]) {
      expect(await groupIds(b)).toEqual(["two"]);
      expect(await cardIds(b)).toEqual(["two"]);
    }
    expect(cloudCard("pandora")).toBeNull();
  });

  it("a third browser, switched on days later with the draft still on its screen, does not bring it back", async () => {
    const { chrome, edge } = await pandoraLeftInEdge();
    const old = await browser();
    await page(old, screen([item("pandora", "From the old browser"), item("two")]));
    await pressDelete(chrome, "pandora");
    await push(chrome);
    await reopen(edge);
    await settle(edge, chrome);
    await settle(old, chrome, edge);
    for (const b of [chrome, edge, old]) {
      expect(await groupIds(b)).toEqual(["two"]);
      expect(await cardIds(b)).toEqual(["two"]);
    }
    expect(cloudCard("pandora")).toBeNull();
  });

  it("nothing else is touched: the other drafts, their cards and their photos stay", async () => {
    const { chrome, edge } = await pandoraLeftInEdge();
    await pressDelete(chrome, "pandora");
    await push(chrome);
    await reopen(edge);
    await settle(edge, chrome);
    for (const b of [chrome, edge]) {
      const w = await work(b);
      expect(w.groups.map((g: any) => g.listing.title)).toEqual(["Title two"]);
      expect(w.photos.map((p: any) => p.id)).toContain("photo-two");
      use(b);
      expect((await b.history.historyPhotos(["photo-two"])).length).toBe(1);
    }
  });
});

describe("Delete in History, and Уже на eBay, стереть всё", () => {
  const posted = () => item("tous", "Tous case", { postStatus: "posted", listingId: "123" });

  it("a card on eBay deleted from History does not come back from the other browser", async () => {
    const { chrome, edge } = await pair(posted(), item("two"));
    await page(edge, screen([{ ...posted(), notes: "typed in Edge" }, item("two")]));
    await page(chrome, screen([item("two")]));
    await push(chrome);
    await pressDelete(chrome, "tous");
    await push(chrome);
    await reopen(edge);
    await settle(edge, chrome);
    for (const b of [chrome, edge]) {
      expect(await groupIds(b)).toEqual(["two"]);
      expect(await cardIds(b)).toEqual(["two"]);
    }
    expect(cloudCard("tous")).toBeNull();
  });

  it("an item erased for good does not come back either, nor do its photos", async () => {
    const { chrome, edge } = await pair(posted(), item("two"));
    await page(edge, screen([{ ...posted(), notes: "typed in Edge" }, item("two")]));
    await page(chrome, screen([item("two")]));
    await push(chrome);
    await pressEraseAll(chrome, "tous");
    await push(chrome);
    await reopen(edge);
    await settle(edge, chrome);
    for (const b of [chrome, edge]) {
      expect(await groupIds(b)).toEqual(["two"]);
      expect(await cardIds(b)).toEqual(["two"]);
      expect((await work(b)).photos.map((p: any) => p.id)).toEqual(["photo-two"]);
    }
    expect(cloudCard("tous")).toBeNull();
  });
});

describe("the rule on its own", () => {
  const g = (id: string, extra: object = {}) => ({ id, photoIds: [`photo-${id}`], ...extra });

  it("remembers the id, once, after the ones already remembered", () => {
    const groups = [g("two", { listing: {} })];
    const after = workAfterCardDeleted({ groups, deletedGroupIds: ["old"] }, "pandora", () => "new");
    expect(after.deletedGroupIds).toEqual(["old", "pandora"]);
    expect(after.groups).toBe(groups);
    expect(workAfterCardDeleted({ groups, deletedGroupIds: ["pandora"] }, "pandora", () => "new").deletedGroupIds).toEqual([
      "pandora",
    ]);
  });

  it("a written item with that id leaves the work screen", () => {
    const groups = [g("pandora", { listing: { title: "Ring" } }), g("two", { listing: {} })];
    expect(workAfterCardDeleted({ groups }, "pandora", () => "new").groups.map((x) => x.id)).toEqual(["two"]);
  });

  it("an item with no text yet keeps its sorted photos, as a new item", () => {
    const groups = [g("pandora"), g("two", { listing: {} })];
    const after = workAfterCardDeleted({ groups }, "pandora", () => "new");
    expect(after.groups).toEqual([{ id: "new", photoIds: ["photo-pandora"] }, groups[1]]);
    expect(after.deletedGroupIds).toEqual(["pandora"]);
  });

  it("a card that another browser sends again is not listed while it is being removed again", () => {
    const cards = [
      { id: "pandora", savedAt: 2, published: false, group: item("pandora") },
      { id: "two", savedAt: 1, published: false, group: item("two") },
    ] as any[];
    const lists = draftsAndPublished([], withoutDeletedGroups(cards, ["pandora"]));
    expect(lists.drafts.map((r) => r.id)).toEqual(["two"]);
    expect(lists.published).toEqual([]);
  });

  it("across browsers: the unwritten item stays once, under its new id", async () => {
    const unwritten = { ...item("pandora"), listing: undefined, status: "idle" };
    const { chrome, edge } = await pair(item("pandora"), item("two"));
    // The text was lost on the screen; the card still holds it.
    await page(chrome, screen([unwritten, item("two")]));
    await push(chrome);
    await sync(edge);
    await pressDelete(chrome, "pandora");
    await push(chrome);
    await settle(edge, chrome);
    for (const b of [chrome, edge]) {
      const w = await work(b);
      expect(w.groups.map((x: any) => x.id).sort()).toEqual([`new-${ids}`, "two"].sort());
      expect(w.groups.find((x: any) => x.id !== "two").photoIds).toEqual(["photo-pandora"]);
      expect(w.photos.map((p: any) => p.id).sort()).toEqual(["photo-pandora", "photo-two"]);
      expect(await cardIds(b)).toEqual(["two"]);
    }
  });
});
