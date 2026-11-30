/**
 * Typing Pro — the touch-typing course (originally a standalone static app by
 * Davronbek Nabiev, ported into the dashboard). These are the shapes of its
 * content and of the per-student state stored in `TypingProgress.state`.
 */

export type LessonType = "letters" | "steps" | "weak" | "timed" | "copy" | "free" | "test";
export type WordPool = "top" | "common" | "academic" | "all";

/**
 * One short exercise in a "steps" lesson — the gentle, typing.com-style start:
 * a new pair of keys, a drill mixing the keys learnt so far, or easy words.
 */
export type LessonStep = {
  kind: "keys" | "mix" | "words";
  title: string;
  /** keys: the new keys; mix: the keys to mix. */
  keys?: string;
  /** keys: keys already learnt, mixed in with the new ones. */
  with?: string;
  /** words: the words to choose from. */
  words?: string[];
  /** Shown above the typing box: which finger, where it goes. */
  note: string;
};

export type Lesson = {
  t: LessonType;
  title: string;
  desc: string;
  tip?: string;
  /** letters/test: the letters in play, or "common"/"all" for a test on words.
   *  steps: keys already learnt before the first step. */
  set?: string;
  /** letters: the letters this lesson introduces. */
  neu?: string;
  punct?: boolean;
  nums?: boolean;
  pool?: WordPool;
  /** Seconds, for timed lessons and tests. */
  dur?: number;
  /** Successful attempts needed to finish the day. */
  reps?: number;
  /** Accuracy (%) an attempt needs to count. */
  acc?: number;
  /** Speed (WPM) an attempt needs to count; 0 or absent means none. */
  wpm?: number;
  /** copy: which model paragraphs to copy. */
  src?: "t1" | "t2" | "all";
  /** free: key into PROMPTS. */
  prompt?: string;
  /** steps: the exercises, done in order; each counts as one successful attempt. */
  steps?: LessonStep[];
};

export type WritingPrompt = { task: number; mins: number; words: number; html: string };

export type TypingContent = {
  COMMON: string[];
  ACADEMIC: string[];
  T1: string[];
  T2: string[];
  PROMPTS: Record<string, WritingPrompt>;
  WEEKS: Array<{ name: string; goal: number }>;
  PROGRAM: Lesson[];
};

export type DayStat = {
  reps: number;
  done: boolean;
  /** Epoch ms when the day was completed. */
  doneAt?: number;
  /** Best WPM on a typing day. */
  best: number;
  accSum: number;
  /** Attempts made. */
  n: number;
  ms: number;
  /** Writing days: most words written, and the rate and time of that attempt. */
  words: number;
  rate?: number;
  wms?: number;
};

export type HistKind = "type" | "lesson" | "free" | "write";

export type HistEntry = {
  /** Epoch ms. */
  d: number;
  /** Label shown in the history table. */
  m: string;
  /** WPM, or words per minute for a writing entry. */
  w: number;
  /** Accuracy %, 0 for writing. */
  a: number;
  ms: number;
  day: number | null;
  k: HistKind;
};

export type TypingState = {
  /** Day index (0-41, as a string key) to its progress. */
  days: Record<string, DayStat>;
  hist: HistEntry[];
  /** Key to [correct presses, wrong presses]. */
  keys: Record<string, [number, number]>;
  /** Teacher PIN entered: every day open. Only the server sets this. */
  unlock: boolean;
  /** Total practice time, ms. */
  timeMs: number;
};

export type TypingStats = { wpm: number; raw: number; acc: number; ms: number };
