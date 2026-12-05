"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { reorder } from "@/lib/admin/order";
import { requireAdminApi } from "@/lib/auth/guards";
import { prisma } from "@/lib/db";
import { regradeSubmittedAttempts } from "@/lib/attempts/service";
import { newEventToken } from "@/lib/events/service";
import { refreshFullMock } from "@/lib/full-mock/service";
import { isSiteImageUrl } from "@/lib/media/images";
import { testAnswerKeySchema } from "@/lib/tests/schema";
import { validateTestImport } from "@/lib/tests/validate";
import { savePlans } from "@/lib/plans-store";
import { saveAuthSettings } from "@/lib/auth-settings-store";
import { saveMarkingSettings } from "@/lib/marking-settings-store";
import { saveMockSettings } from "@/lib/mock-settings-store";
import { saveTypingSettings } from "@/lib/typing/store";
import { saveReferralSettings } from "@/lib/telegram/referral";
import {
  CAPTION_LIMIT,
  DEFAULT_POSTER_URL,
  GOAL_RANGE,
  HOLD_RANGE,
  normalizeContact,
  REPEAT_RANGE,
  worstCaptionLength,
} from "@/lib/telegram/referral-settings";

/**
 * Admin mutations.
 *
 * Every action re-checks the caller. A server action is a public endpoint with
 * a generated name — being unreachable from the admin UI is not access control.
 */

export type ActionResult = { ok: true; message: string } | { ok: false; error: string };

/** Import reports more than pass/fail: the instructor needs to see the warnings. */
export type ImportResult =
  | {
      ok: true;
      message: string;
      summary: string;
      warnings: string[];
    }
  | { ok: false; error: string; issues: string[] };

async function assertAdmin(): Promise<{ id: string } | null> {
  const auth = await requireAdminApi();
  return auth.ok ? { id: auth.user.id } : null;
}

const markSchema = z.object({
  attemptId: z.string().min(1),
  // IELTS reports in half bands from 0 to 9.
  band: z.number().min(0).max(9).refine((value) => (value * 2) % 1 === 0, {
    message: "Bands go in halves",
  }),
  feedback: z.string().max(8000).optional(),
});

/**
 * Records a band for a writing or speaking attempt.
 *
 * Writing is written twice on purpose: `WritingSubmission.instructorBand` is the
 * marker's record of what they gave, and `Attempt.band` is what every student
 * screen reads. Keeping the second in step is what makes the work appear on the
 * dashboard, in band history and in a full mock's overall.
 */
export async function markAttempt(input: unknown): Promise<ActionResult> {
  const admin = await assertAdmin();
  if (!admin) return { ok: false, error: "Not allowed" };

  const parsed = markSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid band" };
  }

  const { attemptId, band, feedback } = parsed.data;

  const attempt = await prisma.attempt.findUnique({
    where: { id: attemptId },
    select: {
      id: true,
      status: true,
      fullMockId: true,
      result: true,
      test: { select: { skill: true } },
    },
  });

  if (!attempt) return { ok: false, error: "Attempt not found" };
  if (attempt.status !== "SUBMITTED") return { ok: false, error: "That attempt is not finished" };
  if (attempt.test.skill !== "WRITING" && attempt.test.skill !== "SPEAKING") {
    return { ok: false, error: "That test is marked automatically" };
  }

  if (attempt.test.skill === "WRITING") {
    await prisma.writingSubmission.updateMany({
      where: { attemptId },
      data: {
        instructorBand: band,
        instructorFeedback: feedback?.trim() || null,
        reviewedAt: new Date(),
        reviewedById: admin.id,
      },
    });
  }

  await prisma.attempt.update({
    where: { id: attemptId },
    data: {
      band,
      // Speaking has no submission row of its own, so its feedback rides in the
      // attempt's existing marking slot rather than earning a new column.
      ...(attempt.test.skill === "SPEAKING"
        ? {
            result: {
              ...((attempt.result as Record<string, unknown> | null) ?? {}),
              instructorFeedback: feedback?.trim() || null,
              reviewedAt: new Date().toISOString(),
            },
          }
        : {}),
    },
  });

  // A marked section can complete a mock's overall band.
  if (attempt.fullMockId) await refreshFullMock(attempt.fullMockId);

  revalidatePath("/admin/marking");
  revalidatePath(`/admin/marking/${attemptId}`);
  revalidatePath("/dashboard");

  return { ok: true, message: `Band ${band.toFixed(1)} recorded.` };
}

const premiumSchema = z.object({
  userId: z.string().min(1),
  isPremium: z.boolean(),
  note: z.string().max(500).optional(),
});

export async function setPremium(input: unknown): Promise<ActionResult> {
  const admin = await assertAdmin();
  if (!admin) return { ok: false, error: "Not allowed" };

  const parsed = premiumSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid request" };

  const { userId, isPremium, note } = parsed.data;

  await prisma.user.update({
    where: { id: userId },
    data: {
      isPremium,
      premiumGrantedAt: isPremium ? new Date() : null,
      premiumGrantedById: isPremium ? admin.id : null,
      premiumNote: isPremium ? note?.trim() || null : null,
    },
  });

  revalidatePath("/admin/students");
  return { ok: true, message: isPremium ? "Premium granted." : "Premium removed." };
}

const statusSchema = z.object({
  testId: z.string().min(1),
  status: z.enum(["DRAFT", "PUBLISHED", "ARCHIVED"]),
});

