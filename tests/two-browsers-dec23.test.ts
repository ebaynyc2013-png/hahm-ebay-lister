import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { setRedisForTests, K } from "@/lib/cloud/redis";
import * as recordsRoute from "@/app/api/cloud/records/route";
import * as photoRoute from "@/app/api/cloud/photo/route";
import { baseOf, laterGroup, mergeSince, withoutErasedItems, workMark } from "@/lib/work-merge";

// Olya, 23 Dec 2026: Chrome and Edge must show the same, and nothing may get
// lost or come back. Two whole browsers, each with its own storage, through
// the real cloud routes.

const blobs = new Map<string, Uint8Array>();
let photoDown = false;
let photoAsks: string[] = [];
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
/** What the page does on every change: save the screen, then History. */
async function save(b: any, d: any) {
  use(b);
  await b.drafts.saveDraft(d);
  await b.history.saveToHistory(d.groups, d.photos);
}
/** What the page does when it opens: read, then save what it read, stamped as now. */
async function open(b: any) {
  await load(b);
  const d = await b.drafts.loadDraft();
  if (d) await save(b, { ...d, updatedAt: ++clock });
  return d;
}
const pull = async (b: any) => (use(b), b.sync.pull());
const push = async (b: any) => (use(b), b.sync.push());
const sync = async (b: any) => {
  await pull(b);
  return push(b);
};
const work = async (b: any) => {
  use(b);
  return b.drafts.loadDraft();
};
const titles = async (b: any) =>
  Object.fromEntries((await work(b)).groups.map((g: any) => [g.id, g.listing?.title]));
const cloudWork = () => JSON.parse(h.get(K.rec)!.get("current")!);
const card = async (b: any, id: string) => (use(b), (await b.history.loadHistory()).find((c: any) => c.id === id));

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
    if (method === "GET") {
      photoAsks.push(req.nextUrl.searchParams.get("id")!);
      if (photoDown) return new Response("x", { status: 500 });
    }
    return (photoRoute as any)[method](req);
  };
});
beforeEach(() => {
  h.clear();
  blobs.clear();
  photoDown = false;
  photoAsks = [];
});

/** Chrome and Edge, both showing the same items. */
async function pair(...groups: any[]) {
  const chrome = await browser();
  await pull(chrome);
  await save(chrome, screen(groups));
  await push(chrome);
  const edge = await browser();
  await sync(edge);
  return { chrome, edge };
}

