import Link from "next/link";

import { AdminPage, EmptyState } from "@/components/admin/AdminPage";
import { StudentRow, type StudentRowData } from "@/components/admin/StudentRow";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { loadReferralSettings } from "@/lib/telegram/referral";
import { cn } from "@/lib/utils";

export const metadata = { title: "Students · Admin" };
export const dynamic = "force-dynamic";

type Filters = {
  q?: string;
  plan?: string;
  student?: string;
  source?: string;
  mocks?: string;
  invited?: string;
};

const PLAN_FILTERS = [
  { value: "", label: "All plans" },
  { value: "FREE", label: "Free" },
  { value: "STUDENT", label: "Student" },
  { value: "PREMIUM", label: "Premium" },
  { value: "LAPSED", label: "Lapsed" },
];

const STUDENT_FILTERS = [
  { value: "", label: "Everyone" },
  { value: "yes", label: "His students" },
  { value: "no", label: "Not his students" },
];

const SOURCE_FILTERS = [
  { value: "", label: "Any sign-up" },
  { value: "telegram", label: "Telegram" },
  { value: "email", label: "Email" },
];

// The referral programme: friends who joined the channel through the student's link.
const INVITE_FILTERS = [
  { value: "", label: "Any referrals" },
  { value: "some", label: "Invited friends" },
  { value: "goal", label: "Reached the referral goal" },
];

const MOCK_FILTERS = [
  { value: "", label: "Any mocks" },
  { value: "unlimited", label: "Unlimited unlocked" },
  { value: "used", label: "Has sat one" },
  { value: "none", label: "Never sat one" },
];

const PAGE_SIZE = 100;

export default async function StudentsPage({
  searchParams,
}: {
  searchParams: Promise<Filters & { page?: string }>;
}) {
  // The page number stays out of `filters`, so changing a filter or searching
  // starts again from page 1.
  const { page: pageParam, ...filters } = await searchParams;
  const { q, plan, student, source, mocks, invited } = filters;

  const where: Prisma.UserWhereInput = { role: "STUDENT" };

  if (q?.trim()) {
    const term = q.trim();
    where.OR = [
      { fullName: { contains: term, mode: "insensitive" } },
      { email: { contains: term, mode: "insensitive" } },
      { phone: { contains: term, mode: "insensitive" } },
      { telegramUsername: { contains: term, mode: "insensitive" } },
      // The code at the bottom of the bot's congratulation screenshot.
      { referralCode: term },
    ];
  }

  // "Lapsed" is not a plan but a state: a paid plan whose end date has passed.
  if (plan === "LAPSED") {
    where.plan = { not: "FREE" };
    where.planExpiresAt = { lt: new Date() };
  } else if (plan === "FREE" || plan === "STUDENT" || plan === "PREMIUM") {
    where.plan = plan;
  }

  if (student === "yes") where.isStudent = true;
  if (student === "no") where.isStudent = false;

  if (source === "telegram") where.telegramId = { not: null };
  if (source === "email") where.telegramId = null;

  if (mocks === "unlimited") where.unlimitedMocks = true;
  if (mocks === "used") where.fullMocks = { some: {} };
  if (mocks === "none") where.fullMocks = { none: {} };

  if (invited === "some") where.referrals = { some: { status: "JOINED" } };
  if (invited === "goal") where.referralGoalAt = { not: null };

  const [referral, total] = await Promise.all([loadReferralSettings(), prisma.user.count({ where })]);

  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(pages, Math.max(1, Number.parseInt(pageParam ?? "", 10) || 1));

  const students = await prisma.user.findMany({
    where,
    // The id breaks ties, so a student never shows on two pages or on none.
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip: (page - 1) * PAGE_SIZE,
    take: PAGE_SIZE,
    select: {
      id: true,
      fullName: true,
      email: true,
      phone: true,
      telegramUsername: true,
      isStudent: true,
      plan: true,
      planExpiresAt: true,
      unlimitedMocks: true,
      createdAt: true,
      lastLoginAt: true,
      referralCode: true,
      referrals: {
        where: { status: { in: ["JOINED", "LEFT"] } },
        orderBy: { joinedAt: "asc" },
        take: 60,
        select: { name: true, username: true, joinedAt: true, status: true, countedAt: true },
      },
      _count: {
        select: {
          attempts: true,
          fullMocks: true,
          referrals: { where: { status: "JOINED", countedAt: { not: null } } },
        },
      },
    },
  });

  const rows: StudentRowData[] = students.map((entry) => ({
    id: entry.id,
    fullName: entry.fullName,
    email: entry.email,
    phone: entry.phone,
    telegramUsername: entry.telegramUsername,
    isStudent: entry.isStudent,
    plan: entry.plan,
    planExpiresAt: entry.planExpiresAt ? entry.planExpiresAt.toISOString() : null,
    unlimitedMocks: entry.unlimitedMocks,
    attempts: entry._count.attempts,
    mocks: entry._count.fullMocks,
    joined: entry.createdAt.toLocaleDateString(),
    lastSeen: entry.lastLoginAt ? entry.lastLoginAt.toLocaleDateString() : null,
    referralCode: entry.referralCode,
    invited: entry._count.referrals,
    checking: entry.referrals.filter((friend) => friend.status === "JOINED" && !friend.countedAt).length,
    invitedFriends: entry.referrals.map((friend) => ({
      name: friend.name,
      username: friend.username,
      joined: friend.joinedAt ? friend.joinedAt.toLocaleDateString() : null,
      state: friend.status === "LEFT" ? "left" : friend.countedAt ? "counted" : "checking",
    })),
  }));

  return (
    <AdminPage
      eyebrow="STUDENTS"
      title={`${total} student${total === 1 ? "" : "s"}.`}
      subtitle="Edit a student to change their name, phone, plan and mock allowance. Changes take effect on their next request."
    >
      <form method="get" className="mb-4 flex flex-wrap items-center gap-2">
        <input
          name="q"
          defaultValue={q ?? ""}
          placeholder="Search name, email, phone, @username or referral code"
          className="min-w-[240px] flex-1 rounded-[9px] bg-white px-3.5 py-2.5 text-[13px] text-ink shadow-[0_1px_2px_rgba(11,17,32,.08)] outline-none focus:shadow-[inset_0_0_0_2px_#0154f8]"
        />
        {/* Searching keeps whatever chips are already on. */}
        {plan && <input type="hidden" name="plan" value={plan} />}
        {student && <input type="hidden" name="student" value={student} />}
        {source && <input type="hidden" name="source" value={source} />}
        {mocks && <input type="hidden" name="mocks" value={mocks} />}
        {invited && <input type="hidden" name="invited" value={invited} />}
        <button
          type="submit"
          className="rounded-[9px] bg-ink px-4 py-2.5 text-[12px] font-bold text-white transition hover:bg-ink/90"
        >
          Search
        </button>
      </form>

      <div className="mb-5 space-y-2">
        <FilterRow name="plan" options={PLAN_FILTERS} filters={filters} />
        <FilterRow name="student" options={STUDENT_FILTERS} filters={filters} />
        <FilterRow name="source" options={SOURCE_FILTERS} filters={filters} />
        <FilterRow name="mocks" options={MOCK_FILTERS} filters={filters} />
        <FilterRow name="invited" options={INVITE_FILTERS} filters={filters} />
      </div>

      {rows.length === 0 ? (
        <EmptyState>No student matches these filters.</EmptyState>
      ) : (
        <>
          <Pager page={page} pages={pages} total={total} shown={rows.length} filters={filters} />
          <ul className="space-y-px bg-rule">
            {rows.map((row) => (
              <StudentRow
                key={row.id}
                student={row}
                referralGoal={referral.goal}
                referralHoldDays={referral.holdDays}
              />
            ))}
          </ul>
          {pages > 1 && (
            <Pager page={page} pages={pages} total={total} shown={rows.length} filters={filters} />
          )}
        </>
      )}
    </AdminPage>
  );
}

