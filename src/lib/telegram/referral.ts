import "server-only";

import { randomInt } from "node:crypto";

import { prisma } from "@/lib/db";
import {
  BOT_USERNAME,
  botConfigured,
  channelStatus,
  sendMessage,
  sendPhoto,
  SITE_URL,
} from "./bot";
import { sendIntroVideo } from "./intro-video";
import {
  contactKeyboard,
  friendName,
  friendUpdateText,
  goalReachedText,
  introShareCaption,
  mergeReferralSettings,
  posterCaption,
  posterKeyboard,
  statsText,
  type FriendEvent,
  type Progress,
  type ReferralSettings,
} from "./referral-settings";

/**
 * The referral programme's moving parts: who opened whose link, who has joined
 * the channel since, and the messages that go out when that changes. The
 * wording lives in `referral-settings.ts`.
 */

const KEY = "referral";

export async function loadReferralSettings(): Promise<ReferralSettings> {
  const row = await prisma.siteSetting.findUnique({ where: { key: KEY } });
  return mergeReferralSettings(row?.value);
}

export async function saveReferralSettings(settings: ReferralSettings): Promise<void> {
  await prisma.siteSetting.upsert({
    where: { key: KEY },
    create: { key: KEY, value: settings as unknown as object },
    update: { value: settings as unknown as object },
  });
}

// --- codes and links ----------------------------------------------------------------

/** No 0/O, 1/l/I: a code may be read out or typed from a screenshot. */
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";

function makeCode(): string {
  let code = "";
  for (let i = 0; i < 8; i++) code += ALPHABET[randomInt(ALPHABET.length)];
  return code;
}

/** The /start payload of a referral link, e.g. "ref_Ab3dE9xQ". */
export const REFERRAL_PAYLOAD = /^ref_([A-Za-z0-9]{6,32})$/;

export function referralLink(code: string): string {
  return `https://t.me/${BOT_USERNAME}?start=ref_${code}`;
}

/** The student's code, made on first use. */
export async function ensureReferralCode(userId: string): Promise<string> {
  for (let tries = 0; tries < 5; tries++) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { referralCode: true },
    });
    if (!user) throw new Error("No such user");
    if (user.referralCode) return user.referralCode;
    try {
      // Only fills an empty code, so two requests at once agree on one.
      await prisma.user.updateMany({
        where: { id: userId, referralCode: null },
        data: { referralCode: makeCode() },
      });
    } catch {
      // Another student already has this code: try a fresh one.
    }
  }
  throw new Error("Could not allocate a referral code");
}

// --- counting -------------------------------------------------------------------------
//
// A friend in the channel (JOINED) counts once `countedAt` is set: right away
// when the programme has no hold, otherwise when `confirmDueReferrals` finds
// they have stayed `holdDays` since `memberSince`. Leaving (LEFT) clears both,
// so coming back starts the hold again.

const DAY_MS = 24 * 60 * 60 * 1000;

/** Friends who count for the student, and friends still staying out the hold. */
export async function referralProgress(referrerId: string): Promise<Progress> {
  const [count, checking] = await Promise.all([
    prisma.referral.count({ where: { referrerId, status: "JOINED", countedAt: { not: null } } }),
    prisma.referral.count({ where: { referrerId, status: "JOINED", countedAt: null } }),
  ]);
  return { count, checking };
}

/**
 * Someone opened the bot through a student's link. Recorded only when they can
 * still become a new member: not the student themself, not already on the site
 * (everyone there joined the channel to register), and definitely not in the
 * channel right now. Until they join, a newer link replaces the older one; once
 * they have joined, they belong to that student for good.
 */
export async function recordReferralVisit({
  code,
  telegramId,
  username,
  name,
  status,
}: {
  code: string;
  telegramId: string;
  username: string | null;
  name: string | null;
  /** Their membership of the channel right now, as `channelStatus` gave it. */
  status: "member" | "left" | "unknown";
}): Promise<void> {
  if (status !== "left") return;

  const settings = await loadReferralSettings();
  if (!settings.enabled) return;

  const referrer = await prisma.user.findUnique({
    where: { referralCode: code },
    select: { id: true, telegramId: true },
  });
  if (!referrer || referrer.telegramId === telegramId) return;

  const onSite = await prisma.user.findUnique({ where: { telegramId }, select: { id: true } });
  if (onSite) return;

  const existing = await prisma.referral.findUnique({ where: { telegramId } });
  if (existing && existing.status !== "PENDING") return;

  await prisma.referral.upsert({
    where: { telegramId },
    create: { referrerId: referrer.id, telegramId, username, name },
    update: { referrerId: referrer.id, username, name },
  });
}

/**
 * The friend is in the channel now (they tapped "Qo'shildim", or Telegram
 * reported the join). With no hold they count at once; otherwise their stay
 * starts now. The student hears about it either way.
 */