describe("an old browser wakes up", () => {
  it("opening it sends nothing, and it shows the newer work", async () => {
    const { chrome, edge } = await pair(item("one"), item("two"));
    await open(edge); // she was in Edge, days ago
    await sync(edge);
    // In Chrome: "one" is posted and gone to History, "two" is reworded, "three" is new.
    const posted = item("one", "Title one", { postStatus: "posted", listingId: "123" });
    await save(chrome, screen([posted, item("two")]));
    await save(chrome, screen([item("two", "Better"), item("three")]));
    await push(chrome);
    const revs = JSON.stringify([...h.get(K.rev)!]);
    // Edge opens. The cloud is slow: the page is already open, and saved.
    await open(edge);
    use(edge);
    expect(edge.dirty.dirtyKeys()).toEqual([]);
    await sync(edge);
    expect(await titles(edge)).toEqual({ two: "Better", three: "Title three" });
    expect((await card(edge, "one")).published).toBe(true);
    // Edge changed nothing in the cloud.
    expect(JSON.stringify([...h.get(K.rev)!])).toBe(revs);
  });

  it("one that already spoiled the cloud is put right: on eBay stays on eBay", async () => {
    const posted = item("tous", "Tous case", { postStatus: "posted", listingId: "123" });
    const { chrome, edge } = await pair(posted);
    // The old version's damage: an unposted copy, newer, in the cloud.
    const old = item("tous", "Old text");
    const cloud = { ...cloudWork(), groups: [old] };
    const c = { id: "tous", savedAt: Date.now() + 9e6, published: false, group: old };
    const bump = String(Date.now() + 5_000);
    h.get(K.rec)!.set("current", JSON.stringify(cloud));
    h.get(K.rec)!.set("history:card:tous", JSON.stringify(c));
    h.get(K.rev)!.set("current", bump);
    h.get(K.rev)!.set("history:card:tous", bump);
    await sync(chrome);
    expect((await work(chrome)).groups[0].listing.title).toBe("Tous case");
    expect((await card(chrome, "tous")).published).toBe(true);
    await sync(edge);
    expect((await work(edge)).groups[0].postStatus).toBe("posted");
    expect(cloudWork().groups[0].postStatus).toBe("posted");
    expect(JSON.parse(h.get(K.rec)!.get("history:card:tous")!).published).toBe(true);
  });

  it("with a change of its own from days ago: that one stays, nothing else comes back", async () => {
    const { chrome, edge } = await pair(item("one"), item("two"), item("three"));
    await save(edge, screen([item("one"), item("two", "Edge wrote this"), item("three")]));
    // ...and Edge was closed before it was sent. Chrome moved on.
    await save(chrome, screen([item("two"), item("three", "Chrome wrote this")]));
    await push(chrome);
    await open(edge);
    await sync(edge);
    await sync(chrome);
    const want = { two: "Edge wrote this", three: "Chrome wrote this" };
    expect(await titles(edge)).toEqual(want);
    expect(await titles(chrome)).toEqual(want);
  });
});

describe("both browsers changed something", () => {
  it("different items: both changes stay, in both", async () => {
    const { chrome, edge } = await pair(item("one"), item("two"));
    await save(chrome, screen([item("one", "C1"), item("two"), item("cnew")]));
    await save(edge, screen([item("one"), item("two", "E2"), item("enew")]));
    await push(chrome);
    await push(edge);
    await sync(chrome);
    const want = { one: "C1", two: "E2", cnew: "Title cnew", enew: "Title enew" };
    expect(await titles(chrome)).toEqual(want);
    expect(await titles(edge)).toEqual(want);
    // Every photo is there too, with its big copy.
    for (const b of [chrome, edge])
      expect((await work(b)).photos.map((p: any) => [p.id, Boolean(p.data && p.uploadData)]).sort()).toEqual(
        ["cnew", "enew", "one", "two"].map((x) => [`photo-${x}`, true]),
      );
  });

  it("the same item: the later text stays, the other one is its spare copy", async () => {
    const { chrome, edge } = await pair(item("one"));
    await save(chrome, screen([item("one", "Earlier")]));
    await save(edge, screen([item("one", "Later")]));
    await push(chrome);
    await push(edge);
    await sync(chrome);
    for (const b of [chrome, edge]) {
      const g = (await work(b)).groups[0];
      expect(g.listing.title).toBe("Later");
      expect(g.previousVersion.fields.listing.title).toBe("Earlier");
    }
  });

  it("saving at the very same moment: the cloud refuses the second, and nothing is lost", async () => {
    const { chrome, edge } = await pair(item("one"), item("two"));
    await save(chrome, screen([item("one", "C1"), item("two")]));
    await save(edge, screen([item("one"), item("two", "E2")]));
    // Edge has looked, seen nothing new, and is about to send; Chrome gets in first.
    const real = globalThis.fetch;
    let once = true;
    (globalThis as any).fetch = async (url: string, init: any) => {
      if (once && String(init?.body).includes('"put"')) {
        once = false;
        await push(chrome);
        use(edge);
      }
      return real(url as any, init);
    };
    await push(edge);
    (globalThis as any).fetch = real;
    await sync(chrome);
    expect(await titles(chrome)).toEqual({ one: "C1", two: "E2" });
    expect(await titles(edge)).toEqual({ one: "C1", two: "E2" });
  });

  it("deleted for good in one: stays deleted, even the very last one", async () => {
    const { chrome, edge } = await pair(item("one"), item("two"));
    await save(edge, screen([item("two")], { deletedGroupIds: ["one"], erasedPhotoIds: ["photo-one"] }));
    await push(edge);
    await open(chrome);
    await sync(chrome);
    expect(await titles(chrome)).toEqual({ two: "Title two" });
    await save(chrome, screen([], { deletedGroupIds: ["one", "two"], erasedPhotoIds: ["photo-one", "photo-two"] }));
    await push(chrome);
    await sync(edge);
    expect((await work(edge)).groups).toEqual([]);
    await sync(chrome);
    expect((await work(chrome)).groups).toEqual([]);
    expect(cloudWork().groups).toEqual([]);
  });

  it("deleted in one, reworded in the other before that: the deletion she confirmed wins", async () => {
    const { chrome, edge } = await pair(item("one"), item("two"));
    await save(chrome, screen([item("one", "New words"), item("two")]));
    await save(edge, screen([item("two")], { deletedGroupIds: ["one"] }));
    await push(chrome);
    await push(edge);
    await sync(chrome);
    expect(await titles(chrome)).toEqual({ two: "Title two" });
  });

  it("moved to History in one, reworded in the other: the draft stays", async () => {
    const { chrome, edge } = await pair(item("one"), item("two"));
    await save(chrome, screen([item("two")]));
    await save(edge, screen([item("one", "Reworded"), item("two")]));
    await push(chrome);
    await push(edge);
    await sync(chrome);
    expect(await titles(chrome)).toEqual({ one: "Reworded", two: "Title two" });
  });
});