export async function setTestStatus(input: unknown): Promise<ActionResult> {
  const admin = await assertAdmin();
  if (!admin) return { ok: false, error: "Not allowed" };

  const parsed = statusSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid request" };

  const { testId, status } = parsed.data;

  const test = await prisma.test.findUnique({
    where: { id: testId },
    select: { skill: true, audioAssetId: true },
  });
  if (!test) return { ok: false, error: "Test not found" };

  // The same rule the seed script and the player enforce, in the one place an
  // instructor can actually trip over it.
  if (status === "PUBLISHED" && test.skill === "LISTENING" && !test.audioAssetId) {
    return { ok: false, error: "Upload the audio before publishing a listening test." };
  }

  await prisma.test.update({
    where: { id: testId },
    data: {
      status,
      publishedAt: status === "PUBLISHED" ? new Date() : null,
    },
  });

  revalidatePath("/admin/tests");
  revalidatePath("/tests");
  return { ok: true, message: `Test is now ${status.toLowerCase()}.` };
}

const detailsSchema = z.object({
  testId: z.string().min(1),
  title: z.string().trim().min(1, "A title is required").max(200),
  isPremium: z.boolean(),
  durationMinutes: z.number().int().min(1, "Give it at least a minute").max(240),
});

/**
 * Edits the shelf-facing details of a test that is already in the library —
 * its title, whether it is premium, and how long it runs — without a re-import.
 * Content and answers are untouched; those still come from importing new JSON.
 */
export async function updateTestDetails(input: unknown): Promise<ActionResult> {
  const admin = await assertAdmin();
  if (!admin) return { ok: false, error: "Not allowed" };

  const parsed = detailsSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid request" };

  const { testId, title, isPremium, durationMinutes } = parsed.data;
  const durationSeconds = durationMinutes * 60;

  const test = await prisma.test.findUnique({ where: { id: testId }, select: { content: true } });
  if (!test) return { ok: false, error: "Test not found" };

  // Title and duration each live in two places — the row the admin lists by and
  // the paper's own content — so both are kept in step; a re-import would
  // otherwise silently disagree with the edit.
  const content = { ...(test.content as Record<string, unknown>), title, durationSeconds };

  await prisma.test.update({
    where: { id: testId },
    data: { title, isPremium, durationSeconds, content },
  });

  revalidatePath("/admin/tests");
  revalidatePath("/tests");
  revalidatePath("/");
  return { ok: true, message: "Saved." };
}

/** Lowercase words joined by hyphens, matching the schema's slug rule. */
function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

export type ImportOverrides = {
  title?: string;
  slug?: string;
  isPremium?: boolean;
};

/**
 * Pasted JSON, validated by the same checks the conversion scripts run.
 *
 * The overrides exist because a model's guess at a title and slug is rarely
 * what the instructor wants on the shelf, and whether a test is premium is a
 * commercial decision that has no business being inside the paper.
 */
export async function importTest(
  raw: string,
  overrides: ImportOverrides = {},
): Promise<ImportResult> {
  const admin = await assertAdmin();
  if (!admin) return { ok: false, error: "Not allowed", issues: [] };

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(raw);
  } catch (error) {
    return {
      ok: false,
      error: "That is not valid JSON.",
      issues: [(error as Error).message],
    };
  }

  const report = validateTestImport(parsedJson);
  if (!report.ok || !report.parsed) {
    const errors = report.issues.filter((issue) => issue.level === "error");
    return {
      ok: false,
      error: `${errors.length} problem${errors.length === 1 ? "" : "s"} stopped this import.`,
      issues: errors.map((issue) => issue.message),
    };
  }

  const warnings = report.issues
    .filter((issue) => issue.level === "warning")
    .map((issue) => issue.message);

  const { content, answerKey, slug, isPremium, audioSourceUrl } = report.parsed;

  const finalTitle = overrides.title?.trim() || content.title;
  const finalPremium = overrides.isPremium ?? isPremium ?? false;
  const finalSlug = slugify(overrides.slug?.trim() || slug || finalTitle);

  if (!finalSlug) {
    return { ok: false, error: "That title makes an empty web address.", issues: [] };
  }

  const data = {
    skill: content.skill.toUpperCase() as "LISTENING" | "READING" | "WRITING" | "SPEAKING",
    title: finalTitle,
    description: content.description ?? null,
    isPremium: finalPremium,
    schemaVersion: content.schemaVersion,
    // The title lives in two places — the row the admin lists by, and the
    // content the player renders — so an override has to reach both.
    content: { ...content, title: finalTitle },
    answerKey,
    totalQuestions: content.totalQuestions,
    durationSeconds: content.durationSeconds,
    source: content.source ?? null,
    audioSourceUrl: audioSourceUrl ?? null,
  };

  const existing = await prisma.test.findUnique({
    where: { slug: finalSlug },
    select: { id: true },
  });

  const stats = report.stats;
  const summary = [
    content.skill,
    stats?.totalQuestions
      ? `${stats.totalQuestions} question${stats.totalQuestions === 1 ? "" : "s"}`
      : null,
    `${Math.round(content.durationSeconds / 60)} minutes`,
    stats?.selfTestScore ? `answer key self-test ${stats.selfTestScore}` : null,
    finalPremium ? "premium" : "free",
  ]
    .filter(Boolean)
    .join(" · ");

  if (existing) {
    // Never silently republish: an import that changes questions under a
    // published test should be reviewed before students see it.
    await prisma.test.update({ where: { id: existing.id }, data });
    revalidatePath("/admin/tests");
    return {
      ok: true,
      message: `Updated "${finalTitle}". Its published status is unchanged.`,
      summary,
      warnings,
    };
  }

  await prisma.test.create({ data: { ...data, slug: finalSlug, status: "DRAFT" } });
  revalidatePath("/admin/tests");
  return {
    ok: true,
    message: `Imported "${finalTitle}" as a draft.`,
    summary,
    warnings,
  };
}

