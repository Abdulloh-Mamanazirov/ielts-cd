import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  blankState,
  canOpen,
  currentDay,
  lessonGen,
  lockedToday,
  PROGRAM,
  repsNeeded,
  reportValue,
  speedTestGen,
  stepKeys,
  stepText,
  TOTAL_DAYS,
  weakLetters,
} from "./engine";
import { cardDateTime, reportCode } from "./report";
import { typingStateSchema } from "./schema";
import { canUseTyping, mergeTypingSettings } from "./settings";
import type { DayStat } from "./types";

const done = (doneAt: number, extra: Partial<DayStat> = {}): DayStat => ({
  reps: 5,
  done: true,
  doneAt,
  best: 20,
  accSum: 0,
  n: 5,
  ms: 0,
  words: 0,
  ...extra,
});

describe("typing course", () => {
  it("has the six-week, 42-day programme", () => {
    assert.equal(TOTAL_DAYS, 42);
    assert.equal(PROGRAM.filter((p) => p.t === "test").length, 6);
  });

  it("opens one new day at a time, and not the day after finishing", () => {
    const S = blankState();
    assert.equal(canOpen(S, 0), true);
    assert.equal(canOpen(S, 1), false);

    const yesterday = Date.now() - 36 * 60 * 60 * 1000;
    S.days[0] = done(yesterday);
    assert.equal(currentDay(S), 1);
    assert.equal(canOpen(S, 1), true);

    S.days[1] = done(Date.now());
    assert.equal(lockedToday(S, 2), true);
    assert.equal(canOpen(S, 2), false);

    S.unlock = true;
    assert.equal(canOpen(S, 2), true);
    assert.equal(canOpen(S, 30), true);
  });

  it("generates text for every non-writing lesson", () => {
    for (const p of PROGRAM) {
      if (p.t === "free" || p.t === "copy" || p.t === "steps") continue;
      const gen = lessonGen(p, {});
      assert.ok(gen, p.title);
      assert.ok(gen().length > 20, p.title);
    }
    assert.ok(speedTestGen({ dur: 60, set: "common", punct: true, nums: true }, {}).length > 20);
  });

  it("only uses taught letters in a letters lesson", () => {
    const p = PROGRAM[2];
    const text = lessonGen(p, {})!();
    assert.ok([...text].every((ch) => ch === " " || (p.set ?? "").includes(ch)), text);
  });

  it("starts gently: Days 1 and 2 are short steps on taught keys only", () => {
    for (const day of [0, 1]) {
      const p = PROGRAM[day];
      assert.equal(p.t, "steps");
      assert.equal(repsNeeded(p), p.steps!.length);
      p.steps!.forEach((step, i) => {
        const known = stepKeys(p, i);
        for (let n = 0; n < 50; n++) {
          const text = stepText(step);
          assert.ok(text.length >= 15 && text.length <= 80, `${step.title}: ${text}`);
          assert.ok([...text].every((ch) => ch === " " || known.includes(ch)), `${step.title}: ${text}`);
          if (step.kind !== "words") for (const k of step.keys!) assert.ok(text.includes(k), `${step.title}: ${text}`);
        }
      });
    }
    // Day 1 begins with F and J alone.
    assert.equal(stepKeys(PROGRAM[0], 0), "fj");
  });

  it("finds weak letters only once there is enough data", () => {
    assert.deepEqual(weakLetters({ q: [1, 5] }), []);
    assert.deepEqual(weakLetters({ q: [10, 20], a: [100, 0] }), ["q"]);
  });

  it("reports words for writing days and best WPM otherwise", () => {
    const S = blankState();
    const writingDay = PROGRAM.findIndex((p) => p.t === "free");
    S.days[0] = done(1, { best: 17 });
    S.days[writingDay] = done(1, { words: 163 });
    assert.equal(reportValue(S, 0), 17);
    assert.equal(reportValue(S, writingDay), 163);
  });
});

describe("typing state schema", () => {
  it("accepts a fresh and a used state", () => {
    assert.ok(typingStateSchema.safeParse(blankState()).success);
    const S = blankState();
    S.days[3] = done(Date.now());
    S.keys.a = [10, 2];
    S.hist.push({ d: Date.now(), m: "x", w: 30, a: 95, ms: 60000, day: 3, k: "lesson" });
    assert.ok(typingStateSchema.safeParse(S).success);
  });

  it("rejects unknown days and oversized history", () => {
    const S = blankState();
    S.days[42] = done(1);
    assert.equal(typingStateSchema.safeParse(S).success, false);

    const T = blankState();
    T.hist = Array.from({ length: 1001 }, () => ({ d: 1, m: "", w: 1, a: 1, ms: 1, day: null, k: "free" as const }));
    assert.equal(typingStateSchema.safeParse(T).success, false);
  });
});

describe("report codes", () => {
  const settings = mergeTypingSettings({ reportSecret: "test-secret-123456" });
  const card = { name: "Aziza  Karimova", day: 5, value: 21, date: "27.11.2026" };

  it("is stable, case- and spacing-insensitive in the name", () => {
    const code = reportCode(settings, card);
    assert.match(code, /^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    assert.equal(reportCode(settings, { ...card, name: " aziza karimova " }), code);
    assert.equal(reportCode(settings, { ...card, value: "21" }), code);
  });

  it("changes when any figure on the card or the secret changes", () => {
    const code = reportCode(settings, card);
    assert.notEqual(reportCode(settings, { ...card, value: 22 }), code);
    assert.notEqual(reportCode(settings, { ...card, day: 6 }), code);
    assert.notEqual(reportCode(settings, { ...card, date: "28.11.2026" }), code);
    assert.notEqual(reportCode(mergeTypingSettings({ reportSecret: "another-secret-99" }), card), code);
  });

  it("dates the card in Tashkent time", () => {
    // 20:30 UTC is 01:30 the next day in Tashkent (UTC+5).
    assert.deepEqual(cardDateTime(Date.UTC(2026, 10, 27, 20, 30)), { date: "28.11.2026", time: "01:30" });
  });
});

describe("typing access", () => {
  const free = { plan: "FREE" as const, planExpiresAt: null };
  const paid = { plan: "STUDENT" as const, planExpiresAt: null };

  it("is open to everyone unless restricted to paid plans", () => {
    assert.equal(canUseTyping(free, { paidOnly: false }), true);
    assert.equal(canUseTyping(free, { paidOnly: true }), false);
    assert.equal(canUseTyping(paid, { paidOnly: true }), true);
    assert.equal(canUseTyping({ ...free, role: "ADMIN" }, { paidOnly: true }), true);
  });

  it("treats a lapsed plan as free", () => {
    const lapsed = { plan: "PREMIUM" as const, planExpiresAt: new Date(Date.now() - 1000) };
    assert.equal(canUseTyping(lapsed, { paidOnly: true }), false);
  });
});
