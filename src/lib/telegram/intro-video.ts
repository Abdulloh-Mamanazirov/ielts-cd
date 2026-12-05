import "server-only";

import { readFile, stat } from "node:fs/promises";

import { prisma } from "@/lib/db";
import { resolveMediaPath } from "@/lib/media/storage";
import { sendVideo, type Keyboard } from "./bot";

/**
 * The platform video ("Platforma bilan tanishuv"): sent once to everyone who
 * opens the bot for the first time, and on demand under the referral poster.
 *
 * The files live in media storage, not the repository (MEDIA_STORAGE_DIR,
 * /var/lib/ielts/media on the server):
 *
 *   telegram/intro-video.mp4   the video (about 33 MB)
 *   telegram/intro-cover.jpg   the picture shown before it plays (1280x720)
 *   telegram/intro-thumb.jpg   the small preview (320x180, under 200 KB)
 *
 * Telegram will not fetch a file over 20 MB by URL, so the first send uploads
 * it and the file_id Telegram returns is kept in `SiteSetting` and reused.
 * Replacing the video (a different size) uploads the new one on the next send.
 * With no video in storage, nothing changes: the bot sends text as before.
 */

export const INTRO_VIDEO_KEY = "telegram/intro-video.mp4";
const COVER_KEY = "telegram/intro-cover.jpg";
const THUMB_KEY = "telegram/intro-thumb.jpg";
const CACHE_SETTING = "telegram-files";
const META = { width: 1280, height: 720, duration: 402 };

type Stored = { path: string; size: number };
type Cached = { video: string; cover?: string };

async function stored(key: string): Promise<Stored | null> {
  try {
    const path = resolveMediaPath(key);
    return { path, size: (await stat(path)).size };
  } catch {
    return null;
  }
}

export async function introVideoAvailable(): Promise<boolean> {
  return (await stored(INTRO_VIDEO_KEY)) !== null;
}

async function cachedIds(): Promise<Record<string, Cached>> {
  const row = await prisma.siteSetting.findUnique({ where: { key: CACHE_SETTING } });
  return row?.value && typeof row.value === "object" ? (row.value as Record<string, Cached>) : {};
}

async function remember(id: string, entry: Cached | null): Promise<void> {
  const all = await cachedIds();
  if (entry) all[id] = entry;
  else delete all[id];
  await prisma.siteSetting.upsert({
    where: { key: CACHE_SETTING },
    create: { key: CACHE_SETTING, value: all },
    update: { value: all },
  });
}

/** Sends the video. False when there is no video, or it could not be sent. */
export async function sendIntroVideo(chatId: string, caption: string, keyboard?: Keyboard): Promise<boolean> {
  const video = await stored(INTRO_VIDEO_KEY);
  if (!video) return false;
  const id = `${INTRO_VIDEO_KEY}:${video.size}`;

  const hit = (await cachedIds())[id];
  if (hit) {
    const sent = await sendVideo(chatId, hit.video, { caption, keyboard, cover: hit.cover, ...META });
    if (sent.result) return true;
    if (sent.errorCode === 403) return false; // blocked the bot
    await remember(id, null); // Telegram no longer knows the file: upload again
  }

  const [cover, thumb] = await Promise.all([stored(COVER_KEY), stored(THUMB_KEY)]);
  const sent = await sendVideo(chatId, await readFile(video.path), {
    caption,
    keyboard,
    cover: cover ? await readFile(cover.path) : undefined,
    thumbnail: thumb ? await readFile(thumb.path) : undefined,
    ...META,
  });
  const uploaded = sent.result?.video;
  if (uploaded?.file_id) {
    await remember(id, { video: uploaded.file_id, cover: uploaded.cover?.at(-1)?.file_id });
  }
  return Boolean(sent.result);
}

/**
 * Marks a newcomer as having been sent the video; false if they already were.
 * The registration row starts here (step JOIN) for someone who still has to
 * join the channel; asking their name moves it on as before.
 */
export async function claimIntro({
  telegramId,
  username,
  returnTo,
}: {
  telegramId: string;
  username: string | null;
  returnTo: string | null;
}): Promise<boolean> {
  const existing = await prisma.telegramRegistration.findUnique({ where: { telegramId } });
  if (!existing) {
    try {
      await prisma.telegramRegistration.create({
        data: { telegramId, step: "JOIN", username, returnTo, introSentAt: new Date() },
      });
      return true;
    } catch {
      return false; // a second /start got there first
    }
  }
  const claimed = await prisma.telegramRegistration.updateMany({
    where: { telegramId, introSentAt: null },
    data: { introSentAt: new Date(), ...(returnTo ? { returnTo } : {}) },
  });
  return claimed.count === 1;
}
