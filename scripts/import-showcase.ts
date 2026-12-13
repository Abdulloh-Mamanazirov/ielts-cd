import "dotenv/config";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import { prisma } from "../src/lib/db";

/**
 * Loads the real Test Report Forms in content/showcase-results.json into the
 * results page, in the order the file lists them.
 *
 *   npm run showcase:import           # add and update, leave anything else alone
 *   npm run showcase:import -- --prune   # also delete rows the file does not name
 *
 * A student can have more than one card: a first sitting and a One Skill
 * Retake are two certificates, and both belong on the page. So a row is matched
 * by student name and bands, which tells those apart, and a re-run that only
 * swaps the scan or adds the handwritten note updates the card in place. A
 * student with one entry in the file and one card on the site is matched by
 * name alone, so a re-run corrects a misread band rather than adding a second
 * card. `displayOrder` is rewritten from the file's order every time: the page
 * reads in the file's order, never re-sorted by band.
 *
 * `--prune` is how the four placeholder students the seed writes for local
 * development get cleared off a real site. Without it nothing is deleted.
 *
 * This is a one-off import, not a seed. /admin/showcase is the editor after it
 * runs, and running this again would undo edits made there — so re-run it only
 * to correct the file itself.
 */

const FILE = "content/showcase-results.json";

type Row = {
  studentName: string;
  overallBand: number;
  listening: number | null;
  reading: number | null;
  writing: number | null;
  speaking: number | null;
  quoteEn: string | null;
  certificateUrl: string | null;
  testDate: Date | null;
};

/** Bands are reported in halves; anything else means a misread scan. */
function band(value: unknown, where: string): number {
  if (typeof value !== "number" || value < 0 || value > 9 || (value * 2) % 1 !== 0) {
    throw new Error(`${where}: ${JSON.stringify(value)} is not an IELTS band`);
  }
  return value;
}

function optionalBand(value: unknown, where: string): number | null {
  return value === null || value === undefined ? null : band(value, where);
}

/**
 * The overall band is the mean of the four, to the nearest half, with .25 and
 * .75 rounding up. A form that disagrees with its own skills was misread.
 */
function checkOverall(row: Row, where: string) {
  const skills = [row.listening, row.reading, row.writing, row.speaking];
  if (skills.some((skill) => skill === null)) return;
  const mean = (skills as number[]).reduce((sum, skill) => sum + skill, 0) / 4;
  const expected = Math.round(mean * 2) / 2;
  if (expected !== row.overallBand) {
    throw new Error(`${where}: the skills average to ${expected}, not ${row.overallBand}`);
  }
}

/** Name and bands: what tells two certificates of one student apart. */
function identity(row: Pick<Row, "studentName" | "overallBand" | "listening" | "reading" | "writing" | "speaking">) {
  return [row.studentName, row.overallBand, row.listening, row.reading, row.writing, row.speaking].join("|");
}

