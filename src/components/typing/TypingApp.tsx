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
  ["bosh", "Asosiy"],
  ["reja", "Reja"],
  ["dars", "Bugungi dars"],
  ["mashq", "Erkin mashq"],
  ["natija", "Natijalar"],
  ["hisobot", "Hisobot"],
  ["qollanma", "Qo'llanma"],
];

/**
 * DN-IELTS Typing Pro: the six-week touch-typing course for the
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

  const tabs = isAdmin ? [...TABS, ["tekshir", "Tekshirish"] as [View, string]] : TABS;

  return (
    <>
      <div className="dnt-top">
        <span className="dnt-brand">
          Typing <b>Pro</b>
        </span>
        <nav className="dnt-tabs" aria-label="Bo'limlar">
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
            ? "Saqlanmoqda…"
            : saveStatus === "saved"
              ? "Saqlandi"
              : saveStatus === "error"
                ? "Saqlab bo'lmadi — internetni tekshiring"
                : ""}
        </span>
      </div>

      <main className="dnt-main">
        {touchOnly && (
          <div className="dnt-notice">
            Typing Pro kompyuter klaviaturasi uchun mo&apos;ljallangan. Telefonda natijalaringizni ko&apos;rishingiz
            mumkin, mashqni esa kompyuterda bajaring.
          </div>
        )}
        <section className="dnt-view on">
          {view === "bosh" && <HomeView />}
          {view === "reja" && <PlanView />}
          {view === "dars" && <LessonView />}
          {view === "mashq" && <PracticeView />}
          {view === "natija" && <ResultsView />}
          {view === "hisobot" && <ReportView />}
          {view === "qollanma" && <GuideView />}
          {view === "tekshir" && isAdmin && <VerifyView />}
        </section>
      </main>

      <footer className="dnt-foot">
        <span>DN-IELTS Typing Pro · Davronbek Nabiev</span>
        {isAdmin && (
          <button
            type="button"
            className="dnt-btn dnt-btn-ghost dnt-btn-sm"
            onClick={() => go("tekshir")}
          >
            O&apos;qituvchi uchun: kodni tekshirish
          </button>
        )}
      </footer>
    </>
  );
}
