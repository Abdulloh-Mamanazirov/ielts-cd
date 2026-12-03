/**
 * The referral programme: its settings and every message the bot sends about
 * it, in Uzbek. No database and no network here, so all of it can be tested.
 *
 * A student gets a poster with a personal link (t.me/<bot>?start=ref_<code>).
 * A friend who opens it and joins the channel through the bot counts for that
 * student. When enough friends have joined, the bot congratulates the student
 * and tells them to send a screenshot to the instructor's account, who grants
 * the month of Premium by hand.
 *
 * Settings live in `SiteSetting` under `referral` and are edited in
 * Admin → Settings.
 */

export type ReferralSettings = {
  /** Whether the bot sends the poster and counts invited friends. */
  enabled: boolean;
  /** Friends who must join the channel for the reward. */
  goal: number;
  /** The Telegram account the screenshots go to, as "@username". */
  contact: string;
  /** Days before signing in or opening the dashboard sends the poster again. */
  repeatDays: number;
  /** The poster: a path on this site — the default or an admin upload. */
  posterUrl: string;
  /**
   * The ad above the student's progress and link. Plain text; **bold** is
   * allowed, and {goal} and {contact} are filled in.
   */
  text: string;
};

export const DEFAULT_POSTER_URL = "/referral/poster.jpg";

export const DEFAULT_REFERRAL_TEXT = [
  "🎁 **Do'stlaringizni taklif qiling — 1 oylik PREMIUM sovg'a!**",
  "",
  "DN IELTS — Davronbek Nabievning IELTS platformasi: haqiqiy imtihon formatidagi Listening, Reading, Writing va Speaking testlari, darhol chiqadigan band ball va har bir javob tahlili.",
  "",
  "**Qanday ishlaydi?**",
  "1️⃣ Pastdagi shaxsiy havolangizni do'stlaringizga yuboring.",
  "2️⃣ Do'stingiz havola orqali botga kirib, kanalimizga qo'shiladi.",
  "3️⃣ {goal} ta do'stingiz qo'shilgach, natijangizni skrinshot qilib {contact} ga yuboring — 1 oylik Premium sizniki!",
  "",
  "💎 Premium: barcha Real Exam va Cambridge testlari hamda cheksiz full mock imtihonlar.",
].join("\n");

export const DEFAULT_REFERRAL_SETTINGS: ReferralSettings = {
  // Off until the instructor has seen the poster and text and switched it on
  // in Admin → Settings: a message sent to every student cannot be unsent.
  enabled: false,
  goal: 5,
  contact: "@dn_ielts_manager",
  repeatDays: 7,
  posterUrl: DEFAULT_POSTER_URL,
  text: DEFAULT_REFERRAL_TEXT,
};

/** Telegram's limit on a photo caption, in UTF-16 code units of visible text. */
export const CAPTION_LIMIT = 1024;

export const GOAL_RANGE = { min: 1, max: 50 } as const;
export const REPEAT_RANGE = { min: 1, max: 90 } as const;

const USERNAME = /^[A-Za-z][A-Za-z0-9_]{3,31}$/;

/**
 * "@name", "name", "t.me/name" or "https://t.me/name" as "@name"; null when it
 * is not a Telegram username at all.
 */
