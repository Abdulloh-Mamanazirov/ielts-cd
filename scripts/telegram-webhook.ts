import "dotenv/config";

/**
 * Points the bot at this server, or shows where it currently points.
 *
 *   npm run telegram:webhook -- --set           webhook, command menu, profile text
 *   npm run telegram:webhook -- --set --drop    the same, discarding queued updates
 *   npm run telegram:webhook -- --info
 *   npm run telegram:webhook -- --delete
 *
 * `chat_member` updates are what tell the bot someone joined or left the
 * channel (it has to be an administrator there), which is how a friend who
 * joins through a referral link counts even if they never come back to tap
 * "Qo'shildim".
 *
 * Reads TELEGRAM_BOT_TOKEN, NEXT_PUBLIC_SITE_URL and TELEGRAM_WEBHOOK_SECRET
 * from the environment — the token is never passed on the command line, where
 * it would land in shell history.
 */

const token = process.env.TELEGRAM_BOT_TOKEN;
const site = process.env.NEXT_PUBLIC_SITE_URL;
const secret = process.env.TELEGRAM_WEBHOOK_SECRET;

if (!token) {
  console.error("TELEGRAM_BOT_TOKEN is not set. Add it to .env first.");
  process.exit(1);
}

const mode = process.argv.includes("--delete")
  ? "delete"
  : process.argv.includes("--info")
    ? "info"
    : "set";

async function api(method: string, body?: unknown) {
  const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: body ? "POST" : "GET",
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  return response.json();
}

async function main() {
  if (mode === "info") {
    const info = await api("getWebhookInfo");
    console.log(JSON.stringify(info, null, 2));
    return;
  }

  if (mode === "delete") {
    console.log(JSON.stringify(await api("deleteWebhook", {}), null, 2));
    return;
  }

  if (!site) {
    console.error("NEXT_PUBLIC_SITE_URL is not set.");
    process.exit(1);
  }
  if (!secret) {
    console.error(
      "TELEGRAM_WEBHOOK_SECRET is not set. Generate one with `openssl rand -hex 24`\n" +
        "and add it to .env — without it anyone who guesses the URL can post updates.",
    );
    process.exit(1);
  }

  const result = await api("setWebhook", {
    url: `${site}/api/telegram/webhook`,
    secret_token: secret,
    allowed_updates: ["message", "callback_query", "chat_member"],
    // Re-pointing a running bot keeps what students sent meanwhile; --drop is
    // for a first setup, when the queue holds nothing worth answering.
    drop_pending_updates: process.argv.includes("--drop"),
  });

  console.log(JSON.stringify(result, null, 2));
  console.log(`\nWebhook -> ${site}/api/telegram/webhook`);

  // The menu next to the message box, and the text a new user sees before
  // pressing Start — in Uzbek, like the bot.
  const profile = await Promise.all([
    api("setMyCommands", {
      commands: [
        { command: "start", description: "Boshlash va ro'yxatdan o'tish" },
        { command: "login", description: "Shaxsiy kabinetga kirish havolasi" },
        { command: "taklif", description: "Do'stlarni taklif qilish — Premium sovg'a" },
      ],
    }),
    api("setMyDescription", { description: DESCRIPTION }),
    api("setMyShortDescription", { short_description: SHORT_DESCRIPTION }),
  ]);
  console.log("Commands, description, short description:", profile.map((r) => r.ok).join(", "));
}

const DESCRIPTION = [
  "DN IELTS (dn-ielts.uz) — Davronbek Nabievning IELTS platformasi.",
  "",
  "Parolsiz, bir bosishda shaxsiy kabinetingizga kirasiz: kompyuterda topshiriladigan IELTS mock testlari, darhol band ball va har bir javob tahlili.",
  "",
  "🎁 Do'stlaringizni taklif qiling va 1 yillik Premium oling!",
  "",
  "Boshlash uchun /start ni bosing.",
].join("\n");

const SHORT_DESCRIPTION =
  "Davronbek Nabievning IELTS platformasi: mock testlar va darhol band ball. Do'stlarni taklif qilib Premium oling!";

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
