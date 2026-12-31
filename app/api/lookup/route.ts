// Finding the item online (the seller, 12 Nov 2026): web search, at most 3
// searches, for the item's own page on the brand's site or a big store.
import { NextRequest, NextResponse } from "next/server";
import type Anthropic from "@anthropic-ai/sdk";
import { guardApiRequest, safeErrorResponse } from "@/lib/api-guard";
import { AnthropicAuthError, anthropicAuthError, getClient, parseModelJson } from "@/lib/anthropic";
import { collectUsage, currentUsage, measuredMessage } from "@/lib/ai-usage";
import { toImageBlock, type ImageBlock } from "@/lib/images";
import {
  LOOKUP_RULES,
  checkLookup,
  activeFirst,
  choosePrices,
  keepSearchedOnly,
  lookupMessage,
  needsLookup,
  skippedLookup,
  searchedTitles,
  searchedUrls,
  type ProductLookup,
} from "@/lib/product-lookup";
import { parseDraftListing, routerImagesSchema } from "@/lib/validation";
import { linkStates } from "@/lib/link-check";

export const maxDuration = 120;

// The mid model (the seller, 29 Nov 2026: "давай пока Sonnet"). The small
// model (13 Nov) read pages for a third of the price but matched the wrong
// item: a Pandora Radiant Elegance ring was "found" as another model and its
// facts written in. To be compared with Opus later.
const LOOKUP_MODEL = "claude-sonnet-4-6";
const MAX_SEARCHES = 3;
const MAX_PHOTOS = 4;

