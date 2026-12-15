import { NextRequest, NextResponse } from "next/server";
import { list } from "@vercel/blob";
import { guardCloudRequest, safeErrorResponse } from "@/lib/api-guard";
import { blobConfigured } from "@/lib/cloud/config";
import { fieldsObject, hashObject, redis } from "@/lib/cloud/redis";
import { checkPhotos, type StoredPhoto } from "@/lib/photo-check";

export const dynamic = "force-dynamic";

// READ-ONLY check of the WORKING lister's cloud photos (Olya, 15 Dec 2026).
// Runs on the test copy only, and reads the working lister's space ("olya")
// on purpose: that is where her drafts are. It lists and reads; it never
// writes, moves or deletes anything — this file imports no write call.
// Behind the same access code as the rest of the cloud.

const SPACE = "olya";
const REC = `${SPACE}:rec`;
const PHOTOS = `${SPACE}:photos`;
const PREFIX = `${SPACE}/p/`;

const NEEDED = (key: string) =>
  key === "current" || key.startsWith("history:card:") || key.startsWith("history:photo:full:");

export async function POST(req: NextRequest) {
  // Never on the working lister itself: this is a test-copy tool.
  if (process.env.VERCEL_ENV === "production")
    return NextResponse.json({ ok: false, error: "Not here." }, { status: 404 });
  const denied = guardCloudRequest(req);
  if (denied) return denied;
  const r = redis();
  if (!r || !blobConfigured())
    return NextResponse.json({ ok: false, error: "The cloud is not connected." }, { status: 503 });
  try {
    const keys = ((await r.hkeys(REC)) as unknown[]).map(String).filter(NEEDED);
    const records: Record<string, string | null> = {};
    for (let i = 0; i < keys.length; i += 200) {
      const batch = keys.slice(i, i + 200);
      Object.assign(records, fieldsObject(batch, await r.hmget(REC, ...batch)));
    }
    const uploads = hashObject(await r.hgetall(PHOTOS));

    const stored: StoredPhoto[] = [];
    let cursor: string | undefined;
    do {
      const page = await list({ prefix: PREFIX, limit: 1000, cursor });
      for (const b of page.blobs) {
        const id = b.pathname.slice(PREFIX.length).replace(/\.jpg$/, "");
        stored.push({ id, size: b.size, uploadedAt: new Date(b.uploadedAt).toISOString() });
      }
      cursor = page.hasMore ? page.cursor : undefined;
    } while (cursor);

    return NextResponse.json({ ok: true, check: checkPhotos(records, stored, uploads) });
  } catch (e) {
    return safeErrorResponse("cloud/photo-check", e, "The cloud could not be read.");
  }
}
