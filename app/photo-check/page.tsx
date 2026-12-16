"use client";

// Проверка фото в облаке рабочего листера (Olya, 15 Dec 2026). Только читает.
import { useEffect, useState, type CSSProperties } from "react";
import { apiPost } from "@/lib/api-client";
import type { PhotoCheck } from "@/lib/photo-check";

const cell: CSSProperties = { padding: "6px 10px", borderTop: "1px solid rgba(0,0,0,.1)", textAlign: "left" };
const date = (ms?: number) => (ms ? new Date(ms).toLocaleDateString("ru-RU") : "—");

export default function PhotoCheckPage() {
  const [check, setCheck] = useState<PhotoCheck | null>(null);
  const [readTest, setReadTest] = useState<{ id: string; cached: number | string; direct: number | string }[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const run = async () => {
    setBusy(true);
    setError("");
    try {
      const res = await apiPost("/api/cloud/photo-check", {});
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.ok) throw new Error(data?.error || `Ошибка ${res.status}`);
      setCheck(data.check);
      setReadTest(Array.isArray(data.readTest) ? data.readTest : []);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    void run();
  }, []);

  const w = check?.workScreen;
  return (
    <main style={{ maxWidth: 1000, margin: "30px auto", padding: "0 16px", fontFamily: "Georgia, serif" }}>
      <h1>Проверка фото в облаке основной версии</h1>
      <p>Эта страница только смотрит. Она ничего не удаляет и не меняет, и ИИ не запускает.</p>
      <button type="button" className="btn btn-ghost" onClick={() => void run()} disabled={busy}>
        {busy ? "Проверяю…" : "Проверить ещё раз"}
      </button>
      {error && <p style={{ color: "#a33" }}>{error}</p>}
      {check && w && (
        <>
          <h2>1. Что лежит в облаке</h2>
          <p>
            Фото в облаке основной версии: <b>{check.cloudPhotos}</b> ({check.cloudMB} МБ).
          </p>
          <table style={{ borderCollapse: "collapse", width: "100%" }}>
            <tbody>
              <tr><td style={cell}>Нужны черновикам, которые ещё не на eBay</td><td style={cell}><b>{check.groups.drafts.count}</b> ({check.groups.drafts.mb} МБ)</td></tr>
              <tr><td style={cell}>Только у вещей, уже выставленных на eBay</td><td style={cell}><b>{check.groups.posted.count}</b> ({check.groups.posted.mb} МБ)</td></tr>
              <tr><td style={cell}>Только на рабочем экране, без товара</td><td style={cell}><b>{check.groups.workScreen.count}</b> ({check.groups.workScreen.mb} МБ)</td></tr>
              <tr><td style={cell}>Ничьи</td><td style={cell}><b>{check.groups.nobody.count}</b> ({check.groups.nobody.mb} МБ)</td></tr>
            </tbody>
          </table>

          <h2>2. «Needs review»</h2>
          <table style={{ borderCollapse: "collapse", width: "100%" }}>
            <tbody>
              <tr><td style={cell}>Названий фото в «Needs review»</td><td style={cell}><b>{w.needsReview}</b></td></tr>
              <tr><td style={cell}>Из них есть в облаке</td><td style={cell}><b>{w.needsReviewInCloud}</b></td></tr>
              <tr><td style={cell}>Из них принадлежат какой-то карточке</td><td style={cell}><b>{w.needsReviewInACard}</b></td></tr>
              <tr><td style={cell}>Из них облако помнит как загруженные</td><td style={cell}><b>{w.needsReviewEverUploaded}</b></td></tr>
              <tr><td style={cell}>Из них записаны в облаке как фото рабочего экрана</td><td style={cell}><b>{w.needsReviewInScreenPhotos}</b></td></tr>
            </tbody>
          </table>

          <h2>3. Карточки: сколько фото ждут и сколько есть</h2>
          <p>Сначала черновики, которые ещё не на eBay. Красным — где фото не хватает.</p>
          <table style={{ borderCollapse: "collapse", width: "100%", fontSize: 14 }}>
            <thead>
              <tr>
                <th style={cell}>Название</th>
                <th style={cell}>SKU</th>
                <th style={cell}>На eBay?</th>
                <th style={cell}>Сохранено</th>
                <th style={cell}>Ждёт фото</th>
                <th style={cell}>Есть в облаке</th>
                <th style={cell}>Нет нигде</th>
              </tr>
            </thead>
            <tbody>
              {check.cards.map((c) => (
                <tr key={`${c.key}-${c.sku}`} style={c.missing || (!c.posted && c.expected === 0) ? { background: "#fbe3e3" } : undefined}>
                  <td style={cell}>{c.title}</td>
                  <td style={cell}>{c.sku}</td>
                  <td style={cell}>{c.posted ? "да" : "нет"}</td>
                  <td style={cell}>{date(c.savedAt)}</td>
                  <td style={cell}>{c.expected}{c.lost ? ` (+${c.lost} потерянных)` : ""}</td>
                  <td style={cell}>{c.inCloud}</td>
                  <td style={cell}>{c.missing}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <h2>4. Пробное чтение фото из облака</h2>
          <p>Сайт пробует прочитать несколько фото, которые есть в облаке, но не показались. Число — это размер прочитанного фото в байтах.</p>
          <table style={{ borderCollapse: "collapse", width: "100%" }}>
            <thead>
              <tr>
                <th style={cell}>Фото</th>
                <th style={cell}>Обычное чтение</th>
                <th style={cell}>Чтение напрямую</th>
              </tr>
            </thead>
            <tbody>
              {readTest.map((r, i) => (
                <tr key={`${r.id}-${i}`}>
                  <td style={cell}>{i + 1}</td>
                  <td style={cell}>{typeof r.cached === "number" ? `прочитано (${r.cached})` : r.cached}</td>
                  <td style={cell}>{typeof r.direct === "number" ? `прочитано (${r.direct})` : r.direct}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p style={{ fontSize: 14 }}>
            Фото, которых нет в облаке: облако помнит загрузку у <b>{check.missingEverUploaded}</b>, не помнит у{" "}
            <b>{check.missingNeverRecorded}</b>.
          </p>
        </>
      )}
    </main>
  );
}