const imageSchema = z.object({
  testId: z.string().min(1),
  /** Writing task number, or a question group id for a map or diagram. */
  target: z.union([z.number().int().positive(), z.string().min(1)]),
  // Relative path from the upload route, never an arbitrary URL: an offsite
  // image would break the moment that host went down or changed the file.
  url: z.string().refine(isSiteImageUrl, "That is not an uploaded image"),
});

/**
 * Attaches artwork to a task or question group.
 *
 * The picture is deliberately not part of the imported JSON: a model reading a
 * PDF cannot produce one, and asking an instructor to hand-edit a URL into a
 * blob of JSON is how a chart ends up missing from a Task 1 nobody can answer.
 */
export async function setTestImage(input: unknown): Promise<ActionResult> {
  const admin = await assertAdmin();
  if (!admin) return { ok: false, error: "Not allowed" };

  const parsed = imageSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid request" };
  }

  const { testId, target, url } = parsed.data;

  const test = await prisma.test.findUnique({
    where: { id: testId },
    select: { content: true },
  });
  if (!test) return { ok: false, error: "Test not found" };

  const content = test.content as {
    tasks?: Array<{ number: number; imageUrl?: string }>;
    parts?: Array<{ groups: Array<{ id: string; imageUrl?: string }> }>;
  };

  let attached = false;

  if (typeof target === "number") {
    const task = content.tasks?.find((entry) => entry.number === target);
    if (task) {
      task.imageUrl = url;
      attached = true;
    }
  } else {
    for (const part of content.parts ?? []) {
      const group = part.groups.find((entry) => entry.id === target);
      if (group) {
        group.imageUrl = url;
        attached = true;
        break;
      }
    }
  }

  if (!attached) return { ok: false, error: "Nothing in that test matches" };

  await prisma.test.update({ where: { id: testId }, data: { content } });

  revalidatePath("/admin/tests");
  revalidatePath("/tests");
  return { ok: true, message: "Image attached." };
}

const reviewSchema = z.object({
  reviewId: z.string().min(1),
  accept: z.boolean(),
});

/**
 * Accepts or rejects a student answer the grader did not recognise.
 *
 * Accepting writes the variant into the test's answer key, and re-marks the
 * attempts it was collected from: those students typed a right answer and were
 * told it was wrong, and leaving the band standing keeps the injustice the
 * queue exists to catch. A verdict can only move from wrong to right, and the
 * count comes back in the confirmation rather than changing quietly.
 */
export async function decideAnswerReview(input: unknown): Promise<ActionResult> {
  const admin = await assertAdmin();
  if (!admin) return { ok: false, error: "Not allowed" };

  const parsed = reviewSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid request" };

  const review = await prisma.answerReview.findUnique({
    where: { id: parsed.data.reviewId },
    select: {
      id: true,
      testId: true,
      questionNumber: true,
      rawExample: true,
      status: true,
    },
  });
  if (!review) return { ok: false, error: "Review not found" };
  if (review.status !== "PENDING") return { ok: false, error: "Already decided" };

  let corrected = 0;

  if (parsed.data.accept) {
    const test = await prisma.test.findUnique({
      where: { id: review.testId },
      select: { answerKey: true },
    });
    const key = testAnswerKeySchema.safeParse(test?.answerKey);
    if (!key.success) return { ok: false, error: "That test's answer key is unreadable" };

    const entry = key.data.answers[String(review.questionNumber)];
    if (!entry) return { ok: false, error: "That question has no key entry to extend" };

    if (!entry.accepted.includes(review.rawExample)) {
      entry.accepted.push(review.rawExample);
    }

    await prisma.test.update({
      where: { id: review.testId },
      data: { answerKey: key.data },
    });

    corrected = await regradeSubmittedAttempts(review.testId);
  }

  await prisma.answerReview.update({
    where: { id: review.id },
    data: {
      status: parsed.data.accept ? "ACCEPTED" : "REJECTED",
      decidedAt: new Date(),
    },
  });

  revalidatePath("/admin/reviews");
  if (corrected > 0) {
    revalidatePath("/dashboard");
  }
  return {
    ok: true,
    message: parsed.data.accept
      ? `Added to the answer key.` +
        (corrected > 0
          ? ` ${corrected} past attempt${corrected === 1 ? "" : "s"} re-marked.`
          : "")
      : "Rejected.",
  };
}

/* -------------------------------------------------------------------------- */
/*  Home page showcase: student results and reviews                           */
/* -------------------------------------------------------------------------- */

/** IELTS reports in half bands. The same rule the marking form uses. */
const bandField = z
  .number()
  .min(0)
  .max(9)
  .refine((value) => (value * 2) % 1 === 0, { message: "Bands go in halves" });

/**
 * An image this site is hosting, not one borrowed from elsewhere.
 *
 * Uploads land in `/media/images/`, committed artwork sits in `/test-media/`,
 * and seeded rows point at files in the public root, so all three shapes have
 * to pass. What is excluded is an absolute URL — a certificate on someone
 * else's host disappears the day they tidy up — and anything carrying a
 * traversal segment.
 */
