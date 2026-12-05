import { confirmDueReferrals } from "./referral";

/**
 * The timer behind the referral hold (see `confirmDueReferrals`): every ten
 * minutes, friends whose stay has ended start counting. One run at a time,
 * and one timer per process even if this is loaded twice (development
 * reloads modules).
 */

const EVERY_MS = 10 * 60 * 1000;
const FIRST_AFTER_MS = 60 * 1000;

const state = globalThis as typeof globalThis & { __referralChecks?: boolean };

export function startReferralChecks(): void {
  if (state.__referralChecks) return;
  state.__referralChecks = true;

  let running = false;
  const run = async () => {
    if (running) return;
    running = true;
    try {
      const counted = await confirmDueReferrals();
      if (counted > 0) console.log(`[referral] ${counted} friend(s) now count after the hold`);
    } catch (error) {
      console.error("[referral] check failed", error);
    } finally {
      running = false;
    }
  };

  setTimeout(run, FIRST_AFTER_MS).unref();
  setInterval(run, EVERY_MS).unref();
}
