import { JetBrains_Mono } from "next/font/google";
import Link from "next/link";

import { AppShell } from "@/components/app/AppShell";
import { PageHeader } from "@/components/app/PageHeader";
import { TypingApp } from "@/components/typing/TypingApp";
import { requireUser } from "@/lib/auth/guards";
import { canOpen, currentDay } from "@/lib/typing/engine";
import { canUseTyping } from "@/lib/typing/settings";
import { loadTypingSettings, loadTypingState } from "@/lib/typing/store";

export const metadata = { title: "Typing Mastery" };
export const dynamic = "force-dynamic";

// The typing text and the numbers are set in a monospace face, as in the original.
const mono = JetBrains_Mono({
  variable: "--font-typing-mono",
  subsets: ["latin"],
  weight: ["400", "500", "700"],
});

export default async function TypingPage() {
  const user = await requireUser("/typing");
  const settings = await loadTypingSettings();

  if (!canUseTyping(user, settings)) {
    return (
      <AppShell user={user} current="/typing">
        <PageHeader
          eyebrow="TYPING MASTERY"
          title="Touch-typing for the computer-delivered IELTS."
          subtitle="A six-week course that takes you to 55 words per minute."
        />
        <div className="px-6 pb-16 pt-6 lg:px-10 lg:pt-8">
          <section className="mx-auto max-w-4xl bg-white px-6 py-6 lg:px-8">
            <h2 className="text-[10px] font-bold tracking-[0.22em] text-ink-subtle">PAID PLANS</h2>
            <p className="mt-2 max-w-[62ch] text-sm leading-relaxed text-ink-muted">
              Typing Mastery is part of the Student and Premium plans.
            </p>
            <Link
              href="/pricing"
              className="mt-5 inline-flex rounded-lg bg-brand-red-cta px-4 py-2.5 text-sm font-bold text-white transition hover:bg-brand-red-dark"
            >
              See the plans
            </Link>
          </section>
        </div>
      </AppShell>
    );
  }

  const state = await loadTypingState(user.id);
  let day = currentDay(state);
  if (!canOpen(state, day)) day = Math.max(0, day - 1);

  return (
    <AppShell user={user} current="/typing">
      <TypingApp
        initial={state}
        initialDay={day}
        fullName={user.fullName}
        isAdmin={user.role === "ADMIN"}
        fontClass={mono.variable}
      />
    </AppShell>
  );
}