describe("photos", () => {
  it("no internet halfway: the screen is not touched, nothing is dropped, and it goes on from there", async () => {
    const { chrome, edge } = await pair(item("one"));
    await save(chrome, screen([item("one"), item("two")], { photos: ["one", "two", "loose"].map((x) => photo(`photo-${x}`)) }));
    await push(chrome);
    photoDown = true;
    await expect(pull(edge)).rejects.toThrow();
    expect(await titles(edge)).toEqual({ one: "Title one" });
    photoDown = false;
    await sync(edge);
    expect((await work(edge)).photos.map((p: any) => p.id).sort()).toEqual(["photo-loose", "photo-one", "photo-two"]);
    expect(cloudWork().photos).toHaveLength(3);
  });

  it("a photo the cloud lost: a change in the browser without it never takes it from the one that has it", async () => {
    const { chrome, edge } = await pair(item("one"));
    const photos = ["photo-one", "photo-loose"].map(photo);
    await save(chrome, screen([item("one")], { photos }));
    await push(chrome);
    blobs.delete("olya/p/photo-loose.jpg");
    await sync(edge);
    const here = await work(edge);
    expect(here.photos).toHaveLength(1);
    await save(edge, { ...here, groups: [item("one", "From Edge")], updatedAt: ++clock });
    await push(edge);
    await sync(chrome);
    const back = await work(chrome);
    expect(back.groups[0].listing.title).toBe("From Edge");
    expect(back.photos.map((p: any) => p.id).sort()).toEqual(["photo-loose", "photo-one"]);
    // It is not asked for over and over.
    const asked = photoAsks.length;
    await sync(edge);
    expect(photoAsks.length).toBe(asked);
  });

  it("loose photos removed in one browser leave the other", async () => {
    const { chrome, edge } = await pair(item("one"));
    await save(chrome, screen([item("one")], { photos: ["photo-one", "photo-loose"].map(photo) }));
    await push(chrome);
    await sync(edge);
    expect((await work(edge)).photos).toHaveLength(2);
    await save(edge, screen([item("one")], { erasedPhotoIds: ["photo-loose"] }));
    await push(edge);
    await sync(chrome);
    expect((await work(chrome)).photos).toHaveLength(1);
  });
});

