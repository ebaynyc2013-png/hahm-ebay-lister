import { NextRequest, NextResponse } from "next/server";
import { guardApiRequest, safeErrorResponse } from "@/lib/api-guard";
import { EBAY_CURRENCY, EBAY_MARKETPLACE_ID, isEbayAppConfigured } from "@/lib/ebay/config";
import { appToken } from "@/lib/ebay/taxonomy";
import { searchComps } from "@/lib/ebay/comps";
import { orderFinds, searchByPhoto } from "@/lib/ebay/photo-match";
import { matchLevel, matchProfile, matchQueries } from "@/lib/ebay/price-match";
import { boundedFetch } from "@/lib/network";
import type { ListingResult } from "@/lib/types";

// TEST COPY ONLY (Olya, 24 Dec 2026): what eBay's free search gives for a few
// queries, beside what the price check makes of the same listing. Only reads
// eBay's public listings; no AI, no cost.
export const maxDuration = 30;

interface Query {
  q: string;
  category?: string;
  condition?: "NEW" | "USED";
}

export async function POST(req: NextRequest) {
  if (process.env.VERCEL_ENV === "production")
    return NextResponse.json({ ok: false, error: "Not here." }, { status: 404 });
  const denied = guardApiRequest(req);
  if (denied) return denied;
  if (!isEbayAppConfigured())
    return NextResponse.json({ ok: false, error: "eBay isn't configured." }, { status: 200 });
  try {
    const body = (await req.json()) as { listing: ListingResult; queries?: Query[]; images?: string[]; imageUrls?: string[] };
    const token = await appToken();
    // Search by photo (Olya, 26 Dec 2026): what eBay answers, and the calls left today.
    const pictures = [...(body.images ?? [])];
    for (const u of (body.imageUrls ?? []).slice(0, 2))
      if (new URL(u).hostname === "i.ebayimg.com")
        pictures.push(Buffer.from(await (await boundedFetch(u)).arrayBuffer()).toString("base64"));
    const started = Date.now();
    const limits = pictures.length
      ? await boundedFetch("https://api.ebay.com/developer/analytics/v1_beta/rate_limit/?api_context=buy&api_name=browse", { headers: { Authorization: `Bearer ${token}`, Accept: "application/json" } })
          .then(async (r) => ({ status: r.status, body: await r.json().catch(() => null) }))
          .catch((e) => ({ status: 0, body: String(e) }))
      : undefined;
    const comps = await searchComps(token, body.listing, pictures.slice(0, 2));
    const ms = Date.now() - started;
    const profile = matchProfile(body.listing);
    // Which place each find has in the two searches by photo (26 Dec 2026).
    const finds = pictures.length ? await searchByPhoto<Record<string, any>>(token, body.listing, pictures.slice(0, 2), profile).catch((e) => String(e)) : undefined;
    const photo =
      finds && typeof finds !== "string"
        ? {
            wide: finds.wide.slice(0, 30).map((h) => [h.rank, h.title, h.item.price?.value]),
            near: finds.near.slice(0, 40).map((h) => [h.rank, h.title, h.item.price?.value]),
            total: [finds.wide.length, finds.near.length],
            order: orderFinds(finds, profile).slice(0, 12).map((h) => h.title),
          }
        : finds;
    const raw = await Promise.all(
      (body.queries ?? []).slice(0, 5).map(async (x) => {
        const p = new URLSearchParams({
          q: String(x.q).slice(0, 100),
          limit: "50",
          filter: `buyingOptions:{FIXED_PRICE},priceCurrency:${EBAY_CURRENCY}${x.condition ? `,conditions:{${x.condition}}` : ""}`,
        });
        if (x.category) p.set("category_ids", String(x.category));
        const r = await boundedFetch(`https://api.ebay.com/buy/browse/v1/item_summary/search?${p}`, {
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: "application/json",
            "X-EBAY-C-MARKETPLACE-ID": EBAY_MARKETPLACE_ID,
          },
        });
        const d = await r.json().catch(() => null);
        return {
          ...x,
          status: r.status,
          total: d?.total ?? 0,
          items: ((d?.itemSummaries ?? []) as Record<string, any>[]).map((it) => ({
            id: it.itemId,
            t: it.title,
            lv: matchLevel(String(it.title ?? ""), profile),
            p: Number(it.price?.value),
            s: it.shippingOptions?.[0]?.shippingCost?.value,
            c: it.conditionId,
            cat: it.leafCategoryIds?.[0],
          })),
        };
      }),
    );
    return NextResponse.json({
      ok: true,
      comps,
      raw,
      ms,
      photo,
      limits,
      words: { name: profile.name, core: profile.core, codes: profile.codes, kind: profile.kind, queries: matchQueries(body.listing, profile) },
    });
  } catch (e) {
    return safeErrorResponse("ebay/comps-raw", e, "eBay's search did not answer.");
  }
}