function studentsHref(filters: Filters, page: number): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value) params.set(key, value);
  }
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return query ? `/admin/students?${query}` : "/admin/students";
}

/** The pages to offer: the first, the last, and two either side of this one. */
function pageNumbers(page: number, pages: number): Array<number | "gap"> {
  const wanted = new Set([1, pages, page - 2, page - 1, page, page + 1, page + 2]);
  const sorted = [...wanted].filter((n) => n >= 1 && n <= pages).sort((a, b) => a - b);
  const out: Array<number | "gap"> = [];
  for (const [index, n] of sorted.entries()) {
    if (index > 0 && n - sorted[index - 1] > 1) out.push("gap");
    out.push(n);
  }
  return out;
}

function Pager({
  page,
  pages,
  total,
  shown,
  filters,
}: {
  page: number;
  pages: number;
  total: number;
  shown: number;
  filters: Filters;
}) {
  const first = (page - 1) * PAGE_SIZE + 1;
  const link = "rounded-[7px] px-2.5 py-1.5 text-[11.5px] font-bold tabular-nums transition";

  return (
    <nav aria-label="Pages" className="my-3 flex flex-wrap items-center justify-between gap-3">
      <p className="text-xs tabular-nums text-ink-subtle">
        {first}–{first + shown - 1} of {total}
        {pages > 1 && ` · page ${page} of ${pages}`}
      </p>

      {pages > 1 && (
        <div className="flex flex-wrap items-center gap-1">
          {page > 1 ? (
            <Link href={studentsHref(filters, page - 1)} className={cn(link, "bg-white text-ink-muted hover:bg-ink/10")}>
              ← Newer
            </Link>
          ) : null}
          {pageNumbers(page, pages).map((entry, index) =>
            entry === "gap" ? (
              <span key={`gap-${index}`} className="px-1 text-xs text-ink-subtle">
                …
              </span>
            ) : (
              <Link
                key={entry}
                href={studentsHref(filters, entry)}
                aria-current={entry === page ? "page" : undefined}
                className={cn(link, entry === page ? "bg-ink text-white" : "bg-white text-ink-muted hover:bg-ink/10")}
              >
                {entry}
              </Link>
            ),
          )}
          {page < pages ? (
            <Link href={studentsHref(filters, page + 1)} className={cn(link, "bg-white text-ink-muted hover:bg-ink/10")}>
              Older →
            </Link>
          ) : null}
        </div>
      )}
    </nav>
  );
}

/** One row of mutually exclusive filter chips, as links that keep the others. */
function FilterRow({
  name,
  options,
  filters,
}: {
  name: keyof Filters;
  options: Array<{ value: string; label: string }>;
  filters: Filters;
}) {
  const active = filters[name] ?? "";

  const hrefFor = (value: string) => {
    const params = new URLSearchParams();
    for (const [key, entry] of Object.entries(filters)) {
      if (entry && key !== name) params.set(key, entry);
    }
    if (value) params.set(name, value);
    const query = params.toString();
    return query ? `/admin/students?${query}` : "/admin/students";
  };

  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((option) => (
        <Link
          key={option.value || "all"}
          href={hrefFor(option.value)}
          className={cn(
            "rounded-[7px] px-3 py-1.5 text-[11.5px] font-bold transition",
            active === option.value ? "bg-ink text-white" : "bg-white text-ink-muted hover:bg-ink/10",
          )}
        >
          {option.label}
        </Link>
      ))}
    </div>
  );
}
