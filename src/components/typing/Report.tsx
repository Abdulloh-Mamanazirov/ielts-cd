"use client";

import { useEffect, useRef, useState } from "react";

import { daysDone, fmtDur, isDone, PROGRAM, PROMPTS, TOTAL_DAYS, weekOf, WEEKS } from "@/lib/typing/engine";
import type { TypingState } from "@/lib/typing/types";
import { useTyping } from "./store";
import { useClientValue } from "./useClientValue";

/** Whether the browser can hand a PNG to the share sheet (phones: Telegram). */
function canShareFiles(): boolean {
  try {
    const probe = new File([new Blob(["x"], { type: "image/png" })], "t.png", { type: "image/png" });
    return Boolean(navigator.canShare?.({ files: [probe] }));
  } catch {
    return false;
  }
}

type Signed = { name: string; day: number; value: number; date: string; time: string; code: string };

export function ReportView() {
  const { S, repDay, setRepDay, flush } = useTyping();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [signed, setSigned] = useState<Signed | null>(null);
  const [error, setError] = useState<string | null>(null);
  const canShare = useClientValue(canShareFiles, false);

  const list: number[] = [];
  for (let i = 0; i < TOTAL_DAYS; i++) if (isDone(S, i)) list.push(i);
  const day = repDay !== null && list.includes(repDay) ? repDay : (list[list.length - 1] ?? null);

  // The code is signed by the server from what it has stored, so save first.
  useEffect(() => {
    if (day === null) return;
    let live = true;
    (async () => {
      setError(null);
      await flush();
      try {
        const response = await fetch(`/api/typing/report?day=${day}`);
        if (!response.ok) throw new Error();
        const data = (await response.json()) as Signed;
        if (live) setSigned(data);
      } catch {
        if (live) setError("Hisobot kodini olib bo'lmadi. Sahifani yangilab, qayta urinib ko'ring.");
      }
    })();
    return () => {
      live = false;
    };
  }, [day, flush]);


  const ready = signed !== null && day !== null && signed.day === day + 1;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (!ready || day === null) {
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      return;
    }
    void document.fonts.ready.then(() => paintCard(canvas, S, day, signed));
  }, [ready, day, signed, S]);

  const fileName = () =>
    `typing-pro-${(day ?? 0) + 1}-kun-${(signed?.name ?? "oquvchi")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "oquvchi"}.png`;

  const download = () =>
    canvasRef.current?.toBlob((blob) => {
      if (!blob) return;
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = fileName();
      document.body.appendChild(a);
      a.click();
      setTimeout(() => {
        URL.revokeObjectURL(a.href);
        a.remove();
      }, 1500);
    }, "image/png");

  const share = () =>
    canvasRef.current?.toBlob((blob) => {
      if (!blob) return;
      const file = new File([blob], fileName(), { type: "image/png" });
      navigator.share({ files: [file], title: "Typing Pro hisobot" }).catch(() => {});
    }, "image/png");

  return (
    <>
      <div className="dnt-pagehead">
        <div>
          <h1>Kunlik hisobot</h1>
          <p className="dnt-muted">Darsni tugatgach, shu kartani rasm qilib o&apos;qituvchingizga yuboring.</p>
        </div>
        <div className="dnt-row">
          <label className="dnt-small dnt-muted" htmlFor="dnt-rep">
            Kun:
          </label>
          <select
            id="dnt-rep"
            className="dnt-select"
            disabled={!list.length}
            value={day ?? ""}
            onChange={(e) => setRepDay(Number(e.target.value))}
          >
            {list.map((i) => (
              <option key={i} value={i}>
                {i + 1}-kun · {PROGRAM[i].title}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="dnt-report-wrap">
        <div className="dnt-report-canvas">
          <canvas ref={canvasRef} width={1080} height={1350} aria-label="Kunlik hisobot kartasi" />
          {!list.length && (
            <div className="dnt-report-empty">
              Hali birorta kun bajarilmagan. Birinchi darsni tugatganingizdan keyin hisobot kartasi shu yerda paydo
              bo&apos;ladi.
            </div>
          )}
          {list.length > 0 && !ready && (
            <div className="dnt-report-empty">{error ?? "Hisobot tayyorlanmoqda…"}</div>
          )}
        </div>
        <div className="dnt-report-side">
          <button className="dnt-btn dnt-btn-pri" type="button" disabled={!ready} onClick={download}>
            Rasm sifatida yuklab olish (PNG)
          </button>
          {canShare && (
            <button className="dnt-btn" type="button" disabled={!ready} onClick={share}>
              Telegram orqali ulashish
            </button>
          )}
          <div className="dnt-card dnt-flat">
            <h3>Qanday yuboriladi</h3>
            <ol className="dnt-ol" style={{ marginTop: 10 }}>
              <li>&quot;Rasm sifatida yuklab olish&quot; tugmasini bosing.</li>
              <li>Yuklangan rasmni Telegram&apos;da o&apos;qituvchingizga yuboring.</li>
              <li>
                Yoki shu kartani screenshot qiling: Windows&apos;da <kbd>Win</kbd>+<kbd>Shift</kbd>+<kbd>S</kbd>.
              </li>
            </ol>
            <p className="dnt-small dnt-muted" style={{ marginTop: 10 }}>
              Kartadagi tekshiruv kodi natija haqiqiy ekanini tasdiqlaydi. Kartadagi raqamlarni o&apos;zgartirsangiz,
              kod mos kelmay qoladi.
            </p>
          </div>
        </div>
      </div>
    </>
  );
}

// --- drawing -----------------------------------------------------------------

function rrect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function fitText(ctx: CanvasRenderingContext2D, text: string, weight: string, size: number, family: string, maxW: number) {
  let s = size;
  do {
    ctx.font = `${weight} ${s}px ${family}`;
    s -= 2;
  } while (ctx.measureText(text).width > maxW && s > 18);
}

/** The card, at 1080×1350 (a phone-shaped image for Telegram). */
function paintCard(canvas: HTMLCanvasElement, S: TypingState, i: number, signed: Signed) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const W = canvas.width;
  const H = canvas.height;
  const p = PROGRAM[i];
  const st = S.days[i];
  const w = weekOf(i);

  // The page's own fonts (next/font gives them generated family names).
  const style = getComputedStyle(canvas);
  const SANS = style.fontFamily || "Arial, sans-serif";
  const MONO = style.getPropertyValue("--font-mono").trim() || "Consolas, monospace";
  const INK = "#0b1120";
  const MUT = "#667085";
  const LINE = "#e2e5eb";
  const ACC = "#0154f8";
  const SOFT = "#f2f4f8";
  const GOOD = "#0b7a52";
  const X = 80;
  const R = W - 80;

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = ACC;
  ctx.fillRect(0, 0, W, 10);

  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  ctx.font = `700 40px ${SANS}`;
  ctx.fillStyle = INK;
  const brand = "DN-IELTS";
  ctx.fillText(brand, X, 112);
  const bw = ctx.measureText(`${brand} `).width;
  ctx.font = `500 40px ${SANS}`;
  ctx.fillStyle = MUT;
  ctx.fillText("Typing Pro", X + bw, 112);
  ctx.textAlign = "right";
  ctx.font = `700 28px ${MONO}`;
  ctx.fillStyle = INK;
  ctx.fillText(signed.date, R, 100);
  ctx.font = `500 22px ${MONO}`;
  ctx.fillStyle = MUT;
  ctx.fillText(signed.time, R, 132);
  ctx.fillStyle = LINE;
  ctx.fillRect(X, 168, R - X, 2);

  ctx.textAlign = "left";
  ctx.fillStyle = ACC;
  ctx.font = `700 24px ${SANS}`;
  ctx.fillText("KUNLIK HISOBOT", X, 236);
  ctx.fillStyle = INK;
  ctx.font = `700 128px ${SANS}`;
  const big = `${i + 1}-kun`;
  ctx.fillText(big, X - 4, 362);
  const bigW = ctx.measureText(big).width;
  ctx.fillStyle = "#a6adbb";
  ctx.font = `700 56px ${SANS}`;
  ctx.fillText(`/ ${TOTAL_DAYS}`, X + bigW + 18, 362);
  ctx.fillStyle = MUT;
  ctx.font = `600 30px ${SANS}`;
  ctx.fillText(`${w + 1}-hafta · ${WEEKS[w].name}`, X, 422);
  ctx.fillStyle = INK;
  fitText(ctx, p.title, "700", 40, SANS, R - X);
  ctx.fillText(p.title, X, 476);

  ctx.fillStyle = SOFT;
  rrect(ctx, X, 520, R - X, 150, 18);
  ctx.fill();
  ctx.fillStyle = MUT;
  ctx.font = `700 20px ${SANS}`;
  ctx.fillText("O'QUVCHI", X + 32, 566);
  ctx.fillStyle = INK;
  fitText(ctx, signed.name, "700", 50, SANS, R - X - 64);
  ctx.fillText(signed.name, X + 32, 624);

  let stats: Array<[string, string, string]>;
  if (p.t === "free") {
    const pr = PROMPTS[p.prompt ?? ""];
    stats = [
      ["Yozilgan so'zlar", String(signed.value), "so'z"],
      ["Talab", `${pr.words}+`, "so'z"],
      ["Sarflangan vaqt", fmtDur(st?.wms || st?.ms || 0), "daq"],
      ["Yozish tezligi", String(st?.rate ?? 0), "so'z/daq"],
    ];
  } else {
    const accAvg = st?.n ? Math.round((st.accSum / st.n) * 10) / 10 : 0;
    stats = [
      ["Eng yaxshi tezlik", String(signed.value), "WPM"],
      ["O'rtacha aniqlik", String(accAvg), "%"],
      ["Urinishlar", String(st?.n ?? 0), "ta"],
      ["Mashq vaqti", String(Math.max(1, Math.round((st?.ms ?? 0) / 60000))), "daqiqa"],
    ];
  }
  const bxW = (R - X - 24) / 2;
  const bxH = 168;
  const y0 = 700;
  stats.forEach(([label, value, unit], k) => {
    const bx = X + (k % 2) * (bxW + 24);
    const by = y0 + Math.floor(k / 2) * (bxH + 24);
    ctx.strokeStyle = LINE;
    ctx.lineWidth = 2;
    rrect(ctx, bx, by, bxW, bxH, 18);
    ctx.stroke();
    ctx.fillStyle = MUT;
    ctx.font = `600 24px ${SANS}`;
    ctx.fillText(label, bx + 30, by + 52);
    ctx.fillStyle = k === 0 ? ACC : INK;
    ctx.font = `700 68px ${MONO}`;
    ctx.fillText(value, bx + 28, by + 132);
    const vw = ctx.measureText(value).width;
    ctx.fillStyle = MUT;
    ctx.font = `600 26px ${SANS}`;
    ctx.fillText(unit, bx + 28 + vw + 12, by + 132);
  });

  const dd = daysDone(S);
  const py = 1110;
  ctx.fillStyle = MUT;
  ctx.font = `600 24px ${SANS}`;
  ctx.fillText("Umumiy progress", X, py);
  ctx.textAlign = "right";
  ctx.fillStyle = INK;
  ctx.font = `700 24px ${MONO}`;
  ctx.fillText(`${dd} / ${TOTAL_DAYS} kun`, R, py);
  ctx.textAlign = "left";
  ctx.fillStyle = SOFT;
  rrect(ctx, X, py + 22, R - X, 16, 8);
  ctx.fill();
  ctx.fillStyle = GOOD;
  rrect(ctx, X, py + 22, Math.max(16, ((R - X) * dd) / TOTAL_DAYS), 16, 8);
  ctx.fill();

  const by2 = 1200;
  ctx.fillStyle = "#e5f4ee";
  rrect(ctx, X, by2, 250, 64, 32);
  ctx.fill();
  ctx.fillStyle = GOOD;
  ctx.font = `700 26px ${SANS}`;
  ctx.fillText("✓  BAJARILDI", X + 32, by2 + 42);
  ctx.textAlign = "right";
  ctx.fillStyle = MUT;
  ctx.font = `600 20px ${SANS}`;
  ctx.fillText("Tekshiruv kodi", R, by2 + 18);
  ctx.fillStyle = INK;
  ctx.font = `700 36px ${MONO}`;
  ctx.fillText(signed.code, R, by2 + 60);
  ctx.textAlign = "center";
  ctx.fillStyle = "#a6adbb";
  ctx.font = `600 20px ${SANS}`;
  ctx.fillText("dn-ielts.uz · Typing Pro", W / 2, H - 34);
  ctx.textAlign = "left";
}
