import Link from "next/link";

import { AdminPage, EmptyState } from "@/components/admin/AdminPage";
import { ImportTest } from "@/components/admin/ImportTest";
import { TestDetails } from "@/components/admin/TestDetails";
import { TestImageUpload } from "@/components/admin/TestImageUpload";
import { TestStatusControl } from "@/components/admin/TestStatusControl";
import { SkillIcon } from "@/components/SkillIcon";
import { type ArtworkSlot, blockers, loadTestArtwork, type TestArtwork } from "@/lib/admin/test-artwork";
import { prisma } from "@/lib/db";
import { describeTest, SKILLS } from "@/lib/skills";
import { cn } from "@/lib/utils";

export const metadata = { title: "Tests" };

type Filter = "all" | "draft" | "published" | "archived" | "needs-work";

const FILTERS: Array<{ key: Filter; label: string }> = [
  { key: "needs-work", label: "Needs work" },
  { key: "draft", label: "Drafts" },
  { key: "published", label: "Published" },
  { key: "archived", label: "Archived" },
  { key: "all", label: "All" },
];

type Skill = (typeof SKILLS)[number];

/** How many tests of a skill each filter would show. */
function tally(tests: TestArtwork[]): Record<Filter, number> {
  return {
    all: tests.length,
    draft: tests.filter((test) => test.status === "DRAFT").length,
    published: tests.filter((test) => test.status === "PUBLISHED").length,
    archived: tests.filter((test) => test.status === "ARCHIVED").length,
    "needs-work": tests.filter((test) => test.status === "DRAFT" || blockers(test).length > 0).length,
  };
}

/**
 * The library opens on its four skills, with counts; a skill's tests load only
 * once it is picked. Listing all of them at once meant hundreds of rows and,
 * before the artwork moved into SQL, every passage in the library.
 */
export default async function AdminTestsPage({
  searchParams,
}: {
  searchParams: Promise<{ skill?: string; show?: string }>;
}) {
  const { skill, show } = await searchParams;
  const activeSkill = SKILLS.find((entry) => entry.slug === skill);
  const filter = (FILTERS.find((entry) => entry.key === show)?.key ?? "all") as Filter;

  if (!activeSkill) return <Overview />;
  return <SkillTests skill={activeSkill} filter={filter} />;
}

async function Overview() {
  const artwork = await loadTestArtwork();
  const blocked = artwork.filter((test) => blockers(test).length > 0).length;

  return (
    <AdminPage
      eyebrow="TESTS"
      title={`${artwork.length} test${artwork.length === 1 ? "" : "s"}.`}
      subtitle={
        blocked > 0
          ? `${blocked} cannot be sat yet — they are missing audio or artwork. Pick a skill to see its tests.`
          : "Import as many as you like; everything arrives as a draft, and nothing reaches students until you publish it. Pick a skill to see its tests."
      }
    >
      <ImportTest />

      <ul className="mt-6 grid gap-px bg-rule sm:grid-cols-2">
        {SKILLS.map((entry) => {
          const counts = tally(artwork.filter((test) => test.skill === entry.db));
          const stuck = artwork.filter((test) => test.skill === entry.db && blockers(test).length > 0).length;

          return (
            <li key={entry.slug} className="relative bg-white">
              <Link
                href={linkTo(entry.slug, "all")}
                className="group block px-6 py-5 transition hover:bg-surface-muted"
              >
                <span className="flex items-center gap-2 text-[10px] font-bold tracking-[0.2em] text-ink-subtle">
                  <SkillIcon skill={entry.slug} size={14} className="text-brand-blue" />
                  {entry.name.toUpperCase()}
                </span>
                <span className="mt-3 flex items-baseline gap-2">
                  <span className="font-display text-[2.5rem] leading-none tracking-[-0.03em] text-ink">
                    {counts.all}
                  </span>
                  <span className="text-xs font-bold text-ink-subtle">
                    test{counts.all === 1 ? "" : "s"}
                  </span>
                  <span className="ml-auto text-[12px] font-bold text-brand-blue opacity-0 transition group-hover:opacity-100">
                    Open →
                  </span>
                </span>
                <span className="mt-2 block text-xs tabular-nums text-ink-subtle">
                  {counts.published} published · {counts.draft} draft{counts.draft === 1 ? "" : "s"}
                  {counts.archived > 0 && ` · ${counts.archived} archived`}
                </span>
              </Link>
              {stuck > 0 && (
                <Link
                  href={linkTo(entry.slug, "needs-work")}
                  className="absolute right-5 top-5 rounded-full bg-brand-red-cta px-2.5 py-1 text-[10.5px] font-bold text-white"
                >
                  {stuck} cannot be sat
                </Link>
              )}
            </li>
          );
        })}
      </ul>
    </AdminPage>
  );
}

