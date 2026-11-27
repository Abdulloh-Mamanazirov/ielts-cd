"use client";

import { useState, useTransition } from "react";

import { updateTypingSettings } from "@/app/admin/actions";
import type { TypingSettings } from "@/lib/typing/settings";
import { cn } from "@/lib/utils";

/**
 * Typing Pro: who may open it, the PIN a teacher types on a student's
 * computer to open every day of the plan, and the secret that signs the
 * daily report cards.
 */
export function TypingSettingsEditor({ initial }: { initial: TypingSettings }) {
  const [settings, setSettings] = useState<TypingSettings>(initial);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const save = (next: TypingSettings, previous: TypingSettings) => {
    setMessage(null);
    setError(null);
    start(async () => {
      const result = await updateTypingSettings(next);
      if (result.ok) setMessage(result.message);
      else {
        setSettings(previous);
        setError(result.error);
      }
    });
  };

  const field =
    "mt-1.5 w-full rounded-lg bg-surface-alt px-3 py-2 font-mono text-sm text-ink outline-none focus:ring-2 focus:ring-brand-blue/30";

  return (
    <section className="rounded-xl bg-white p-6 shadow-[0_1px_2px_rgba(11,17,32,.08)]">
      <h2 className="text-sm font-bold text-ink">Typing Mastery</h2>
      <p className="mt-1.5 max-w-[62ch] text-[13px] leading-relaxed text-ink-muted">
        The six-week touch-typing course in the student menu. Each student&apos;s progress is saved to
        their account.
      </p>

      <div className="mt-5 flex items-start justify-between gap-6 border-b border-rule pb-4">
        <div className="max-w-[56ch]">
          <p className="text-sm font-semibold text-ink">Paid plans only</p>
          <p className="mt-1 text-[13px] leading-relaxed text-ink-muted">
            {settings.paidOnly
              ? "Only students on the Student or Premium plan can open Typing Mastery. Free accounts see a locked page."
              : "Every signed-in student can open Typing Mastery."}
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={settings.paidOnly}
          aria-label="Paid plans only"
          disabled={pending}
          onClick={() => {
            const next = { ...settings, paidOnly: !settings.paidOnly };
            const previous = settings;
            setSettings(next);
            save(next, previous);
          }}
          className={cn(
            "relative mt-0.5 h-7 w-12 flex-none rounded-full transition disabled:opacity-60",
            settings.paidOnly ? "bg-ok" : "bg-ink/20",
          )}
        >
          <span
            aria-hidden
            className={cn(
              "absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all",
              settings.paidOnly ? "left-6" : "left-1",
            )}
          />
        </button>
      </div>

      <form
        className="mt-4 grid gap-4 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          save(settings, initial);
        }}
      >
        <label className="block text-[13px] font-semibold text-ink">
          Teacher PIN
          <input
            className={field}
            value={settings.teacherPin}
            inputMode="numeric"
            autoComplete="off"
            onChange={(e) => setSettings({ ...settings, teacherPin: e.target.value })}
          />
          <span className="mt-1 block text-xs font-normal text-ink-subtle">
            Typed on the Plan page of a student&apos;s account to open all 42 days. 4–12 digits.
          </span>
        </label>
        <label className="block text-[13px] font-semibold text-ink">
          Report card secret
          <input
            className={field}
            value={settings.reportSecret}
            autoComplete="off"
            onChange={(e) => setSettings({ ...settings, reportSecret: e.target.value })}
          />
          <span className="mt-1 block text-xs font-normal text-ink-subtle">
            Signs the code on each daily report. Changing it makes earlier cards fail the check.
          </span>
        </label>
        <div className="sm:col-span-2">
          <button
            type="submit"
            disabled={pending}
            className="rounded-lg bg-ink px-4 py-2 text-sm font-bold text-white transition hover:bg-ink/85 disabled:opacity-60"
          >
            Save PIN and secret
          </button>
        </div>
      </form>

      {message && <p className="mt-3 text-[13px] font-bold text-ok">{message}</p>}
      {error && <p className="mt-3 text-[13px] font-bold text-bad">{error}</p>}
    </section>
  );
}
