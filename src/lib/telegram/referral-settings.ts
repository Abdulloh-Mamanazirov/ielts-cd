/**
 * The referral programme: its settings and every message the bot sends about
 * it, in Uzbek. No database and no network here, so all of it can be tested.
 *
 * A student gets a poster with a personal link (t.me/<bot>?start=ref_<code>).
 * A friend who opens it and joins the channel through the bot counts for that
 * student once they have stayed in the channel for `holdDays` — joining for a
 * minute and leaving again counts for nothing. When enough friends count, the
 * bot congratulates the student and tells them to send a screenshot to the
 * instructor's account, who grants the year of Premium by hand.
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
  /** The reward, as the messages name it: "1 yillik Premium". */
  reward: string;
  /** What the reward would otherwise cost: the saving the ad leads with. */
  rewardPrice: string;
  /** Days before signing in or opening the dashboard sends the poster again. */
  repeatDays: number;
  /**
   * Days a friend has to stay in the channel before they count. 0 counts them
   * the moment they join. Leaving at any point stops them counting.
   */
  holdDays: number;
  /** The poster: a path on this site — the default or an admin upload. */
  posterUrl: string;
  /**
   * The ad above the student's progress and link. Plain text; **bold** is
   * allowed, and {goal}, {contact}, {reward} and {price} are filled in.
   */
  text: string;
};

export const DEFAULT_POSTER_URL = "/referral/poster-1y-v2.jpg";

export const DEFAULT_REFERRAL_TEXT = [
  "🎁 **Do'stlaringizni taklif qiling — {reward}ni bepul oling!**",
  "",
  "💰 **{price} tejaysiz!** Premium bir yilga {price} turadi. {goal} ta do'stingiz kanalga qo'shilsa, u siz uchun mutlaqo bepul.",
  "",
  "DN IELTS — Davronbek Nabievning IELTS platformasi: haqiqiy imtihon formatidagi Listening, Reading, Writing va Speaking testlari, darhol chiqadigan band ball va har bir javob tahlili.",
  "",
  "**Qanday ishlaydi?**",
  "1️⃣ Pastdagi shaxsiy havolangizni do'stlaringizga yuboring.",
  "2️⃣ Do'stingiz havola orqali botga kirib, kanalimizga qo'shiladi.",
  "3️⃣ {goal} ta do'stingiz qo'shilgach, natijangizni skrinshot qilib {contact} ga yuboring — {reward} sizniki!",
  "",
  "💎 Premium: barcha Real Exam va Cambridge testlari, Typing darslar va mashqlar.",
].join("\n");

export const DEFAULT_REFERRAL_SETTINGS: ReferralSettings = {
  // Off until the instructor has seen the poster and text and switched it on
  // in Admin → Settings: a message sent to every student cannot be unsent.
  enabled: false,
  goal: 5,
  contact: "@DavronbekNabiev",
  reward: "1 yillik Premium",
  rewardPrice: "365 000 so'm",
  repeatDays: 7,
  holdDays: 3,
  posterUrl: DEFAULT_POSTER_URL,
  text: DEFAULT_REFERRAL_TEXT,
};

/** Telegram's limit on a photo caption, in UTF-16 code units of visible text. */
export const CAPTION_LIMIT = 1024;

export const GOAL_RANGE = { min: 1, max: 50 } as const;
export const REPEAT_RANGE = { min: 1, max: 90 } as const;
export const HOLD_RANGE = { min: 0, max: 30 } as const;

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

/** A short label from the admin: trimmed, not empty, not a paragraph. */
function label(value: unknown, fallback: string): string {
  return typeof value === "string" && value.trim() && value.trim().length <= 60 ? value.trim() : fallback;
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
    reward: label(s.reward, d.reward),
    rewardPrice: label(s.rewardPrice, d.rewardPrice),
    repeatDays: int(s.repeatDays, REPEAT_RANGE, d.repeatDays),
    holdDays: int(s.holdDays, HOLD_RANGE, d.holdDays),
    posterUrl:
      typeof s.posterUrl === "string" && s.posterUrl.startsWith("/") ? s.posterUrl : d.posterUrl,
    text: typeof s.text === "string" && s.text.trim() ? s.text : d.text,
  };
}

// --- formatting -------------------------------------------------------------------

export function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** What the texts are made from. */
export type TextSettings = Pick<ReferralSettings, "text" | "goal" | "contact" | "reward" | "rewardPrice">;
/** The same, with the hold the progress lines explain. */
export type CaptionSettings = TextSettings & Pick<ReferralSettings, "holdDays">;

