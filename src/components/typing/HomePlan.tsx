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
    if (allDone) return go("practice");
    if (locked) {
      setRepDay(c - 1);
      return go("report");
    }
    setCur(c);
    go("lesson");
  };

  return (
    <>
      <div className="dnt-hero">
        <div className="dnt-hero-main">
          <p className="dnt-eyebrow">IELTS on computer</p>
          <h1>
            <span className="dnt-red">Type</span> up to <span className="dnt-hl">55 words a minute</span> in 6 weeks
          </h1>
          <p className="dnt-lead">
            A complete course to get you ready for IELTS Writing on a computer. First you learn to type without
            looking at the keyboard. Then you build your speed. At the end, you practise Task 1 and Task 2 under
            exam timing. 20 to 30 minutes a day is enough.
          </p>
          <div className="dnt-goal">
            <div className="dnt-goal-top">
              <span>Your best speed</span>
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
              {allDone ? "Course complete" : dayLabel(c) + (p.t === "test" ? " · TEST" : "")}
            </span>
            <span className="dnt-muted dnt-num dnt-small">
              {dd} / {TOTAL_DAYS} days
            </span>
          </div>
          <h2>{allDone ? "Well done!" : p.title}</h2>
          <p className="dnt-muted">
            {allDone
              ? "You have finished the six-week course. To keep your speed, use Practice 2 or 3 times a week."
              : p.desc}
          </p>
          <div className="dnt-mini-prog">
            <span style={{ width: `${(dd / TOTAL_DAYS) * 100}%` }} />
          </div>
          <div className="dnt-row" style={{ marginTop: "auto" }}>
            <button className="dnt-btn dnt-btn-red" type="button" onClick={goToday}>
              {allDone
                ? "Go to practice"
                : locked
                  ? "Open report card"
                  : dd
                    ? "Continue the course"
                    : "Start the first lesson"}
            </button>
          </div>
          {locked && (
            <p className="dnt-small dnt-muted">
              You have finished today&apos;s lesson. The next one opens tomorrow. You can still do extra practice
              today.
            </p>
          )}
        </div>
      </div>

      <Stats
        items={[
          ["Best speed", best || "–", "WPM"],
          ["Average (last 10)", avgW(S, 10) || "–", "WPM"],
          ["Average accuracy", avgA(S, 10) || "–", "%"],
          ["Days in a row", streak(S), "days"],
        ]}
      />

      <div className="dnt-phases">
        {[
          ["Weeks 1–2", "Touch typing", "Learn where each finger goes, then the whole alphabet. Accuracy matters more than speed here."],
          ["Weeks 3–4", "Speed", "The most common everyday and academic words, plus punctuation and numbers."],
          ["Weeks 5–6", "IELTS Writing", "Copy Band 8 model answers, then write Task 1, Task 2 and a full 60-minute mock."],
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
      else setMessage(data.error ?? "Something went wrong");
    } catch {
      setMessage("Check your internet connection");
    } finally {
      setPin("");
      setBusy(false);
    }
  };

  return (
    <>
      <div className="dnt-pagehead">
        <div>
          <h1>Your 6-week plan</h1>
          <p className="dnt-muted">
            {ONE_LESSON_PER_DAY
              ? "A new lesson opens each day. Finish today's lesson and the next one opens tomorrow."
              : "Each lesson opens when you finish the one before."}
          </p>
        </div>
        <div className="dnt-teacher">
          <span className="dnt-small dnt-muted">
            {message ??
              (S.unlock ? "Teacher mode is on: all days are open" : "Teacher mode is off")}
          </span>
          {!S.unlock && (
            <input
              type="password"
              placeholder="PIN"
              maxLength={64}
              autoComplete="off"
              aria-label="Teacher PIN"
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
            {S.unlock ? "Lock days again" : "Open all days"}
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
                <span className="dnt-wn">WEEK {w + 1}</span>
                <h3>{week.name}</h3>
                <span className="dnt-chip">goal {week.goal} WPM</span>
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
                      ? `${st?.words ?? 0} words`
                      : `${st?.best ?? 0} WPM`
                    : lockedToday(S, i)
                      ? "opens tomorrow"
                      : p.t === "test"
                        ? "test day"
                        : "";
                  return (
                    <button
                      key={i}
                      type="button"
                      className={cls}
                      disabled={!canOpen(S, i)}
                      onClick={() => {
                        setCur(i);
                        go("lesson");
                      }}
                    >
                      <span className="n">
                        <span>Day {i + 1}</span>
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
