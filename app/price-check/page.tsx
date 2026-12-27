"use client";

// Бесплатное сравнение проверки цен eBay (Olya, 24 Dec 2026). Только на
// пробном листере, без ИИ; черновики не меняются.
import { useEffect, useState } from "react";
import { apiPost } from "@/lib/api-client";
import type { CompsSummary, ListingResult } from "@/lib/types";

interface Plan {
  id: string;
  name: string;
  listing: ListingResult;
  queries?: unknown[];
  images?: string[];
  imageUrls?: string[];
}
const PLAN = "price-check:plan";
const OUT = "price-check:results";

export default function PriceCheckPage() {
  const [plan, setPlan] = useState<Plan[]>([]);
  const [rows, setRows] = useState<{ name: string; comps?: CompsSummary; error?: string }[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    try {
      setPlan(JSON.parse(window.localStorage.getItem(PLAN) ?? "[]") as Plan[]);
    } catch {
      setPlan([]);
    }
  }, []);
  // Her own photos, handed over by her main lister's page in the same Chrome.
  useEffect(() => {
    const take = (e: MessageEvent) => {
      if (e.origin === "https://hahm-ebay-lister-beta.vercel.app" && Array.isArray(e.data?.priceCheckPlan)) setPlan(e.data.priceCheckPlan as Plan[]);
    };
    window.addEventListener("message", take);
    return () => window.removeEventListener("message", take);
  }, []);
  const run = async () => {
    setBusy(true);
    const out: { id: string; name: string; comps?: CompsSummary; raw?: unknown; words?: unknown; ms?: unknown; limits?: unknown; photo?: unknown; error?: string }[] = [];
    for (const p of plan) {
      const res = await apiPost("/api/ebay/comps-raw", { listing: p.listing, queries: p.queries, images: p.images, imageUrls: p.imageUrls });
      const d = (await res.json().catch(() => ({}))) as { ok?: boolean; comps?: CompsSummary; raw?: unknown; words?: unknown; ms?: unknown; limits?: unknown; photo?: unknown; error?: string };
      out.push({ id: p.id, name: p.name, comps: d.comps, raw: d.raw, words: d.words, ms: d.ms, limits: d.limits, photo: d.photo, error: d.ok ? undefined : d.error || String(res.status) });
      setRows([...out]);
      if (res.status === 401) break;
    }
    window.localStorage.setItem(OUT, JSON.stringify(out));
    setBusy(false);
  };
  return (
    <main style={{ maxWidth: 1000, margin: "30px auto", padding: "0 16px", fontFamily: "Georgia, serif" }}>
      <h1>Проверка цен eBay</h1>
      <p>{plan.length ? `Вещей: ${plan.length}. Это бесплатно, черновики не меняются.` : "Здесь пока нет вещей для проверки."}</p>
      {plan.length > 0 && (
        <button type="button" className="btn" onClick={() => void run()} disabled={busy}>
          {busy ? "Проверяю…" : "Начать проверку"}
        </button>
      )}
      <ul>
        {rows.map((r, i) => (
          <li key={i}>
            {r.name}: {r.error ? r.error : `цен ${r.comps?.count ?? 0}`}
          </li>
        ))}
      </ul>
      {!busy && rows.length > 0 && <p>Готово: {rows.length}</p>}
    </main>
  );
}
