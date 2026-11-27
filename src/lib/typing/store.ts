import "server-only";

import { prisma } from "@/lib/db";
import { blankState } from "./engine";
import { mergeTypingSettings, type TypingSettings } from "./settings";
import { typingStateSchema } from "./schema";
import type { TypingState } from "./types";

const KEY = "typing";

export async function loadTypingSettings(): Promise<TypingSettings> {
  const row = await prisma.siteSetting.findUnique({ where: { key: KEY } });
  return mergeTypingSettings(row?.value);
}

export async function saveTypingSettings(settings: TypingSettings): Promise<void> {
  await prisma.siteSetting.upsert({
    where: { key: KEY },
    create: { key: KEY, value: settings as unknown as object },
    update: { value: settings as unknown as object },
  });
}

/** A student's course state; a fresh one if they have never started. */
export async function loadTypingState(userId: string): Promise<TypingState> {
  const row = await prisma.typingProgress.findUnique({ where: { userId } });
  if (!row) return blankState();
  const parsed = typingStateSchema.safeParse(row.state);
  // A row that no longer parses is not worth a broken page: start over, and
  // leave the stored copy alone until the next save replaces it.
  return parsed.success ? parsed.data : blankState();
}

export async function saveTypingState(userId: string, state: TypingState): Promise<void> {
  const value = state as unknown as object;
  await prisma.typingProgress.upsert({
    where: { userId },
    create: { userId, state: value },
    update: { state: value },
  });
}
