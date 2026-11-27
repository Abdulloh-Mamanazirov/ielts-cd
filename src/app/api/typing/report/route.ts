import { reportValue, TOTAL_DAYS } from "@/lib/typing/engine";
import { requireTypingApi } from "@/lib/typing/api";
import { cardDateTime, reportCode } from "@/lib/typing/report";
import { loadTypingState } from "@/lib/typing/store";

/**
 * The signed details for a finished day's report card. Everything signed —
 * name, value, date — comes from the account and the stored state, never from
 * the request, so the code only vouches for what the server holds.
 */
export async function GET(request: Request) {
  const auth = await requireTypingApi();
  if (!auth.ok) return auth.response;

  const day = Number(new URL(request.url).searchParams.get("day"));
  if (!Number.isInteger(day) || day < 0 || day >= TOTAL_DAYS) {
    return Response.json({ error: "Invalid day" }, { status: 422 });
  }

  const state = await loadTypingState(auth.user.id);
  const stat = state.days[day];
  if (!stat?.done || stat.doneAt === undefined) {
    return Response.json({ error: "Day not finished" }, { status: 409 });
  }

  const { date, time } = cardDateTime(stat.doneAt);
  const value = reportValue(state, day);
  const code = reportCode(auth.settings, { name: auth.user.fullName, day: day + 1, value, date });

  return Response.json({ name: auth.user.fullName, day: day + 1, value, date, time, code });
}
