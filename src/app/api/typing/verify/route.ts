import { z } from "zod";

import { requireAdminApi } from "@/lib/auth/guards";
import { reportCode } from "@/lib/typing/report";
import { loadTypingSettings } from "@/lib/typing/store";

const bodySchema = z.object({
  name: z.string().trim().min(1).max(120),
  day: z.number().int().min(1).max(42),
  value: z.string().trim().min(1).max(20),
  date: z.string().trim().min(1).max(20),
  code: z.string().trim().min(1).max(20),
});

/** Instructor-only: does a report card's code match what it says? */
export async function POST(request: Request) {
  const auth = await requireAdminApi();
  if (!auth.ok) return auth.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) return Response.json({ error: "Invalid request" }, { status: 422 });

  const { name, day, value, date, code } = parsed.data;
  const settings = await loadTypingSettings();
  const expected = reportCode(settings, { name, day, value, date });
  return Response.json({ ok: expected === code.toUpperCase() });
}
