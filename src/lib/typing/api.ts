import "server-only";

import { requireUserApi } from "@/lib/auth/guards";
import type { SessionUser } from "@/lib/auth/session";
import { canUseTyping } from "./settings";
import { loadTypingSettings } from "./store";
import type { TypingSettings } from "./settings";

/** Signed in and allowed Typing Pro under the current settings, or the response saying why not. */
export async function requireTypingApi(): Promise<
  { ok: true; user: SessionUser; settings: TypingSettings } | { ok: false; response: Response }
> {
  const auth = await requireUserApi();
  if (!auth.ok) return auth;
  const settings = await loadTypingSettings();
  if (!canUseTyping(auth.user, settings)) {
    return {
      ok: false,
      response: Response.json({ error: "Typing Mastery is for paid plans." }, { status: 403 }),
    };
  }
  return { ok: true, user: auth.user, settings };
}
