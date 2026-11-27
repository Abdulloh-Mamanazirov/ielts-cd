import { requireTypingApi } from "@/lib/typing/api";
import { typingStateSchema } from "@/lib/typing/schema";
import { loadTypingState, saveTypingState } from "@/lib/typing/store";

/** A full state is well under this; anything bigger is not one. */
const MAX_BYTES = 512 * 1024;

/** Replaces the student's Typing Pro state with the client's copy. */
export async function PUT(request: Request) {
  const auth = await requireTypingApi();
  if (!auth.ok) return auth.response;

  const raw = await request.text();
  if (raw.length > MAX_BYTES) {
    return Response.json({ error: "Too large" }, { status: 413 });
  }

  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = typingStateSchema.safeParse((body as { state?: unknown } | null)?.state);
  if (!parsed.success) {
    return Response.json({ error: "Invalid state" }, { status: 422 });
  }

  // The teacher unlock is granted by the PIN route only; a client cannot
  // award it to itself by sending `unlock: true`.
  const stored = await loadTypingState(auth.user.id);
  await saveTypingState(auth.user.id, { ...parsed.data, unlock: stored.unlock });

  return Response.json({ ok: true, unlock: stored.unlock });
}
