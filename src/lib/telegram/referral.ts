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
  friendJoinedText,
  goalReachedText,
  introShareCaption,
  mergeReferralSettings,
  posterCaption,
  posterKeyboard,
  statsText,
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

export function joinedCount(referrerId: string): Promise<number> {
  return prisma.referral.count({ where: { referrerId, status: "JOINED" } });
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
 * reported the join). Counts once; the first time, the student is told.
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

  // The tap and Telegram's own notice can arrive together; the status
  // condition lets exactly one of them through.
  const moved = await prisma.referral.updateMany({
    where: { id: referral.id, status: { in: ["PENDING", "LEFT"] } },
    data: {
      status: "JOINED",
      joinedAt: referral.joinedAt ?? new Date(),
      ...(username ? { username } : {}),
      ...(name ? { name } : {}),
    },
  });
  // Coming back after leaving restores the count without another message.
  if (moved.count === 0 || referral.joinedAt) return;

  const handle = username || referral.username;
  const friend = name || referral.name || (handle ? `@${handle}` : "Do'stingiz");
  await notifyReferrer(referral.referrerId, friend);
}

/** The friend left the channel: they stop counting until they come back. */
export async function markReferralLeft(telegramId: string): Promise<void> {
  await prisma.referral.updateMany({
    where: { telegramId, status: "JOINED" },
    data: { status: "LEFT" },
  });
}

/**
 * Re-checks everyone counted for a student against the channel, before the
 * count is used for the reward. A friend Telegram says has gone stops
 * counting; one it will not answer about keeps counting.
 */
async function verifiedJoinedCount(referrerId: string): Promise<number> {
  const joined = await prisma.referral.findMany({
    where: { referrerId, status: "JOINED" },
    select: { telegramId: true },
  });
  const states = await Promise.all(joined.map((row) => channelStatus(row.telegramId)));
  const gone = joined.filter((_, i) => states[i] === "left").map((row) => row.telegramId);
  if (gone.length) {
    await prisma.referral.updateMany({
      where: { telegramId: { in: gone }, status: "JOINED" },
      data: { status: "LEFT" },
    });
  }
  return joined.length - gone.length;
}

async function notifyReferrer(referrerId: string, friend: string): Promise<void> {
  const settings = await loadReferralSettings();
  if (!settings.enabled) return;

  const referrer = await prisma.user.findUnique({
    where: { id: referrerId },
    select: { telegramId: true, fullName: true, referralCode: true, referralGoalAt: true },
  });
  if (!referrer?.telegramId) return;

  let count = await joinedCount(referrerId);
  if (count >= settings.goal && !referrer.referralGoalAt) {
    count = await verifiedJoinedCount(referrerId);
    if (count >= settings.goal) {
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

  await sendMessage(
    referrer.telegramId,
    friendJoinedText({ friend, count, goal: settings.goal, reward: settings.reward, price: settings.rewardPrice }),
  );
}

/** The "📊 Natijam" reply for a student. */
export async function referralStatsMessage(userId: string): Promise<string> {
  const settings = await loadReferralSettings();
  const [count, pending, friends] = await Promise.all([
    joinedCount(userId),
    prisma.referral.count({ where: { referrerId: userId, status: "PENDING" } }),
    prisma.referral.findMany({
      where: { referrerId: userId, status: "JOINED" },
      orderBy: { joinedAt: "asc" },
      take: 30,
      select: { name: true, username: true },
    }),
  ]);
  return statsText({
    count,
    pending,
    goal: settings.goal,
    contact: settings.contact,
    friends,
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
  const caption = posterCaption(settings, { count: await joinedCount(userId), link });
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
