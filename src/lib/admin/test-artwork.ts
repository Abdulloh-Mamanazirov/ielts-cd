import "server-only";

import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";

/** A place in a test that wants a picture: Task 1's visual, or a map to label. */
export type ArtworkSlot = { target: number | string; label: string; url: string | null };

export type TestArtwork = {
  id: string;
  skill: "LISTENING" | "READING" | "WRITING" | "SPEAKING";
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  hasAudio: boolean;
  slots: ArtworkSlot[];
};

/**
 * Every test's picture slots, read inside Postgres. The admin list needs only
 * these few fields of `content`, and the whole of it is megabytes of passages
 * and transcripts, so it never leaves the database.
 *
 * Task 1 of a writing test describes a visual; a map-labelling group needs its
 * map. Nothing else in a test takes an uploaded picture.
 */
export async function loadTestArtwork(skill?: TestArtwork["skill"]): Promise<TestArtwork[]> {
  const rows = await prisma.$queryRaw<Array<Omit<TestArtwork, "slots"> & { slots: ArtworkSlot[] }>>`
    SELECT
      t.id,
      t.skill::text AS skill,
      t.status::text AS status,
      t."audioAssetId" IS NOT NULL AS "hasAudio",
      COALESCE((
        SELECT jsonb_agg(jsonb_build_object('target', 1, 'label', 'Task 1', 'url', task->'imageUrl'))
        FROM jsonb_array_elements(
          CASE WHEN jsonb_typeof(t.content->'tasks') = 'array' THEN t.content->'tasks' ELSE '[]'::jsonb END
        ) AS task
        WHERE task->'number' = '1'::jsonb
      ), '[]'::jsonb)
      ||
      COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object('target', grp->'id', 'label', 'map', 'url', grp->'imageUrl')
          ORDER BY part_no, group_no
        )
        FROM jsonb_array_elements(
          CASE WHEN jsonb_typeof(t.content->'parts') = 'array' THEN t.content->'parts' ELSE '[]'::jsonb END
        ) WITH ORDINALITY AS parts(part, part_no)
        CROSS JOIN LATERAL jsonb_array_elements(
          CASE WHEN jsonb_typeof(part->'groups') = 'array' THEN part->'groups' ELSE '[]'::jsonb END
        ) WITH ORDINALITY AS groups(grp, group_no)
        WHERE grp->>'type' = 'map_labeling'
      ), '[]'::jsonb) AS slots
    FROM "Test" t
    ${skill ? Prisma.sql`WHERE t.skill::text = ${skill}` : Prisma.empty}
  `;

  return rows.map((row) => ({
    ...row,
    // An empty string is as missing as no picture at all.
    slots: row.slots.map((slot) => ({ target: slot.target, label: slot.label, url: slot.url || null })),
  }));
}

/** What is stopping this test being sat, if anything. */
export function blockers(test: Pick<TestArtwork, "skill" | "hasAudio" | "slots">): string[] {
  const found: string[] = [];
  if (test.skill === "LISTENING" && !test.hasAudio) found.push("audio");
  for (const slot of test.slots) {
    if (slot.url) continue;
    found.push(slot.label === "Task 1" ? "Task 1 image" : `map image (${slot.target})`);
  }
  return found;
}