const localImage = z
  .string()
  .regex(/^\/[A-Za-z0-9][A-Za-z0-9._/-]*$/, "Upload the image rather than linking to one")
  .refine((value) => !value.includes(".."), { message: "Invalid image path" });

const optionalText = (max: number) =>
  z
    .string()
    .max(max)
    .transform((value) => value.trim())
    .optional();

const showcaseSchema = z.object({
  id: z.string().min(1).optional(),
  studentName: z.string().min(1, "A name is needed").max(120),
  overallBand: bandField,
  listening: bandField.nullable().optional(),
  reading: bandField.nullable().optional(),
  writing: bandField.nullable().optional(),
  speaking: bandField.nullable().optional(),
  quoteEn: optionalText(600),
  quoteUz: optionalText(600),
  quoteRu: optionalText(600),
  certificateUrl: localImage.nullable().optional(),
  /** `<input type="date">` hands back an empty string when it is cleared. */
  testDate: z.string().max(40).optional(),
  isVisible: z.boolean().default(true),
});

function parseTestDate(value: string | undefined): Date | null {
  if (!value?.trim()) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** Every public page this content appears on, refreshed together. */
function revalidateShowcase() {
  revalidatePath("/admin/showcase");
  revalidatePath("/");
  revalidatePath("/results");
}

export async function saveShowcaseResult(input: unknown): Promise<ActionResult> {
  const admin = await assertAdmin();
  if (!admin) return { ok: false, error: "Not allowed" };

  const parsed = showcaseSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid request" };
  }

  const { id, testDate, quoteEn, quoteUz, quoteRu, certificateUrl, ...rest } = parsed.data;

  const data = {
    ...rest,
    quoteEn: quoteEn || null,
    quoteUz: quoteUz || null,
    quoteRu: quoteRu || null,
    certificateUrl: certificateUrl || null,
    testDate: parseTestDate(testDate),
  };

  if (id) {
    await prisma.showcaseResult.update({ where: { id }, data });
    revalidateShowcase();
    return { ok: true, message: `Saved ${data.studentName}.` };
  }

  // New rows go to the bottom, which is where the newest addition belongs
  // until someone decides otherwise.
  const last = await prisma.showcaseResult.findFirst({
    orderBy: { displayOrder: "desc" },
    select: { displayOrder: true },
  });

  await prisma.showcaseResult.create({
    data: { ...data, displayOrder: (last?.displayOrder ?? -1) + 1 },
  });

  revalidateShowcase();
  return { ok: true, message: `Added ${data.studentName}.` };
}

export async function deleteShowcaseResult(id: string): Promise<ActionResult> {
  const admin = await assertAdmin();
  if (!admin) return { ok: false, error: "Not allowed" };

  await prisma.showcaseResult.delete({ where: { id } });
  revalidateShowcase();
  return { ok: true, message: "Result removed." };
}

export async function moveShowcaseResult(id: string, delta: -1 | 1): Promise<ActionResult> {
  const admin = await assertAdmin();
  if (!admin) return { ok: false, error: "Not allowed" };

  const rows = await prisma.showcaseResult.findMany({
    orderBy: [{ displayOrder: "asc" }, { createdAt: "asc" }],
    select: { id: true },
  });

  const next = reorder(
    rows.map((row) => row.id),
    id,
    delta,
  );
  if (!next) return { ok: false, error: "It is already at the end" };

  await prisma.$transaction(
    next.map((rowId, index) =>
      prisma.showcaseResult.update({ where: { id: rowId }, data: { displayOrder: index } }),
    ),
  );

  revalidateShowcase();
  return { ok: true, message: "Order updated." };
}

const testimonialSchema = z
  .object({
    id: z.string().min(1).optional(),
    studentName: z.string().min(1, "A name is needed").max(120),
    rating: z.number().int().min(1).max(5),
    mediaType: z.enum(["TEXT", "YOUTUBE", "INSTAGRAM"]),
    mediaUrl: z.string().max(500).optional(),
    thumbnailUrl: localImage.nullable().optional(),
    caption: optionalText(300),
    quoteEn: optionalText(1000),
    quoteUz: optionalText(1000),
    quoteRu: optionalText(1000),
    isVisible: z.boolean().default(true),
  })
  .superRefine((value, ctx) => {
    if (value.mediaType === "TEXT") {
      if (!value.quoteEn?.trim()) {
        ctx.addIssue({
          code: "custom",
          message: "A written review needs its words",
          path: ["quoteEn"],
        });
      }
      return;
    }

    if (!/^https:\/\//i.test(value.mediaUrl?.trim() ?? "")) {
      ctx.addIssue({
        code: "custom",
        message: "A video review needs an https link to the video",
        path: ["mediaUrl"],
      });
    }
  });

export async function saveTestimonial(input: unknown): Promise<ActionResult> {
  const admin = await assertAdmin();
  if (!admin) return { ok: false, error: "Not allowed" };

  const parsed = testimonialSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid request" };
  }

  const { id, mediaUrl, thumbnailUrl, caption, quoteEn, quoteUz, quoteRu, ...rest } = parsed.data;

  const data = {
    ...rest,
    // A written review has no link to keep, and a stale one left behind means
    // the card renders a play button over nothing.
    mediaUrl: rest.mediaType === "TEXT" ? null : mediaUrl?.trim() || null,
    thumbnailUrl: thumbnailUrl || null,
    caption: caption || null,
    quoteEn: quoteEn || null,
    quoteUz: quoteUz || null,
    quoteRu: quoteRu || null,
  };

  if (id) {
    await prisma.testimonial.update({ where: { id }, data });
    revalidateShowcase();
    return { ok: true, message: `Saved ${data.studentName}.` };
  }

  const last = await prisma.testimonial.findFirst({
    orderBy: { displayOrder: "desc" },
    select: { displayOrder: true },
  });

  await prisma.testimonial.create({
    data: { ...data, displayOrder: (last?.displayOrder ?? -1) + 1 },
  });

  revalidateShowcase();
  return { ok: true, message: `Added ${data.studentName}.` };
}

