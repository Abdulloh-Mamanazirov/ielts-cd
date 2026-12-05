import "server-only";

import { createHash, randomBytes } from "node:crypto";

import { prisma } from "@/lib/db";

/**
 * The registration bot.
 *
 * Students never type a password: they talk to @dn_ielts_reg_bot, which checks
 * they have joined the channel, asks their name, whether they already study
 * with the instructor and (optionally) their phone number, then sends back a
 * one-time link that turns the chat into a browser session.
 *
 * The token is read from the environment and never appears in the repository.
 * The instructor sets TELEGRAM_BOT_TOKEN in /srv/ielts/.env.
 */

// Overridable so a local run can talk to a stand-in instead of real students.
const API = process.env.TELEGRAM_API_BASE ?? "https://api.telegram.org";

export const BOT_USERNAME = process.env.TELEGRAM_BOT_USERNAME ?? "dn_ielts_reg_bot";
/** The channel a student has to join before they can register. */
export const REQUIRED_CHANNEL = process.env.TELEGRAM_CHANNEL ?? "@DN_IELTS";
/** Where the bot sends its finished link. */
export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "https://dn-ielts.uz";

const LOGIN_TOKEN_TTL_MINUTES = 15;

function token(): string {
  const value = process.env.TELEGRAM_BOT_TOKEN;
  if (!value) throw new Error("TELEGRAM_BOT_TOKEN is not set");
  return value;
}

export function botConfigured(): boolean {
  return Boolean(process.env.TELEGRAM_BOT_TOKEN);
}

type CallResult<T> = { result: T | null; errorCode: number | null };

