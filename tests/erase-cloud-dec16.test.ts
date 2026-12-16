import { beforeAll, beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { setRedisForTests, K } from "@/lib/cloud/redis";
import * as photoRoute from "@/app/api/cloud/photo/route";

// "Уже на eBay, стереть всё" (Olya, 16 Dec 2026): the cloud erases the photos
// at once, but never one that a record in the cloud still names.

const blobs = new Map<string, Uint8Array>();
vi.mock("@vercel/blob", () => ({
  put: async (path: string, body: Buffer) => void blobs.set(path, new Uint8Array(body)),
  get: async () => null,
  del: async (paths: string[]) => paths.forEach((p) => blobs.delete(p)),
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
};
const CODE = "test-code";
const call = (method: string, url: string, body?: BodyInit) =>
  (photoRoute as any)[method](
    new NextRequest(new URL(url, "http://localhost"), {
      method,
      headers: { "x-app-secret": CODE, "content-type": method === "POST" ? "image/jpeg" : "application/json" },
      body,
    } as any),
  ) as Promise<Response>;
const upload = (id: string) => call("POST", `/api/cloud/photo?id=${id}`, new Uint8Array([1, 2, 3]));
const erase = async (ids: string[]) =>
  (await (await call("DELETE", "/api/cloud/photo", JSON.stringify({ erase: ids }))).json()) as {
    ok: boolean;
    removed: number;
    kept: string[];
  };

beforeAll(() => {
  process.env.APP_SECRET = CODE;
  process.env.UPSTASH_REDIS_REST_URL = "https://x";
  process.env.UPSTASH_REDIS_REST_TOKEN = "x";
  process.env.BLOB_STORE_ID = "x";
  setRedisForTests(fake as any);
});
beforeEach(() => {
  blobs.clear();
  h.clear();
});

it("erases the photos at once, even ones added today", async () => {
  await upload("erase01");
  await upload("erase02");
  await upload("other01");
  const r = await erase(["erase01", "erase02"]);
  expect(r).toEqual({ ok: true, removed: 2, kept: [] });
  expect([...(h.get(K.photos)?.keys() ?? [])]).toEqual(["other01"]);
  expect(blobs.size).toBe(1);
});

it("keeps a photo a record in the cloud still names, and says so", async () => {
  await upload("erase01");
  await upload("draft01");
  m(K.rec).set(
    "current",
    JSON.stringify({
      version: 1,
      photos: [],
      groups: [{ id: "g", sku: "s", name: "n", photoIds: ["draft01"], status: "done" }],
      orphanIds: [],
      updatedAt: 1,
    }),
  );
  const r = await erase(["erase01", "draft01"]);
  expect(r.removed).toBe(1);
  expect(r.kept).toEqual(["draft01"]);
  expect(h.get(K.photos)?.has("draft01")).toBe(true);
});

it("ignores bad ids and ids the cloud does not have", async () => {
  const r = await erase(["../x", "missing1"]);
  expect(r).toEqual({ ok: true, removed: 0, kept: [] });
});

it("the old weekly clean-up still keeps photos newer than a week", async () => {
  await upload("fresh01");
  const res = await call("DELETE", "/api/cloud/photo", JSON.stringify({ keep: [] }));
  expect(((await res.json()) as { removed: number }).removed).toBe(0);
  expect(h.get(K.photos)?.has("fresh01")).toBe(true);
});