export async function deleteTestimonial(id: string): Promise<ActionResult> {
  const admin = await assertAdmin();
  if (!admin) return { ok: false, error: "Not allowed" };

  await prisma.testimonial.delete({ where: { id } });
  revalidateShowcase();
  return { ok: true, message: "Review removed." };
}

export async function moveTestimonial(id: string, delta: -1 | 1): Promise<ActionResult> {
  const admin = await assertAdmin();
  if (!admin) return { ok: false, error: "Not allowed" };

  const rows = await prisma.testimonial.findMany({
    orderBy: [{ displayOrder: "asc" }, { createdAt: "asc" }],
    select: { id: true },
  });

  const next = reorder(
    rows.map((row) => row.id),
    id,
    delta,
  );
  if (!next) return { ok: false, error: "It is already at the end" };

  await prisma.$transaction(
    next.map((rowId, index) =>
      prisma.testimonial.update({ where: { id: rowId }, data: { displayOrder: index } }),
    ),
  );

  revalidateShowcase();
  return { ok: true, message: "Order updated." };
}

// ---------------------------------------------------------------------------
// Subscription plans
// ---------------------------------------------------------------------------

const accessSchema = z.union([
  z.object({ kind: z.literal("all") }),
  z.object({ kind: z.literal("none") }),
  z.object({ kind: z.literal("some"), numbers: z.array(z.number().int().positive()) }),
  z.object({ kind: z.literal("tests"), slugs: z.array(z.string().min(1).max(120)) }),
]);

const testAccessSchema = z.union([
  z.object({ kind: z.literal("all") }),
  z.object({ kind: z.literal("none") }),
  z.object({ kind: z.literal("some"), slugs: z.array(z.string().min(1).max(120)) }),
]);

const planSchema = z.object({
  label: z.string().min(1).max(40),
  tagline: z.string().max(200),
  price: z.string().max(60),
  period: z.string().max(60),
  benefits: z.array(z.string().min(1).max(200)).min(1),
  access: z.object({ REAL_EXAM: accessSchema, CAMBRIDGE: accessSchema }),
  skills: z.object({ WRITING: testAccessSchema, SPEAKING: testAccessSchema }),
  // null is unlimited.
  fullMocks: z.number().int().nonnegative().nullable(),
  featured: z.boolean(),
  inviteOnly: z.boolean(),
});

const plansSchema = z.object({
  FREE: planSchema,
  STUDENT: planSchema,
  PREMIUM: planSchema,
});

/** Saves the whole plan configuration: prices, wording, access and allowances. */
export async function updatePlans(input: unknown): Promise<ActionResult> {
  const admin = await assertAdmin();
  if (!admin) return { ok: false, error: "Not allowed" };

  const parsed = plansSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid request" };
  }

  await savePlans(parsed.data);

  // Access rules decide what the shelf shows and what the pricing page says.
  revalidatePath("/pricing");
  revalidatePath("/tests");
  revalidatePath("/admin/plans");
  return { ok: true, message: "Plans saved." };
}

/** Sets a student's subscription, its end date, and their mock allowance. */
export async function updateStudentPlan(input: unknown): Promise<ActionResult> {
  const admin = await assertAdmin();
  if (!admin) return { ok: false, error: "Not allowed" };

  const schema = z.object({
    userId: z.string().min(1),
    plan: z.enum(["FREE", "STUDENT", "PREMIUM"]),
    // Blank means no end date.
    expiresAt: z.string().optional(),
    unlimitedMocks: z.boolean(),
  });

  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid request" };
  }

  const { userId, plan, expiresAt, unlimitedMocks } = parsed.data;
  const ends = expiresAt ? new Date(expiresAt) : null;
  if (ends && Number.isNaN(ends.getTime())) return { ok: false, error: "Invalid end date" };

  await prisma.user.update({
    where: { id: userId },
    data: {
      plan,
      planExpiresAt: ends,
      unlimitedMocks,
      // isPremium is the older flag the rest of the app still reads; keep it in
      // step so a paid plan and a manual grant never disagree.
      isPremium: plan !== "FREE",
      premiumGrantedAt: plan !== "FREE" ? new Date() : null,
      premiumGrantedById: plan !== "FREE" ? admin.id : null,
    },
  });

  revalidatePath("/admin/students");
  return { ok: true, message: "Student updated." };
}

/** Name, phone and "is a current student" — the fields the bot collects. */
export async function updateStudentProfile(input: unknown): Promise<ActionResult> {
  const admin = await assertAdmin();
  if (!admin) return { ok: false, error: "Not allowed" };

  const schema = z.object({
    userId: z.string().min(1),
    fullName: z.string().min(1).max(120),
    phone: z.string().max(40).optional(),
    isStudent: z.boolean(),
  });

  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid request" };
  }

  const { userId, fullName, phone, isStudent } = parsed.data;

  await prisma.user.update({
    where: { id: userId },
    data: { fullName, phone: phone?.trim() || null, isStudent },
  });

  revalidatePath("/admin/students");
  return { ok: true, message: "Profile updated." };
}

