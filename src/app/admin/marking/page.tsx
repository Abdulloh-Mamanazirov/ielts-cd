import Link from "next/link";
import { AdminPage, EmptyState } from "@/components/admin/AdminPage";
import { prisma } from "@/lib/db";
import { cn } from "@/lib/utils";

const SHOWN = 60;

export default async function MarkingQueuePage() {
  const queue = {
    status: "SUBMITTED" as const,
    // Only work the student asked to have marked. Practice they finished on
    // their own is theirs, not a job for the queue.
    reviewRequested: true,
    test: { skill: { in: ["WRITING" as const, "SPEAKING" as const] } },
  };

  // The list stops at SHOWN, so the counts come from the database, not from it.
  const [waiting, total] = await Promise.all([
    prisma.attempt.count({ where: { ...queue, band: null } }),
    prisma.attempt.count({ where: queue }),
  ]);

  const attempts = await prisma.attempt.findMany({
    where: queue,
    // Unmarked first, then oldest first — a queue, not a feed.
    orderBy: [{ band: { sort: "asc", nulls: "first" } }, { submittedAt: "asc" }],
    take: SHOWN,
    select: {
      id: true,
      band: true,
      submittedAt: true,
      fullMockId: true,
      user: { select: { fullName: true, email: true } },
      test: { select: { title: true, skill: true } },
      writingSubmission: { select: { task1WordCount: true, task2WordCount: true } },
      _count: { select: { speakingRecordings: true } },
    },
  });

  return (
    <AdminPage
      eyebrow="MARKING"
      title={waiting === 0 ? "Nothing waiting." : `${waiting} to mark.`}
      subtitle="Writing and speaking are marked by you. A band here is what puts the result on the student's dashboard and into any full mock it belongs to."
    >
      {attempts.length > 0 && (
        <p className="mb-3 text-xs tabular-nums text-ink-subtle">
          {total > attempts.length
            ? `Showing ${attempts.length} of ${total} · unmarked first, then oldest first.`
            : `${total} in the queue · unmarked first, then oldest first.`}
        </p>
      )}
      {attempts.length === 0 ? (
        <EmptyState>No writing or speaking has been submitted yet.</EmptyState>
      ) : (
        <ul className="space-y-px bg-rule">
          {attempts.map((attempt) => (
            <li key={attempt.id}>
              <Link
                href={`/admin/marking/${attempt.id}`}
                className="flex flex-wrap items-center gap-4 bg-white px-5 py-4 transition hover:bg-surface-muted"
              >
                <span
                  className={cn(
                    "w-20 shrink-0 text-[10px] font-bold tracking-[0.18em]",
                    attempt.band === null ? "text-brand-red-cta" : "text-ink-subtle",
                  )}
                >
                  {attempt.test.skill}
                </span>

                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold text-ink">{attempt.user.fullName}</p>
                  <p className="mt-0.5 truncate text-xs text-ink-subtle">
                    {attempt.test.title} · {attempt.submittedAt?.toLocaleDateString()}
                    {attempt.fullMockId && " · full mock"}
                  </p>
                </div>

                <span className="text-xs tabular-nums text-ink-subtle">
                  {attempt.test.skill === "WRITING"
                    ? `${(attempt.writingSubmission?.task1WordCount ?? 0) + (attempt.writingSubmission?.task2WordCount ?? 0)} words`
                    : `${attempt._count.speakingRecordings} recordings`}
                </span>

                {attempt.band === null ? (
                  <span className="rounded-full bg-brand-red-cta px-3 py-1 text-[10.5px] font-bold text-white">
                    TO MARK
                  </span>
                ) : (
                  <span className="font-display text-lg tabular-nums text-ok">
                    {attempt.band.toFixed(1)}
                  </span>
                )}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </AdminPage>
  );
}
