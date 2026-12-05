/**
 * Runs once when the server starts.
 *
 * Starts the referral check: friends who have stayed in the channel for the
 * programme's hold start counting for the student who invited them, who is
 * told. Nothing else in the app has to run on a clock, so a timer in the one
 * long-running server process is enough; a restart only delays the next run.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  if (!process.env.TELEGRAM_BOT_TOKEN) return;

  const { startReferralChecks } = await import("@/lib/telegram/referral-checks");
  startReferralChecks();
}