// ---------------------------------------------------------------------------
// Sign-up settings
// ---------------------------------------------------------------------------

const authSettingsSchema = z.object({ emailSignup: z.boolean() });

/**
 * Opens or closes registration by email and password.
 *
 * Signing in with an email is untouched — an account that already exists must
 * keep working, so closing registration never locks anyone out.
 */
export async function updateAuthSettings(input: unknown): Promise<ActionResult> {
  const admin = await assertAdmin();
  if (!admin) return { ok: false, error: "Not allowed" };

  const parsed = authSettingsSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid request" };
  }

  await saveAuthSettings(parsed.data);

  revalidatePath("/signup");
  revalidatePath("/admin/settings");
  return {
    ok: true,
    message: parsed.data.emailSignup
      ? "Email sign-up is open."
      : "Email sign-up is closed. Telegram still works.",
  };
}

// ---------------------------------------------------------------------------
// Mock events
// ---------------------------------------------------------------------------

const eventSchema = z.object({
  id: z.string().min(1).optional(),
  title: z.string().trim().min(1, "Give the event a name").max(120),
  description: z.string().trim().max(1000).optional(),
  listeningTestId: z.string().min(1, "Pick a listening test"),
  readingTestId: z.string().min(1, "Pick a reading test"),
  writingTestId: z.string().min(1, "Pick a writing test"),
  /** `<input type="datetime-local">`; empty when cleared. */
  closesAt: z.string().max(40).optional(),
  maxParticipants: z.number().int().positive().nullable().optional(),
});

function parseClosesAt(value: string | undefined): Date | null {
  if (!value?.trim()) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** Every page an event's state shows on. */
function revalidateEvent(id: string, token?: string) {
  revalidatePath("/admin/events");
  revalidatePath(`/admin/events/${id}`);
  if (token) revalidatePath(`/join/${token}`);
}

export type SaveEventResult = ActionResult | { ok: true; message: string; id: string };

/**
 * Creates or edits an event. The three tests must be published and of the
 * right skill, and a listening test must have its audio — an event whose
 * first section cannot be sat is worse than no event.
 */
export async function saveMockEvent(input: unknown): Promise<SaveEventResult> {
  const admin = await assertAdmin();
  if (!admin) return { ok: false, error: "Not allowed" };

  const parsed = eventSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid request" };
  }
  const { id, closesAt, description, maxParticipants, ...rest } = parsed.data;

  const tests = await prisma.test.findMany({
    where: { id: { in: [rest.listeningTestId, rest.readingTestId, rest.writingTestId] } },
    select: { id: true, skill: true, status: true, audioAssetId: true },
  });
  const byId = new Map(tests.map((test) => [test.id, test]));
  const check = (testId: string, skill: "LISTENING" | "READING" | "WRITING") => {
    const test = byId.get(testId);
    if (!test || test.skill !== skill) return `Pick a ${skill.toLowerCase()} test`;
    if (test.status !== "PUBLISHED") return `The ${skill.toLowerCase()} test is not published`;
    if (skill === "LISTENING" && !test.audioAssetId) return "The listening test has no audio yet";
    return null;
  };
  const problem =
    check(rest.listeningTestId, "LISTENING") ??
    check(rest.readingTestId, "READING") ??
    check(rest.writingTestId, "WRITING");
  if (problem) return { ok: false, error: problem };

  const data = {
    ...rest,
    description: description || null,
    closesAt: parseClosesAt(closesAt),
    maxParticipants: maxParticipants ?? null,
  };

  if (id) {
    const existing = await prisma.mockEvent.findUnique({
      where: { id },
      select: {
        token: true,
        listeningTestId: true,
        readingTestId: true,
        writingTestId: true,
        _count: { select: { participants: true } },
      },
    });
    if (!existing) return { ok: false, error: "Event not found" };

    // Once anyone has joined, the paper is fixed: swapping a test under a
    // student mid-event would make the roster meaningless.
    const changed =
      existing.listeningTestId !== rest.listeningTestId ||
      existing.readingTestId !== rest.readingTestId ||
      existing.writingTestId !== rest.writingTestId;
    if (existing._count.participants > 0 && changed) {
      return { ok: false, error: "The tests cannot change once someone has joined" };
    }

    await prisma.mockEvent.update({ where: { id }, data });
    revalidateEvent(id, existing.token);
    return { ok: true, message: "Event saved.", id };
  }

  const created = await prisma.mockEvent.create({
    data: { ...data, token: newEventToken() },
    select: { id: true, token: true },
  });
  revalidateEvent(created.id, created.token);
  return { ok: true, message: "Event created.", id: created.id };
}

const eventStatusSchema = z.object({
  id: z.string().min(1),
  status: z.enum(["DRAFT", "OPEN", "CLOSED"]),
});

/** Opens or closes the link. Closing stops new entries; sittings under way carry on. */
export async function setMockEventStatus(input: unknown): Promise<ActionResult> {
  const admin = await assertAdmin();
  if (!admin) return { ok: false, error: "Not allowed" };

  const parsed = eventStatusSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid request" };

  const event = await prisma.mockEvent.update({
    where: { id: parsed.data.id },
    data: { status: parsed.data.status },
    select: { token: true },
  });
  revalidateEvent(parsed.data.id, event.token);

  const word = { DRAFT: "a draft again", OPEN: "open", CLOSED: "closed" }[parsed.data.status];
  return { ok: true, message: `The event is now ${word}.` };
}