async function SkillTests({ skill, filter }: { skill: Skill; filter: Filter }) {
  const [artwork, tests] = await Promise.all([
    loadTestArtwork(skill.db),
    prisma.test.findMany({
      where: {
        skill: skill.db,
        ...(filter === "draft" ? { status: "DRAFT" as const } : {}),
        ...(filter === "published" ? { status: "PUBLISHED" as const } : {}),
        ...(filter === "archived" ? { status: "ARCHIVED" as const } : {}),
      },
      orderBy: [{ status: "asc" }, { title: "asc" }],
      // No `content`: the slots come from loadTestArtwork, which reads it in SQL.
      select: {
        id: true,
        slug: true,
        title: true,
        skill: true,
        status: true,
        isPremium: true,
        eventOnly: true,
        totalQuestions: true,
        durationSeconds: true,
        audioAssetId: true,
        audioAsset: { select: { filename: true } },
        _count: { select: { attempts: true } },
      },
    }),
  ]);

  const slotsById = new Map(artwork.map((test) => [test.id, test]));
  const withBlockers = tests.map((test) => {
    const art = slotsById.get(test.id);
    const slots = art?.slots ?? [];
    return {
      ...test,
      slots,
      blockers: blockers({ skill: test.skill, hasAudio: test.audioAssetId !== null, slots }),
    };
  });
  const visible =
    filter === "needs-work"
      ? withBlockers.filter((test) => test.blockers.length > 0 || test.status === "DRAFT")
      : withBlockers;

  const counts = tally(artwork);
  const stuck = artwork.filter((test) => blockers(test).length > 0).length;

  return (
    <AdminPage
      eyebrow={`TESTS · ${skill.name.toUpperCase()}`}
      title={`${counts.all} ${skill.name.toLowerCase()} test${counts.all === 1 ? "" : "s"}.`}
      subtitle={
        stuck > 0
          ? `${stuck} cannot be sat yet — they are missing audio or artwork.`
          : "Everything arrives as a draft, and nothing reaches students until you publish it."
      }
    >
      <Link href="/admin/tests" className="text-[12px] font-bold text-brand-blue hover:underline">
        ← All skills
      </Link>

      <div className="mt-4 flex flex-wrap gap-4">
        <Chips
          label="Skill"
          items={SKILLS.map((entry) => ({
            key: entry.slug,
            label: entry.name,
            href: linkTo(entry.slug, filter),
          }))}
          activeKey={skill.slug}
        />

        <Chips
          label="Show"
          items={FILTERS.map((entry) => ({
            key: entry.key,
            label: `${entry.label} · ${counts[entry.key]}`,
            href: linkTo(skill.slug, entry.key),
          }))}
          activeKey={filter}
        />
      </div>

      {visible.length === 0 ? (
        <EmptyState>Nothing here. Try a different filter, or import a test.</EmptyState>
      ) : (
        <ul className="mt-4 space-y-px bg-rule">
          {visible.map((test) => (
            <li key={test.id} className="bg-white px-5 py-4">
              <div className="flex flex-wrap items-center gap-4">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold text-ink">{test.title}</p>
                  <p className="mt-0.5 truncate text-xs text-ink-subtle">
                    {describeTest(test.totalQuestions, test.durationSeconds)}
                    {test.isPremium ? " · Premium" : " · Free"}
                    {test.eventOnly && <span className="font-bold text-brand-red-cta"> · Event only</span>}
                    {test._count.attempts > 0 && ` · ${test._count.attempts} sat`}
                    {test.audioAsset && ` · ${test.audioAsset.filename}`}
                  </p>
                </div>

                <Link
                  href={`/tests/${test.slug}`}
                  className="rounded-[9px] bg-surface-alt px-3 py-2 text-[12px] font-bold text-ink-muted transition hover:bg-ink hover:text-white"
                >
                  Preview →
                </Link>

                <TestDetails
                  testId={test.id}
                  title={test.title}
                  isPremium={test.isPremium}
                  durationSeconds={test.durationSeconds}
                />

                <TestStatusControl testId={test.id} status={test.status} blocked={test.blockers.length > 0} />
              </div>

              {test.blockers.length > 0 && (
                <p className="mt-2 text-xs font-semibold text-brand-red-cta">
                  Cannot be published — missing {test.blockers.join(", ")}.
                </p>
              )}

              {test.skill === "LISTENING" && !test.audioAssetId && (
                <p className="mt-1.5 text-xs text-ink-subtle">
                  Upload it with{" "}
                  <code className="rounded bg-surface-alt px-1">
                    npm run audio:upload -- --test {test.slug} --from-source
                  </code>
                </p>
              )}

              <ImageSlots testId={test.id} slug={test.slug} slots={test.slots} />
            </li>
          ))}
        </ul>
      )}
    </AdminPage>
  );
}

function linkTo(skill: string | undefined, show: Filter): string {
  const params = new URLSearchParams();
  if (skill) params.set("skill", skill);
  if (show !== "all") params.set("show", show);
  const query = params.toString();
  return query ? `/admin/tests?${query}` : "/admin/tests";
}

function Chips({
  label,
  items,
  activeKey,
}: {
  label: string;
  items: Array<{ key: string; label: string; href: string }>;
  activeKey: string;
}) {
  return (
    <div>
      <p className="text-[9.5px] font-bold tracking-[0.18em] text-ink-subtle">{label.toUpperCase()}</p>
      <div className="mt-1.5 flex flex-wrap gap-1.5">
        {items.map((item) => (
          <Link
            key={item.key}
            href={item.href}
            aria-current={item.key === activeKey ? "page" : undefined}
            className={cn(
              "rounded-[9px] px-3 py-1.5 text-[12px] font-bold tabular-nums transition",
              item.key === activeKey ? "bg-ink text-white" : "bg-white text-ink-muted hover:bg-ink/10",
            )}
          >
            {item.label}
          </Link>
        ))}
      </div>
    </div>
  );
}

/** Every place this test wants a picture, with an upload for each. */
function ImageSlots({ testId, slug, slots }: { testId: string; slug: string; slots: ArtworkSlot[] }) {
  if (slots.length === 0) return null;

  return (
    <div className="mt-2.5 flex flex-wrap gap-x-6 gap-y-2">
      {slots.map((slot) => (
        <TestImageUpload
          key={String(slot.target)}
          testId={testId}
          target={slot.target}
          label={slot.label}
          currentUrl={slot.url ?? undefined}
          slug={slug}
        />
      ))}
    </div>
  );
}
