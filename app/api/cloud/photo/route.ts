import { NextRequest, NextResponse } from "next/server";
import { del, get, put } from "@vercel/blob";
import { guardCloudRequest, safeErrorResponse } from "@/lib/api-guard";
import { blobConfigured, OWNER } from "@/lib/cloud/config";
import { fieldsObject, hashObject, K, redis } from "@/lib/cloud/redis";
import { photoIdsInUse } from "@/lib/cloud-records";

export const dynamic = "force-dynamic";

// Photos in the cloud (11 Nov 2026): the eBay-size copy of each photo
// (≤ 2400 px JPEG, ≤ ~2 MB) in a PRIVATE Vercel Blob store — no public link,
// read only through this route with the access code.
//
//   POST   body = JPEG bytes, ?id=<photo id>   → store it (one write per photo)
//   GET    ?id=<photo id>                      → the JPEG
//   DELETE body { keep: [ids] }                → remove photos no record uses
//                                                any more (older than a week)
//   DELETE body { erase: [ids] }               → remove these photos now, unless
//                                                a record still names one
//
// The clean-up also keeps every photo that any record in the cloud still
// names (Olya, 15 Dec 2026): a browser that lacks a draft's photos used to
// send a "keep" list without them, and the cloud threw away the only copy.

const ID_RE = /^[\w\-]{6,80}$/;
const MAX_BYTES = 4_000_000;
const path = (id: string) => `${OWNER}/p/${id}.jpg`;

function off() {
  return NextResponse.json({ ok: false, code: "CLOUD_OFF", error: "Photo storage is not connected." }, { status: 503 });
}

export async function POST(req: NextRequest) {
  const denied = guardCloudRequest(req);
  if (denied) return denied;
  if (!blobConfigured()) return off();
  const id = req.nextUrl.searchParams.get("id") ?? "";
  if (!ID_RE.test(id)) return NextResponse.json({ ok: false, error: "Bad photo id." }, { status: 400 });
  try {
    const bytes = await req.arrayBuffer();
    if (!bytes.byteLength || bytes.byteLength > MAX_BYTES)
      return NextResponse.json({ ok: false, error: "Photo is too large." }, { status: 413 });
    await put(path(id), Buffer.from(bytes), {
      access: "private",
      contentType: "image/jpeg",
      allowOverwrite: true,
      addRandomSuffix: false,
    });
    await redis()?.hset(K.photos, { [id]: String(Date.now()) });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return safeErrorResponse("cloud/photo:put", e, "The photo could not be saved to the cloud.");
  }
}

export async function GET(req: NextRequest) {
  const denied = guardCloudRequest(req);
  if (denied) return denied;
  if (!blobConfigured()) return off();
  const id = req.nextUrl.searchParams.get("id") ?? "";
  if (!ID_RE.test(id)) return NextResponse.json({ ok: false, error: "Bad photo id." }, { status: 400 });
  try {
    const got = await get(path(id), { access: "private" });
    if (!got || !("stream" in got) || !got.stream)
      return NextResponse.json({ ok: false, error: "Photo not found." }, { status: 404 });
    return new Response(got.stream as ReadableStream, {
      headers: {
        "content-type": "image/jpeg",
        // A photo never changes under its id; the browser may keep it.
        "cache-control": "private, max-age=31536000, immutable",
      },
    });
  } catch (e) {
    return safeErrorResponse("cloud/photo:get", e, "The photo could not be read from the cloud.");
  }
}

export async function DELETE(req: NextRequest) {
  const denied = guardCloudRequest(req);
  if (denied) return denied;
  if (!blobConfigured()) return off();
  const r = redis();
  if (!r) return off();
  try {
    const body = await req.json().catch(() => ({}));
    // "Уже на eBay, стереть всё" (Olya, 16 Dec 2026): erase these photos now,
    // not a week later. Still, a photo any record in the cloud names is kept
    // and listed back, so a draft never loses one.
    if (Array.isArray(body?.erase)) {
      const ids = [...new Set((body.erase as unknown[]).map(String).filter((id) => ID_RE.test(id)))].slice(0, 500);
      const needed = await idsTheRecordsNeed(r);
      const stored = hashObject(await r.hgetall(K.photos));
      const kept = ids.filter((id) => needed.has(id));
      const gone = ids.filter((id) => !needed.has(id) && id in stored);
      if (gone.length) {
        await del(gone.map(path));
        await r.hdel(K.photos, ...gone);
      }
      return NextResponse.json({ ok: true, removed: gone.length, kept });
    }
    const keep = new Set<string>(Array.isArray(body?.keep) ? body.keep.map(String) : []);
    // Whatever the cloud's own records still need is never removed. If they
    // cannot be read, nothing is removed (the error below answers instead).
    for (const id of await idsTheRecordsNeed(r)) keep.add(id);
    const stored = hashObject(await r.hgetall(K.photos));
    const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000; // a photo just added elsewhere is never taken
    const gone = Object.entries(stored)
      .filter(([id, at]) => !keep.has(id) && Number(at) < weekAgo)
      .map(([id]) => id);
    if (gone.length) {
      await del(gone.map(path)); // deletes are free on Vercel Blob
      await r.hdel(K.photos, ...gone);
    }
    return NextResponse.json({ ok: true, removed: gone.length });
  } catch (e) {
    return safeErrorResponse("cloud/photo:gc", e, "Old photos could not be cleaned up.");
  }
}

const NEEDS_PHOTOS = (key: string) =>
  key === "current" || key.startsWith("history:card:") || key.startsWith("history:photo:full:");

/** Every photo id named by the work screen and History records in the cloud. */
async function idsTheRecordsNeed(r: NonNullable<ReturnType<typeof redis>>): Promise<Set<string>> {
  const keys = ((await r.hkeys(K.rec)) as unknown[]).map(String).filter(NEEDS_PHOTOS);
  const records: Record<string, string | null> = {};
  for (let i = 0; i < keys.length; i += 200) {
    const batch = keys.slice(i, i + 200);
    Object.assign(records, fieldsObject(batch, await r.hmget(K.rec, ...batch)));
  }
  return photoIdsInUse(records);
}
