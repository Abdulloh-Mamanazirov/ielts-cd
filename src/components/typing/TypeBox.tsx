"use client";

import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type ReactNode } from "react";

import { MAX_HUMAN_WPM } from "@/lib/typing/engine";
import type { TypingStats } from "@/lib/typing/types";
import { FingerLegend, Keyboard, SHIFTMAP, type KeyboardDim } from "./Keyboard";

/** One attempt: the text so far and what has been typed against it. */
type Run = {
  text: string;
  typed: string;
  correct: number;
  keys: number;
  errs: number;
  /** Epoch ms of the first key press; 0 before it. */
  start: number;
  done: boolean;
  /** strict: the position of a wrong press not yet put right, else -1. */
  miss: number;
};

export type TypeBoxProps = {
  /** The opening text. Remount (change `key`) for a fresh attempt. */
  text: string;
  /** Keeps a timed attempt supplied with words; absent, the text is fixed. */
  gen?: (() => string) | null;
  /** Seconds; 0 for an attempt that ends when the text is typed. */
  dur: number;
  /** A wrong key does not move the cursor: it waits for the right one (the beginner steps). */
  strict?: boolean;
  /** Show the on-screen keyboard, optionally dimming letters not yet taught. */
  keyboard?: { dim: KeyboardDim | null } | null;
  hint: ReactNode;
  ariaLabel: string;
  autoFocus?: boolean;
  onDone: (stats: TypingStats) => void;
  onRestart: () => void;
  onInvalid: () => void;
  /** Every key press against the expected key, for the error map. */
  onKeystroke: (key: string, ok: boolean) => void;
  /** Time spent, whether or not the attempt counts. */
  onTime: (ms: number) => void;
  /** The result, shown between the hint and the keyboard. */
  children?: ReactNode;
};

/** Speed is correct characters / 5 per minute; accuracy counts every wrong press, even fixed ones. */
function statsOf(run: Run, now: number, dur: number): TypingStats {
  const elapsed = run.start ? Math.max(0, now - run.start) : 0;
  const ms = dur ? Math.min(elapsed, dur * 1000) : elapsed;
  const min = Math.max(ms, 1) / 60000;
  return {
    wpm: run.start ? Math.round(run.correct / 5 / min) : 0,
    raw: run.start ? Math.round(run.typed.length / 5 / min) : 0,
    acc: run.keys ? Math.round(((run.keys - run.errs) / run.keys) * 1000) / 10 : 100,
    ms,
  };
}

/**
 * Three wrong letters in a row at the cursor. Past that point a student is
 * almost always a letter ahead or behind the text — one skipped or doubled key
 * shifts everything after it — so every key they press, right or not, comes
 * out red. The box stops moving there and says how to get back in step, rather
 * than painting the rest of the line red.
 */
const OUT_OF_STEP = 3;
function outOfStep(run: Run): boolean {
  const n = run.typed.length;
  if (n < OUT_OF_STEP) return false;
  for (let k = 1; k <= OUT_OF_STEP; k++) if (run.typed[n - k] === run.text[n - k]) return false;
  return true;
}

/** Removes the last typed character. */
function pop(run: Run): Run {
  const i = run.typed.length - 1;
  if (i < 0) return run;
  return {
    ...run,
    typed: run.typed.slice(0, -1),
    correct: run.typed[i] === run.text[i] ? run.correct - 1 : run.correct,
  };
}

/**
 * The typing box: text to copy, a cursor, live speed and accuracy. Ported from
 * the original app's `Typer`.
 */
