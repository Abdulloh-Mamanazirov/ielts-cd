import { after } from "next/server";

import { prisma } from "@/lib/db";
import {
  answerCallback,
  botConfigured,
  channelStatus,
  isMember,
  isRequiredChannel,
  issueLoginLink,
  REQUIRED_CHANNEL,
  returnPathFromStart,
  sendMessage,
  type ChatMemberInfo,
} from "@/lib/telegram/bot";
import { claimIntro, introVideoAvailable, sendIntroVideo } from "@/lib/telegram/intro-video";
import {
  creditReferral,
  loadReferralSettings,
  markReferralLeft,
  recordReferralVisit,
  REFERRAL_PAYLOAD,
  referralStatsMessage,
  sendReferralPosterNow,
  sendShareVideo,
} from "@/lib/telegram/referral";
import {
  escapeHtml,
  introWelcomeCaption,
  STATS_CALLBACK,
  VIDEO_CALLBACK,
} from "@/lib/telegram/referral-settings";

/**
 * The registration conversation, in Uzbek.
 *
 * /start -> check the channel -> name -> account created -> one-time login
 * link, then the referral poster. A /start that came through a student's
 * referral link (`/start ref_<code>`) is remembered, and the friend counts
 * for that student once they have joined the channel.
 *
 * Telegram calls this endpoint. It is protected by the secret token set when
 * the webhook is registered, which Telegram echoes in a header; without that
 * anyone who guessed the path could impersonate the bot's users.
 */

export const dynamic = "force-dynamic";

type TelegramUser = { id: number; username?: string; first_name?: string; last_name?: string };

type Update = {
  message?: {
    chat: { id: number };
    from?: TelegramUser;
    text?: string;
    contact?: { phone_number: string; user_id?: number };
  };
  callback_query?: {
    id: string;
    from: TelegramUser;
    data?: string;
    message?: { chat: { id: number } };
  };
  /** Someone joined or left a chat the bot administers — the channel. */
  chat_member?: {
    chat: { id: number; username?: string };
    old_chat_member: ChatMemberInfo & { user: TelegramUser };
    new_chat_member: ChatMemberInfo & { user: TelegramUser };
  };
};

function ok() {
  // Always 200: a non-2xx makes Telegram retry the same update forever.
  return Response.json({ ok: true });
}

function displayName(user: TelegramUser): string | null {
  return [user.first_name, user.last_name].filter(Boolean).join(" ").trim() || null;
}

/**
 * The referral programme must never break signing in: a failure in it is
 * logged and the conversation carries on.
 */
async function safely(label: string, work: () => Promise<unknown>): Promise<void> {
  try {
    await work();
  } catch (error) {
    console.error(`[telegram] ${label} failed`, error);
  }
}

const LINK_NOTE = "Havola faqat bir marta ishlaydi va 15 daqiqadan so'ng eskiradi.";

