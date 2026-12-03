import { redirect } from "next/navigation";
import { after } from "next/server";

import { prisma } from "@/lib/db";
import { safeNext } from "@/lib/auth/request";
import { createSession } from "@/lib/auth/session";
import { consumeLoginToken } from "@/lib/telegram/bot";
import { maybeSendReferralPoster } from "@/lib/telegram/referral";

/**
 * Turns the bot's one-time link into a browser session.
 *
 * A GET that signs someone in is only safe because the token is single use,
 * short lived, and unguessable — following the same link twice does nothing.
 */
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const token = url.searchParams.get("token");
  if (!token) redirect("/login?error=telegram");
  // Where the bot was asked to bring them back to: a local path, else the dashboard.
  const next = safeNext(url.searchParams.get("next"));

  const userId = await consumeLoginToken(token);
  if (!userId) redirect("/login?error=expired");

  await createSession(userId, {
    userAgent: request.headers.get("user-agent"),
    ipAddress: request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null,
  });

  await prisma.user
    .update({ where: { id: userId }, data: { lastLoginAt: new Date() } })
    .catch(() => {});

  // The referral poster, in their Telegram chat. After the response, so
  // signing in never waits on Telegram; `after` still runs past the redirect.
  after(() => maybeSendReferralPoster(userId));

  redirect(next);
}