describe("Edge showed 16 photos more than Chrome (23 Dec 2026, 10:43 PM)", () => {
  const ids = Array.from({ length: 16 }, (_, i) => `photo-compact-${i}`);
  const ghost = { id: "ghost", sku: "s", name: "gold compact", photoIds: ids, status: "error" };
  const seventeen = Array.from({ length: 17 }, (_, i) => photo(`photo-loose-${i}`));
  const loose = async (b: any) => {
    const w = await work(b);
    const written = new Set(w.groups.filter((g: any) => g.listing).flatMap((g: any) => g.photoIds));
    return w.photos.filter((p: any) => !written.has(p.id)).length;
  };

  it("photos she erased leave every browser, with the unwritten item an old browser brought back", async () => {
    const chrome = await browser();
    await pull(chrome);
    await save(chrome, screen([item("draft")], { photos: [photo("photo-draft"), ...seventeen], erasedPhotoIds: ids }));
    await push(chrome);
    // Edge as it was: the item, its pictures, and a note that the cloud has them.
    const edge = await browser();
    await sync(edge);
    const all = screen([item("draft"), ghost], { photos: [photo("photo-draft"), ...seventeen, ...ids.map(photo)], erasedPhotoIds: ids });
    for (const b of [edge, chrome]) {
      use(b);
      const db = await b.drafts.openRawDb();
      const mine = b === edge ? all : { ...all, photos: all.photos.slice(0, 18) };
      await new Promise<void>((ok) => {
        const tx = db.transaction("workspace", "readwrite");
        tx.objectStore("workspace").put(mine, "current");
        tx.oncomplete = () => ok();
      });
      db.close();
    }
    const c = JSON.parse(h.get(K.rec)!.get("current")!);
    h.get(K.rec)!.set("current", JSON.stringify({ ...c, groups: [...c.groups, ghost], erasedPhotoIds: ids }));

    await open(edge);
    await sync(edge);
    await open(chrome);
    await sync(chrome);
    await sync(edge);
    for (const b of [edge, chrome]) {
      expect(await loose(b)).toBe(17);
      expect((await work(b)).groups.map((g: any) => g.id)).toEqual(["draft"]);
      expect((await work(b)).photos.some((p: any) => p.id === "photo-draft")).toBe(true);
    }
    expect(cloudWork().groups.map((g: any) => g.id)).toEqual(["draft"]);
  });

  it("photos she did not erase, that the cloud lost, come back to every browser from the one that has them", async () => {
    vi.useFakeTimers({ toFake: ["setInterval"] });
    const edge = await browser();
    await pull(edge);
    await save(edge, screen([item("draft"), ghost], { photos: [photo("photo-draft"), ...ids.map(photo)] }));
    await push(edge);
    // The cloud lost them; a new Chrome gets the item without pictures.
    for (const id of ids) {
      blobs.delete(`olya/p/${id}.jpg`);
      h.get(K.photos)!.delete(id);
    }
    const chrome = await browser();
    photoAsks = [];
    await sync(chrome);
    expect((await work(chrome)).photos).toHaveLength(1);
    expect(photoAsks).toEqual(["photo-draft"]); // it does not ask for what is not there
    // Edge opens: it still has them.
    use(edge);
    (globalThis as any).document = { hidden: false, addEventListener: () => {} };
    await edge.sync.startCloudSync();
    await vi.waitFor(() => expect(edge.sync.syncStateNow().phase).toBe("idle"));
    expect(ids.every((id) => blobs.has(`olya/p/${id}.jpg`))).toBe(true);
    await sync(chrome);
    expect((await work(chrome)).photos.map((p: any) => p.id).sort()).toEqual(["photo-draft", ...ids].sort());
    vi.useRealTimers();
    delete (globalThis as any).document;
  });

  it("a written draft and an item being written keep their photos", () => {
    const w = screen([item("a"), { ...ghost, id: "busy" }], { erasedPhotoIds: ["photo-a", ...ids] });
    expect(withoutErasedItems(w, new Set(["busy"])).groups).toHaveLength(2);
    const some = withoutErasedItems(screen([{ ...ghost, photoIds: [...ids, "photo-new"] }], { erasedPhotoIds: ids }));
    expect(some.groups[0].photoIds).toEqual(["photo-new"]);
  });
});

