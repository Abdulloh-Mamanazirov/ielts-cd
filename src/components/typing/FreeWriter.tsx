"use client";

import { useEffect, useEffectEvent, useState, type ReactNode } from "react";

import { countWords, fmtDur, PROMPTS } from "@/lib/typing/engine";

export type WritingResult = {
  words: number;
  ms: number;
  /** Words per minute. */
  rate: number;
  pass: boolean;
  need: number;
  mins: number;
};

/**
 * A timed IELTS writing task: the prompt, a plain box with paste and
 * drag-and-drop disabled (as in the exam), and a word count against the
 * minimum. Ported from the original `FreeWriter`.
 */
export function FreeWriter({
  promptKey,
  onDone,
  onTime,
  actions,
}: {
  promptKey: string;
  onDone: (result: WritingResult) => void;
  onTime: (ms: number) => void;
  /** Buttons under a finished task's result. */
  actions?: (result: WritingResult, reset: () => void) => ReactNode;
}) {
  const p = PROMPTS[promptKey];
  const [value, setValue] = useState("");
  const [start, setStart] = useState(0);
  const [now, setNow] = useState(0);
  const [result, setResult] = useState<WritingResult | null>(null);
  const [notStarted, setNotStarted] = useState(false);

  const reset = () => {
    setValue("");
    setStart(0);
    setNow(0);
    setResult(null);
    setNotStarted(false);
  };

  const finish = (at: number) => {
    if (result) return;
    if (!start) {
      setNotStarted(true);
      return;
    }
    const words = countWords(value);
    const ms = Math.min(at - start, p.mins * 60000);
    const res: WritingResult = {
      words,
      ms,
      rate: Math.round((words / (ms / 60000)) * 10) / 10,
      pass: words >= p.words,
      need: p.words,
      mins: p.mins,
    };
    setResult(res);
    onTime(ms);
    onDone(res);
  };

  const tick = useEffectEvent(() => {
    const at = Date.now();
    setNow(at);
    if (start && at - start >= p.mins * 60000) finish(at);
  });
  const running = start > 0 && !result;
  useEffect(() => {
    if (!running) return;
    const iv = setInterval(tick, 500);
    return () => clearInterval(iv);
  }, [running]);

  const words = countWords(value);
  const elapsed = start ? Math.max(0, now - start) : 0;
  const left = Math.max(0, p.mins * 60000 - elapsed);
  const wpm = elapsed > 5000 ? Math.round((words / (elapsed / 60000)) * 10) / 10 : 0;

  return (
    <div className="dnt-card dnt-free">
      <div className="dnt-prompt" dangerouslySetInnerHTML={{ __html: p.html }} />
      <div className="dnt-live">
        <span className="dnt-num">
          {fmtDur(left)}
          <small>left</small>
        </span>
        <span className="dnt-num" style={{ color: words >= p.words ? "var(--good)" : "var(--accent)" }}>
          {words}
          <small>/ {p.words} words</small>
        </span>
        <span className="dnt-num">
          {wpm}
          <small>words / min</small>
        </span>
      </div>
      <textarea
        className="dnt-textarea"
        placeholder="Type your answer here. The timer starts when you type the first letter."
        spellCheck={false}
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
        value={value}
        disabled={Boolean(result)}
        onChange={(e) => {
          if (result) return;
          if (!start) {
            const at = Date.now();
            setStart(at);
            setNow(at);
          }
          setNotStarted(false);
          setValue(e.target.value);
        }}
        onPaste={(e) => e.preventDefault()}
        onDrop={(e) => e.preventDefault()}
      />
      <div className="dnt-row">
        <button className="dnt-btn dnt-btn-pri" type="button" onClick={() => finish(Date.now())}>
          Finish
        </button>
        <button className="dnt-btn" type="button" onClick={reset}>
          Start again
        </button>
        <span className="dnt-small dnt-muted">
          Like the real exam, there is no pasting and no spell check.
        </span>
      </div>

      {notStarted && <p className="dnt-small dnt-muted">Start typing your answer first.</p>}

      {result && (
        <div className={`dnt-result ${result.pass ? "pass" : "fail"}`}>
          <div className="dnt-result-head">
            <span className={`dnt-chip ${result.pass ? "dnt-chip-good" : "dnt-chip-bad"}`}>
              {result.pass ? "Task complete" : "Not enough words"}
            </span>
          </div>
          <div className="dnt-big">
            <div>
              <b className="dnt-num">{result.words}</b>
              <span>words</span>
            </div>
            <div>
              <b className="dnt-num">{fmtDur(result.ms)}</b>
              <span>time used</span>
            </div>
            <div>
              <b className="dnt-num">{result.rate}</b>
              <span>words / min</span>
            </div>
          </div>
          <p>
            {result.pass
              ? "Now read your answer once and look for mistakes. In the exam, save the last 2–3 minutes for checking."
              : `You needed at least ${p.words} words. If planning took too long, try to finish your plan in 3 minutes next time.`}
          </p>
          {actions && <div className="dnt-row">{actions(result, reset)}</div>}
        </div>
      )}
    </div>
  );
}
