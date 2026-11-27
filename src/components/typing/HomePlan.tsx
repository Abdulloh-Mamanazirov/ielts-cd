"use client";

import { useState } from "react";

import {
  avgA,
  avgW,
  bestW,
  canOpen,
  currentDay,
  dayLabel,
  daysDone,
  isDone,
  lockedToday,
  ONE_LESSON_PER_DAY,
  PROGRAM,
  streak,
  TOTAL_DAYS,
  WEEKS,
} from "@/lib/typing/engine";
import { useTyping } from "./store";

export function HomeView() {
  const { S, go, setCur, setRepDay } = useTyping();
  const c = currentDay(S);
  const p = PROGRAM[c];
  const dd = daysDone(S);
  const allDone = dd === TOTAL_DAYS;
  const locked = !allDone && lockedToday(S, c);
  const best = bestW(S);

  const goToday = () => {
    if (allDone) return go("mashq");
    if (locked) {
      setRepDay(c - 1);
      return go("hisobot");
    }
    setCur(c);
    go("dars");
  };

  return (
    <>
      <div className="dnt-hero">
        <div className="dnt-hero-main">
          <p className="dnt-eyebrow">IELTS Computer-Delivered</p>
          <h1>
            6 haftada yozish tezligini <span className="dnt-hl">55 WPM</span> gacha oshiring
          </h1>
          <p className="dnt-lead">
            IELTS Writing&apos;ni kompyuterda topshirish uchun to&apos;liq dastur. Avval klaviaturaga qaramasdan
            yozishni o&apos;rganasiz, keyin tezlikni oshirasiz, oxirida esa Task 1 va Task 2 matnlari bilan imtihon
            sharoitida ishlaysiz. Kuniga 20–30 daqiqa ajratsangiz yetarli.
          </p>
          <div className="dnt-goal">
            <div className="dnt-goal-top">
              <span>Eng yaxshi natijangiz</span>
              <b className="dnt-num">{best} WPM</b>
            </div>
            <div className="dnt-track-bar">
              <span style={{ width: `${Math.min(100, (best / 55) * 100)}%` }} />
              <i style={{ left: "45.45%" }} />
              <i style={{ left: "72.7%" }} />
            </div>
            <div className="dnt-scale">
              <span>0</span>
              <span style={{ left: "45.45%" }}>25</span>
              <span style={{ left: "72.7%" }}>40</span>
              <span style={{ right: 0 }}>55 WPM</span>
            </div>
          </div>
        </div>

        <div className="dnt-card dnt-today">
          <div className="dnt-row dnt-between">
            <span className="dnt-chip dnt-chip-accent">
              {allDone ? "Dastur tugatildi" : dayLabel(c) + (p.t === "test" ? " · TEST" : "")}
            </span>
            <span className="dnt-muted dnt-num dnt-small">
              {dd} / {TOTAL_DAYS} kun
            </span>
          </div>
          <h2>{allDone ? "Tabriklaymiz!" : p.title}</h2>
          <p className="dnt-muted">
            {allDone
              ? "Siz 6 haftalik dasturni to'liq tugatdingiz. Tezlikni saqlash uchun haftasiga 2–3 marta Erkin mashqda yozib turing."
              : p.desc}
          </p>
          <div className="dnt-mini-prog">
            <span style={{ width: `${(dd / TOTAL_DAYS) * 100}%` }} />
          </div>
          <div className="dnt-row" style={{ marginTop: "auto" }}>
            <button className="dnt-btn dnt-btn-pri" type="button" onClick={goToday}>
              {allDone
                ? "Erkin mashqqa o'tish"
                : locked
                  ? "Hisobot kartasini ochish"
                  : dd
                    ? "Darsni davom ettirish"
                    : "Birinchi darsni boshlash"}
            </button>
          </div>
          {locked && (
            <p className="dnt-small dnt-muted">
              Bugungi dars bajarildi. Keyingi dars ertaga ochiladi. Bugun Erkin mashq bo&apos;limida qo&apos;shimcha
              mashq qilishingiz mumkin.
            </p>
          )}
        </div>
      </div>

      <Stats
        items={[
          ["Eng yaxshi tezlik", best || "–", "WPM"],
          ["Oxirgi 10 ta o'rtacha", avgW(S, 10) || "–", "WPM"],
          ["O'rtacha aniqlik", avgA(S, 10) || "–", "%"],
          ["Ketma-ket kunlar", streak(S), "kun"],
        ]}
      />

      <div className="dnt-phases">
        {[
          ["1–2", "Ko'r usul", "Barmoqlar joylashuvi va butun alifbo. Bu bosqichda tezlik emas, aniqlik muhim."],
          ["3–4", "Tezlik", "Eng ko'p ishlatiladigan va akademik so'zlar, tinish belgilari, raqamlar."],
          ["5–6", "IELTS Writing", "Band 8 namunalarini ko'chirish, Task 1, Task 2 va 60 daqiqalik mock."],
        ].map(([n, title, text]) => (
          <div key={n} className="dnt-phase">
            <span className="dnt-phase-n">{n}</span>
            <div>
              <h3>{title}</h3>
              <p>{text}</p>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

export function Stats({ items }: { items: Array<[string, string | number, string]> }) {
  return (
    <div className="dnt-stats">
      {items.map(([label, value, unit]) => (
        <div key={label} className="dnt-stat">
          <span>{label}</span>
          <b className="dnt-num">{value}</b>
          <em>{unit}</em>
        </div>
      ))}
    </div>
  );
}

export function PlanView() {
  const { S, go, setCur, setUnlock } = useTyping();
  const [pin, setPin] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const c = currentDay(S);

  const toggleUnlock = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch("/api/typing/unlock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(S.unlock ? { lock: true } : { pin }),
      });
      const data = (await response.json().catch(() => ({}))) as { unlock?: boolean; error?: string };
      if (response.ok && typeof data.unlock === "boolean") setUnlock(data.unlock);
      else setMessage(data.error ?? "Xatolik yuz berdi");
    } catch {
      setMessage("Internet aloqasini tekshiring");
    } finally {
      setPin("");
      setBusy(false);
    }
  };

  return (
    <>
      <div className="dnt-pagehead">
        <div>
          <h1>6 haftalik reja</h1>
          <p className="dnt-muted">
            {ONE_LESSON_PER_DAY
              ? "Har kuni bitta yangi dars ochiladi. Bugungi darsni tugatsangiz, keyingisi ertaga ochiladi."
              : "Har bir dars oldingisi bajarilgandan keyin ochiladi."}
          </p>
        </div>
        <div className="dnt-teacher">
          <span className="dnt-small dnt-muted">
            {message ??
              (S.unlock ? "O'qituvchi rejimi yoqilgan: barcha kunlar ochiq" : "O'qituvchi rejimi o'chiq")}
          </span>
          {!S.unlock && (
            <input
              type="password"
              placeholder="PIN"
              maxLength={64}
              autoComplete="off"
              aria-label="O'qituvchi PIN kodi"
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && pin) void toggleUnlock();
              }}
            />
          )}
          <button
            className="dnt-btn dnt-btn-sm"
            type="button"
            disabled={busy || (!S.unlock && !pin)}
            onClick={() => void toggleUnlock()}
          >
            {S.unlock ? "Qulfni qaytarish" : "Barcha kunlarni ochish"}
          </button>
        </div>
      </div>

      <div className="dnt-weeks">
        {WEEKS.map((week, w) => {
          let done = 0;
          for (let d = 0; d < 7; d++) if (isDone(S, w * 7 + d)) done++;
          return (
            <div key={w} className="dnt-week">
              <div className="dnt-week-head">
                <span className="dnt-wn">{w + 1}-HAFTA</span>
                <h3>{week.name}</h3>
                <span className="dnt-chip">maqsad {week.goal} WPM</span>
                <span className={`dnt-chip${done === 7 ? " dnt-chip-good" : ""}`}>{done} / 7</span>
              </div>
              <div className="dnt-days">
                {Array.from({ length: 7 }, (_, d) => {
                  const i = w * 7 + d;
                  const p = PROGRAM[i];
                  const st = S.days[i];
                  const finished = isDone(S, i);
                  const cls = [
                    "dnt-day",
                    finished && "done",
                    i === c && !finished && "now",
                    p.t === "test" && "test",
                  ]
                    .filter(Boolean)
                    .join(" ");
                  const sub = finished
                    ? p.t === "free"
                      ? `${st?.words ?? 0} so'z`
                      : `${st?.best ?? 0} WPM`
                    : lockedToday(S, i)
                      ? "ertaga ochiladi"
                      : p.t === "test"
                        ? "test kuni"
                        : "";
                  return (
                    <button
                      key={i}
                      type="button"
                      className={cls}
                      disabled={!canOpen(S, i)}
                      onClick={() => {
                        setCur(i);
                        go("dars");
                      }}
                    >
                      <span className="n">
                        <span>{i + 1}-kun</span>
                        {p.t === "test" && <b>TEST</b>}
                        {finished && <span>✓</span>}
                      </span>
                      <span className="t">{p.title}</span>
                      <span className="s">{sub}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}