/** A fresh link. The old one stops working the moment this returns. */
export async function regenerateMockEventLink(id: string): Promise<ActionResult> {
  const admin = await assertAdmin();
  if (!admin) return { ok: false, error: "Not allowed" };

  const before = await prisma.mockEvent.findUnique({ where: { id }, select: { token: true } });
  if (!before) return { ok: false, error: "Event not found" };

  await prisma.mockEvent.update({ where: { id }, data: { token: newEventToken() } });
  revalidateEvent(id, before.token);
  return { ok: true, message: "New link generated. The old one no longer works." };
}

/**
 * Puts a closed event's paper on the practice shelf, where every other test
 * lives. Only once closed: releasing it while people can still join would
 * hand the answers to anyone who practises first.
 */
export async function releaseMockEventTests(id: string): Promise<ActionResult> {
  const admin = await assertAdmin();
  if (!admin) return { ok: false, error: "Not allowed" };

  const event = await prisma.mockEvent.findUnique({
    where: { id },
    select: { status: true, listeningTestId: true, readingTestId: true, writingTestId: true },
  });
  if (!event) return { ok: false, error: "Event not found" };
  if (event.status !== "CLOSED") return { ok: false, error: "Close the event first" };

  // A test shared with an event that is still open stays reserved.
  const ids = [event.listeningTestId, event.readingTestId, event.writingTestId];
  const stillReserved = await prisma.mockEvent.findMany({
    where: {
      id: { not: id },
      status: { not: "CLOSED" },
      OR: [
        { listeningTestId: { in: ids } },
        { readingTestId: { in: ids } },
        { writingTestId: { in: ids } },
      ],
    },
    select: { listeningTestId: true, readingTestId: true, writingTestId: true },
  });
  const keep = new Set(
    stillReserved.flatMap((e) => [e.listeningTestId, e.readingTestId, e.writingTestId]),
  );
  const release = ids.filter((testId) => !keep.has(testId));

  const result = await prisma.test.updateMany({
    where: { id: { in: release }, eventOnly: true },
    data: { eventOnly: false },
  });

  revalidateEvent(id);
  revalidatePath("/tests");
  revalidatePath("/admin/tests");
  return {
    ok: true,
    message:
      result.count === 0
        ? "Nothing to release — these tests are already on the shelf."
        : `${result.count} test${result.count === 1 ? "" : "s"} released to the library.`,
  };
}

// ---------------------------------------------------------------------------
// Marking settings
// ---------------------------------------------------------------------------

const markingSettingsSchema = z.object({
  FREE: z.boolean(),
  STUDENT: z.boolean(),
  PREMIUM: z.boolean(),
});

/** Which plans may send writing and speaking to the instructor for a band. */
export async function updateMarkingSettings(input: unknown): Promise<ActionResult> {
  const admin = await assertAdmin();
  if (!admin) return { ok: false, error: "Not allowed" };

  const parsed = markingSettingsSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid request" };

  await saveMarkingSettings(parsed.data);
  revalidatePath("/admin/settings");

  const open = (Object.keys(parsed.data) as Array<keyof typeof parsed.data>).filter(
    (plan) => parsed.data[plan],
  );
  return {
    ok: true,
    message:
      open.length === 0
        ? "Marking is closed to every plan. Event essays are still marked."
        : `Marking open to: ${open.map((plan) => plan.toLowerCase()).join(", ")}.`,
  };
}

/**
 * Removes an event nobody has joined. Once there are participants there are
 * sittings and results behind it, and those are the students' — close it
 * instead.
 */
export async function deleteMockEvent(id: string): Promise<ActionResult> {
  const admin = await assertAdmin();
  if (!admin) return { ok: false, error: "Not allowed" };

  const event = await prisma.mockEvent.findUnique({
    where: { id },
    select: { _count: { select: { participants: true } } },
  });
  if (!event) return { ok: false, error: "Event not found" };
  if (event._count.participants > 0) {
    return { ok: false, error: "Someone has joined this event. Close it instead of deleting it." };
  }

  await prisma.mockEvent.delete({ where: { id } });
  revalidatePath("/admin/events");
  return { ok: true, message: "Event deleted." };
}

// ---------------------------------------------------------------------------
// Mock experience
// ---------------------------------------------------------------------------

const mockSettingsSchema = z.object({
  celebrateCompletion: z.boolean(),
  showCorrectAnswers: z.boolean(),
  showSectionBands: z.boolean(),
});

/** What a student is shown after a mock, and whether the end is celebrated. */
export async function updateMockSettings(input: unknown): Promise<ActionResult> {
  const admin = await assertAdmin();
  if (!admin) return { ok: false, error: "Not allowed" };

  const parsed = mockSettingsSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid request" };

  await saveMockSettings(parsed.data);
  // Every page that shows a mock's result reads the switch on request; the
  // cached ones are the dashboard and the student's own pages.
  revalidatePath("/admin/settings");
  revalidatePath("/dashboard");
  revalidatePath("/full-mock");

  const { showSectionBands, showCorrectAnswers, celebrateCompletion } = parsed.data;
  const parts = [
    showSectionBands ? "bands shown" : "bands hidden",
    showCorrectAnswers ? "answers shown" : "answers hidden",
    celebrateCompletion ? "celebrated" : "no celebration",
  ];
  return { ok: true, message: `After a mock: ${parts.join(", ")}.` };
}

