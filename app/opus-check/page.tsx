"use client";

// Платная проверка нового Opus на 3 готовых вещах (Olya, 24 Dec 2026).
// Черновики не меняются. Каждая вещь пишется один раз, без повторов.
import { useEffect, useState, type CSSProperties } from "react";
import { apiPost } from "@/lib/api-client";
import { referencesForAnalysis, type BrandMark } from "@/lib/brand-memory";
import { rulesToSend, type StoredRule } from "@/lib/listing-memory";
import { LIMIT_USD, PLAN_KEY, RESULT_KEY } from "@/lib/opus-check";
import { fitPhotosForAnalysis } from "@/lib/resize";
import { pickPhrases, type PhraseUses } from "@/lib/style-rotation";
import type { ListingResult } from "@/lib/types";

interface Item {
  id: string;
  name: string;
  profile: string;
  old: ListingResult;
  images?: { mediaType: string; data: string }[];
  /** An item already on eBay: her own photos as eBay keeps them. */
  urls?: string[];
}
interface Plan {
  items: Item[];
  marks: BrandMark[];
  rules: StoredRule[];
  uses: PhraseUses;
}
interface Result {
  id: string;
  name: string;
  at: number;
  ok?: boolean;
  error?: string;
  usd?: number;
  usage?: { cache_read_input_tokens?: number; cache_creation_input_tokens?: number };
  listing?: ListingResult;
}

const cell: CSSProperties = { padding: "8px 10px", borderTop: "1px solid rgba(0,0,0,.1)", verticalAlign: "top", whiteSpace: "pre-wrap" };

function stored<T>(key: string): T | null {
  try {
    return JSON.parse(window.localStorage.getItem(key) ?? "null") as T | null;
  } catch {
    return null;
  }
}

/** The same 1024-pixel copy the lister makes of every photo. */
function analysisCopy(url: string): Promise<{ mediaType: string; data: string }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onerror = () => reject(new Error("Фото не открылось"));
    img.onload = () => {
      if (Math.max(img.width, img.height) < 1000) return reject(new Error(`Фото маленькое: ${img.width}x${img.height}`));
      const k = Math.min(1, 1024 / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * k);
      c.height = Math.round(img.height * k);
      c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
      resolve({ mediaType: "image/jpeg", data: c.toDataURL("image/jpeg", 0.82).split(",")[1] });
    };
    img.src = url;
  });
}

export default function OpusCheckPage() {
  const [plan, setPlan] = useState<Plan | null>(null);
  const [results, setResults] = useState<Result[]>([]);
  const [started, setStarted] = useState(true);
  const [now, setNow] = useState("");

  useEffect(() => {
    setPlan(stored<Plan>(PLAN_KEY));
    const saved = stored<Result[]>(RESULT_KEY);
    setResults(saved ?? []);
    setStarted(Boolean(saved?.length));
  }, []);

  const run = async () => {
    if (started || !plan) return;
    setStarted(true);
    const done: Result[] = [];
    const save = () => {
      window.localStorage.setItem(RESULT_KEY, JSON.stringify(done));
      setResults([...done]);
    };
    try {
      // Every photo is ready before anything is paid.
      setNow("Готовлю фото");
      const ready = [];
      for (const item of plan.items.slice(0, 3)) {
        const imgs = item.images ?? (await Promise.all((item.urls ?? []).map(analysisCopy)));
        ready.push({ item, images: await fitPhotosForAnalysis(imgs) });
      }
      for (const { item, images } of ready) {
        const before = done.at(-1);
        const spent = done.reduce((n, r) => n + (r.usd ?? 0), 0);
        const warm = Boolean(
          before &&
            Date.now() - before.at < 240_000 &&
            ((before.usage?.cache_read_input_tokens ?? 0) || (before.usage?.cache_creation_input_tokens ?? 0)),
        );
        setNow(`Пишу: ${item.name}`);
        const row: Result = { id: item.id, name: item.name, at: Date.now(), error: "прервано" };
        done.push(row);
        // Written down before the call, so a reload can never pay twice.
        save();
        const res = await apiPost("/api/opus-check", {
          profile: item.profile,
          images,
          references: referencesForAnalysis(plan.marks),
          lessons: [],
          phrases: pickPhrases(plan.uses),
          sellerRules: rulesToSend(plan.rules),
          leftUsd: LIMIT_USD - spent,
          warm,
        });
        const data = (await res.json()) as Omit<Result, "id" | "name" | "at">;
        Object.assign(row, { error: undefined }, data, { at: Date.now() });
        save();
        // A failure, or a cost that is not known, ends the check.
        if (!data.ok || data.usd === undefined) break;
      }
      setNow("");
    } catch (e) {
      setNow(`Остановилась: ${(e as Error).message}`);
    }
  };

  const total = results.reduce((n, r) => n + (r.usd ?? 0), 0);
  return (
    <main style={{ maxWidth: 1100, margin: "30px auto", padding: "0 16px", fontFamily: "Georgia, serif" }}>
      <h1>Проверка нового Opus</h1>
      <p>
        {plan?.items.length
          ? `Вещей: ${plan.items.length}. Не дороже ${LIMIT_USD * 100}¢ за всё. Черновики не меняются.`
          : "Здесь пока нет вещей для проверки."}
      </p>
      {!started && plan && (
        <button type="button" className="btn" onClick={() => void run()}>
          Начать проверку
        </button>
      )}
      {now && <p>{now}…</p>}
      {results.map((r) => {
        const old = plan?.items.find((i) => i.id === r.id)?.old;
        return (
          <section key={r.id}>
            <h2>
              {r.name}: {((r.usd ?? 0) * 100).toFixed(1)}¢ {r.error ? `(${r.error})` : ""}
            </h2>
            <table style={{ width: "100%", tableLayout: "fixed" }}>
              <tbody>
                <tr>
                  <td style={cell}>{old?.title}{"\n\n"}{old?.description}</td>
                  <td style={cell}>{r.listing?.title}{"\n\n"}{r.listing?.description}</td>
                </tr>
              </tbody>
            </table>
          </section>
        );
      })}
      {results.length > 0 && <p>Всего потрачено: {(total * 100).toFixed(1)}¢</p>}
    </main>
  );
}
