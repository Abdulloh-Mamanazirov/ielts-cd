/**
 * Typing course logic with no DOM in it: text generators, the lesson
 * rules (what is open, what counts as done) and the statistics. A port of
 * the original app.js; behaviour is kept as it was.
 */

import { CONTENT } from "./content";
import type { DayStat, HistEntry, HistKind, Lesson, LessonStep, TypingState, TypingStats, WordPool } from "./types";

export const { PROGRAM, WEEKS, PROMPTS } = CONTENT;
export const TOTAL_DAYS = PROGRAM.length;
/** One new lesson a day keeps the six-week rhythm. */
export const ONE_LESSON_PER_DAY = true;
/** Faster than any person types: an auto-typer, not a result. */
export const MAX_HUMAN_WPM = 220;
export const HIST_LIMIT = 1000;

const ALLW = CONTENT.COMMON.concat(CONTENT.ACADEMIC);

// --- small helpers ------------------------------------------------------------

export function rnd(n: number): number {
  return Math.floor(Math.random() * n);
}
export function pick<T>(a: T[]): T {
  return a[rnd(a.length)];
}
export function shuffle<T>(a: T[]): T[] {
  const out = a.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = rnd(i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
export function pad(n: number): string {
  return String(n).padStart(2, "0");
}
export function fmtDur(ms: number): string {
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)}:${pad(s % 60)}`;
}
export function dateKey(ts: number): string {
  const d = new Date(ts);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
export function dateUz(ts: number): string {
  const d = new Date(ts);
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`;
}
export function timeUz(ts: number): string {
  const d = new Date(ts);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
export function countWords(t: string): number {
  const m = t.trim().match(/\S+/g);
  return m ? m.length : 0;
}

// --- text generators ------------------------------------------------------------

function pool(name: WordPool | string | undefined): string[] {
  if (name === "top") return CONTENT.COMMON.slice(0, 200);
  if (name === "common") return CONTENT.COMMON;
  if (name === "academic") return CONTENT.ACADEMIC;
  return ALLW;
}

function onlyLetters(w: string, set: string): boolean {
  for (const ch of w) if (!set.includes(ch)) return false;
  return true;
}

function pseudo(set: string, neu: string): string {
  const len = 2 + rnd(4);
  const vow = set.replace(/[^aeiou]/g, "");
  const at = rnd(len);
  let s = "";
  for (let i = 0; i < len; i++) {
    if (neu && i === at) s += neu[rnd(neu.length)];
    else if (vow && i % 2 === 1) s += vow[rnd(vow.length)];
    else s += set[rnd(set.length)];
  }
  return s;
}

function letterWords(set: string, neu: string, n: number): string[] {
  const real = ALLW.filter((w) => onlyLetters(w, set));
  const withNew = neu ? real.filter((w) => [...neu].some((ch) => w.includes(ch))) : real;
  const out: string[] = [];
  for (let i = 0; i < n; i++) {
    const r = Math.random();
    if (withNew.length > 6 && r < 0.55) out.push(pick(withNew));
    else if (real.length > 15 && r < 0.9) out.push(pick(real));
    else out.push(pseudo(set, neu));
  }
  return out;
}

function numberToken(): string {
  const makers = [
    () => `${5 + rnd(90)}%`,
    () => String(1990 + rnd(36)),
    () => `${1 + rnd(9)},${100 + rnd(900)}`,
    () => `${1 + rnd(9)}.${rnd(10)}`,
    () => String(10 + rnd(490)),
  ];
  return pick(makers)();
}

function decorate(words: string[], o: { punct?: boolean; nums?: boolean }): string {
  if (!o.punct && !o.nums) return words.join(" ");
  const out: string[] = [];
  let cap = true;
  let since = 0;
  let target = 6 + rnd(7);
  for (let w of words) {
    if (o.nums && Math.random() < 0.13) w = numberToken();
    if (o.punct) {
      if (cap) {
        w = w.charAt(0).toUpperCase() + w.slice(1);
        cap = false;
      }
      since++;
      if (since >= target) {
        w += Math.random() < 0.15 ? "?" : ".";
        cap = true;
        since = 0;
        target = 6 + rnd(7);
      } else if (since > 2 && Math.random() < 0.1) w += ",";
    }
    out.push(w);
  }
  let s = out.join(" ");
  if (o.punct && !/[.?]$/.test(s)) s += ".";
  return s;
}

type KeyStats = TypingState["keys"];

/** The five letters with the highest error rate, once there is enough data. */
export function weakLetters(keys: KeyStats): string[] {
  const arr: Array<[string, number]> = [];
  for (const [k, [ok, bad]] of Object.entries(keys)) {
    const n = ok + bad;
    if (n >= 20 && /^[a-z]$/.test(k)) arr.push([k, bad / n]);
  }
  arr.sort((a, b) => b[1] - a[1]);
  return arr
    .slice(0, 5)
    .filter((x) => x[1] > 0.02)
    .map((x) => x[0]);
}

function weakWords(keys: KeyStats, n: number): string[] {
  let w = weakLetters(keys);
  if (!w.length) w = ["b", "v", "y", "p", "x", "q", "z"];
  const cand = ALLW.filter((x) => w.some((ch) => x.includes(ch)));
  const out: string[] = [];
  for (let i = 0; i < n; i++) out.push(Math.random() < 0.8 ? pick(cand) : pick(CONTENT.COMMON));
  return out;
}

/** The generator for a lesson's text, or null when the text is fixed. */
export function lessonGen(p: Lesson, keys: KeyStats): (() => string) | null {
  if (p.t === "letters") {
    return () => decorate(letterWords(p.set ?? "", p.neu ?? "", p.punct ? 22 : 20), { punct: p.punct });
  }
  if (p.t === "weak") return () => weakWords(keys, 22).join(" ");
  if (p.t === "timed") {
    return () => decorate(shuffle(pool(p.pool)).slice(0, 40), { punct: p.punct, nums: p.nums });
  }
  if (p.t === "test") {
    if (p.set === "common" || p.set === "all") {
      return () => decorate(shuffle(pool(p.set)).slice(0, 40), { punct: p.punct });
    }
    return () => letterWords(p.set ?? "", "", 40).join(" ");
  }
  return null;
}

// --- step lessons: the gentle start ------------------------------------------------

/** Successful attempts a day needs to be done: one per step on a steps day. */
export function repsNeeded(p: Lesson): number {
  if (p.t === "free") return 1;
  if (p.t === "steps") return p.steps?.length || 1;
  return p.reps ?? 1;
}

/** A drill group of `len` keys from `from`, with one of `must` somewhere in it. */
function group(must: string, from: string, len: number): string {
  const at = rnd(len);
  let s = "";
  for (let i = 0; i < len; i++) s += i === at ? pick([...must]) : pick([...from]);
  return s;
}

/**
 * The text for one step: short (one or two lines) and made of nothing but the
 * keys taught so far, like the first lessons on typing.com.
 */
export function stepText(step: LessonStep): string {
  if (step.kind === "words") {
    const words = step.words ?? [];
    const out: string[] = [];
    while (out.length < 9) {
      const w = pick(words);
      if (w !== out[out.length - 1] || words.length < 2) out.push(w);
    }
    return out.join(" ");
  }
  const keys = step.keys ?? "";
  if (step.kind === "mix") {
    // Ten groups, with every key in them at least once.
    for (let tries = 0; ; tries++) {
      const text = Array.from({ length: 10 }, () => group(keys, keys, 2 + rnd(3))).join(" ");
      if (tries >= 30 || [...keys].every((k) => text.includes(k))) return text;
    }
  }
  // New keys: each on its own ("fff jjj"; a single new key next to a known
  // one, "fff ggg"), then short groups with the keys already learnt.
  const head: string[] = [];
  for (let r = 0; r < 2; r++) {
    if (keys.length === 1 && step.with) head.push(step.with[0].repeat(3));
    for (const k of keys) head.push(k.repeat(3));
  }
  const from = keys + (step.with ?? "");
  const tail = Array.from({ length: 8 }, () => group(keys, from, 2 + rnd(2)));
  return head.concat(tail).join(" ");
}

/** The keys a steps lesson has taught by the end of step `upto`. */
export function stepKeys(p: Lesson, upto: number): string {
  let s = p.set ?? "";
  for (const st of (p.steps ?? []).slice(0, upto + 1)) {
    s += (st.keys ?? "") + (st.with ?? "") + (st.words ?? []).join("");
  }
  return [...new Set(s.replace(/\s/g, ""))].join("");
}

/** The model paragraph for a copying lesson's next attempt. */
export function copyText(p: Lesson, day: number, rep: number, attempts: number): string {
  const src = p.src === "t1" ? CONTENT.T1 : p.src === "t2" ? CONTENT.T2 : CONTENT.T1.concat(CONTENT.T2);
  return src[(day * 3 + rep + attempts) % src.length];
}

export type SpeedSet = "common" | "academic" | "ielts" | "weak";
export type SpeedConfig = { dur: number; set: SpeedSet; punct: boolean; nums: boolean };

export function speedTestGen(cfg: SpeedConfig, keys: KeyStats): string {
  if (cfg.set === "weak") return weakWords(keys, 30).join(" ");
  if (cfg.set === "ielts") return pick(CONTENT.T1.concat(CONTENT.T2));
  return decorate(shuffle(pool(cfg.set)).slice(0, 40), { punct: cfg.punct, nums: cfg.nums });
}

// --- state ------------------------------------------------------------------

export function blankState(): TypingState {
  return { days: {}, hist: [], keys: {}, unlock: false, timeMs: 0 };
}

export function emptyDay(): DayStat {
  return { reps: 0, done: false, best: 0, accSum: 0, n: 0, ms: 0, words: 0 };
}

export function dayStat(S: TypingState, i: number): DayStat {
  return (S.days[i] ??= emptyDay());
}

export function isDone(S: TypingState, i: number): boolean {
  return Boolean(S.days[i]?.done);
}

export function daysDone(S: TypingState): number {
  let c = 0;
  for (let i = 0; i < TOTAL_DAYS; i++) if (isDone(S, i)) c++;
  return c;
}

export function currentDay(S: TypingState): number {
  for (let i = 0; i < TOTAL_DAYS; i++) if (!isDone(S, i)) return i;
  return TOTAL_DAYS - 1;
}

/** Yesterday's lesson was finished today, so today's waits until tomorrow. */
export function lockedToday(S: TypingState, i: number, now = Date.now()): boolean {
  const prev = S.days[i - 1];
  return (
    ONE_LESSON_PER_DAY &&
    !S.unlock &&
    i > 0 &&
    isDone(S, i - 1) &&
    !isDone(S, i) &&
    prev?.doneAt !== undefined &&
    dateKey(prev.doneAt) === dateKey(now)
  );
}

export function canOpen(S: TypingState, i: number): boolean {
  if (S.unlock || i === 0 || isDone(S, i)) return true;
  if (!isDone(S, i - 1)) return false;
  return !lockedToday(S, i);
}

export function weekOf(i: number): number {
  return Math.floor(i / 7);
}

export function dayLabel(i: number): string {
  return `Week ${weekOf(i) + 1} · Day ${(i % 7) + 1}`;
}

/** Consecutive days with any practice, counting back from today (or yesterday). */
export function streak(S: TypingState): number {
  const set = new Set(S.hist.map((h) => dateKey(h.d)));
  const d = new Date();
  let n = 0;
  if (!set.has(dateKey(d.getTime()))) d.setDate(d.getDate() - 1);
  while (set.has(dateKey(d.getTime()))) {
    n++;
    d.setDate(d.getDate() - 1);
  }
  return n;
}

export function typeHist(S: TypingState): HistEntry[] {
  return S.hist.filter((h) => h.k !== "write");
}

export function bestW(S: TypingState): number {
  return typeHist(S).reduce((b, h) => (h.w > b ? h.w : b), 0);
}

export function avgW(S: TypingState, n: number): number {
  const a = typeHist(S).slice(-n);
  if (!a.length) return 0;
  return Math.round(a.reduce((s, h) => s + h.w, 0) / a.length);
}

export function avgA(S: TypingState, n: number): number {
  const a = typeHist(S).slice(-n);
  if (!a.length) return 0;
  return Math.round((a.reduce((s, h) => s + h.a, 0) / a.length) * 10) / 10;
}

export function record(
  S: TypingState,
  mode: string,
  st: Pick<TypingStats, "wpm" | "acc" | "ms">,
  day: number | null,
  kind: HistKind,
): void {
  S.hist.push({ d: Date.now(), m: mode, w: st.wpm, a: st.acc, ms: Math.round(st.ms), day, k: kind });
  if (S.hist.length > HIST_LIMIT) S.hist = S.hist.slice(-HIST_LIMIT);
}

/** The headline number on a day's report card: words for writing, best WPM otherwise. */
export function reportValue(S: TypingState, i: number): number {
  const st = S.days[i];
  if (!st) return 0;
  return PROGRAM[i].t === "free" ? st.words || 0 : st.best || 0;
}