const typingSettingsSchema = z.object({
  paidOnly: z.boolean(),
  // Digits only: it is typed on a student's computer by the teacher.
  teacherPin: z.string().trim().regex(/^\d{4,12}$/, "The PIN must be 4–12 digits"),
  reportSecret: z.string().trim().min(12, "The secret must be at least 12 characters").max(200),
});

/** Who may open Typing Mastery, the teacher PIN and the report-card secret. */
export async function updateTypingSettings(input: unknown): Promise<ActionResult> {
  const admin = await assertAdmin();
  if (!admin) return { ok: false, error: "Not allowed" };

  const parsed = typingSettingsSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid request" };

  await saveTypingSettings(parsed.data);
  revalidatePath("/admin/settings");
  revalidatePath("/typing");
  return {
    ok: true,
    message: parsed.data.paidOnly
      ? "Typing Mastery saved: paid plans only."
      : "Typing Mastery saved: open to every signed-in student.",
  };
}

const speakingBandSchema = z.object({
  participantId: z.string().min(1),
  // Half bands 0–9, or null to clear a slip of the hand.
  band: z
    .number()
    .min(0)
    .max(9)
    .refine((value) => (value * 2) % 1 === 0, { message: "Bands go in halves" })
    .nullable(),
});

/**
 * Records an event participant's speaking band from the face-to-face
 * interview. Speaking is not sat on the platform in an event, so there is no
 * attempt to mark; the band goes on the participant and into the overall.
 */
export async function setEventSpeakingBand(input: unknown): Promise<ActionResult> {
  const admin = await assertAdmin();
  if (!admin) return { ok: false, error: "Not allowed" };

  const parsed = speakingBandSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid request" };
  }

  const participant = await prisma.eventParticipant.update({
    where: { id: parsed.data.participantId },
    data: { speakingBand: parsed.data.band },
    select: { eventId: true, fullMockId: true },
  });

  // A fourth band changes the overall.
  if (participant.fullMockId) await refreshFullMock(participant.fullMockId);

  revalidatePath(`/admin/events/${participant.eventId}`);
  if (participant.fullMockId) revalidatePath(`/full-mock/${participant.fullMockId}`);
  return {
    ok: true,
    message:
      parsed.data.band === null ? "Speaking band cleared." : `Speaking ${parsed.data.band.toFixed(1)} recorded.`,
  };
}

const referralSettingsSchema = z.object({
  enabled: z.boolean(),
  goal: z
    .number()
    .int()
    .min(GOAL_RANGE.min, `Friends needed: ${GOAL_RANGE.min}–${GOAL_RANGE.max}`)
    .max(GOAL_RANGE.max, `Friends needed: ${GOAL_RANGE.min}–${GOAL_RANGE.max}`),
  contact: z.string().transform((value, ctx) => {
    const contact = normalizeContact(value);
    if (!contact) {
      ctx.addIssue({ code: "custom", message: "Screenshots go to: enter a Telegram username, e.g. @dn_ielts_manager" });
      return z.NEVER;
    }
    return contact;
  }),
  reward: z.string().trim().min(3, "Name the reward, e.g. 1 yillik Premium").max(60, "The reward name is too long"),
  rewardPrice: z.string().trim().min(1, "Give the reward's price, e.g. 365 000 so'm").max(60, "The price is too long"),
  repeatDays: z
    .number()
    .int()
    .min(REPEAT_RANGE.min, `Repeat every ${REPEAT_RANGE.min}–${REPEAT_RANGE.max} days`)
    .max(REPEAT_RANGE.max, `Repeat every ${REPEAT_RANGE.min}–${REPEAT_RANGE.max} days`),
  holdDays: z
    .number()
    .int()
    .min(HOLD_RANGE.min, `Friends must stay ${HOLD_RANGE.min}–${HOLD_RANGE.max} days`)
    .max(HOLD_RANGE.max, `Friends must stay ${HOLD_RANGE.min}–${HOLD_RANGE.max} days`),
  // Telegram fetches the poster from this site, so it has to live here.
  posterUrl: z
    .string()
    .refine(
      (url) => url === DEFAULT_POSTER_URL || (isSiteImageUrl(url) && /\.(jpe?g|png)$/i.test(url)),
      "Upload a JPEG or PNG poster here, or use the original one",
    ),
  text: z.string().trim().min(20, "The text is too short").max(2000, "The text is too long"),
});

/** The referral programme: on or off, the goal, the contact, poster and text. */
export async function updateReferralSettings(input: unknown): Promise<ActionResult> {
  const admin = await assertAdmin();
  if (!admin) return { ok: false, error: "Not allowed" };

  const parsed = referralSettingsSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid request" };

  // A caption over Telegram's limit is refused outright, poster and all.
  const length = worstCaptionLength(parsed.data);
  if (length > CAPTION_LIMIT) {
    return {
      ok: false,
      error: `The text is too long by ${length - CAPTION_LIMIT} characters: with the progress line and the link, Telegram allows ${CAPTION_LIMIT}.`,
    };
  }

  await saveReferralSettings(parsed.data);
  revalidatePath("/admin/settings");
  revalidatePath("/admin/students");
  return {
    ok: true,
    message: parsed.data.enabled
      ? "Referral programme saved and running."
      : "Referral programme saved. It is switched off: no posters are sent and new link visits are not recorded.",
  };
}