export async function creditReferral({
  telegramId,
  username,
  name,
}: {
  telegramId: string;
  username?: string | null;
  name?: string | null;
}): Promise<void> {
  const referral = await prisma.referral.findUnique({ where: { telegramId } });
  if (!referral || referral.status === "JOINED") return;

  const settings = await loadReferralSettings();
  const now = new Date();
  // The tap and Telegram's own notice can arrive together; the status
  // condition lets exactly one of them through.
  const moved = await prisma.referral.updateMany({
    where: { id: referral.id, status: { in: ["PENDING", "LEFT"] } },
    data: {
      status: "JOINED",
      joinedAt: referral.joinedAt ?? now,
      memberSince: now,
      countedAt: settings.holdDays === 0 ? now : null,
      ...(username ? { username } : {}),
      ...(name ? { name } : {}),
    },
  });
  if (moved.count === 0) return;

  const friend = friendName({ name: name || referral.name, username: username || referral.username });
  await notifyReferrer(referral.referrerId, friend, referral.joinedAt ? "returned" : "joined");
}

/** The friend left the channel: they stop counting, and the student is told. */
export async function markReferralLeft(telegramId: string): Promise<void> {
  const referral = await prisma.referral.findUnique({ where: { telegramId } });
  if (!referral || referral.status !== "JOINED") return;
  const moved = await prisma.referral.updateMany({
    where: { id: referral.id, status: "JOINED" },
    data: { status: "LEFT", memberSince: null, countedAt: null },
  });
  if (moved.count === 1) await notifyReferrer(referral.referrerId, friendName(referral), "left");
}

/**
 * Friends who have stayed in the channel for the hold start counting, after
 * a fresh look at the channel: one who has gone without Telegram telling us
 * is marked as having left instead. Runs every few minutes (see
 * instrumentation.ts) and before a student's progress is shown; the
 * conditional update means two runs at once count a friend once.
 */
export async function confirmDueReferrals(referrerId?: string): Promise<number> {
  if (!botConfigured()) return 0;
  const settings = await loadReferralSettings();
  if (!settings.enabled) return 0;

  const due = await prisma.referral.findMany({
    where: {
      status: "JOINED",
      countedAt: null,
      memberSince: { lte: new Date(Date.now() - settings.holdDays * DAY_MS) },
      ...(referrerId ? { referrerId } : {}),
    },
    orderBy: { memberSince: "asc" },
    take: 100,
  });

  let counted = 0;
  for (const referral of due) {
    const state = await channelStatus(referral.telegramId);
    if (state === "unknown") continue; // Telegram did not say: try again next time
    if (state === "left") {
      await markReferralLeft(referral.telegramId);
      continue;
    }
    const moved = await prisma.referral.updateMany({
      where: { id: referral.id, status: "JOINED", countedAt: null },
      data: { countedAt: new Date() },
    });
    if (moved.count === 1) {
      counted++;
      await notifyReferrer(referral.referrerId, friendName(referral), "counted");
    }
  }
  return counted;
}

/**
 * Re-checks everyone counted for a student against the channel, before the
 * count is used for the reward. A friend Telegram says has gone stops
 * counting; one it will not answer about keeps counting.
 */
async function verifiedCount(referrerId: string): Promise<number> {
  const counted = await prisma.referral.findMany({
    where: { referrerId, status: "JOINED", countedAt: { not: null } },
    select: { telegramId: true },
  });
  const states = await Promise.all(counted.map((row) => channelStatus(row.telegramId)));
  const gone = counted.filter((_, i) => states[i] === "left");
  for (const row of gone) await markReferralLeft(row.telegramId);
  return counted.length - gone.length;
}

async function notifyReferrer(referrerId: string, friend: string, event: FriendEvent): Promise<void> {
  const settings = await loadReferralSettings();
  if (!settings.enabled) return;

  const referrer = await prisma.user.findUnique({
    where: { id: referrerId },
    select: { telegramId: true, fullName: true, referralCode: true, referralGoalAt: true },
  });
  if (!referrer?.telegramId) return;

  const progress = await referralProgress(referrerId);
  if (event !== "left" && progress.count >= settings.goal && !referrer.referralGoalAt) {
    progress.count = await verifiedCount(referrerId);
    if (progress.count >= settings.goal) {
      // Once per student: the message they screenshot is not sent twice.
      const claimed = await prisma.user.updateMany({
        where: { id: referrerId, referralGoalAt: null },
        data: { referralGoalAt: new Date() },
      });
      if (claimed.count === 1) {
        await sendMessage(
          referrer.telegramId,
          goalReachedText({
            goal: settings.goal,
            contact: settings.contact,
            fullName: referrer.fullName,
            code: referrer.referralCode ?? "",
            reward: settings.reward,
            price: settings.rewardPrice,
          }),
          contactKeyboard(settings.contact),
        );
        return;
      }
    }
  }

  // With no hold, a friend the check counts (one who joined while a hold was
  // set) was announced when they joined: only the goal message is news.
  if (event === "counted" && settings.holdDays === 0) return;

  await sendMessage(
    referrer.telegramId,
    friendUpdateText({
      event,
      friend,
      ...progress,
      goal: settings.goal,
      holdDays: settings.holdDays,
      reward: settings.reward,
      price: settings.rewardPrice,
    }),
  );
}