function parse(): Row[] {
  const raw = JSON.parse(readFileSync(resolve(FILE), "utf8"));
  const results = raw?.results;
  if (!Array.isArray(results) || results.length === 0) {
    throw new Error(`${FILE} has no results array`);
  }

  return results.map((entry, index) => {
    const where = `${FILE}[${index}]`;
    const studentName = String(entry.studentName ?? "").trim();
    if (!studentName) throw new Error(`${where}: no studentName`);

    const certificateUrl = entry.certificateUrl ?? null;
    if (certificateUrl) {
      // A card whose slip 404s looks worse than a card with no slip at all.
      if (!/^\/[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(certificateUrl) || certificateUrl.includes("..")) {
        throw new Error(`${where}: ${certificateUrl} is not a local image path`);
      }
      const onDisk = resolve("public", certificateUrl.replace(/^\//, ""));
      if (!existsSync(onDisk)) throw new Error(`${where}: ${certificateUrl} is not in public/`);
    }

    const testDate = entry.testDate ? new Date(entry.testDate) : null;
    if (testDate && Number.isNaN(testDate.getTime())) {
      throw new Error(`${where}: ${entry.testDate} is not a date`);
    }

    const row: Row = {
      studentName,
      overallBand: band(entry.overallBand, `${where}.overallBand`),
      listening: optionalBand(entry.listening, `${where}.listening`),
      reading: optionalBand(entry.reading, `${where}.reading`),
      writing: optionalBand(entry.writing, `${where}.writing`),
      speaking: optionalBand(entry.speaking, `${where}.speaking`),
      quoteEn: entry.quoteEn?.trim() || null,
      certificateUrl,
      testDate,
    };
    checkOverall(row, where);
    return row;
  });
}

const BAND_FIELDS = {
  studentName: true,
  overallBand: true,
  listening: true,
  reading: true,
  writing: true,
  speaking: true,
} as const;

async function main() {
  const prune = process.argv.includes("--prune");
  const rows = parse();

  // The same certificate twice would make the matching below ambiguous.
  const seen = new Set<string>();
  const scans = new Set<string>();
  for (const row of rows) {
    if (seen.has(identity(row))) throw new Error(`${row.studentName} is listed twice with the same bands`);
    seen.add(identity(row));
    if (row.certificateUrl && scans.has(row.certificateUrl)) {
      throw new Error(`${row.certificateUrl} is used by two results`);
    }
    if (row.certificateUrl) scans.add(row.certificateUrl);
  }

  const existing = await prisma.showcaseResult.findMany({
    select: { id: true, ...BAND_FIELDS },
    orderBy: { displayOrder: "asc" },
  });
  const claimed = new Set<string>();
  const matches = new Map<number, string>();

  // First the exact certificate: same student, same bands.
  for (const [index, row] of rows.entries()) {
    const match = existing.find((card) => !claimed.has(card.id) && identity(card) === identity(row));
    if (match) {
      claimed.add(match.id);
      matches.set(index, match.id);
    }
  }

  // Then a student with one card on either side, whose bands were corrected.
  for (const [index, row] of rows.entries()) {
    if (matches.has(index)) continue;
    const inFile = rows.filter((other) => other.studentName === row.studentName);
    const onSite = existing.filter((card) => card.studentName === row.studentName);
    if (inFile.length === 1 && onSite.length === 1 && !claimed.has(onSite[0].id)) {
      claimed.add(onSite[0].id);
      matches.set(index, onSite[0].id);
    }
  }

  let created = 0;
  let updated = 0;

  for (const [index, row] of rows.entries()) {
    const data = { ...row, displayOrder: index, isVisible: true };
    const id = matches.get(index);
    if (id) {
      await prisma.showcaseResult.update({ where: { id }, data });
      updated += 1;
    } else {
      await prisma.showcaseResult.create({ data });
      created += 1;
    }
  }

  console.log(`ok    ${created} added, ${updated} updated, in file order`);

  const others = existing.filter((card) => !claimed.has(card.id));

  if (others.length === 0) {
    // Nothing else in the table, so the page reads exactly like the file.
  } else if (prune) {
    await prisma.showcaseResult.deleteMany({ where: { id: { in: others.map((o) => o.id) } } });
    console.log(`ok    removed ${others.length}: ${others.map((o) => o.studentName).join(", ")}`);
  } else {
    // Pushed past the imported rows so they cannot break the file's order.
    for (const [offset, other] of others.entries()) {
      await prisma.showcaseResult.update({
        where: { id: other.id },
        data: { displayOrder: rows.length + offset },
      });
    }
    console.log(
      `note  ${others.length} other result(s) moved to the end: ` +
        `${others.map((o) => o.studentName).join(", ")} — re-run with --prune to delete them`,
    );
  }

  console.log(`ok    ${await prisma.showcaseResult.count()} showcase results total`);
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
