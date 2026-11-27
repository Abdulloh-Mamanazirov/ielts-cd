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
          <small>qoldi</small>
        </span>
        <span className="dnt-num" style={{ color: words >= p.words ? "var(--good)" : "var(--accent)" }}>
          {words}
          <small>/ {p.words} so&apos;z</small>
        </span>
        <span className="dnt-num">
          {wpm}
          <small>so&apos;z / daqiqa</small>
        </span>
      </div>
      <textarea
        className="dnt-textarea"
        placeholder="Javobingizni shu yerga yozing. Vaqt birinchi harf bosilganda boshlanadi."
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
          Yakunlash
        </button>
        <button className="dnt-btn" type="button" onClick={reset}>
          Qaytadan
        </button>
        <span className="dnt-small dnt-muted">
          Imtihondagi kabi nusxa qo&apos;yish (paste) va avtomatik tuzatish yo&apos;q.
        </span>
      </div>

      {notStarted && <p className="dnt-small dnt-muted">Avval javob yozishni boshlang.</p>}

      {result && (
        <div className={`dnt-result ${result.pass ? "pass" : "fail"}`}>
          <div className="dnt-result-head">
            <span className={`dnt-chip ${result.pass ? "dnt-chip-good" : "dnt-chip-bad"}`}>
              {result.pass ? "Topshiriq bajarildi" : "So'zlar yetmadi"}
            </span>
          </div>
          <div className="dnt-big">
            <div>
              <b className="dnt-num">{result.words}</b>
              <span>so&apos;z</span>
            </div>
            <div>
              <b className="dnt-num">{fmtDur(result.ms)}</b>
              <span>sarflangan vaqt</span>
            </div>
            <div>
              <b className="dnt-num">{result.rate}</b>
              <span>so&apos;z / daqiqa</span>
            </div>
          </div>
          <p>
            {result.pass
              ? "Endi matnni bir marta o'qib chiqing va xatolarni toping. Imtihonda oxirgi 2–3 daqiqani tekshirishga qoldiring."
              : `Kamida ${p.words} so'z yozish kerak edi. Rejaga ko'p vaqt ketgan bo'lsa, keyingi safar rejani 3 daqiqada tugating.`}
          </p>
          {actions && <div className="dnt-row">{actions(result, reset)}</div>}
        </div>
      )}
    </div>
  );
}
