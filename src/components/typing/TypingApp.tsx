"use client";

import type { TypingState } from "@/lib/typing/types";
import { GuideView, VerifyView } from "./GuideVerify";
import { HomeView, PlanView } from "./HomePlan";
import { LessonView } from "./Lesson";
import { PracticeView } from "./Practice";
import { ReportView } from "./Report";
import { ResultsView } from "./Results";
import { TypingStore, useTyping, type View } from "./store";
import styles from "./typing.module.css";
import { useClientValue } from "./useClientValue";

/** A phone or tablet with no mouse: the course needs a real keyboard. */
function isTouchOnly(): boolean {
  try {
    return matchMedia("(pointer:coarse)").matches && !matchMedia("(pointer:fine)").matches;
  } catch {
    return false;
  }
}

const TABS: Array<[View, string]> = [
  ["home", "Home"],
  ["plan", "Plan"],
  ["lesson", "Today's lesson"],
  ["practice", "Practice"],
  ["results", "Results"],
  ["report", "Report"],
  ["guide", "Guide"],
];

/**
 * Typing Mastery (originally DN-IELTS Typing Pro): the six-week touch-typing course for the
 * computer-delivered IELTS, by Davronbek Nabiev. Progress is the student's,
 * kept on their account.
 */
export function TypingApp({
  initial,
  initialDay,
  fullName,
  isAdmin,
  fontClass,
}: {
  initial: TypingState;
  initialDay: number;
  fullName: string;
  isAdmin: boolean;
  /** Sets the --font-typing-mono variable. */
  fontClass: string;
}) {
  return (
    <div className={`${styles.root} ${fontClass}`}>
      <TypingStore initial={initial} initialDay={initialDay} fullName={fullName} isAdmin={isAdmin}>
        <Shell />
      </TypingStore>
    </div>
  );
}

function Shell() {
  const { view, go, isAdmin, saveStatus } = useTyping();
  const touchOnly = useClientValue(isTouchOnly, false);

  const tabs = isAdmin ? [...TABS, ["check", "Check a card"] as [View, string]] : TABS;

  return (
    <>
      <div className="dnt-top">
        <span className="dnt-brand">
          Typing <b>Mastery</b>
        </span>
        <nav className="dnt-tabs" aria-label="Sections">
          {tabs.map(([v, label]) => (
            <button
              key={v}
              type="button"
              className={v === view ? "on" : undefined}
              aria-current={v === view ? "page" : undefined}
              onClick={() => go(v)}
            >
              {label}
            </button>
          ))}
        </nav>
        <span className={`dnt-save${saveStatus === "error" ? " bad" : ""}`} aria-live="polite">
          {saveStatus === "saving"
            ? "Saving…"
            : saveStatus === "saved"
              ? "Saved"
              : saveStatus === "error"
                ? "Couldn't save. Check your internet."
                : ""}
        </span>
      </div>

      <main className="dnt-main">
        {touchOnly && (
          <div className="dnt-notice">
            Typing Mastery needs a computer keyboard. You can check your results on a phone, but please practise
            on a computer.
          </div>
        )}
        <section className="dnt-view on">
          {view === "home" && <HomeView />}
          {view === "plan" && <PlanView />}
          {view === "lesson" && <LessonView />}
          {view === "practice" && <PracticeView />}
          {view === "results" && <ResultsView />}
          {view === "report" && <ReportView />}
          {view === "guide" && <GuideView />}
          {view === "check" && isAdmin && <VerifyView />}
        </section>
      </main>

      <footer className="dnt-foot">
        <span>DN-IELTS Typing Mastery · Davronbek Nabiev</span>
        {isAdmin && (
          <button
            type="button"
            className="dnt-btn dnt-btn-ghost dnt-btn-sm"
            onClick={() => go("check")}
          >
            For teachers: check a report card
          </button>
        )}
      </footer>
    </>
  );
}