/** The admin's text as Telegram HTML: escaped, placeholders filled, **bold** kept. */
export function promoHtml(settings: TextSettings): string {
  return escapeHtml(settings.text.trim())
    .replace(/\{goal\}/g, String(settings.goal))
    .replace(/\{contact\}/g, escapeHtml(settings.contact))
    .replace(/\{reward\}/g, escapeHtml(settings.reward))
    .replace(/\{price\}/g, escapeHtml(settings.rewardPrice))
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

/**
 * Where a student stands: friends who count, and friends in the channel who
 * have not stayed long enough yet.
 */
export type Progress = { count: number; checking: number };

/** "📊 Natijangiz: 2/5 · tekshiruvda: 3 ta" */
function progressLine({ count, checking }: Progress, goal: number): string {
  return `📊 Natijangiz: <b>${progress(count, goal)}</b>${checking > 0 ? ` · tekshiruvda: ${checking} ta` : ""}`;
}

/** The rule, said where the count is shown: only friends who stay count. */
function holdRule(holdDays: number): string | null {
  return holdDays > 0 ? `ℹ️ Do'stingiz kanalda kamida ${holdDays} kun qolsagina hisobga olinadi.` : null;
}

/** The poster's caption: the ad, then the student's progress, then their link. */
export function posterCaption(
  settings: CaptionSettings,
  { count, checking = 0, link }: { count: number; checking?: number; link: string },
): string {
  const rule = holdRule(settings.holdDays);
  return [
    promoHtml(settings),
    "",
    progressLine({ count, checking }, settings.goal),
    ...(rule ? [rule] : []),
    "",
    "👇 Shaxsiy havolangiz:",
    escapeHtml(link),
  ].join("\n");
}

/** The longest caption these settings can produce, for the admin's check. */
export function worstCaptionLength(settings: CaptionSettings): number {
  return visibleLength(
    posterCaption(
      { ...settings, holdDays: Math.max(settings.holdDays, 10) },
      { count: 999, checking: 999, link: "https://t.me/dn_ielts_reg_bot?start=ref_XXXXXXXXXXXX" },
    ),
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
/** The callback data of the poster's "video" button. */
export const VIDEO_CALLBACK = "intro_video";

export function posterKeyboard(link: string) {
  return {
    inline_keyboard: [
      [{ text: "📤 Do'stlarga yuborish", url: shareUrl(link) }],
      [{ text: "🎬 Platforma haqida video", callback_data: VIDEO_CALLBACK }],
      [{ text: "📊 Natijam", callback_data: STATS_CALLBACK }],
    ],
  };
}

/**
 * The platform video for someone opening the bot for the first time. When
 * they still have to join the channel, the join buttons go under it.
 */
export function introWelcomeCaption({ needsJoin }: { needsJoin: boolean }): string {
  return [
    "🎬 <b>DN IELTS platformasi bilan tanishing!</b>",
    "",
    "Davronbek Nabiev platformani ko'rsatib beradi: Listening, Reading, Writing va Speaking mock testlari, darhol chiqadigan band ball, xatolar tahlili va Typing darslari.",
    "",
    needsJoin
      ? "Davom etish uchun kanalimizga qo'shiling, so'ng <b>✅ Qo'shildim</b> tugmasini bosing."
      : "Ro'yxatdan o'tish uchun pastdagi savolga javob bering 👇",
  ].join("\n");
}

/**
 * The same video for a student to forward: the caption carries their own
 * link, so a friend who watches it joins through them.
 */
export function introShareCaption({ link, reward, goal }: { link: string; reward: string; goal: number }): string {
  return [
    "🎬 <b>DN IELTS platformasi bilan tanishuv</b>",
    "",
    `Bu videoni do'stlaringizga yuboring! Ular pastdagi havola orqali botga kirib, kanalga qo'shilsa, sizga hisoblanadi: ${goal} ta do'st = ${escapeHtml(reward)} bepul.`,
    "",
    "👇 Havola:",
    escapeHtml(link),
  ].join("\n");
}

export function contactKeyboard(contact: string) {
  return { inline_keyboard: [[{ text: `✉️ ${contact} ga yozish`, url: contactUrl(contact) }]] };
}

/**
 * What happened to one of the student's friends:
 * - joined: joined the channel through their link for the first time;
 * - counted: has now stayed the hold, and counts;
 * - returned: came back to the channel after leaving it;
 * - left: left the channel, and no longer counts.
 */
export type FriendEvent = "joined" | "counted" | "returned" | "left";

/** To the student, each time one of their friends joins, counts or leaves. */
export function friendUpdateText({
  event,
  friend,
  count,
  checking,
  goal,
  holdDays,
  reward,
  price,
}: Progress & {
  event: FriendEvent;
  friend: string;
  goal: number;
  holdDays: number;
  reward: string;
  price: string;
}): string {
  const who = `<b>${escapeHtml(friend)}</b>`;
  const lines: string[] = [];
  if (event === "joined") {
    lines.push(`🎉 ${who} sizning havolangiz orqali kanalga qo'shildi!`, "");
    if (holdDays > 0) lines.push(`⏳ U kanalda ${holdDays} kun qolsa, hisobga olinadi.`);
  } else if (event === "returned") {
    lines.push(
      holdDays > 0
        ? `🔄 ${who} kanalga qaytdi. U kanalda ${holdDays} kun qolsa, yana hisobga olinadi.`
        : `🔄 ${who} kanalga qaytdi va yana hisobga olindi.`,
      "",
    );
  } else if (event === "counted") {
    lines.push(`✅ ${who} kanalda ${holdDays} kun qoldi va hisobga olindi!`, "");
  } else {
    lines.push(`⚠️ ${who} kanaldan chiqib ketdi, shuning uchun hisobga olinmaydi.`, "");
  }

  if (count >= goal) {
    lines.push(`📊 Jami: <b>${count} ta do'st</b>${checking > 0 ? ` · tekshiruvda: ${checking} ta` : ""}`);
  } else {
    lines.push(progressLine({ count, checking }, goal));
    lines.push(
      event === "left"
        ? "Faqat kanalda qolgan do'stlar hisoblanadi."
        : `Yana ${goal - count} ta do'st qoldi — ${escapeHtml(reward)} (${escapeHtml(price)}) sizniki bo'ladi. Havolangiz: /taklif`,
    );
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
  reward,
  price,
}: {
  goal: number;
  contact: string;
  fullName: string;
  code: string;
  reward: string;
  price: string;
}): string {
  return [
    `🏆 <b>Tabriklaymiz!</b> Sizning havolangiz orqali ${goal} ta do'stingiz kanalga qo'shildi.`,
    "",
    `${escapeHtml(reward)} (${escapeHtml(price)} qiymatida) olish uchun shu xabarni skrinshot qiling va ${escapeHtml(contact)} ga yuboring.`,
    "",
    `👤 ${escapeHtml(fullName)}`,
    `🆔 ${escapeHtml(code)}`,
  ].join("\n");
}

export type FriendRow = { name: string | null; username: string | null };
/** A friend still staying out the hold, with whole days to go (0: today). */
export type CheckingRow = FriendRow & { daysLeft: number };

/** A friend as the student would recognise them. */
export function friendName(friend: FriendRow): string {
  return friend.name?.trim() || (friend.username ? `@${friend.username}` : "Do'stingiz");
}

function friendLabel(friend: FriendRow): string {
  const handle = friend.username && friend.name?.trim() ? ` (@${friend.username})` : "";
  return escapeHtml(`${friendName(friend)}${handle}`);
}

/** The "📊 Natijam" reply. */
export function statsText({
  count,
  pending,
  goal,
  contact,
  friends,
  checking = [],
  left = 0,
  holdDays = 0,
  reward,
}: {
  count: number;
  /** Opened the link, not in the channel yet. */
  pending: number;
  goal: number;
  contact: string;
  /** Friends who count (the first few). */
  friends: FriendRow[];
  /** Friends in the channel who have not stayed long enough yet. */
  checking?: CheckingRow[];
  /** Friends who joined and then left. */
  left?: number;
  holdDays?: number;
  reward: string;
}): string {
  const lines = [
    "📊 <b>Taklif natijangiz</b>",
    "",
    `✅ Hisobga olingan do'stlar: <b>${progress(count, goal)}</b>`,
  ];
  if (checking.length > 0) {
    lines.push(`⏳ Tekshiruvda: ${checking.length} ta — kanalda ${holdDays} kun qolgach hisobga olinadi`);
  }
  if (pending > 0) lines.push(`🔗 Havolani ochgan, lekin hali qo'shilmaganlar: ${pending}`);
  if (left > 0) lines.push(`🚪 Kanaldan chiqib ketganlar: ${left} ta (hisobga olinmaydi)`);
  if (friends.length) {
    lines.push("", "Hisobga olinganlar:");
    friends.forEach((friend, i) => lines.push(`${i + 1}. ${friendLabel(friend)}`));
    if (count > friends.length) lines.push(`… va yana ${count - friends.length} ta`);
  }
  if (checking.length) {
    lines.push("", "Tekshiruvda:");
    checking.slice(0, 30).forEach((friend, i) =>
      lines.push(`${i + 1}. ${friendLabel(friend)} — ${friend.daysLeft > 0 ? `yana ${friend.daysLeft} kun` : "bugun"}`),
    );
    if (checking.length > 30) lines.push(`… va yana ${checking.length - 30} ta`);
  }
  if (holdDays > 0) lines.push("", holdRule(holdDays)!);
  lines.push(
    "",
    count >= goal
      ? `🏆 Maqsadga erishdingiz! ${escapeHtml(reward)} olish uchun natijangizni skrinshot qilib ${escapeHtml(contact)} ga yuboring.`
      : `Yana ${goal - count} ta do'st kerak — ${escapeHtml(reward)} sizni kutmoqda. Havolangizni ulashing: /taklif`,
  );
  return lines.join("\n");
}