export function TypeBox(props: TypeBoxProps) {
  const { text, gen, dur, strict, keyboard, hint, ariaLabel, autoFocus, children } = props;
  const [run, setRun] = useState<Run>({
    text,
    typed: "",
    correct: 0,
    keys: 0,
    errs: 0,
    start: 0,
    done: false,
    miss: -1,
  });
  const [now, setNow] = useState(0);
  const [focused, setFocused] = useState(false);
  /** A key the keyboard itself got wrong: Caps Lock on, or a non-English layout. */
  const [notice, setNotice] = useState<"caps" | "layout" | null>(null);

  const boxRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const spanRefs = useRef<Array<HTMLSpanElement | null>>([]);

  const finish = (current: Run, at: number) => {
    if (current.done) return;
    setRun({ ...current, done: true });
    setNow(at);
    const st = statsOf(current, at, dur);
    props.onTime(st.ms);
    if (current.keys < 10) return;
    if (st.wpm > MAX_HUMAN_WPM) {
      props.onInvalid();
      return;
    }
    props.onDone(st);
  };

  // Live numbers while an attempt runs, and a timed attempt's end.
  const tick = useEffectEvent(() => {
    const at = Date.now();
    setNow(at);
    if (dur && at - run.start >= dur * 1000) finish(run, at);
  });
  const running = run.start > 0 && !run.done;
  useEffect(() => {
    if (!running) return;
    const iv = setInterval(tick, 200);
    return () => clearInterval(iv);
  }, [running]);

  useEffect(() => {
    if (autoFocus) boxRef.current?.focus();
  }, [autoFocus]);

  // Keep the cursor on the second visible line: scroll the text up by lines.
  useLayoutEffect(() => {
    const track = trackRef.current;
    const spans = spanRefs.current;
    const el = spans[run.typed.length] ?? spans[run.text.length - 1];
    if (!track || !el) return;
    const lh = parseFloat(getComputedStyle(track).lineHeight) || 45;
    const line = Math.round((el.offsetTop - (lh - el.offsetHeight) / 2) / lh);
    track.style.transform = `translateY(-${Math.max(0, line - 1) * lh}px)`;
  }, [run.typed.length, run.text.length]);

  const onKeyDown = (ev: React.KeyboardEvent<HTMLDivElement>) => {
    if (ev.key === "Tab" || ev.key === "Escape") {
      ev.preventDefault();
      props.onRestart();
      return;
    }
    if (run.done) return;

    if (ev.ctrlKey && ev.key === "Backspace") {
      ev.preventDefault();
      let next = run;
      while (next.typed.length && next.text[next.typed.length - 1] === " ") next = pop(next);
      while (next.typed.length && next.text[next.typed.length - 1] !== " ") next = pop(next);
      setRun(next);
      return;
    }
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
    if (ev.key === "Backspace") {
      ev.preventDefault();
      setRun(pop(run));
      return;
    }
    if (ev.key.length !== 1) return;
    ev.preventDefault();

    const i = run.typed.length;
    const expected = run.text[i];
    if (expected === undefined) return;

    // Not the student's mistake, so not counted as one and the cursor stays:
    // a letter of another alphabet means the keyboard has been switched to
    // another language (Alt+Shift on Windows does it by accident), and the
    // right letter in the wrong case means Caps Lock. Either one used to turn
    // every following key red with nothing on screen to say why.
    if (/[^\x00-\x7f]/.test(ev.key) && /^[\x00-\x7f]$/.test(expected)) {
      setNotice("layout");
      return;
    }
    if (
      ev.key !== expected &&
      ev.getModifierState("CapsLock") &&
      ev.key.toLowerCase() === expected.toLowerCase() &&
      expected.toLowerCase() !== expected.toUpperCase()
    ) {
      setNotice("caps");
      return;
    }
    if (notice) setNotice(null);

    const at = Date.now();
    const ok = ev.key === expected;
    const base = SHIFTMAP[expected] ?? expected.toLowerCase();
    if (base !== " ") props.onKeystroke(base, ok);

    if (!ok && (strict || outOfStep(run))) {
      // Counted as a mistake, but the cursor stays until the right key comes.
      setRun({ ...run, start: run.start || at, keys: run.keys + 1, errs: run.errs + 1, miss: i });
      setNow(at);
      return;
    }

    let next: Run = {
      ...run,
      start: run.start || at,
      typed: run.typed + ev.key,
      keys: run.keys + 1,
      correct: run.correct + (ok ? 1 : 0),
      errs: run.errs + (ok ? 0 : 1),
      miss: -1,
    };

    if (gen && next.text.length - next.typed.length < 140) next = { ...next, text: `${next.text} ${gen()}` };
    if (!gen && next.typed.length >= next.text.length) {
      finish(next, at);
      return;
    }
    setRun(next);
    setNow(at);
  };

  const st = statsOf(run, now, dur);
  const first = dur
    ? `${run.start ? Math.max(0, Math.ceil(dur - Math.max(0, now - run.start) / 1000)) : dur}`
    : `${Math.round((run.typed.length / Math.max(1, run.text.length)) * 100)}`;

  const cursor = run.typed.length;
  const chars = [...run.text];

  const warning =
    notice === "caps"
      ? "Caps Lock is on. Press Caps Lock to turn it off, then carry on."
      : notice === "layout"
        ? "Your keyboard is typing in another language. Switch it to English (on Windows: Alt+Shift, or Windows key+Space), then carry on."
        : !strict && !run.done && outOfStep(run)
          ? "Three wrong letters in a row: you may have skipped or doubled a letter. Press Backspace back to the first red letter."
          : null;

  return (
    <div className="dnt-card dnt-type-card">
      <div className="dnt-live">
        <span className="dnt-num">
          {first}
          <small>{dur ? "sec left" : "% done"}</small>
        </span>
        <span className="dnt-num">
          {st.wpm}
          <small>WPM</small>
        </span>
        <span className="dnt-num">
          {st.acc}
          <small>% accuracy</small>
        </span>
      </div>

      {warning && (
        <p className="dnt-warn" role="status">
          {warning}
        </p>
      )}

      <div
        ref={boxRef}
        className={`dnt-tbox${focused ? "" : " dnt-blur"}`}
        tabIndex={0}
        role="textbox"
        aria-label={ariaLabel}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onKeyDown={onKeyDown}
        onKeyUp={(ev) => {
          // The warning goes as soon as Caps Lock does.
          if (notice === "caps" && !ev.getModifierState("CapsLock")) setNotice(null);
        }}
      >
        <div className="dnt-words">
          <div className="dnt-text" ref={trackRef}>
            {chars.map((ch, i) => {
              let cls = i < cursor ? (run.typed[i] === ch ? "c" : "w") : "";
              if (i === cursor) cls += run.miss === cursor ? " cur miss" : " cur";
              else if (cursor >= chars.length && i === chars.length - 1) cls += " endcur";
              return (
                <span
                  key={i}
                  ref={(el) => {
                    spanRefs.current[i] = el;
                  }}
                  className={cls.trim() || undefined}
                >
                  {ch}
                </span>
              );
            })}
          </div>
        </div>
        <div className="dnt-blurmsg">Click here and start typing</div>
      </div>

      <div className="dnt-hint">{hint}</div>
      {children}

      {keyboard && (
        <>
          <Keyboard next={run.done ? null : run.text[cursor]} dim={keyboard.dim} />
          <FingerLegend />
        </>
      )}
    </div>
  );
}
