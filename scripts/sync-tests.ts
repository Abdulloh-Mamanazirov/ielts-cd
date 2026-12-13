/**
 * Puts corrected tests from content/tests into the database — only the ones
 * named — and re-marks their finished attempts.
 *
 *   npm run tests:sync -- reading-volume-6-test-3 reading-volume-10-test-7
 *   npm run tests:sync -- reading-volume-6-test-3 --apply
 *
 * Without --apply it only lists what would change, so the differences between
 * the file and the live row can be read first: anything changed in the admin
 * panel since the file was last seeded (an uploaded picture, say) shows up
 * there and would be overwritten. `db:seed` rewrites every test at once; this
 * touches one at a time.
 *
 * With --apply, for each test:
 *  1. content and answer key are replaced from the file;
 *  2. answers the instructor accepted in /admin/reviews go back into the key
 *     (they live in the database, not the file);
 *  3. answers still waiting in /admin/reviews that the new key now accepts are
 *     closed as accepted, so they leave the queue;
 *  4. finished attempts are re-marked. As everywhere, a mark can only move
 *     from wrong to right: nobody loses a mark they have already seen.
 */
import "dotenv/config";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { regradeSubmittedAttempts } from "../src/lib/attempts/service";
import { prisma } from "../src/lib/db";
import { matchesAnyAccepted } from "../src/lib/tests/normalize";
import { validateTestImport } from "../src/lib/tests/validate";

type Json = unknown;

function differences(live: Json, file: Json, path = ""): string[] {
  if (Array.isArray(live) && Array.isArray(file)) {
    const out = live.length === file.length ? [] : [`${path}: ${live.length} items → ${file.length}`];
    for (let i = 0; i < Math.min(live.length, file.length); i++) {
      out.push(...differences(live[i], file[i], `${path}[${i}]`));
    }
    return out;
  }
  if (live && file && typeof live === "object" && typeof file === "object" && !Array.isArray(live) && !Array.isArray(file)) {
    const a = live as Record<string, Json>;
    const b = file as Record<string, Json>;
    const out: string[] = [];
    for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
      if (!(key in b)) out.push(`${path}.${key}: only live — would be removed`);
      else if (!(key in a)) out.push(`${path}.${key}: new`);
      else out.push(...differences(a[key], b[key], `${path}.${key}`));
    }
    return out;
  }
  if (JSON.stringify(live) === JSON.stringify(file)) return [];
  if (typeof live === "string" && typeof file === "string") {
    // Long HTML: show the stretch around the first difference, not its start.
    let at = 0;
    while (at < live.length && live[at] === file[at]) at++;
    const from = Math.max(0, at - 40);
    const cut = (text: string) => `${from > 0 ? "…" : ""}${text.slice(from, at + 60)}…`;
    return [`${path}: ${JSON.stringify(cut(live))} → ${JSON.stringify(cut(file))}`];
  }
  const show = (value: Json) => JSON.stringify(value)?.slice(0, 90);
  return [`${path}: ${show(live)} → ${show(file)}`];
}

async function main() {
  const apply = process.argv.includes("--apply");
  const slugs = process.argv.slice(2).filter((arg) => !arg.startsWith("-"));
  if (!slugs.length) {
    console.error("usage: npm run tests:sync -- <test-slug> [<test-slug> ...] [--apply]");
    process.exit(1);
  }

  for (const slug of slugs) {
    let raw: unknown;
    try {
      raw = JSON.parse(readFileSync(resolve("content/tests", `${slug}.json`), "utf8"));
    } catch {
      console.log(`skip  ${slug}: no content/tests/${slug}.json`);
      continue;
    }
    const report = validateTestImport(raw);
    if (!report.ok || !report.parsed) {
      const first = report.issues.find((issue) => issue.level === "error");
      console.log(`FAIL  ${slug}: ${first?.message ?? "failed validation"}`);
      continue;
    }
    const { content, answerKey } = report.parsed;

    const test = await prisma.test.findUnique({
      where: { slug },
      select: { id: true, title: true, content: true, answerKey: true },
    });
    if (!test) {
      console.log(`skip  ${slug}: not in the database (use db:seed to create it)`);
      continue;
    }

    const changes = [
      ...differences(test.content, content, "content"),
      ...differences(test.answerKey, answerKey, "answerKey"),
    ];
    console.log(`\n${test.title} — ${changes.length} change(s)`);
    for (const line of changes.slice(0, 25)) console.log(`   ${line}`);
    if (changes.length > 25) console.log(`   … and ${changes.length - 25} more`);
    if (!apply || changes.length === 0) continue;

    // 2. Answers accepted in the admin panel go back into the file's key.
    const accepted = await prisma.answerReview.findMany({
      where: { testId: test.id, status: "ACCEPTED" },
      select: { questionNumber: true, rawExample: true },
    });
    let restored = 0;
    for (const review of accepted) {
      const entry = answerKey.answers[String(review.questionNumber)];
      if (!entry || matchesAnyAccepted(review.rawExample, entry.accepted)) continue;
      entry.accepted.push(review.rawExample);
      restored += 1;
    }

    // 1. The corrected test.
    await prisma.test.update({
      where: { id: test.id },
      data: {
        content,
        answerKey,
        totalQuestions: content.totalQuestions,
        durationSeconds: content.durationSeconds,
      },
    });

    // 3. Waiting answers the new key accepts leave the review queue.
    const pending = await prisma.answerReview.findMany({
      where: { testId: test.id, status: "PENDING" },
      select: { id: true, questionNumber: true, rawExample: true, occurrences: true },
    });
    const covered = pending.filter((review) => {
      const entry = answerKey.answers[String(review.questionNumber)];
      return entry ? matchesAnyAccepted(review.rawExample, entry.accepted) : false;
    });
    if (covered.length) {
      await prisma.answerReview.updateMany({
        where: { id: { in: covered.map((review) => review.id) } },
        data: { status: "ACCEPTED", decidedAt: new Date() },
      });
    }

    // 4. Re-mark.
    const remarked = await regradeSubmittedAttempts(test.id);

    console.log(
      `ok    saved; ${restored} accepted answer(s) kept, ` +
        `${covered.length} waiting answer(s) closed` +
        (covered.length
          ? ` (${covered.map((r) => `Q${r.questionNumber} "${r.rawExample}" ×${r.occurrences}`).join(", ")})`
          : "") +
        `, ${remarked} attempt(s) re-marked`,
    );
  }

  if (!apply) console.log("\nNothing written. Add --apply to save these changes.");
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
