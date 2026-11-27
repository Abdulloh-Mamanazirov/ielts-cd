"use client";

import { useState } from "react";

import {
  canOpen,
  copyText,
  currentDay,
  dayLabel,
  emptyDay,
  lessonGen,
  PROGRAM,
  PROMPTS,
  record,
  TOTAL_DAYS,
  weekOf,
  WEEKS,
} from "@/lib/typing/engine";
import type { DayStat, Lesson, TypingStats } from "@/lib/typing/types";
import { FreeWriter } from "./FreeWriter";
import { useTyping } from "./store";
import { TypeBox } from "./TypeBox";
import { InvalidResult, ResultCard } from "./Result";

function goalChips(p: Lesson, day: number): string[] {
  if (p.t === "free") {
    const pr = PROMPTS[p.prompt ?? ""];
    return [`${pr.mins} minutes`, `at least ${pr.words} words`];
  }
  const g: string[] = [];
  if (p.dur) g.push(`${p.dur} seconds`);
  if (p.acc) g.push(`accuracy ${p.acc}%+`);
  if (p.wpm) g.push(`speed ${p.wpm}+ WPM`);
  if (p.t === "test") g.push(`goal: ${WEEKS[weekOf(day)].goal} WPM`);
  return g;
}

export function LessonView() {
  const { S, cur, setCur } = useTyping();

  // A day that is not open yet falls back to the one the student is on.
  let day = cur;
  if (!canOpen(S, day)) day = currentDay(S);
  if (!canOpen(S, day)) day = Math.max(0, day - 1);

  const p = PROGRAM[day];
  const st = S.days[day];
  const reps = p.t === "free" ? 1 : (p.reps ?? 1);
  const have = p.t === "free" ? (st?.done ? 1 : 0) : st?.done ? reps : (st?.reps ?? 0);

  return (
    <>
      <div className="dnt-lesson-head">
        <div className="dnt-lesson-info">
          <div className="dnt-row">
            <span className="dnt-chip dnt-chip-accent">
              {dayLabel(day)}
              {p.t === "test" ? " · TEST" : ""}
            </span>
            {st?.done && <span className="dnt-chip dnt-chip-good">Done</span>}
          </div>
          <h1>{p.title}</h1>
          <p className="dnt-muted">{p.desc}</p>
          {p.tip && <p className="dnt-tip">{p.tip}</p>}
        </div>
        <div className="dnt-lesson-side">
          <div className="dnt-goals">
            {goalChips(p, day).map((g) => (
              <span key={g} className="dnt-chip">
                {g}
              </span>
            ))}
          </div>
          <div className="dnt-reps" aria-label="Successful attempts">
            {Array.from({ length: reps }, (_, r) => (
              <i key={r} className={r < have ? "ok" : undefined} />
            ))}
          </div>
          <div className="dnt-row">
            <button className="dnt-btn dnt-btn-sm" type="button" disabled={day === 0} onClick={() => setCur(day - 1)}>
              ← Previous
            </button>
            <button
              className="dnt-btn dnt-btn-sm"
              type="button"
              disabled={day >= TOTAL_DAYS - 1 || !canOpen(S, day + 1)}
              onClick={() => setCur(day + 1)}
            >
              Next →
            </button>
          </div>
        </div>
      </div>

      {p.t === "free" ? <WritingLesson key={day} day={day} /> : <TypingLesson key={day} day={day} />}
    </>
  );
}

type Outcome =
  | { kind: "result"; stats: TypingStats; pass: boolean; message: string; goal?: number }
  | { kind: "invalid" };