export function normalizeContact(value: string): string | null {
  const name = value
    .trim()
    .replace(/^https?:\/\//i, "")
    .replace(/^(t\.me|telegram\.me)\//i, "")
    .replace(/^@/, "")
    .replace(/\/+$/, "");
  return USERNAME.test(name) ? `@${name}` : null;
}

export function contactUrl(contact: string): string {
  return `https://t.me/${contact.replace(/^@/, "")}`;
}

function int(value: unknown, range: { min: number; max: number }, fallback: number): number {
  return typeof value === "number" && Number.isInteger(value) && value >= range.min && value <= range.max
    ? value
    : fallback;
}

/** A stored setting merged over the defaults; anything malformed is ignored. */
export function mergeReferralSettings(stored: unknown): ReferralSettings {
  const d = DEFAULT_REFERRAL_SETTINGS;
  if (!stored || typeof stored !== "object") return d;
  const s = stored as Partial<Record<keyof ReferralSettings, unknown>>;
  return {
    enabled: typeof s.enabled === "boolean" ? s.enabled : d.enabled,
    goal: int(s.goal, GOAL_RANGE, d.goal),
    contact: (typeof s.contact === "string" && normalizeContact(s.contact)) || d.contact,
    repeatDays: int(s.repeatDays, REPEAT_RANGE, d.repeatDays),
    posterUrl:
      typeof s.posterUrl === "string" && s.posterUrl.startsWith("/") ? s.posterUrl : d.posterUrl,
    text: typeof s.text === "string" && s.text.trim() ? s.text : d.text,
  };
}

// --- formatting -------------------------------------------------------------------

export function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** The admin's text as Telegram HTML: escaped, placeholders filled, **bold** kept. */
export function promoHtml(settings: Pick<ReferralSettings, "text" | "goal" | "contact">): string {
  return escapeHtml(settings.text.trim())
    .replace(/\{goal\}/g, String(settings.goal))
    .replace(/\{contact\}/g, escapeHtml(settings.contact))
    .replace(/\*\*([^*\n]+?)\*\*/g, "<b>$1</b>");
}

/** What Telegram counts against a caption: the text without its tags. */
export function visibleLength(html: string): number {
  return html
    .replace(/<[^>]+>/g, "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&").length;
}

/** "3/5", or "6/5 ✅" once the goal is met. */
function progress(count: number, goal: number): string {
  return `${count}/${goal}${count >= goal ? " ✅" : ""}`;
}

/** The poster's caption: the ad, then the student's progress, then their link. */
export function posterCaption(
  settings: Pick<ReferralSettings, "text" | "goal" | "contact">,
  { count, link }: { count: number; link: string },
): string {
  return [
    promoHtml(settings),
    "",
    `📊 Natijangiz: <b>${progress(count, settings.goal)}</b>`,
    "",
    "👇 Shaxsiy havolangiz:",
    escapeHtml(link),
  ].join("\n");
}

/** The longest caption these settings can produce, for the admin's check. */
export function worstCaptionLength(settings: Pick<ReferralSettings, "text" | "goal" | "contact">): number {
  return visibleLength(
    posterCaption(settings, { count: 999, link: "https://t.me/dn_ielts_reg_bot?start=ref_XXXXXXXXXXXX" }),
  );
}

export const SHARE_TEXT =
  "IELTS'ga tayyorlanyapsizmi? DN IELTS'da haqiqiy imtihon formatidagi mock testlarni ishlang va band ballingizni darhol bilib oling 👇";

/** Telegram's own share sheet: the student picks the chats, the link goes with it. */
export function shareUrl(link: string): string {
  return `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(SHARE_TEXT)}`;
}

/** The callback data of the poster's "my progress" button. */
export const STATS_CALLBACK = "ref_stats";

export function posterKeyboard(link: string) {
  return {
    inline_keyboard: [
      [{ text: "📤 Do'stlarga yuborish", url: shareUrl(link) }],
      [{ text: "📊 Natijam", callback_data: STATS_CALLBACK }],
    ],
  };
}

export function contactKeyboard(contact: string) {
  return { inline_keyboard: [[{ text: `✉️ ${contact} ga yozish`, url: contactUrl(contact) }]] };
}

/** To the student, each time a friend joins through their link. */
export function friendJoinedText({
  friend,
  count,
  goal,
}: {
  friend: string;
  count: number;
  goal: number;
}): string {
  const lines = [`🎉 <b>${escapeHtml(friend)}</b> sizning havolangiz orqali kanalga qo'shildi!`, ""];
  if (count < goal) {
    lines.push(`📊 Natijangiz: <b>${count}/${goal}</b>`, `Yana ${goal - count} ta do'st qoldi. Havolangiz: /taklif`);
  } else {
    lines.push(`📊 Jami: <b>${count} ta do'st</b>`);
  }
  return lines.join("\n");
}

/**
 * To the student, once, when enough friends have joined. This is the message
 * they screenshot, so it names them and their code: the instructor can find the
 * account and check the count in Admin → Students.
 */
export function goalReachedText({
  goal,
  contact,
  fullName,
  code,
}: {
  goal: number;
  contact: string;
  fullName: string;
  code: string;
}): string {
  return [
    `🏆 <b>Tabriklaymiz!</b> Sizning havolangiz orqali ${goal} ta do'stingiz kanalga qo'shildi.`,
    "",
    `1 oylik Premium olish uchun shu xabarni skrinshot qiling va ${escapeHtml(contact)} ga yuboring.`,
    "",
    `👤 ${escapeHtml(fullName)}`,
    `🆔 ${escapeHtml(code)}`,
  ].join("\n");
}

export type FriendRow = { name: string | null; username: string | null };

function friendLabel(friend: FriendRow): string {
  const name = friend.name?.trim() || (friend.username ? `@${friend.username}` : "Do'stingiz");
  const handle = friend.username && friend.name?.trim() ? ` (@${friend.username})` : "";
  return escapeHtml(`${name}${handle}`);
}

/** The "📊 Natijam" reply. */
export function statsText({
  count,
  pending,
  goal,
  contact,
  friends,
}: {
  count: number;
  pending: number;
  goal: number;
  contact: string;
  friends: FriendRow[];
}): string {
  const lines = [
    "📊 <b>Taklif natijangiz</b>",
    "",
    `✅ Kanalga qo'shilgan do'stlar: <b>${progress(count, goal)}</b>`,
  ];
  if (pending > 0) lines.push(`⏳ Havolani ochgan, lekin hali qo'shilmaganlar: ${pending}`);
  if (friends.length) {
    lines.push("", "Qo'shilganlar:");
    friends.forEach((friend, i) => lines.push(`${i + 1}. ${friendLabel(friend)}`));
    if (count > friends.length) lines.push(`… va yana ${count - friends.length} ta`);
  }
  lines.push(
    "",
    count >= goal
      ? `🏆 Maqsadga erishdingiz! Natijangizni skrinshot qilib ${escapeHtml(contact)} ga yuboring.`
      : `Yana ${goal - count} ta do'st kerak. Havolangizni ulashing: /taklif`,
  );
  return lines.join("\n");
}
