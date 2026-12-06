"use client";

import { useRef, useState, useTransition } from "react";

import { updateReferralSettings } from "@/app/admin/actions";
import {
  CAPTION_LIMIT,
  DEFAULT_POSTER_URL,
  DEFAULT_REFERRAL_TEXT,
  posterCaption,
  type ReferralSettings,
  worstCaptionLength,
} from "@/lib/telegram/referral-settings";
import { cn } from "@/lib/utils";

const SAMPLE_LINK = "https://t.me/dn_ielts_reg_bot?start=ref_Ab3dE9xQ";

/**
 * The referral programme in the Telegram bot: the poster and text a student
 * gets with their invite link, how many friends earn the reward, and
 * who the screenshot goes to. The preview is what a student sees.
 */
export function ReferralSettingsEditor({ initial }: { initial: ReferralSettings }) {
  const [settings, setSettings] = useState<ReferralSettings>(initial);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [pending, start] = useTransition();
  const fileInput = useRef<HTMLInputElement>(null);

  const save = (next: ReferralSettings, previous: ReferralSettings) => {
    setMessage(null);
    setError(null);
    start(async () => {
      const result = await updateReferralSettings(next);
      if (result.ok) setMessage(result.message);
      else {
        setSettings(previous);
        setError(result.error);
      }
    });
  };

  const upload = async (file: File | undefined) => {
    if (!file) return;
    setMessage(null);
    setError(null);
    setUploading(true);
    try {
      const form = new FormData();
      form.append("image", file);
      form.append("slug", "referral-poster");
      const response = await fetch("/api/admin/images", { method: "POST", body: form });
      const data = await response.json();
      if (!response.ok) setError(data?.error ?? "Upload failed.");
      else {
        setSettings((current) => ({ ...current, posterUrl: data.url }));
        setMessage("Poster uploaded. Press Save to start using it.");
      }
    } catch {
      setError("Could not reach the server.");
    } finally {
      setUploading(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  };

  const length = worstCaptionLength(settings);
  const field =
    "mt-1.5 w-full rounded-lg bg-surface-alt px-3 py-2 text-sm text-ink outline-none focus:ring-2 focus:ring-brand-blue/30";

  return (
    <section className="rounded-xl bg-white p-6 shadow-[0_1px_2px_rgba(11,17,32,.08)]">
      <h2 className="text-sm font-bold text-ink">Referral programme (Telegram bot)</h2>
      <p className="mt-1.5 max-w-[70ch] text-[13px] leading-relaxed text-ink-muted">
        The bot sends each student a poster with their own invite link: after they register, when they
        sign in or open the dashboard (at most once every few days), and whenever they send /taklif. A
        friend counts when they open the link, were not in the channel before, and join it (and stay for
        the days set below, if any); a friend who leaves stops counting, and the student is told. When enough friends
        count, the bot tells the student to send a screenshot; you then grant the reward in Students,
        where each student shows how many friends they invited.
      </p>

      <div className="mt-5 flex items-start justify-between gap-6 border-b border-rule pb-4">
        <div className="max-w-[56ch]">
          <p className="text-sm font-semibold text-ink">Programme running</p>
          <p className="mt-1 text-[13px] leading-relaxed text-ink-muted">
            {settings.enabled
              ? "Posters go out and friends who open a link are counted."
              : "Off: no posters, and new link visits are not recorded."}
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={settings.enabled}
          aria-label="Programme running"
          disabled={pending}
          onClick={() => {
            const next = { ...settings, enabled: !settings.enabled };
            const previous = settings;
            setSettings(next);
            save(next, previous);
          }}
          className={cn(
            "relative mt-0.5 h-7 w-12 flex-none rounded-full transition disabled:opacity-60",
            settings.enabled ? "bg-ok" : "bg-ink/20",
          )}
        >
          <span
            aria-hidden
            className={cn(
              "absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all",
              settings.enabled ? "left-6" : "left-1",
            )}
          />
        </button>
      </div>

      <form
        className="mt-4 grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]"
        onSubmit={(e) => {
          e.preventDefault();
          save(settings, initial);
        }}
      >
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <label className="block text-[13px] font-semibold text-ink">
              Friends needed
              <input
                className={field}
                type="number"
                min={1}
                max={50}
                value={settings.goal}
                onChange={(e) => setSettings({ ...settings, goal: Number(e.target.value) })}
              />
              <span className="mt-1 block text-xs font-normal text-ink-subtle">
                For the reward. The default poster says 5.
              </span>
            </label>
            <label className="block text-[13px] font-semibold text-ink">
              Screenshots go to
              <input
                className={field}
                value={settings.contact}
                autoComplete="off"
                onChange={(e) => setSettings({ ...settings, contact: e.target.value })}
              />
              <span className="mt-1 block text-xs font-normal text-ink-subtle">
                A Telegram username, e.g. @DavronbekNabiev.
              </span>
            </label>
            <label className="block text-[13px] font-semibold text-ink">
              Reward
              <input
                className={field}
                value={settings.reward}
                autoComplete="off"
                onChange={(e) => setSettings({ ...settings, reward: e.target.value })}
              />
              <span className="mt-1 block text-xs font-normal text-ink-subtle">
                As the bot names it: {"{reward}"}. The poster says 1 yillik.
              </span>
            </label>
            <label className="block text-[13px] font-semibold text-ink">
              What it would cost
              <input
                className={field}
                value={settings.rewardPrice}
                autoComplete="off"
                onChange={(e) => setSettings({ ...settings, rewardPrice: e.target.value })}
              />
              <span className="mt-1 block text-xs font-normal text-ink-subtle">
                The saving the ad leads with: {"{price}"}.
              </span>
            </label>
            <label className="block text-[13px] font-semibold text-ink">
              Repeat the poster every
              <span className="mt-1.5 flex items-center gap-2">
                <input
                  className={cn(field, "mt-0")}
                  type="number"
                  min={1}
                  max={90}
                  value={settings.repeatDays}
                  onChange={(e) => setSettings({ ...settings, repeatDays: Number(e.target.value) })}
                />
                <span className="text-[13px] font-normal text-ink-muted">days</span>
              </span>
              <span className="mt-1 block text-xs font-normal text-ink-subtle">
                On sign-in or opening the dashboard.
              </span>
            </label>
            <label className="block text-[13px] font-semibold text-ink">
              Friends must stay
              <span className="mt-1.5 flex items-center gap-2">
                <input
                  className={cn(field, "mt-0")}
                  type="number"
                  min={0}
                  max={30}
                  value={settings.holdDays}
                  onChange={(e) => setSettings({ ...settings, holdDays: Number(e.target.value) })}
                />
                <span className="text-[13px] font-normal text-ink-muted">days</span>
              </span>
              <span className="mt-1 block text-xs font-normal text-ink-subtle">
                In the channel before they count. 0 (the default) counts them at once. The poster never
                mentions it; the bot&apos;s messages about each friend do.
              </span>
            </label>
          </div>

          <label className="block text-[13px] font-semibold text-ink">
            Text under the poster (Uzbek)
            <textarea
              className={cn(field, "min-h-[300px] font-sans leading-relaxed")}
              value={settings.text}
              onChange={(e) => setSettings({ ...settings, text: e.target.value })}
            />
            <span className="mt-1 flex flex-wrap justify-between gap-2 text-xs font-normal text-ink-subtle">
              <span>
                <code>**bold**</code> for bold; <code>{"{goal}"}</code>, <code>{"{contact}"}</code>,{" "}
                <code>{"{reward}"}</code> and <code>{"{price}"}</code> are filled in. The student&apos;s progress
                and link are added at the bottom.
              </span>
              <span className={cn("tabular-nums", length > CAPTION_LIMIT && "font-bold text-bad")}>
                {length} / {CAPTION_LIMIT}
              </span>
            </span>
          </label>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={pending || uploading}
              className="rounded-lg bg-ink px-4 py-2 text-sm font-bold text-white transition hover:bg-ink/85 disabled:opacity-60"
            >
              {pending ? "Saving…" : "Save"}
            </button>
            <button
              type="button"
              onClick={() => setSettings({ ...settings, text: DEFAULT_REFERRAL_TEXT })}
              className="rounded-lg bg-surface-alt px-4 py-2 text-sm font-bold text-ink-muted transition hover:bg-ink/10"
            >
              Restore the original text
            </button>
          </div>
          {message && <p className="text-[13px] font-bold text-ok">{message}</p>}
          {error && <p className="text-[13px] font-bold text-bad">{error}</p>}
        </div>

        {/* What a student receives in Telegram. */}
        <div>
          <p className="text-[13px] font-semibold text-ink">Preview</p>
          <div className="mt-1.5 overflow-hidden rounded-xl bg-[#e7f0f7] p-3">
            <div className="overflow-hidden rounded-xl bg-white shadow-[0_1px_2px_rgba(11,17,32,.12)]">
              {/* eslint-disable-next-line @next/next/no-img-element -- an uploaded poster of any size */}
              <img src={settings.posterUrl} alt="Referral poster" className="block w-full" />
              <div
                className="whitespace-pre-wrap break-words px-3 py-2.5 text-[13px] leading-snug text-ink [&_b]:font-bold"
                // Our own escaped text with <b> added: see promoHtml.
                dangerouslySetInnerHTML={{
                  __html: posterCaption(settings, { count: 2, link: SAMPLE_LINK }),
                }}
              />
            </div>
            <div className="mt-1 grid gap-1">
              <span className="rounded-lg bg-white/70 py-1.5 text-center text-[12.5px] font-semibold text-[#2481cc]">
                📤 Do&apos;stlarga yuborish
              </span>
              <span className="rounded-lg bg-white/70 py-1.5 text-center text-[12.5px] font-semibold text-[#2481cc]">
                📊 Natijam
              </span>
            </div>
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            <input
              ref={fileInput}
              type="file"
              accept="image/jpeg,image/png"
              className="hidden"
              onChange={(e) => upload(e.target.files?.[0])}
            />
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileInput.current?.click()}
              className="rounded-lg bg-surface-alt px-3 py-1.5 text-[12px] font-bold text-ink-muted transition hover:bg-ink/10 disabled:opacity-60"
            >
              {uploading ? "Uploading…" : "Upload a new poster"}
            </button>
            {settings.posterUrl !== DEFAULT_POSTER_URL && (
              <button
                type="button"
                onClick={() => setSettings({ ...settings, posterUrl: DEFAULT_POSTER_URL })}
                className="rounded-lg bg-surface-alt px-3 py-1.5 text-[12px] font-bold text-ink-muted transition hover:bg-ink/10"
              >
                Use the original poster
              </button>
            )}
          </div>
          <p className="mt-1 text-xs text-ink-subtle">JPEG or PNG, portrait (4:5) works best in Telegram.</p>
        </div>
      </form>
    </section>
  );
}
