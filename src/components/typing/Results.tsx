"use client";

import { useState } from "react";

import {
  avgW,
  bestW,
  blankState,
  dateUz,
  daysDone,
  fmtDur,
  timeUz,
  TOTAL_DAYS,
  typeHist,
  weakLetters,
  WEEKS,
} from "@/lib/typing/engine";
import type { TypingState } from "@/lib/typing/types";
import { Stats } from "./HomePlan";
import { Keyboard } from "./Keyboard";
import { useTyping } from "./store";

export function ResultsView() {
  const { S, update, go, setSpeed, speed } = useTyping();
  const [confirming, setConfirming] = useState(false);
  const weak = weakLetters(S.keys);

  return (
    <>
      <div className="dnt-pagehead">
        <div>
          <h1>Natijalar</h1>
          <p className="dnt-muted">Barcha mashqlar va testlar statistikasi.</p>
        </div>
      </div>

      <Stats
        items={[
          ["Eng yaxshi tezlik", bestW(S) || "–", "WPM"],
          ["Oxirgi 10 ta o'rtacha", avgW(S, 10) || "–", "WPM"],
          ["Bajarilgan kunlar", daysDone(S), `/ ${TOTAL_DAYS}`],
          ["Jami mashq vaqti", Math.round(S.timeMs / 60000), "daqiqa"],
        ]}
      />

      <div className="dnt-card">
        <div className="dnt-row dnt-between">
          <h2 className="dnt-h2">Tezlik dinamikasi</h2>
          <span className="dnt-small dnt-muted">oxirgi 60 ta mashq · uzuq chiziq: 55 WPM maqsad</span>
        </div>
        <SpeedChart S={S} />
      </div>

      <div className="dnt-grid2">
        <div className="dnt-card">
          <h2 className="dnt-h2">Haftalik testlar</h2>
          <div className="dnt-weektests">
            {WEEKS.map((week, i) => {
              const v = S.days[i * 7 + 6]?.best ?? 0;
              const max = 60;
              return (
                <div key={i} className="dnt-wt">
                  <span className="dnt-muted">{i + 1}-hafta</span>
                  <div className="dnt-wt-bar">
                    <span
                      className={v >= week.goal ? "ok" : undefined}
                      style={{ width: `${Math.min(100, (v / max) * 100)}%` }}
                    />
                    <i style={{ left: `${(week.goal / max) * 100}%` }} title={`maqsad ${week.goal} WPM`} />
                  </div>
                  <b className="dnt-num">{v ? `${v} / ${week.goal}` : `– / ${week.goal}`}</b>
                </div>
              );
            })}
            <p className="dnt-small dnt-muted">Chiziq: haftalik test natijasi. Vertikal belgi: shu hafta maqsadi.</p>
          </div>
        </div>

        <div className="dnt-card">
          <div className="dnt-row dnt-between">
            <h2 className="dnt-h2">Xatolar xaritasi</h2>
            <button
              className="dnt-btn dnt-btn-sm"
              type="button"
              onClick={() => {
                setSpeed({ ...speed, set: "weak" });
                go("mashq");
              }}
            >
              Zaif harflar mashqi
            </button>
          </div>
          <Keyboard heat={S.keys} small />
          <div className="dnt-legend">
            <span>
              <i className="h0" />
              0–3% xato
            </span>
            <span>
              <i className="h1" />
              3–8%
            </span>
            <span>
              <i className="h2" />
              8%+
            </span>
            <span>
              <i className="hn" />
              ma&apos;lumot kam
            </span>
          </div>
          <p className="dnt-small dnt-muted">
            {weak.length
              ? `Eng ko'p xato qilinayotgan harflar: ${weak.join(", ").toUpperCase()}. Bu harflarni bosish uchun qaysi barmoq ishlatilishini Qo'llanma bo'limidan ko'rib chiqing.`
              : "Bir nechta mashqdan keyin bu yerda zaif harflaringiz ko'rinadi."}
          </p>
        </div>
      </div>

      <div className="dnt-card">
        <h2 className="dnt-h2">Oxirgi mashqlar</h2>
        <div className="dnt-tablewrap">
          <table className="dnt-table">
            <thead>
              <tr>
                <th>Sana</th>
                <th>Mashq</th>
                <th className="r">Tezlik</th>
                <th className="r">Aniqlik</th>
                <th className="r">Vaqt</th>
              </tr>
            </thead>
            <tbody>
              {S.hist.length === 0 && (
                <tr>
                  <td colSpan={5}>Hali mashq qilinmagan.</td>
                </tr>
              )}
              {S.hist
                .slice(-40)
                .reverse()
                .map((h, i) => {
                  const writing = h.k === "write";
                  return (
                    <tr key={`${h.d}-${i}`}>
                      <td>
                        {dateUz(h.d).slice(0, 5)} {timeUz(h.d)}
                      </td>
                      <td>{h.m}</td>
                      <td className="r">
                        {h.w}
                        {writing ? " s/d" : " WPM"}
                      </td>
                      <td className="r">{writing ? "–" : `${h.a}%`}</td>
                      <td className="r">{fmtDur(h.ms)}</td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>
      </div>

      <div className="dnt-card">
        <h2 className="dnt-h2">Ma&apos;lumotlar</h2>
        <p className="dnt-small dnt-muted">
          Natijalaringiz hisobingizda saqlanadi: istalgan kompyuterdan kirsangiz, shu yerdan davom etasiz.
        </p>
        <div className="dnt-row" style={{ marginTop: 12 }}>
          <button className="dnt-btn dnt-btn-ghost" type="button" onClick={() => setConfirming(true)}>
            Barcha natijalarni o&apos;chirish
          </button>
        </div>
      </div>

      {confirming && (
        <div className="dnt-modal" role="dialog" aria-modal="true" aria-labelledby="dnt-confirm-title">
          <div className="dnt-card dnt-modal-box">
            <h2 id="dnt-confirm-title">Barcha natijalarni o&apos;chirish</h2>
            <p className="dnt-muted">
              Barcha kunlar, natijalar va statistika o&apos;chadi. Bu amalni qaytarib bo&apos;lmaydi.
            </p>
            <div className="dnt-row">
              <button
                className="dnt-btn dnt-btn-danger"
                type="button"
                onClick={() => {
                  update((d) => {
                    // The teacher unlock is the teacher's, not part of the results.
                    Object.assign(d, { ...blankState(), unlock: d.unlock });
                  });
                  setConfirming(false);
                }}
              >
                Ha, o&apos;chirish
              </button>
              <button className="dnt-btn" type="button" onClick={() => setConfirming(false)}>
                Bekor qilish
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function SpeedChart({ S }: { S: TypingState }) {
  const h = typeHist(S).slice(-60);
  if (h.length < 2) {
    return <p className="dnt-muted dnt-small">Grafik kamida 2 ta mashqdan keyin chiziladi.</p>;
  }

  const W = 960;
  const H = 260;
  const pl = 40;
  const pr = 18;
  const pt = 16;
  const pb = 26;
  const top = Math.max(60, Math.ceil(Math.max(...h.map((e) => e.w)) / 10) * 10);
  const x = (i: number) => pl + (W - pl - pr) * (i / (h.length - 1));
  const y = (v: number) => pt + (H - pt - pb) * (1 - v / top);
  const pts = h.map((p, i) => `${x(i).toFixed(1)},${y(p.w).toFixed(1)}`);
  const area = `M${x(0)},${y(0)} L${pts.join(" L")} L${x(h.length - 1)},${y(0)} Z`;
  const last = h[h.length - 1];
  const lx = x(h.length - 1);
  const ly = y(last.w);
  const grid: number[] = [];
  for (let v = 0; v <= top; v += 10) grid.push(v);

  return (
    <div className="dnt-chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Tezlik grafigi">
        {grid.map((v) => (
          <g key={v}>
            <line x1={pl} x2={W - pr} y1={y(v)} y2={y(v)} style={{ stroke: "var(--line)" }} />
            <text
              x={pl - 8}
              y={y(v) + 4}
              fontSize="11"
              textAnchor="end"
              style={{ fill: "var(--muted)", fontFamily: "var(--font-mono)" }}
            >
              {v}
            </text>
          </g>
        ))}
        <line
          x1={pl}
          x2={W - pr}
          y1={y(55)}
          y2={y(55)}
          strokeDasharray="6 5"
          strokeWidth="1.5"
          style={{ stroke: "var(--good)" }}
        />
        <text x={W - pr} y={y(55) - 6} fontSize="11" textAnchor="end" fontWeight="700" style={{ fill: "var(--good)" }}>
          maqsad 55
        </text>
        <path d={area} fillOpacity=".08" style={{ fill: "var(--accent)" }} />
        <polyline
          points={pts.join(" ")}
          fill="none"
          strokeWidth="2.2"
          strokeLinejoin="round"
          strokeLinecap="round"
          style={{ stroke: "var(--accent)" }}
        />
        <circle cx={lx} cy={ly} r="5" strokeWidth="2" style={{ fill: "var(--accent)", stroke: "var(--surface)" }} />
        <text
          x={lx - 10}
          y={ly - 10}
          fontSize="13"
          fontWeight="700"
          textAnchor="end"
          style={{ fill: "var(--ink)", fontFamily: "var(--font-mono)" }}
        >
          {last.w} WPM
        </text>
      </svg>
    </div>
  );
}
