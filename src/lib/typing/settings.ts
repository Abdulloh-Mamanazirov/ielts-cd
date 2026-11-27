import { effectivePlan } from "@/lib/plans";
import type { Plan } from "@/generated/prisma/enums";

/**
 * Typing Pro switches, stored in `SiteSetting` under `typing` and edited in
 * Admin → Settings.
 */
export type TypingSettings = {
  /** Only students on a paid plan (Student or Premium) may open Typing Pro. */
  paidOnly: boolean;
  /** Teacher PIN that opens every day of a student's plan. Empty disables it. */
  teacherPin: string;
  /**
   * Signs the code on a daily report card. Lives only on the server, so a
   * student cannot mint a code for a card they edited. Changing it makes
   * every earlier card fail verification.
   */
  reportSecret: string;
};

export const DEFAULT_TYPING_SETTINGS: TypingSettings = {
  paidOnly: false,
  teacherPin: "",
  reportSecret: "",
};

export function mergeTypingSettings(stored: unknown): TypingSettings {
  if (!stored || typeof stored !== "object") return DEFAULT_TYPING_SETTINGS;
  const s = stored as Partial<Record<keyof TypingSettings, unknown>>;
  return {
    paidOnly: typeof s.paidOnly === "boolean" ? s.paidOnly : DEFAULT_TYPING_SETTINGS.paidOnly,
    teacherPin: typeof s.teacherPin === "string" ? s.teacherPin : DEFAULT_TYPING_SETTINGS.teacherPin,
    reportSecret:
      typeof s.reportSecret === "string" ? s.reportSecret : DEFAULT_TYPING_SETTINGS.reportSecret,
  };
}

/** Whether this account may use Typing Pro under the current settings. */
export function canUseTyping(
  user: { plan: Plan; planExpiresAt?: Date | null; role?: string },
  settings: Pick<TypingSettings, "paidOnly">,
): boolean {
  if (!settings.paidOnly) return true;
  return effectivePlan(user) !== "FREE";
}