export async function POST(request: Request) {
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (secret && request.headers.get("x-telegram-bot-api-secret-token") !== secret) {
    return Response.json({ error: "Forbidden" }, { status: 403 });
  }
  if (!botConfigured()) return ok();

  let update: Update;
  try {
    update = (await request.json()) as Update;
  } catch {
    return ok();
  }

  // Joins and leaves in the channel move the referral count. Nothing is sent
  // to the member from here: a bot cannot open a chat with someone who has
  // never written to it.
  if (update.chat_member) {
    const change = update.chat_member;
    if (isRequiredChannel(change.chat)) {
      const person = change.new_chat_member.user;
      const was = isMember(change.old_chat_member);
      const now = isMember(change.new_chat_member);
      if (!was && now) {
        await safely("referral join", () =>
          creditReferral({
            telegramId: String(person.id),
            username: person.username ?? null,
            name: displayName(person),
          }),
        );
      } else if (was && !now) {
        await safely("referral leave", () => markReferralLeft(String(person.id)));
      }
    }
    return ok();
  }

  const from = update.message?.from ?? update.callback_query?.from;
  const chatId = String(
    update.message?.chat.id ?? update.callback_query?.message?.chat.id ?? from?.id ?? "",
  );
  if (!from || !chatId) return ok();

  const telegramId = String(from.id);
  const username = from.username ?? null;
  const text = update.message?.text?.trim();
  const data = update.callback_query?.data;

  // The sign-in button on the site is a deep link, so Telegram delivers
  // "/start login" rather than a bare "/start". Match the command, not the
  // whole message, or the very first thing a student sends falls through to
  // the "press /start" branch.
  const command = (name: string) => new RegExp(`^/${name}(?:@\\w+)?(?:\\s|$)`, "i").test(text ?? "");
  const isStart = command("start");
  const isLogin = command("login");
  const isInvite = ["taklif", "referal", "ref", "invite"].some(command);

  // "/start join_abc" — the site's event link asks to come back to that event.
  // "/start ref_abc" — a student's referral link.
  const startPayload = text?.match(/^\/start(?:@\w+)?\s+(\S+)/)?.[1];
  const returnTo = returnPathFromStart(startPayload);
  const referralCode = startPayload?.match(REFERRAL_PAYLOAD)?.[1] ?? null;

  const existing = await prisma.user.findUnique({
    where: { telegramId },
    select: { id: true, fullName: true },
  });

  // "📊 Natijam" under the poster.
  if (data === STATS_CALLBACK) {
    if (update.callback_query) await answerCallback(update.callback_query.id);
    await sendMessage(
      chatId,
      existing ? await referralStatsMessage(existing.id) : "Avval ro'yxatdan o'ting: /start",
    );
    return ok();
  }

  // "🎬 Platforma haqida video" under the poster: the video, captioned with
  // the student's link so it can be forwarded. Sent after the reply, since
  // the first send uploads the file and can take a while.
  if (data === VIDEO_CALLBACK) {
    if (update.callback_query) await answerCallback(update.callback_query.id);
    if (!existing) {
      await sendMessage(chatId, "Avval ro'yxatdan o'ting: /start");
      return ok();
    }
    after(async () => {
      if (!(await sendShareVideo(existing.id, chatId))) {
        await sendMessage(chatId, "Video hozircha mavjud emas. Birozdan so'ng qayta urinib ko'ring.");
      }
    });
    return ok();
  }

  // /taklif: the poster and link again, whenever the student wants them.
  if (isInvite) {
    if (!existing) {
      await sendMessage(chatId, "Taklif havolasini olish uchun avval ro'yxatdan o'ting: /start");
      return ok();
    }
    if (!(await loadReferralSettings()).enabled) {
      await sendMessage(chatId, "Taklif dasturi hozircha faol emas.");
      return ok();
    }
    if (!(await sendReferralPosterNow(existing.id))) {
      await sendMessage(chatId, "Hozir yuborib bo'lmadi. Birozdan so'ng qayta urinib ko'ring.");
    }
    return ok();
  }

  // Already registered: hand them a fresh link rather than starting again —
  // also when they tap an old "Qo'shildim" button.
  if (existing && (isStart || isLogin || data === "joined")) {
    if (data === "joined" && update.callback_query) await answerCallback(update.callback_query.id);
    const link = await issueLoginLink(existing.id, returnTo);
    await sendMessage(
      chatId,
      `Qaytganingizdan xursandmiz, ${escapeHtml(existing.fullName)}!\n\n<a href="${link}">${
        returnTo ? "Mock testni ochish" : "Shaxsiy kabinetni ochish"
      }</a>\n\n${LINK_NOTE}`,
    );
    return ok();
  }

  /** Asks for the name and opens the registration. */
  const beginRegistration = async () => {
    await prisma.telegramRegistration.upsert({
      where: { telegramId },
      create: { telegramId, step: "NAME", username, returnTo },
      // A bare /start after an event link keeps the event; only a new event
      // link replaces it.
      update: {
        step: "NAME",
        username,
        fullName: null,
        isStudent: null,
        ...(returnTo ? { returnTo } : {}),
      },
    });

    const suggested = displayName(from);
    await sendMessage(
      chatId,
      `<b>DN IELTS</b> ga xush kelibsiz!\n\nIsm va familiyangizni yozing.${
        suggested ? `\n\nYozib yuboring yoki pastdagi tugmani bosing.` : ""
      }`,
      suggested
        ? { keyboard: [[{ text: suggested }]], resize_keyboard: true, one_time_keyboard: true }
        : undefined,
    );
  };

  /**
   * The join prompt. Two buttons on purpose: one to open the channel, and one
   * to come back and say so — without the second there is nothing to press
   * after joining, and the conversation just stops.
   */
  const joinKeyboard = {
    inline_keyboard: [
      [{ text: "📣 Kanalga o'tish", url: `https://t.me/${REQUIRED_CHANNEL.replace(/^@/, "")}` }],
      [{ text: "✅ Qo'shildim", callback_data: "joined" }],
    ],
  };
  const askToJoin = async (again = false) =>
    sendMessage(
      chatId,
      again
        ? `Siz hali kanalga qo'shilmagansiz. Kanalga qo'shiling va <b>✅ Qo'shildim</b> tugmasini yana bosing.`
        : `👋 <b>DN IELTS</b> botiga xush kelibsiz!\n\nDavom etish uchun avval kanalimizga qo'shiling, so'ng <b>✅ Qo'shildim</b> tugmasini bosing.`,
      joinKeyboard,
    );

  if (isStart) {
    // Failing open, as the join check always has: "unknown" lets them through.
    const status = await channelStatus(telegramId);
    if (referralCode) {
      await safely("referral visit", () =>
        recordReferralVisit({
          code: referralCode,
          telegramId,
          username,
          name: displayName(from),
          status,
        }),
      );
    }
    // First visit: the platform video, with the join buttons under it if they
    // still have to join. Once per person; sent after the reply because the
    // very first send uploads the file. If the video cannot go, the plain
    // join message does.
    if ((await introVideoAvailable()) && (await claimIntro({ telegramId, username, returnTo }))) {
      const needsJoin = status === "left";
      after(async () => {
        let sent = false;
        try {
          sent = await sendIntroVideo(chatId, introWelcomeCaption({ needsJoin }), needsJoin ? joinKeyboard : undefined);
        } catch (error) {
          console.error("[telegram] intro video failed", error);
        }
        if (needsJoin && !sent) await askToJoin();
        if (!needsJoin) await beginRegistration();
      });
      return ok();
    }
    if (status === "left") {
      await askToJoin();
      return ok();
    }
    await beginRegistration();
    return ok();
  }

  // "Qo'shildim" — re-check rather than take their word for it.
  if (data === "joined") {
    if (update.callback_query) await answerCallback(update.callback_query.id);
    const status = await channelStatus(telegramId);
    if (status === "left") {
      await askToJoin(true);
      return ok();
    }
    // Only a definite answer counts a friend for the student who invited them.
    if (status === "member") {
      await safely("referral credit", () =>
        creditReferral({ telegramId, username, name: displayName(from) }),
      );
    }
    await beginRegistration();
    return ok();
  }

  const registration = await prisma.telegramRegistration.findUnique({ where: { telegramId } });
  if (!registration) {
    await sendMessage(chatId, "Boshlash uchun /start ni bosing.");
    return ok();
  }

  // The only question is their name. Sending it creates the account — no phone
  // and no "are you a student"; the admin sets those by hand if they matter.
  // A leading slash is ignored so a stray /login is not taken as a name.
  if (registration.step === "NAME" && text && !text.startsWith("/")) {
    const fullName = text.slice(0, 120);

    const user = await prisma.user.create({
      data: {
        fullName,
        telegramId,
        telegramUsername: username,
        role: "STUDENT",
        plan: "FREE",
      },
      select: { id: true },
    });

    await prisma.telegramRegistration.delete({ where: { telegramId } }).catch(() => {});

    const link = await issueLoginLink(user.id, registration.returnTo);
    await sendMessage(
      chatId,
      `Tayyor, ${escapeHtml(fullName)}! 🎉\n\n<a href="${link}">${
        registration.returnTo ? "Mock testni ochish" : "Shaxsiy kabinetni ochish"
      }</a>\n\n${LINK_NOTE} Yangi havola kerak bo'lsa, istalgan vaqtda /login yuboring.`,
      { remove_keyboard: true },
    );

    // They have just joined the channel and have an account: their own
    // poster and link, so the friend can invite friends in turn.
    await safely("poster", () => sendReferralPosterNow(user.id));
    return ok();
  }

  await sendMessage(
    chatId,
    "Boshlash uchun /start ni, akkauntingiz bo'lsa /login ni bosing.",
  );
  return ok();
}