function TypingLesson({ day }: { day: number }) {
  const { S, update, addKey, addTime, go, setRepDay } = useTyping();
  const p = PROGRAM[day];
  const dur = p.t === "timed" || p.t === "test" ? (p.dur ?? 60) : 0;
  const gen = lessonGen(p, S.keys);

  const textFor = () => {
    const st = S.days[day];
    if (p.t === "copy") return copyText(p, day, st?.reps ?? 0, st?.n ?? 0);
    return gen ? gen() : "";
  };

  const [round, setRound] = useState(() => ({ n: 0, text: textFor() }));
  const [outcome, setOutcome] = useState<Outcome | null>(null);

  const startRep = () => {
    setRound((r) => ({ n: r.n + 1, text: textFor() }));
    setOutcome(null);
  };

  const onDone = (r: TypingStats) => {
    const prev: DayStat = { ...emptyDay(), ...S.days[day] };
    const passAcc = r.acc >= (p.acc ?? 0);
    const passW = !p.wpm || r.wpm >= p.wpm;
    const pass = passAcc && passW;

    const next: DayStat = {
      ...prev,
      n: prev.n + 1,
      accSum: prev.accSum + r.acc,
      ms: prev.ms + r.ms,
      best: Math.max(prev.best, r.wpm),
    };
    let justDone = false;
    if (pass && !prev.done) {
      next.reps = prev.reps + 1;
      if (next.reps >= (p.reps ?? 1)) {
        next.done = true;
        next.doneAt = Date.now();
        justDone = true;
      }
    }
    update((d) => {
      record(d, `${dayLabel(day)}: ${p.title}`, r, day, "lesson");
      d.days[day] = next;
    });

    let message: string;
    if (justDone) message = "Lesson complete! Your report card is ready. Send it to your teacher.";
    else if (next.done) message = "You already finished this lesson. This extra try still counts in your results.";
    else if (pass) message = `Good! ${(p.reps ?? 1) - next.reps} more successful ${(p.reps ?? 1) - next.reps === 1 ? "try" : "tries"} to finish this lesson.`;
    else if (!passAcc) message = `Your accuracy was below ${p.acc}%. Slow down and focus on each letter.`;
    else message = `Good accuracy, but your speed was below ${p.wpm} WPM. Keep a steady rhythm and try again.`;

    setOutcome({
      kind: "result",
      stats: r,
      pass,
      message,
      goal: p.t === "test" ? WEEKS[weekOf(day)].goal : undefined,
    });
  };

  const done = Boolean(S.days[day]?.done);

  return (
    <TypeBox
      key={round.n}
      text={round.text}
      gen={dur ? gen : null}
      dur={dur}
      keyboard={{
        dim: p.t === "letters" ? { letters: p.set ?? "", shift: Boolean(p.punct), punct: Boolean(p.punct) } : null,
      }}
      ariaLabel="Typing area. Click and start typing."
      autoFocus={round.n > 0}
      hint={
        <>
          <span>
            <kbd>Tab</kbd> or <kbd>Esc</kbd>: start again
          </span>
          <span>
            <kbd>Ctrl</kbd>+<kbd>Backspace</kbd>: delete a word
          </span>
          <span>The timer starts when you type the first letter</span>
        </>
      }
      onDone={onDone}
      onRestart={startRep}
      onInvalid={() => setOutcome({ kind: "invalid" })}
      onKeystroke={addKey}
      onTime={addTime}
    >
      {outcome?.kind === "invalid" && <InvalidResult />}
      {outcome?.kind === "result" && (
        <ResultCard stats={outcome.stats} pass={outcome.pass} message={outcome.message} goal={outcome.goal}>
          {done ? (
            <>
              <button
                className="dnt-btn dnt-btn-pri"
                type="button"
                onClick={() => {
                  setRepDay(day);
                  go("report");
                }}
              >
                Open report card
              </button>
              <button className="dnt-btn" type="button" onClick={startRep}>
                Practise again
              </button>
            </>
          ) : (
            <button className="dnt-btn dnt-btn-pri" type="button" onClick={startRep}>
              Continue
            </button>
          )}
        </ResultCard>
      )}
    </TypeBox>
  );
}

function WritingLesson({ day }: { day: number }) {
  const { S, update, addTime, go, setRepDay } = useTyping();
  const p = PROGRAM[day];
  const [round, setRound] = useState(0);

  return (
    <FreeWriter
      key={round}
      promptKey={p.prompt ?? ""}
      onTime={addTime}
      onDone={(res) =>
        update((d) => {
          record(d, `${dayLabel(day)}: ${p.title}`, { wpm: res.rate, acc: 0, ms: res.ms }, day, "write");
          const st = (d.days[day] ??= emptyDay());
          st.n += 1;
          st.ms += res.ms;
          if (res.words > st.words) {
            st.words = res.words;
            st.rate = res.rate;
            st.wms = res.ms;
          }
          if (res.pass && !st.done) {
            st.done = true;
            st.reps = 1;
            st.doneAt = Date.now();
          }
        })
      }
      actions={() => (
        <>
          {S.days[day]?.done && (
            <button
              className="dnt-btn dnt-btn-pri"
              type="button"
              onClick={() => {
                setRepDay(day);
                go("report");
              }}
            >
              Open report card
            </button>
          )}
          <button className="dnt-btn" type="button" onClick={() => setRound((n) => n + 1)}>
            Write it again
          </button>
        </>
      )}
    />
  );
}