describe("two windows side by side", () => {
  it("settle: a change goes across once and never bounces back", async () => {
    const { chrome, edge } = await pair(item("one"), item("two"));
    await save(chrome, screen([item("one", "New"), item("two")]));
    expect(await push(chrome)).toBeGreaterThan(0);
    await pull(edge);
    // The page shows it and saves the screen again, on another page of the lister.
    const d = await work(edge);
    use(edge);
    edge.history.resetHistoryMemo();
    await save(edge, { ...d, step: "upload", updatedAt: ++clock });
    expect(await push(edge)).toBe(0);
    expect(await pull(chrome)).toBe(0);
    expect((await work(edge)).step).toBe("upload"); // her page stays open there
    expect((await work(chrome)).step).toBe("listings");
  });

  it("a listing back from the cheap queue is finished by one of them", async () => {
    vi.useFakeTimers({ toFake: ["setInterval"] });
    const { chrome, edge } = await pair(item("one"));
    const start = async (b: any) => {
      use(b);
      (globalThis as any).document = { hidden: false, addEventListener: () => {} };
      await b.sync.startCloudSync();
      await vi.waitFor(() => expect(b.sync.syncStateNow().phase).toBe("idle"));
    };
    await start(chrome);
    await start(edge);
    use(chrome);
    expect(await chrome.sync.claimQueued("one", "batch:0")).toBe(true);
    use(edge);
    expect(await edge.sync.claimQueued("one", "batch:0")).toBe(false);
    use(chrome);
    expect(await chrome.sync.claimQueued("one", "batch:0")).toBe(true);
    use(edge);
    expect(await edge.sync.claimQueued("one", "batch:1")).toBe(true); // the next one is free
    // Chrome changes something: Edge sees it at its next look.
    await save(chrome, screen([item("one", "Seen by itself")]));
    await push(chrome);
    use(edge);
    await edge.sync.lookForChanges(true);
    expect(await titles(edge)).toEqual({ one: "Seen by itself" });
    vi.useRealTimers();
    delete (globalThis as any).document;
  });
});

describe("the rules on their own", () => {
  it("an item being written here is never taken from under it", () => {
    const base = screen([item("one")]);
    const now = screen([{ ...item("one"), status: "writing" }]);
    const gone = mergeSince(baseOf(base), now, screen([]), new Set(["one"])) as any;
    expect(gone.groups[0].status).toBe("writing");
    const changed = mergeSince(baseOf(base), now, screen([item("one", "Elsewhere")]), new Set(["one"])) as any;
    expect(changed.groups[0].status).toBe("writing");
  });
  it("written beats not written, on eBay beats everything", () => {
    const blank = { ...item("x"), listing: undefined, status: "idle" } as any;
    expect(laterGroup(item("x") as any, blank, false).listing).toBeTruthy();
    const posted = item("x", "P", { postStatus: "posted" }) as any;
    expect(laterGroup(posted, item("x", "later") as any, false).postStatus).toBe("posted");
  });
  it("with no shared past, everything of both stays", () => {
    const both = mergeSince(undefined, screen([item("a")]), screen([item("b")])) as any;
    expect(both.groups.map((g: any) => g.id).sort()).toEqual(["a", "b"]);
    expect(both.photos).toHaveLength(2);
  });
  it("the time and the open page are not a change", () => {
    const a = screen([item("a")]);
    expect(workMark({ ...a, updatedAt: 9, step: "upload" })).toBe(workMark(a));
    expect(workMark({ ...a, groups: [item("a", "b")] })).not.toBe(workMark(a));
  });
});