async function handle(req: NextRequest) {
  const denied = guardApiRequest(req);
  if (denied) return denied;
  let body: { listing?: unknown; images?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid request body." }, { status: 400 });
  }
  let listing;
  try {
    listing = parseDraftListing(body.listing);
  } catch {
    return NextResponse.json({ ok: false, error: "This draft could not be read." }, { status: 400 });
  }
  // Only Pandora is searched (31 Dec 2026); any other item: nothing spent.
  if (!needsLookup(listing))
    return NextResponse.json({ ok: true, lookup: skippedLookup(listing), usage: [] });
  const small = routerImagesSchema.safeParse(body.images ?? []);
  const photos = (small.success ? small.data : [])
    .slice(0, MAX_PHOTOS)
    .map((img) => toImageBlock(img))
    .filter((b): b is ImageBlock => Boolean(b));
  try {
    const client: Anthropic = getClient();
    // The cache mark (Olya, 23 Dec 2026: "удешевляем"): each search sends
    // everything read so far to the AI again, ~44k tokens an item at full
    // price. With one mark in the request Anthropic also keeps the search
    // results between those steps, so a re-read costs a tenth. What the AI
    // sees and answers is the same.
    const messages: Anthropic.MessageParam[] = [
      {
        role: "user",
        content: [
          ...photos,
          { type: "text", text: lookupMessage(listing), cache_control: { type: "ephemeral" } },
        ],
      },
    ];
    let resp: Anthropic.Message | null = null;
    let searches = 0;
    // Everything the search returned, across both turns.
    const seenBlocks: unknown[] = [];
    // A long search may pause; let it finish once.
    for (let turn = 0; turn < 2; turn++) {
      resp = await measuredMessage(
        "lookup",
        client,
        {
          model: LOOKUP_MODEL,
          max_tokens: 2500,
          system: LOOKUP_RULES,
          tools: [{ type: "web_search_20250305", name: "web_search", max_uses: MAX_SEARCHES }],
          messages,
        },
        { timeout: 100_000, maxRetries: 0 },
      );
      seenBlocks.push(...resp.content);
      searches +=
        (resp.usage as { server_tool_use?: { web_search_requests?: number } } | undefined)?.server_tool_use
          ?.web_search_requests ?? 0;
      if (resp.stop_reason !== "pause_turn") break;
      messages.push({ role: "assistant", content: resp.content });
    }
    const text = (resp?.content ?? [])
      .filter((b): b is Anthropic.TextBlock => b.type === "text")
      .map((b) => b.text)
      .join("\n");
    let raw: Partial<ProductLookup> | null = null;
    try {
      raw = parseModelJson<Partial<ProductLookup>>(text);
    } catch {
      raw = null;
    }
    // Only links the search really returned: a made-up address opens another
    // page or a whole category (the seller, 12 Dec 2026).
    const lookup = keepSearchedOnly(checkLookup(raw, String(listing.brand ?? "")), searchedUrls(seenBlocks));
    // Only listings of THIS item, by its number or name in the search
    // result's own title, active first, sold only when nothing is for sale
    // (the seller, 12 Dec 2026: a Poshmark "Elegant Sparkle" price was
    // another Pandora ring).
    lookup.prices = choosePrices(lookup, listing, searchedTitles(seenBlocks));
    // Every link is opened before it is shown: a page that is certainly not
    // there is dropped, and a source page that is gone takes its facts with it
    // — nothing could be read from it (the seller, 10 Dec 2026). A brand page
    // that would not open for us keeps its facts but loses its link: she
    // could not open it either (12 Dec 2026).
    const states = await linkStates([
      lookup.source?.url ?? "",
      ...(lookup.prices ?? []).map((p) => p.url),
      ...(lookup.similar ?? []).map((x) => x.url),
      ...(lookup.resale ?? []).map((x) => x.url),
    ]);
    const dead = new Set([...states].filter(([, st]) => st === "dead").map(([u]) => u));
    if (dead.size) {
      lookup.prices = (lookup.prices ?? []).filter((p) => !dead.has(p.url));
      lookup.similar = (lookup.similar ?? []).filter((x) => !dead.has(x.url));
      lookup.resale = (lookup.resale ?? []).filter((x) => !dead.has(x.url));
      if (lookup.source && dead.has(lookup.source.url)) {
        console.log(`[lookup] dead source page, facts dropped: ${lookup.source.url}`);
        for (const k of ["source", "product_name", "model_name", "official_color", "material", "dimensions", "country", "retail_price", "other_facts"] as const)
          delete (lookup as unknown as Record<string, unknown>)[k];
        lookup.status = lookup.similar.length ? "similar" : "not_found";
        lookup.error = "The page the search found does not open any more, so nothing was taken from it.";
      }
    }
    if (lookup.source && lookup.source.url && states.get(lookup.source.url) === "unsure") {
      const was = lookup.source.url;
      console.log(`[lookup] source page would not open for a check, link hidden: ${was}`);
      lookup.prices = (lookup.prices ?? []).filter((p) => p.url !== was);
      lookup.source = { ...lookup.source, url: "" };
    }
    // Active listings first; sold ones only when none of those opens.
    lookup.prices = activeFirst(lookup.prices ?? []);
    // Each search is billed on top of the tokens: $10 per 1,000. Kept as a
    // line of its own so the card's total counts it too.
    if (searches)
      currentUsage().push({
        stage: "web search",
        model: `${searches} search${searches === 1 ? "" : "es"}`,
        input: 0,
        output: 0,
        cacheRead: 0,
        cacheWrite: 0,
        ms: 0,
        ok: true,
        estimatedUsd: searches * 0.01,
      });
    lookup.usd = currentUsage().reduce((n, u) => n + (u.estimatedUsd ?? 0), 0);
    return NextResponse.json({ ok: true, lookup, usage: currentUsage() });
  } catch (e) {
    const fatal = e instanceof AnthropicAuthError ? e : anthropicAuthError(e);
    if (fatal) return NextResponse.json({ ok: false, error: fatal.message }, { status: fatal.status });
    return safeErrorResponse("lookup", e, "Could not look the item up online — please try again.");
  }
}

export async function POST(req: NextRequest) {
  return (await collectUsage(() => handle(req))).result;
}
