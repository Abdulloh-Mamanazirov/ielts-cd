"use client";

import { useState } from "react";

import { bestW, record, speedTestGen, type SpeedConfig, type SpeedSet } from "@/lib/typing/engine";
import type { TypingStats } from "@/lib/typing/types";
import { FreeWriter } from "./FreeWriter";
import { InvalidResult, ResultCard } from "./Result";
import { useTyping } from "./store";
import { TypeBox } from "./TypeBox";

const SETNAME: Record<SpeedSet, string> = {
  common: "oddiy",
  academic: "akademik",
  ielts: "IELTS matn",
  weak: "zaif harflar",
};

const TASKS: Array<[string, string]> = [
  ["t1a", "Task 1 · Internet access (20 daq)"],
  ["t1b", "Task 1 · Student activities (20 daq)"],
  ["t1c", "Task 1 · Tourist attractions (20 daq)"],
  ["t2a", "Task 2 · Foreign languages at school (40 daq)"],
  ["t2b", "Task 2 · Sports facilities and health (40 daq)"],
  ["t2c", "Task 2 · Public services vs the arts (40 daq)"],
  ["t2d", "Task 2 · Online shopping (40 daq)"],
  ["mock", "To'liq mock · Task 1 + Task 2 (60 daq)"],
];

function Seg<T extends string | number>({
  options,
  isOn,
  onPick,
}: {
  options: Array<[T, string]>;
  isOn: (v: T) => boolean;
  onPick: (v: T) => void;
}) {
  return (
    <div className="dnt-seg">
      {options.map(([v, label]) => (
        <button key={String(v)} type="button" className={isOn(v) ? "on" : undefined} onClick={() => onPick(v)}>
          {label}
        </button>
      ))}
    </div>
  );
}

export function PracticeView() {
  const [mode, setMode] = useState<"speed" | "write">("speed");

  return (
    <>
      <div className="dnt-pagehead">
        <div>
          <h1>Erkin mashq</h1>
          <p className="dnt-muted">
            Dars tugagach yoki ixtiyoriy vaqtda qo&apos;shimcha mashq qiling. Natijalar statistikaga qo&apos;shiladi.
          </p>
        </div>
        <Seg<"speed" | "write">
          options={[
            ["speed", "Tezlik testi"],
            ["write", "Writing mashqi"],
          ]}
          isOn={(v) => v === mode}
          onPick={setMode}
        />
      </div>
      {mode === "speed" ? <SpeedTest /> : <WritingPractice />}
    </>
  );
}

type Outcome = { kind: "result"; stats: TypingStats; best: boolean; prevBest: number } | { kind: "invalid" };

function SpeedTest() {
  const { S, update, addKey, addTime, speed, setSpeed } = useTyping();
  const gen = () => speedTestGen(speed, S.keys);
  const [round, setRound] = useState(() => ({ n: 0, text: speedTestGen(speed, S.keys), focus: false }));
  const [outcome, setOutcome] = useState<Outcome | null>(null);

  const restart = (cfg: SpeedConfig = speed, focus = true) => {
    setRound((r) => ({ n: r.n + 1, text: speedTestGen(cfg, S.keys), focus }));
    setOutcome(null);
  };
  const change = (cfg: SpeedConfig) => {
    setSpeed(cfg);
    restart(cfg, false);
  };

  const onDone = (r: TypingStats) => {
    const prevBest = bestW(S);
    const label = `Erkin test · ${speed.dur}s · ${SETNAME[speed.set]}${speed.punct ? " · tinish" : ""}${speed.nums ? " · raqam" : ""}`;
    update((d) => record(d, label, r, null, "free"));
    setOutcome({ kind: "result", stats: r, best: r.wpm > prevBest, prevBest });
  };

  return (
    <div className="dnt-stack">
      <div className="dnt-card dnt-row dnt-options">
        <Seg<number>
          options={[
            [15, "15s"],
            [30, "30s"],
            [60, "60s"],
            [120, "120s"],
          ]}
          isOn={(v) => v === speed.dur}
          onPick={(dur) => change({ ...speed, dur })}
        />
        <Seg<SpeedSet>
          options={[
            ["common", "oddiy"],
            ["academic", "akademik"],
            ["ielts", "IELTS matn"],
            ["weak", "zaif harflar"],
          ]}
          isOn={(v) => v === speed.set}
          onPick={(set) => change({ ...speed, set })}
        />
        <Seg<"punct" | "nums">
          options={[
            ["punct", "tinish belgilari"],
            ["nums", "raqamlar"],
          ]}
          isOn={(v) => speed[v]}
          onPick={(v) => change({ ...speed, [v]: !speed[v] })}
        />
      </div>

      <TypeBox
        key={`${round.n}-${speed.dur}`}
        text={round.text}
        gen={gen}
        dur={speed.dur}
        ariaLabel="Test yozish maydoni"
        autoFocus={round.focus}
        hint={
          <span>
            <kbd>Tab</kbd> yoki <kbd>Esc</kbd>: yangi test
          </span>
        }
        onDone={onDone}
        onRestart={() => restart()}
        onInvalid={() => setOutcome({ kind: "invalid" })}
        onKeystroke={addKey}
        onTime={addTime}
      >
        {outcome?.kind === "invalid" && <InvalidResult />}
        {outcome?.kind === "result" && (
          <ResultCard
            stats={outcome.stats}
            pass
            message={outcome.best ? "Yangi shaxsiy rekord!" : `Eng yaxshi natijangiz: ${outcome.prevBest} WPM.`}
            chip={outcome.best ? { label: "Rekord", tone: "good" } : { label: "Natija", tone: "accent" }}
          >
            <button className="dnt-btn dnt-btn-pri" type="button" onClick={() => restart()}>
              Yangi test
            </button>
          </ResultCard>
        )}
      </TypeBox>
    </div>
  );
}

function WritingPractice() {
  const { update, addTime } = useTyping();
  const [task, setTask] = useState("t1a");
  const [round, setRound] = useState(0);
  const label = TASKS.find(([k]) => k === task)?.[1] ?? task;

  return (
    <div className="dnt-stack">
      <div className="dnt-card dnt-row dnt-options">
        <label className="dnt-small dnt-muted" htmlFor="dnt-task">
          Topshiriq:
        </label>
        <select
          id="dnt-task"
          className="dnt-select"
          value={task}
          onChange={(e) => {
            setTask(e.target.value);
            setRound((n) => n + 1);
          }}
        >
          {TASKS.map(([k, name]) => (
            <option key={k} value={k}>
              {name}
            </option>
          ))}
        </select>
      </div>
      <FreeWriter
        key={`${task}-${round}`}
        promptKey={task}
        onTime={addTime}
        onDone={(res) =>
          update((d) => record(d, `Writing mashqi · ${label}`, { wpm: res.rate, acc: 0, ms: res.ms }, null, "write"))
        }
        actions={() => (
          <button className="dnt-btn" type="button" onClick={() => setRound((n) => n + 1)}>
            Qaytadan yozish
          </button>
        )}
      />
    </div>
  );
}
