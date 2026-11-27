"use client";

import { useState } from "react";

import { FingerLegend, Keyboard } from "./Keyboard";

const SHORTCUTS: Array<[string[], string[] | null, string]> = [
  [["Ctrl", "C"], ["Ctrl", "V"], "copy and paste"],
  [["Ctrl", "X"], null, "cut a sentence to move it somewhere else"],
  [["Ctrl", "Z"], null, "undo your last change"],
  [["Shift", "←", "→"], null, "select one letter at a time"],
  [["Ctrl", "Shift", "→"], null, "select one word at a time"],
  [["Ctrl", "Backspace"], null, "delete a whole word"],
  [["Home"], ["End"], "jump to the start or end of a line"],
];

export function GuideView() {
  return (
    <>
      <div className="dnt-pagehead">
        <div>
          <h1>Guide</h1>
          <p className="dnt-muted">Take 5 minutes to read this before you start.</p>
        </div>
      </div>

      <div className="dnt-card">
        <h2 className="dnt-h2">Where your fingers go</h2>
        <p className="dnt-muted dnt-small" style={{ marginBottom: 14 }}>
          Each colour belongs to one finger. Your fingers always come back to the home row: left hand on{" "}
          <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd> <kbd>F</kbd>, right hand on <kbd>J</kbd> <kbd>K</kbd> <kbd>L</kbd>{" "}
          <kbd>;</kbd>. The small bumps on <kbd>F</kbd> and <kbd>J</kbd> help you find them without looking.
        </p>
        <Keyboard />
        <FingerLegend />
      </div>

      <div className="dnt-grid2">
        <div className="dnt-card">
          <h2 className="dnt-h2">Golden rules</h2>
          <ol className="dnt-ol">
            <li>
              <b>Don&apos;t look at the keyboard.</b> If that&apos;s hard, cover your hands with a cloth.
            </li>
            <li>
              <b>Accuracy first, then speed.</b> Don&apos;t try to go faster until you can type with 95% accuracy.
            </li>
            <li>
              <b>Practise every day.</b> 20 minutes a day works better than 2 hours once a week.
            </li>
            <li>
              <b>Sit well.</b> Back straight, shoulders relaxed, elbows at 90°, wrists up. Keep the screen at eye
              level.
            </li>
            <li>
              <b>Slowing down in week 1 is normal.</b> Your speed drops for a while when you stop looking at the keys.
              After week 3 you will be faster than before.
            </li>
          </ol>
        </div>
        <div className="dnt-card">
          <h2 className="dnt-h2">Useful keys for IELTS on computer</h2>
          <ul className="dnt-keys">
            {SHORTCUTS.map(([a, b, text]) => (
              <li key={text}>
                <span>
                  <Combo keys={a} />
                  {b && (
                    <>
                      {" / "}
                      <Combo keys={b} />
                    </>
                  )}
                </span>
                {text}
              </li>
            ))}
          </ul>
          <p className="dnt-small dnt-muted">
            The exam screen counts your words for you, so don&apos;t waste time counting them.
          </p>
        </div>
      </div>

      <div className="dnt-grid2">
        <div className="dnt-card">
          <h2 className="dnt-h2">How the course works</h2>
          <ul className="dnt-ul">
            <li>
              <b>One new lesson opens each day.</b> To finish a lesson, reach the accuracy and speed shown, as many
              times as shown.
            </li>
            <li>
              <b>Day 7 of every week is a test.</b> Your result is compared with that week&apos;s goal.
            </li>
            <li>
              After each lesson, send the card from the <b>Report</b> page to your teacher.
            </li>
            <li>
              For extra practice, use the <b>Practice</b> page.
            </li>
            <li>Your results are saved to your account, so you can carry on from any computer.</li>
          </ul>
        </div>
        <div className="dnt-card">
          <h2 className="dnt-h2">Words you will see</h2>
          <ul className="dnt-ul">
            <li>
              <b>WPM</b> (words per minute): how many words you type in one minute. Every 5 correct characters count
              as one word.
            </li>
            <li>
              <b>Accuracy:</b> how many of your key presses were correct. A wrong key still counts as a mistake, even
              if you fix it.
            </li>
            <li>
              <b>Raw speed:</b> your speed with mistakes included.
            </li>
            <li>
              <b>Speed you need for IELTS:</b> 35 to 40 WPM is enough to write 400+ words in 60 minutes. 50+ WPM gives
              you more time to plan and check.
            </li>
          </ul>
          <p className="dnt-small dnt-muted" style={{ marginTop: 12 }}>
            Questions? Davronbek Nabiev · Telegram: @DN_IELTS
          </p>
        </div>
      </div>
    </>
  );
}

function Combo({ keys }: { keys: string[] }) {
  return (
    <>
      {keys.map((k, i) => (
        <span key={k}>
          {i > 0 && (k === "→" && keys[i - 1] === "←" ? " " : "+")}
          <kbd>{k}</kbd>
        </span>
      ))}
    </>
  );
}

/** Teachers only: checks a report card a student sent. */
export function VerifyView() {
  const [form, setForm] = useState({ name: "", day: "", value: "", date: "", code: "" });
  const [out, setOut] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  const check = async () => {
    const day = parseInt(form.day, 10);
    if (!form.name.trim() || !day || !form.value.trim() || !form.date.trim() || !form.code.trim()) {
      setOut({ ok: false, text: "Please fill in every field." });
      return;
    }
    setBusy(true);
    try {
      const response = await fetch("/api/typing/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: form.name, day, value: form.value, date: form.date, code: form.code }),
      });
      const data = (await response.json().catch(() => ({}))) as { ok?: boolean };
      if (!response.ok) setOut({ ok: false, text: "We couldn't check this code." });
      else
        setOut(
          data.ok
            ? { ok: true, text: "The code is correct. This result is real." }
            : { ok: false, text: "The code doesn't match. The card may have been changed." },
        );
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="dnt-pagehead">
        <div>
          <h1>Check a report card</h1>
          <p className="dnt-muted">For teachers: type in the details from the card a student sent you.</p>
        </div>
      </div>
      <div className="dnt-card dnt-verify">
        <label>
          Full name
          <input type="text" autoComplete="off" value={form.name} onChange={set("name")} />
        </label>
        <label>
          Day number (1–42)
          <input type="text" inputMode="numeric" autoComplete="off" value={form.day} onChange={set("day")} />
        </label>
        <label>
          Main result on the card (WPM or words)
          <input type="text" inputMode="numeric" autoComplete="off" value={form.value} onChange={set("value")} />
        </label>
        <label>
          Date (DD.MM.YYYY)
          <input type="text" placeholder="27.11.2026" autoComplete="off" value={form.date} onChange={set("date")} />
        </label>
        <label>
          Check code
          <input type="text" placeholder="XXXX-XXXX" autoComplete="off" value={form.code} onChange={set("code")} />
        </label>
        <div className="dnt-row">
          <button className="dnt-btn dnt-btn-pri" type="button" disabled={busy} onClick={() => void check()}>
            Check
          </button>
          {out && <span className={`dnt-verify-out ${out.ok ? "ok" : "bad"}`}>{out.text}</span>}
        </div>
      </div>
    </>
  );
}
