"use client";

import { useState, useTransition } from "react";

import { updateStudentPlan, updateStudentProfile } from "@/app/admin/actions";
import { cn } from "@/lib/utils";

export type StudentRowData = {
  id: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  telegramUsername: string | null;
  isStudent: boolean;
  plan: "FREE" | "STUDENT" | "PREMIUM";
  planExpiresAt: string | null;
  unlimitedMocks: boolean;
  attempts: number;
  mocks: number;
  joined: string;
  lastSeen: string | null;
  referralCode: string | null;
  /** Friends who joined the channel through the student's link and count. */
  invited: number;
  /** Friends in the channel who have not stayed the hold yet. */
  checking: number;
  invitedFriends: Array<{
    name: string | null;
    username: string | null;
    joined: string | null;
    state: "counted" | "checking" | "left";
  }>;
};

const PLAN_TINT: Record<StudentRowData["plan"], string> = {
  FREE: "bg-surface-alt text-ink-subtle",
  STUDENT: "bg-brand-blue-soft text-brand-blue",
  PREMIUM: "bg-ok-soft text-ok",
};

/**
 * One student, with everything the instructor edits about them behind a single
 * "Edit" toggle: who they are, whether they study with him, their subscription
 * and whether their mock allowance is lifted.
 */
export function StudentRow({
  student,
  referralGoal,
  referralHoldDays,
}: {
  student: StudentRowData;
  /** Friends needed for the referral reward, to mark who has reached it. */
  referralGoal: number;
  /** Days a friend has to stay in the channel before they count. */
  referralHoldDays: number;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(student);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const save = () =>
    start(async () => {
      setMessage(null);
      setError(null);

      const profile = await updateStudentProfile({
        userId: draft.id,
        fullName: draft.fullName,
        phone: draft.phone ?? "",
        isStudent: draft.isStudent,
      });
      if (!profile.ok) {
        setError(profile.error);
        return;
      }

      const plan = await updateStudentPlan({
        userId: draft.id,
        plan: draft.plan,
        expiresAt: draft.planExpiresAt ?? undefined,
        unlimitedMocks: draft.unlimitedMocks,
      });
      if (!plan.ok) {
        setError(plan.error);
        return;
      }

      setMessage("Saved.");
    });

  // Captured once on mount: reading the clock during render is impure, and a
  // list of students does not need the badge to tick over as you look at it.
  const [now] = useState(() => Date.now());
  const lapsed =
    draft.planExpiresAt !== null &&
    draft.plan !== "FREE" &&
    new Date(draft.planExpiresAt).getTime() < now;

  /**
   * The referral reward, ready to save: Premium for a year from today, or
   * from the end of Premium they already have.
   */
  const addPremiumYear = () => {
    const current = draft.planExpiresAt ? new Date(draft.planExpiresAt) : null;
    const from =
      draft.plan === "PREMIUM" && current && current.getTime() > now ? current : new Date(now);
    const ends = new Date(from);
    ends.setFullYear(ends.getFullYear() + 1);
    // The local date, as the date field shows it (toISOString is UTC and can
    // land a day early).
    const day = `${ends.getFullYear()}-${String(ends.getMonth() + 1).padStart(2, "0")}-${String(ends.getDate()).padStart(2, "0")}`;
    setDraft({ ...draft, plan: "PREMIUM", planExpiresAt: day });
    setMessage("Premium until " + ends.toLocaleDateString() + " — press Save to give it.");
  };
  const reachedGoal = student.invited >= referralGoal;

  return (
    <li className="bg-white px-5 py-4">
      <div className="flex flex-wrap items-center gap-4">
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-2 truncate text-sm font-bold text-ink">
            {draft.fullName}
            {draft.isStudent && (
              <span className="rounded-full bg-brand-red-soft px-2 py-0.5 text-[9px] font-bold tracking-[0.14em] text-brand-red-cta">
                STUDENT
              </span>
            )}
          </p>
          <p className="mt-0.5 truncate text-xs text-ink-subtle">
            {draft.email ?? (draft.telegramUsername ? `@${draft.telegramUsername}` : "Telegram")}
            {draft.phone ? ` · ${draft.phone}` : ""} · joined {draft.joined}
            {draft.lastSeen ? ` · last seen ${draft.lastSeen}` : " · never signed in"}
          </p>
        </div>

        {(student.invited > 0 || student.checking > 0) && (
          <span
            title={`${student.invited} friend${student.invited === 1 ? "" : "s"} joined the channel through their referral link and stayed${student.checking ? `; ${student.checking} more still within the first ${referralHoldDays} days` : ""}`}
            className={cn(
              "rounded-full px-2.5 py-1 text-[10px] font-bold tracking-[0.08em] tabular-nums",
              reachedGoal ? "bg-ok-soft text-ok" : "bg-surface-alt text-ink-muted",
            )}
          >
            {student.invited}/{referralGoal} INVITED
            {student.checking > 0 ? ` · +${student.checking} WAITING` : ""}
          </span>
        )}

        <span className="text-xs tabular-nums text-ink-subtle">
          {draft.attempts} attempt{draft.attempts === 1 ? "" : "s"} · {draft.mocks} mock
          {draft.mocks === 1 ? "" : "s"}
        </span>

        <span
          className={cn(
            "rounded-full px-2.5 py-1 text-[10px] font-bold tracking-[0.14em]",
            lapsed ? "bg-bad-soft text-bad" : PLAN_TINT[draft.plan],
          )}
        >
          {lapsed ? "LAPSED" : draft.plan}
          {draft.unlimitedMocks ? " · ∞" : ""}
        </span>

        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          className="rounded-[9px] bg-surface-alt px-4 py-2 text-[12px] font-bold text-ink-muted transition hover:bg-ink hover:text-white"
        >
          {open ? "Close" : "Edit"}
        </button>
      </div>

      {open && (
        <div className="mt-4 grid gap-3 rounded-xl bg-surface-alt p-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Full name">
            <input
              value={draft.fullName}
              onChange={(event) => setDraft({ ...draft, fullName: event.target.value })}
              className={inputClass}
            />
          </Field>

          <Field label="Phone">
            <input
              value={draft.phone ?? ""}
              onChange={(event) => setDraft({ ...draft, phone: event.target.value })}
              placeholder="+998…"
              className={inputClass}
            />
          </Field>

          <Field label="Plan">
            <select
              value={draft.plan}
              onChange={(event) =>
                setDraft({ ...draft, plan: event.target.value as StudentRowData["plan"] })
              }
              className={inputClass}
            >
              <option value="FREE">Free</option>
              <option value="STUDENT">Student</option>
              <option value="PREMIUM">Premium</option>
            </select>
          </Field>

          <Field label="Plan ends — blank for no end">
            <input
              type="date"
              value={draft.planExpiresAt?.slice(0, 10) ?? ""}
              onChange={(event) =>
                setDraft({ ...draft, planExpiresAt: event.target.value || null })
              }
              className={inputClass}
            />
          </Field>

          <label className="flex items-center gap-2 text-[12px] font-semibold text-ink-muted">
            <input
              type="checkbox"
              checked={draft.isStudent}
              onChange={(event) => setDraft({ ...draft, isStudent: event.target.checked })}
              className="h-4 w-4"
            />
            Studies with Davronbek
          </label>

          <label className="flex items-center gap-2 text-[12px] font-semibold text-ink-muted">
            <input
              type="checkbox"
              checked={draft.unlimitedMocks}
              onChange={(event) => setDraft({ ...draft, unlimitedMocks: event.target.checked })}
              className="h-4 w-4"
            />
            Unlimited full mocks
          </label>

          {(student.invitedFriends.length > 0 || student.referralCode) && (
            <div className="rounded-lg bg-white p-3 text-[12px] text-ink-muted sm:col-span-2 lg:col-span-4">
              <p className="font-bold text-ink">
                Referral programme: {student.invited} of {referralGoal} friends count
                {student.checking > 0
                  ? ` · ${student.checking} joined less than ${referralHoldDays} day${referralHoldDays === 1 ? "" : "s"} ago`
                  : ""}
                {student.referralCode ? (
                  <span className="font-normal text-ink-subtle"> · code {student.referralCode}</span>
                ) : null}
              </p>
              {student.invitedFriends.length > 0 && (
                <ol className="mt-1.5 list-decimal space-y-0.5 pl-5">
                  {student.invitedFriends.map((friend, i) => (
                    <li key={i}>
                      {friend.name ?? "No name"}
                      {friend.username ? (
                        <a
                          href={`https://t.me/${friend.username}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="ml-1 text-brand-blue hover:underline"
                        >
                          @{friend.username}
                        </a>
                      ) : null}
                      {friend.joined ? <span className="text-ink-subtle"> · joined {friend.joined}</span> : null}
                      {friend.state !== "counted" ? (
                        <span className={cn("ml-1.5 font-bold", friend.state === "left" ? "text-bad" : "text-ink-subtle")}>
                          {friend.state === "left" ? "left the channel" : "waiting"}
                        </span>
                      ) : null}
                    </li>
                  ))}
                </ol>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3 sm:col-span-2 lg:col-span-4">
            <button
              type="button"
              onClick={save}
              disabled={pending}
              className="rounded-[9px] bg-ink px-5 py-2.5 text-[12px] font-bold text-white transition hover:bg-ink/90 disabled:opacity-60"
            >
              {pending ? "Saving…" : "Save"}
            </button>
            {draft.plan !== "STUDENT" && (
              <button
                type="button"
                onClick={addPremiumYear}
                className={cn(
                  "rounded-[9px] px-4 py-2.5 text-[12px] font-bold transition",
                  reachedGoal
                    ? "bg-ok-soft text-ok hover:bg-ok hover:text-white"
                    : "bg-white text-ink-muted hover:bg-ink/10",
                )}
              >
                + 1 year Premium
              </button>
            )}
            {message && <span className="text-[12px] font-bold text-ok">{message}</span>}
            {error && <span className="text-[12px] font-bold text-bad">{error}</span>}
          </div>
        </div>
      )}
    </li>
  );
}

const inputClass =
  "w-full rounded-[9px] bg-white px-3 py-2 text-[13px] text-ink outline-none focus:shadow-[inset_0_0_0_2px_#0154f8]";

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[11px] font-bold text-ink-subtle">{label}</span>
      {children}
    </label>
  );
}
