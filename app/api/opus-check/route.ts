import type Anthropic from "@anthropic-ai/sdk";
import { NextRequest, NextResponse } from "next/server";
import { buildAnalysisParams, finishListing, firstText, startAnalysis } from "@/lib/analyze-core";
import { anthropicReason } from "@/lib/anthropic";
import { guardApiRequest } from "@/lib/api-guard";
import { CHECK_MODEL, answerRoom, newOpusUsd } from "@/lib/opus-check";

// TEST COPY ONLY (Olya, 24 Dec 2026: "Да, запускай", at most 70 cents in all):
// one finished item written once more by the newer Opus. One call, never
// repeated; nothing is saved and no card is touched.
export const maxDuration = 300;

export async function POST(req: NextRequest) {
  if (process.env.VERCEL_ENV === "production")
    return NextResponse.json({ ok: false, error: "Not here." }, { status: 404 });
  const denied = guardApiRequest(req);
  if (denied) return denied;
  let paid = false;
  try {
    const raw = (await req.json()) as { leftUsd?: number; warm?: boolean; profile?: string };
    // The kind of item comes from her card, so the first step is not paid again.
    if (!raw.profile || raw.profile === "auto")
      return NextResponse.json({ ok: false, error: "No profile.", usd: 0 }, { status: 400 });
    const started = await startAnalysis(raw, Date.now() + 250_000);
    if ("error" in started) return NextResponse.json({ ok: false, error: started.error, usd: 0 }, { status: started.status });
    const { body, client, imageBlocks, profile } = started;
    const base = buildAnalysisParams(body, profile, CHECK_MODEL, imageBlocks);
    // Counting is free: the call goes ahead only if even its dearest outcome
    // stays inside what is left.
    const rules = await client.messages.countTokens({
      model: CHECK_MODEL,
      system: [(base.system as Anthropic.TextBlockParam[])[0]],
      messages: [{ role: "user", content: "x" }],
    });
    const all = await client.messages.countTokens({ model: CHECK_MODEL, system: base.system, messages: base.messages });
    const max = answerRoom({
      rules: rules.input_tokens,
      rest: Math.max(0, all.input_tokens - rules.input_tokens),
      warm: raw.warm === true,
      leftUsd: Number(raw.leftUsd) || 0,
    });
    if (!max)
      return NextResponse.json({ ok: false, error: "Не хватит до потолка", usd: 0, counted: [rules.input_tokens, all.input_tokens] });
    const params = {
      ...base,
      max_tokens: max,
      output_config: { ...base.output_config, effort: "low" },
    } as Anthropic.MessageCreateParamsNonStreaming;
    const t = Date.now();
    paid = true;
    const resp = await client.messages.create(params, { timeout: 240_000, maxRetries: 0 });
    const usage = resp.usage;
    const usd = newOpusUsd(usage);
    const about = { usd, usage, ms: Date.now() - t, stop: resp.stop_reason, model: resp.model, max, blocks: resp.content.map((b) => b.type) };
    console.info(JSON.stringify({ event: "opus_check", ...about }));
    if (resp.stop_reason !== "end_turn")
      return NextResponse.json({ ok: false, error: `Остановился: ${resp.stop_reason}`, ...about });
    const text = firstText(resp);
    try {
      const listing = finishListing(text, {
        imageCount: imageBlocks.length,
        sellerNotes: body.sellerNotes,
        phraseIds: (body.phrases ?? []).map((p) => p.id),
        profile,
      });
      return NextResponse.json({ ok: true, listing, raw: text, ...about });
    } catch (e) {
      return NextResponse.json({ ok: false, error: (e as Error).message, raw: text, ...about });
    }
  } catch (e) {
    // usd is left out when a paid call broke off: its cost is not known.
    return NextResponse.json(
      { ok: false, error: anthropicReason(e) || (e as Error).message, ...(paid ? {} : { usd: 0 }) },
      { status: 502 },
    );
  }
}
