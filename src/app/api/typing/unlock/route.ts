import { timingSafeEqual } from "node:crypto";

import { z } from "zod";

import { requireTypingApi } from "@/lib/typing/api";
import { loadTypingState, saveTypingState } from "@/lib/typing/store";

const bodySchema = z.union([
  z.object({ pin: z.string().min(1).max(64) }),
  z.object({ lock: z.literal(true) }),
]);

/**
 * Wrong PINs per student, so a short PIN cannot be walked through. In memory:
 * one server process, and a restart forgiving a few tries is harmless.
 */
const WINDOW_MS = 10 * 60 * 1000;
const MAX_TRIES = 5;
const failures = new Map<string, { count: number; since: number }>();

function samePin(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/**
 * The teacher's PIN opens every day of this student's plan (and `lock`
 * closes it again). The flag lives in the stored state, which the progress
 * route never lets the client set.
 */
export async function POST(request: Request) {
  const auth = await requireTypingApi();
  if (!auth.ok) return auth.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) return Response.json({ error: "Invalid request" }, { status: 422 });

  const state = await loadTypingState(auth.user.id);

  if ("lock" in parsed.data) {
    await saveTypingState(auth.user.id, { ...state, unlock: false });
    return Response.json({ ok: true, unlock: false });
  }

  const now = Date.now();
  const record = failures.get(auth.user.id);
  if (record && now - record.since < WINDOW_MS && record.count >= MAX_TRIES) {
    return Response.json({ error: "Juda ko'p urinish. 10 daqiqadan keyin qayta urining." }, { status: 429 });
  }

  const pin = auth.settings.teacherPin;
  if (!pin || !samePin(parsed.data.pin, pin)) {
    const fresh = !record || now - record.since >= WINDOW_MS;
    failures.set(auth.user.id, { count: fresh ? 1 : record.count + 1, since: fresh ? now : record.since });
    return Response.json({ error: "PIN noto'g'ri" }, { status: 403 });
  }

  failures.delete(auth.user.id);
  await saveTypingState(auth.user.id, { ...state, unlock: true });
  return Response.json({ ok: true, unlock: true });
}