/** A Bot API call that also says why it failed: 403 means the user blocked the bot. */
async function callDetailed<T>(method: string, body: unknown): Promise<CallResult<T>> {
  try {
    const response = await fetch(`${API}/bot${token()}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
    });
    const data = (await response.json()) as { ok: boolean; result?: T; error_code?: number };
    return data.ok
      ? { result: data.result ?? null, errorCode: null }
      : { result: null, errorCode: data.error_code ?? response.status };
  } catch {
    return { result: null, errorCode: null };
  }
}

/** The same, for a multipart upload (a video Telegram does not have yet). */
async function callForm<T>(method: string, form: FormData): Promise<CallResult<T>> {
  try {
    const response = await fetch(`${API}/bot${token()}/${method}`, {
      method: "POST",
      body: form,
      cache: "no-store",
    });
    const data = (await response.json()) as { ok: boolean; result?: T; error_code?: number };
    return data.ok
      ? { result: data.result ?? null, errorCode: null }
      : { result: null, errorCode: data.error_code ?? response.status };
  } catch {
    return { result: null, errorCode: null };
  }
}

async function call<T>(method: string, body: unknown): Promise<T | null> {
  return (await callDetailed<T>(method, body)).result;
}

export type Keyboard = {
  inline_keyboard?: Array<Array<{ text: string; url?: string; callback_data?: string }>>;
  keyboard?: Array<Array<{ text: string; request_contact?: boolean }>>;
  resize_keyboard?: boolean;
  one_time_keyboard?: boolean;
  remove_keyboard?: boolean;
};

export async function sendMessage(chatId: string, text: string, keyboard?: Keyboard) {
  return call("sendMessage", {
    chat_id: chatId,
    text,
    parse_mode: "HTML",
    disable_web_page_preview: true,
    ...(keyboard ? { reply_markup: keyboard } : {}),
  });
}

export type SentPhoto = { photo?: Array<{ file_id: string; width: number; height: number }> };

/** A picture with a caption: an image URL Telegram fetches, or a file_id it already has. */
export async function sendPhoto(
  chatId: string,
  photo: string,
  caption: string,
  keyboard?: Keyboard,
): Promise<CallResult<SentPhoto>> {
  return callDetailed<SentPhoto>("sendPhoto", {
    chat_id: chatId,
    photo,
    caption,
    parse_mode: "HTML",
    ...(keyboard ? { reply_markup: keyboard } : {}),
  });
}

export type SentVideo = {
  video?: { file_id: string; cover?: Array<{ file_id: string }> };
};

/**
 * A video: a file_id Telegram already has, or the bytes to upload (Telegram
 * fetches nothing over 20 MB by URL, so a long video is uploaded once and
 * reused by file_id). `cover` is the picture shown before it plays.
 */
export async function sendVideo(
  chatId: string,
  video: string | Uint8Array,
  options: {
    caption: string;
    keyboard?: Keyboard;
    cover?: string | Uint8Array;
    thumbnail?: Uint8Array;
    width?: number;
    height?: number;
    duration?: number;
  },
): Promise<CallResult<SentVideo>> {
  const form = new FormData();
  form.set("chat_id", chatId);
  form.set("caption", options.caption);
  form.set("parse_mode", "HTML");
  form.set("supports_streaming", "true");
  if (options.width) form.set("width", String(options.width));
  if (options.height) form.set("height", String(options.height));
  if (options.duration) form.set("duration", String(options.duration));
  if (options.keyboard) form.set("reply_markup", JSON.stringify(options.keyboard));
  if (typeof video === "string") form.set("video", video);
  else form.set("video", new Blob([new Uint8Array(video)], { type: "video/mp4" }), "dn-ielts.mp4");
  if (typeof options.cover === "string") form.set("cover", options.cover);
  else if (options.cover) {
    form.set("cover", "attach://cover_file");
    form.set("cover_file", new Blob([new Uint8Array(options.cover)], { type: "image/jpeg" }), "cover.jpg");
  }
  if (options.thumbnail) {
    form.set("thumbnail", "attach://thumb_file");
    form.set("thumb_file", new Blob([new Uint8Array(options.thumbnail)], { type: "image/jpeg" }), "thumb.jpg");
  }
  return callForm<SentVideo>("sendVideo", form);
}

/**
 * Stops the spinner on an inline button. Telegram keeps a tapped button looking
 * busy until this is called, which reads as the bot having hung.
 */
export async function answerCallback(callbackId: string, text?: string) {
  return call("answerCallbackQuery", {
    callback_query_id: callbackId,
    ...(text ? { text, show_alert: false } : {}),
  });
}

export type ChatMemberInfo = { status: string; is_member?: boolean };

/** Whether a chat member record means "in the channel". */
export function isMember(member: ChatMemberInfo): boolean {
  if (member.status === "restricted") return member.is_member !== false;
  return ["creator", "administrator", "member"].includes(member.status);
}

/**
 * Whether the user is in the channel: "member", "left" (never joined, left, or
 * banned) or "unknown" when the API would not say — the bot is not an
 * administrator of the channel, or Telegram did not answer.
 *
 * Registration treats "unknown" as joined (fails open): refusing every sign-up
 * because of a configuration step would be worse than letting people in. The
 * referral count does not: a friend only counts on a definite answer.
 */
export async function channelStatus(telegramId: string): Promise<"member" | "left" | "unknown"> {
  const result = await call<ChatMemberInfo>("getChatMember", {
    chat_id: REQUIRED_CHANNEL,
    user_id: Number(telegramId),
  });
  if (!result) return "unknown";
  return isMember(result) ? "member" : "left";
}

/** Whether an update's chat is the channel students have to join. */
export function isRequiredChannel(chat: { id: number; username?: string }): boolean {
  const wanted = REQUIRED_CHANNEL.replace(/^@/, "").toLowerCase();
  return String(chat.id) === wanted || chat.username?.toLowerCase() === wanted;
}

/**
 * Issues a single-use login link. Only the hash is stored.
 *
 * `returnTo` is the page to land on instead of the dashboard — a student who
 * followed an event link should come back to that event, not have to find it
 * again. It rides in the URL and is checked as a local path when consumed.
 */
export async function issueLoginLink(userId: string, returnTo?: string | null): Promise<string> {
  const raw = randomBytes(32).toString("base64url");
  const tokenHash = createHash("sha256").update(raw).digest("hex");

  await prisma.loginToken.create({
    data: {
      tokenHash,
      userId,
      expiresAt: new Date(Date.now() + LOGIN_TOKEN_TTL_MINUTES * 60 * 1000),
    },
  });

  const next = returnTo ? `&next=${encodeURIComponent(returnTo)}` : "";
  return `${SITE_URL}/auth/telegram?token=${raw}${next}`;
}

/**
 * The page a bot deep link asks to return to, from its /start payload.
 *
 * Telegram only allows [A-Za-z0-9_-] in a payload, so a path cannot travel as
 * itself; the site sends "join_<token>" and this turns it back into the URL.
 * Anything unrecognised means the dashboard.
 */
export function returnPathFromStart(payload: string | undefined): string | null {
  if (!payload) return null;
  const join = payload.match(/^join_([A-Za-z0-9_-]{6,64})$/);
  if (join) return `/join/${join[1]}`;
  return null;
}

/**
 * Consumes a login token and returns the account it belongs to.
 * Single use: a link that has been followed once cannot be replayed.
 */
export async function consumeLoginToken(raw: string): Promise<string | null> {
  const tokenHash = createHash("sha256").update(raw).digest("hex");

  const record = await prisma.loginToken.findUnique({ where: { tokenHash } });
  if (!record || record.usedAt || record.expiresAt.getTime() < Date.now()) return null;

  await prisma.loginToken.update({ where: { tokenHash }, data: { usedAt: new Date() } });
  return record.userId;
}
