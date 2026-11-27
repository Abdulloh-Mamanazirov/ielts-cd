import type { ReactNode } from "react";

import { fmtDur } from "@/lib/typing/engine";
import type { TypingStats } from "@/lib/typing/types";

/** The box under a finished typing attempt. */
export function ResultCard({
  stats,
  pass,
  message,
  goal,
  chip,
  children,
}: {
  stats: TypingStats;
  pass: boolean;
  message: string;
  /** A test day's weekly goal, shown beside the numbers. */
  goal?: number;
  /** Overrides the pass/fail chip, e.g. for a practice record. */
  chip?: { label: string; tone: "good" | "accent" };
  children?: ReactNode;
}) {
  const chipClass = chip
    ? chip.tone === "good"
      ? "dnt-chip-good"
      : "dnt-chip-accent"
    : pass
      ? "dnt-chip-good"
      : "dnt-chip-bad";

  return (
    <div className={`dnt-result ${pass ? "pass" : "fail"}`}>
      <div className="dnt-result-head">
        <span className={`dnt-chip ${chipClass}`}>{chip ? chip.label : pass ? "O'tdi" : "Yana urinib ko'ring"}</span>
      </div>
      <div className="dnt-big">
        <div>
          <b className="dnt-num">{stats.wpm}</b>
          <span>WPM</span>
        </div>
        <div>
          <b className="dnt-num">{stats.acc}%</b>
          <span>aniqlik</span>
        </div>
        <div>
          <b className="dnt-num">{stats.raw}</b>
          <span>xom tezlik</span>
        </div>
        <div>
          <b className="dnt-num">{fmtDur(stats.ms)}</b>
          <span>vaqt</span>
        </div>
        {goal !== undefined && (
          <div>
            <b className="dnt-num" style={{ color: stats.wpm >= goal ? "var(--good)" : "var(--muted)" }}>
              {goal}
            </b>
            <span>haftalik maqsad</span>
          </div>
        )}
      </div>
      <p>{message}</p>
      {children && <div className="dnt-row">{children}</div>}
    </div>
  );
}

/** Faster than a person types: treated as an auto-typer and not counted. */
export function InvalidResult() {
  return (
    <div className="dnt-result fail">
      <div className="dnt-result-head">
        <span className="dnt-chip dnt-chip-bad">Natija hisobga olinmadi</span>
      </div>
      <p>
        Tezlik inson imkoniyatidan yuqori chiqdi (220+ WPM). Avtomatik yozuvchi dasturlar natijasi qabul qilinmaydi.
        Qayta urinish uchun <kbd>Tab</kbd> tugmasini bosing.
      </p>
    </div>
  );
}
