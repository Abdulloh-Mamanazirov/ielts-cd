import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  CAPTION_LIMIT,
  DEFAULT_REFERRAL_SETTINGS,
  friendJoinedText,
  goalReachedText,
  introShareCaption,
  introWelcomeCaption,
  mergeReferralSettings,
  normalizeContact,
  posterCaption,
  posterKeyboard,
  promoHtml,
  shareUrl,
  statsText,
  visibleLength,
  worstCaptionLength,
} from "./referral-settings";

describe("referral settings", () => {
  it("falls back to the defaults for anything malformed", () => {
    assert.deepEqual(mergeReferralSettings(null), DEFAULT_REFERRAL_SETTINGS);
    const merged = mergeReferralSettings({
      enabled: "yes",
      goal: 0,
      contact: "not a username!",
      repeatDays: 1.5,
      posterUrl: "https://elsewhere.example/p.jpg",
      text: "   ",
    });
    assert.deepEqual(merged, DEFAULT_REFERRAL_SETTINGS);
    assert.equal(mergeReferralSettings({ goal: 3, enabled: false }).goal, 3);
    assert.equal(mergeReferralSettings({ goal: 3, enabled: false }).enabled, false);
  });

  it("reads a Telegram username however it is written", () => {
    for (const input of ["@dn_ielts_manager", "dn_ielts_manager", "t.me/dn_ielts_manager", "https://t.me/dn_ielts_manager/"]) {
      assert.equal(normalizeContact(input), "@dn_ielts_manager", input);
    }
    assert.equal(normalizeContact("@ab"), null);
    assert.equal(normalizeContact("two words"), null);
  });
});

describe("referral messages", () => {
  const link = "https://t.me/dn_ielts_reg_bot?start=ref_Ab3dE9xQ";

  it("fits Telegram's caption limit with the default text, even at the worst", () => {
    assert.ok(worstCaptionLength(DEFAULT_REFERRAL_SETTINGS) <= CAPTION_LIMIT);
    const caption = posterCaption(DEFAULT_REFERRAL_SETTINGS, { count: 2, link });
    assert.ok(visibleLength(caption) <= CAPTION_LIMIT);
  });

  it("puts the progress and the student's own link at the bottom", () => {
    const caption = posterCaption(DEFAULT_REFERRAL_SETTINGS, { count: 2, link });
    assert.ok(caption.endsWith(`👇 Shaxsiy havolangiz:\n${link}`));
    assert.match(caption, /📊 Natijangiz: <b>2\/5<\/b>/);
    assert.match(posterCaption(DEFAULT_REFERRAL_SETTINGS, { count: 6, link }), /6\/5 ✅/);
  });

  it("fills in the placeholders, keeps **bold** and escapes the rest", () => {
    const html = promoHtml({
      text: "**Hi** {goal} → {contact}: {reward}, {price} <script> & co",
      goal: 3,
      contact: "@boss",
      reward: "1 yillik Premium",
      rewardPrice: "365 000 so'm",
    });
    assert.equal(html, "<b>Hi</b> 3 → @boss: 1 yillik Premium, 365 000 so'm &lt;script&gt; &amp; co");
    assert.equal(visibleLength(html), "Hi 3 → @boss: 1 yillik Premium, 365 000 so'm <script> & co".length);
    assert.doesNotMatch(promoHtml(DEFAULT_REFERRAL_SETTINGS), /\{goal\}|\{contact\}|\{reward\}|\{price\}|\*\*/);
  });

  it("leads with the year of Premium and the money it saves", () => {
    const html = promoHtml(DEFAULT_REFERRAL_SETTINGS);
    assert.match(html, /1 yillik Premiumni bepul oling/);
    assert.match(html, /<b>365 000 so'm tejaysiz!<\/b>/);
    assert.doesNotMatch(html, /kuniga/);
    assert.doesNotMatch(html, /cheksiz full mock/i);
    assert.match(html, /Typing darslar va mashqlar/);
    assert.match(html, /@DavronbekNabiev ga yuboring/);
  });

  it("offers the platform video under the poster, and captions it with the student's link", () => {
    assert.match(JSON.stringify(posterKeyboard(link)), /"callback_data":"intro_video"/);
    const share = introShareCaption({ link, reward: "1 yillik Premium", goal: 5 });
    assert.ok(share.endsWith(`👇 Havola:\n${link}`));
    assert.match(share, /5 ta do'st = 1 yillik Premium bepul/);
    const welcome = introWelcomeCaption({ needsJoin: true });
    assert.match(welcome, /Qo'shildim/);
    assert.doesNotMatch(introWelcomeCaption({ needsJoin: false }), /Qo'shildim/);
    for (const c of [share, welcome]) assert.ok(visibleLength(c) <= CAPTION_LIMIT);
  });

  it("shares the link through Telegram's own share sheet", () => {
    const url = new URL(shareUrl(link));
    assert.equal(url.origin + url.pathname, "https://t.me/share/url");
    assert.equal(url.searchParams.get("url"), link);
  });

  it("counts down to the goal, then congratulates once with the name and code", () => {
    const reward = { reward: "1 yillik Premium", price: "365 000 so'm" };
    assert.match(
      friendJoinedText({ friend: "Ali <b>", count: 3, goal: 5, ...reward }),
      /Ali &lt;b&gt;[^]*\n\n[^]*3\/5[^]*\nYana 2 ta do'st qoldi — 1 yillik Premium \(365 000 so'm\)/,
    );
    assert.match(friendJoinedText({ friend: "Ali", count: 7, goal: 5, ...reward }), /Jami: <b>7 ta do'st<\/b>/);
    const goal = goalReachedText({ goal: 5, contact: "@DavronbekNabiev", fullName: "Vali & Co", code: "Ab3dE9xQ", ...reward });
    assert.match(goal, /5 ta do'stingiz/);
    assert.match(goal, /1 yillik Premium \(365 000 so'm qiymatida\)/);
    assert.match(goal, /@DavronbekNabiev ga yuboring/);
    assert.match(goal, /Vali &amp; Co/);
    assert.match(goal, /Ab3dE9xQ/);
  });

  it("lists the friends who joined on the progress screen", () => {
    const text = statsText({
      count: 2,
      pending: 1,
      goal: 5,
      contact: "@m",
      friends: [
        { name: "Ali", username: "ali" },
        { name: null, username: "vali" },
      ],
      reward: "1 yillik Premium",
    });
    assert.match(text, /2\/5/);
    assert.match(text, /hali qo'shilmaganlar: 1/);
    assert.match(text, /1\. Ali \(@ali\)\n2\. @vali/);
    assert.match(text, /Yana 3 ta do'st kerak — 1 yillik Premium sizni kutmoqda/);
    assert.match(
      statsText({ count: 5, pending: 0, goal: 5, contact: "@m", friends: [], reward: "1 yillik Premium" }),
      /Maqsadga erishdingiz! 1 yillik Premium olish uchun/,
    );
  });
});
