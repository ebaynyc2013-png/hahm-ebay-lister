"use client";

// Платная проверка дешёвого поиска на 3 вещах (Olya, 23 Dec 2026). Только
// поиск: ничего не пишет в черновики. Запускается один раз.
import { useEffect, useState, type CSSProperties } from "react";
import { apiPost } from "@/lib/api-client";
import type { AiUsage } from "@/lib/ai-usage";
import type { ProductLookup } from "@/lib/product-lookup";
import {
  CHECK_KEY,
  MAX_ITEMS,
  RESULT_KEY,
  fullPrice,
  mayRunNext,
  spent,
  type CheckItem,
  type CheckResult,
} from "@/lib/search-check";

const cell: CSSProperties = { padding: "8px 10px", borderTop: "1px solid rgba(0,0,0,.1)", textAlign: "left" };
const cents = (usd: number) => `${(usd * 100).toFixed(1)}¢`;

function stored<T>(key: string): T | null {
  try {
    return JSON.parse(window.localStorage.getItem(key) ?? "null") as T | null;
  } catch {
    return null;
  }
}

export default function SearchCheckPage() {
  const [items, setItems] = useState<CheckItem[]>([]);
  const [results, setResults] = useState<CheckResult[]>([]);
  const [started, setStarted] = useState(true);
  const [now, setNow] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    setItems((stored<CheckItem[]>(CHECK_KEY) ?? []).slice(0, MAX_ITEMS));
    const saved = stored<{ results: CheckResult[]; error: string }>(RESULT_KEY);
    setResults(saved?.results ?? []);
    setError(saved?.error ?? "");
    setStarted(Boolean(saved));
  }, []);

  const run = async () => {
    if (started) return;
    setStarted(true);
    const done: CheckResult[] = [];
    let problem = "";
    for (const item of items) {
      if (!mayRunNext(done.reduce((n, r) => n + r.usd, 0), done.length)) break;
      setNow(`Ищу: ${item.name}`);
      // Written down before the search, so a reload can never pay twice.
      window.localStorage.setItem(RESULT_KEY, JSON.stringify({ results: done, error: `${item.name}: прервано` }));
      try {
        const res = await apiPost("/api/lookup", { listing: item.listing, images: item.images });
        // No code entered: nothing ran and nothing was paid.
        if (res.status === 401) {
          window.localStorage.removeItem(RESULT_KEY);
          setNow("");
          setStarted(false);
          return;
        }
        const data = (await res.json()) as { ok?: boolean; error?: string; lookup?: ProductLookup; usage?: AiUsage[] };
        if (!data.ok || !data.lookup) throw new Error(data.error || `Ошибка ${res.status}`);
        const usage = data.usage ?? [];
        done.push({
          name: item.name,
          oldUsd: item.oldUsd,
          old: item.old,
          usd: spent(usage),
          fullPriceUsd: fullPrice(usage),
          usage,
          lookup: data.lookup,
        });
      } catch (e) {
        // What a failed search cost is not known: stop here.
        problem = `${item.name}: ${(e as Error).message}`;
      }
      window.localStorage.setItem(RESULT_KEY, JSON.stringify({ results: done, error: problem }));
      setResults([...done]);
      if (problem) break;
    }
    setNow("");
    setError(problem);
  };

  const total = results.reduce((n, r) => n + r.usd, 0);
  return (
    <main style={{ maxWidth: 1000, margin: "30px auto", padding: "0 16px", fontFamily: "Georgia, serif" }}>
      <h1>Проверка дешёвого поиска</h1>
      <p>
        {items.length
          ? `Вещей: ${items.length}. Не дороже 60¢ за всё. Черновики не меняются.`
          : "Здесь пока нет вещей для проверки."}
      </p>
      {!started && items.length > 0 && (
        <button type="button" className="btn" onClick={() => void run()}>
          Начать проверку
        </button>
      )}
      {now && <p>{now}…</p>}
      {error && <p style={{ color: "#a33" }}>Остановилась: {error}</p>}
      {results.length > 0 && (
        <>
          <table style={{ borderCollapse: "collapse", width: "100%" }}>
            <thead>
              <tr>
                <th style={cell}>Вещь</th>
                <th style={cell}>Раньше</th>
                <th style={cell}>Теперь</th>
                <th style={cell}>Этот же поиск по полной цене</th>
                <th style={cell}>Нашёл раньше</th>
                <th style={cell}>Нашёл теперь</th>
              </tr>
            </thead>
            <tbody>
              {results.map((r) => (
                <tr key={r.name}>
                  <td style={cell}>{r.name}</td>
                  <td style={cell}>{cents(r.oldUsd)}</td>
                  <td style={cell}>
                    <b>{cents(r.usd)}</b>
                  </td>
                  <td style={cell}>{cents(r.fullPriceUsd)}</td>
                  <td style={cell}>
                    {r.old.status} {r.old.site} {r.old.model_name}, цен: {r.old.prices}
                  </td>
                  <td style={cell}>
                    {r.lookup.status} {r.lookup.source?.site} {r.lookup.model_name}, цен: {r.lookup.prices?.length ?? 0}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!now && <p>Проверка закончена. Всего потрачено: {cents(total)}</p>}
        </>
      )}
    </main>
  );
}
