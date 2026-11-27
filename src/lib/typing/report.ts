import { createHmac } from "node:crypto";

import type { TypingSettings } from "./settings";

const CODE_ABC = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const ZONE = "Asia/Tashkent";

function secret(settings: TypingSettings): string {
  if (settings.reportSecret) return settings.reportSecret;
  // Never unsigned: without a configured secret, derive one from the session
  // secret, which is just as private.
  return createHmac("sha256", process.env.SESSION_SECRET ?? "").update("typing-report").digest("hex");
}

function normName(n: string): string {
  return n.toLowerCase().replace(/\s+/g, " ").trim();
}

/** "XXXX-XXXX": an HMAC of what the card claims, in an unambiguous alphabet. */
export function reportCode(
  settings: TypingSettings,
  card: { name: string; day: number; value: number | string; date: string },
): string {
  const digest = createHmac("sha256", secret(settings))
    .update(`${normName(card.name)}|${card.day}|${String(card.value).trim()}|${card.date.trim()}`)
    .digest();
  let out = "";
  for (let i = 0; i < 8; i++) out += CODE_ABC[digest[i] % CODE_ABC.length];
  return `${out.slice(0, 4)}-${out.slice(4)}`;
}

/** The date and time printed on a card, in Uzbekistan time whatever the server's zone. */
export function cardDateTime(ts: number): { date: string; time: string } {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: ZONE,
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(new Date(ts))
      .map((p) => [p.type, p.value]),
  );
  return { date: `${parts.day}.${parts.month}.${parts.year}`, time: `${parts.hour}:${parts.minute}` };
}
