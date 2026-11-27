/**
 * Re-marks finished attempts of the named tests against their current answer
 * keys — for after a key is corrected in content/tests and re-seeded.
 *
 *   npm run regrade -- reading-volume-9-test-9 reading-volume-6-test-4
 *
 * Uses the same rule as an accepted answer review: a verdict can only move
 * from wrong to right, so no student loses a mark they have already seen.
 */
import "dotenv/config";

import { regradeSubmittedAttempts } from "../src/lib/attempts/service";
import { prisma } from "../src/lib/db";

async function main() {
  const slugs = process.argv.slice(2).filter((a) => !a.startsWith("-"));
  if (!slugs.length) {
    console.error("usage: npm run regrade -- <test-slug> [<test-slug> ...]");
    process.exit(1);
  }
  for (const slug of slugs) {
    const test = await prisma.test.findUnique({ where: { slug }, select: { id: true, title: true } });
    if (!test) {
      console.log(`skip  ${slug}: no such test`);
      continue;
    }
    const corrected = await regradeSubmittedAttempts(test.id);
    console.log(`ok    ${test.title}: ${corrected} attempt(s) re-marked`);
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
