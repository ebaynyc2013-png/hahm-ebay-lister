import { NextRequest, NextResponse } from "next/server";
import { guardApiRequest } from "@/lib/api-guard";
import { accessTokenFromCookie } from "@/lib/ebay/session";
import { activeSealed } from "@/lib/ebay/accounts";
import { ebayJar } from "@/lib/ebay/cloud-accounts";
import { fetchAccountOptions } from "@/lib/ebay/publish";
import { withDeadline } from "@/lib/network";
// TEST COPY ONLY, never to main: see below.
const SAMPLE_OPTIONS = {
  fulfillment: [
    { id: "test-ship-1", name: "TEST sample shipping: Ground" },
    { id: "test-ship-2", name: "TEST sample shipping: Priority" },
    { id: "test-ship-3", name: "TEST sample shipping: Free" },
  ],
  payment: [
    { id: "test-pay-1", name: "TEST sample payment: one" },
    { id: "test-pay-2", name: "TEST sample payment: two" },
  ],
  returns: [{ id: "test-ret-1", name: "TEST sample returns: the only one" }],
  locations: [
    { id: "test-place-1", name: "TEST sample place: first · 00001 · US" },
    { id: "test-place-2", name: "TEST sample place: second · 00002 · US" },
  ],
};
export async function POST(req: NextRequest) {
  const denied = guardApiRequest(req);
  if (denied) return denied;
  return withDeadline(25_000, async () => {
    try {
      const token = await accessTokenFromCookie(
        activeSealed(await ebayJar(req)),
      );
      // TEST COPY ONLY, never to main (31 Dec 2026). eBay cannot be connected
      // on the test copy, so its drafts would show four empty menus. Made-up
      // lists stand in there, to see Returns, Payment and Ship from fill by
      // themselves. They exist in no eBay account and nothing can be posted
      // with them.
      if (!token && process.env.VERCEL_ENV && process.env.VERCEL_ENV !== "production")
        return NextResponse.json({ ok: true, sample: true, options: SAMPLE_OPTIONS });
      if (!token)
        return NextResponse.json(
          {
            ok: false,
            error: "Connect eBay to choose policies and shipping origin.",
          },
          { status: 401 },
        );
      return NextResponse.json({
        ok: true,
        options: await fetchAccountOptions(token),
      });
    } catch (e) {
      return NextResponse.json(
        { ok: false, error: (e as Error).message },
        { status: 502 },
      );
    }
  });
}