/** The "📊 Natijam" reply for a student. */
export async function referralStatsMessage(userId: string): Promise<string> {
  // Anyone whose stay has just ended counts in what the student is about to see.
  await confirmDueReferrals(userId);
  const settings = await loadReferralSettings();
  const [count, pending, left, friends, checking] = await Promise.all([
    prisma.referral.count({ where: { referrerId: userId, status: "JOINED", countedAt: { not: null } } }),
    prisma.referral.count({ where: { referrerId: userId, status: "PENDING" } }),
    prisma.referral.count({ where: { referrerId: userId, status: "LEFT" } }),
    prisma.referral.findMany({
      where: { referrerId: userId, status: "JOINED", countedAt: { not: null } },
      orderBy: { countedAt: "asc" },
      take: 30,
      select: { name: true, username: true },
    }),
    prisma.referral.findMany({
      where: { referrerId: userId, status: "JOINED", countedAt: null },
      orderBy: { memberSince: "asc" },
      select: { name: true, username: true, memberSince: true },
    }),
  ]);
  const now = Date.now();
  return statsText({
    count,
    pending,
    left,
    goal: settings.goal,
    contact: settings.contact,
    friends,
    checking: checking.map((friend) => ({
      name: friend.name,
      username: friend.username,
      daysLeft: Math.max(
        0,
        Math.ceil(((friend.memberSince?.getTime() ?? now) + settings.holdDays * DAY_MS - now) / DAY_MS),
      ),
    })),
    holdDays: settings.holdDays,
    reward: settings.reward,
  });
}

// --- the poster -----------------------------------------------------------------------

/**
 * Telegram's file_id for each poster once it has been sent, so later sends do
 * not make Telegram fetch the image again. Lost on restart, which only costs
 * one fetch.
 */
const posterFileIds = new Map<string, string>();

/**
 * The poster, its caption with the student's progress and link, and the share
 * and progress buttons. If the picture cannot be sent, the words still go.
 */
export async function sendReferralPoster(
  userId: string,
  given?: ReferralSettings,
): Promise<boolean> {
  const settings = given ?? (await loadReferralSettings());
  if (!settings.enabled || !botConfigured()) return false;

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { telegramId: true },
  });
  if (!user?.telegramId) return false;

  const code = await ensureReferralCode(userId);
  const link = referralLink(code);
  const caption = posterCaption(settings, { count: (await referralProgress(userId)).count, link });
  const keyboard = posterKeyboard(link);

  const url = /^https?:\/\//.test(settings.posterUrl)
    ? settings.posterUrl
    : `${SITE_URL}${settings.posterUrl}`;
  const cached = posterFileIds.get(url);

  let sent = await sendPhoto(user.telegramId, cached ?? url, caption, keyboard);
  if (!sent.result && cached && sent.errorCode !== 403) {
    posterFileIds.delete(url);
    sent = await sendPhoto(user.telegramId, url, caption, keyboard);
  }
  const sizes = sent.result?.photo;
  if (sizes?.length) posterFileIds.set(url, sizes[sizes.length - 1].file_id);
  if (sent.result) return true;

  // 403: the student blocked the bot, and nothing will reach them.
  if (sent.errorCode === 403) return false;
  return Boolean(await sendMessage(user.telegramId, caption, keyboard));
}

/**
 * The poster on signing in or opening the dashboard, at most once every
 * `repeatDays`. Claiming the slot is one conditional update, so two pages
 * opening at once send one poster. Never throws: a page must not fail because
 * Telegram is slow.
 */
export async function maybeSendReferralPoster(userId: string): Promise<void> {
  try {
    if (!botConfigured()) return;
    const settings = await loadReferralSettings();
    if (!settings.enabled) return;

    const cutoff = new Date(Date.now() - settings.repeatDays * 24 * 60 * 60 * 1000);
    const claimed = await prisma.user.updateMany({
      where: {
        id: userId,
        telegramId: { not: null },
        OR: [{ referralPosterAt: null }, { referralPosterAt: { lt: cutoff } }],
      },
      data: { referralPosterAt: new Date() },
    });
    if (claimed.count === 0) return;

    await sendReferralPoster(userId, settings);
  } catch (error) {
    console.error("[referral] poster not sent", error);
  }
}

/** The platform video for a student to forward, captioned with their own link. */
export async function sendShareVideo(userId: string, chatId: string): Promise<boolean> {
  try {
    const settings = await loadReferralSettings();
    const code = await ensureReferralCode(userId);
    return await sendIntroVideo(
      chatId,
      introShareCaption({ link: referralLink(code), reward: settings.reward, goal: settings.goal }),
    );
  } catch (error) {
    console.error("[referral] video not sent", error);
    return false;
  }
}

/** The poster now, whatever the cooldown — /taklif, or right after registering. */
export async function sendReferralPosterNow(userId: string): Promise<boolean> {
  try {
    await prisma.user.update({ where: { id: userId }, data: { referralPosterAt: new Date() } });
    return await sendReferralPoster(userId);
  } catch (error) {
    console.error("[referral] poster not sent", error);
    return false;
  }
}
