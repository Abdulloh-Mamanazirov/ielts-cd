"use client";

import { useState } from "react";

import { FingerLegend, Keyboard } from "./Keyboard";

export function GuideView() {
  return (
    <>
      <div className="dnt-pagehead">
        <div>
          <h1>Qo&apos;llanma</h1>
          <p className="dnt-muted">Boshlashdan oldin 5 daqiqa ajratib o&apos;qib chiqing.</p>
        </div>
      </div>

      <div className="dnt-card">
        <h2 className="dnt-h2">Barmoqlar joylashuvi</h2>
        <p className="dnt-muted dnt-small" style={{ marginBottom: 14 }}>
          Har bir rang bitta barmoqqa tegishli. Barmoqlar doim asosiy qatorga qaytadi: chap qo&apos;l <kbd>A</kbd>{" "}
          <kbd>S</kbd> <kbd>D</kbd> <kbd>F</kbd>, o&apos;ng qo&apos;l <kbd>J</kbd> <kbd>K</kbd> <kbd>L</kbd>{" "}
          <kbd>;</kbd>. <kbd>F</kbd> va <kbd>J</kbd> dagi kichik bo&apos;rtiqlar barmoqlaringizga yo&apos;l
          ko&apos;rsatadi.
        </p>
        <Keyboard />
        <FingerLegend />
      </div>

      <div className="dnt-grid2">
        <div className="dnt-card">
          <h2 className="dnt-h2">Oltin qoidalar</h2>
          <ol className="dnt-ol">
            <li>
              <b>Klaviaturaga qaramang.</b>{" "}Qiyin bo&apos;lsa, qo&apos;llaringiz ustini mato bilan yoping.
            </li>
            <li>
              <b>Avval aniqlik, keyin tezlik.</b> 95% aniqlik bilan yozmaguningizcha tezlashmang.
            </li>
            <li>
              <b>Har kuni mashq qiling.</b> Kuniga 20 daqiqa haftasiga bir marta 2 soat mashq qilishdan samaraliroq.
            </li>
            <li>
              <b>To&apos;g&apos;ri o&apos;tiring.</b>{" "}Bel tik, yelkalar bo&apos;sh, tirsaklar 90°, bilaklar havoda
              turadi. Ekran ko&apos;z darajasida bo&apos;lsin.
            </li>
            <li>
              <b>Birinchi haftadagi pasayish normal holat.</b>{" "}Ko&apos;r usulga o&apos;tganda tezlik vaqtincha tushadi.
              3-haftadan keyin u eski tezligingizdan oshib ketadi.
            </li>
          </ol>
        </div>
        <div className="dnt-card">
          <h2 className="dnt-h2">IELTS CD uchun foydali tugmalar</h2>
          <ul className="dnt-keys">
            {[
              [["Ctrl", "C"], " / ", ["Ctrl", "V"], "nusxa olish va qo'yish"],
              [["Ctrl", "X"], "", null, "gapni kesib, boshqa joyga ko'chirish"],
              [["Ctrl", "Z"], "", null, "oxirgi amalni bekor qilish"],
              [["Shift", "←", "→"], "", null, "harflab belgilash"],
              [["Ctrl", "Shift", "→"], "", null, "so'zlab belgilash"],
              [["Ctrl", "Backspace"], "", null, "butun so'zni o'chirish"],
              [["Home"], " / ", ["End"], "qator boshiga yoki oxiriga o'tish"],
            ].map(([a, sep, b, text]) => (
              <li key={text as string}>
                <span>
                  <Combo keys={a as string[]} />
                  {sep as string}
                  {b && <Combo keys={b as string[]} />}
                </span>
                {text as string}
              </li>
            ))}
          </ul>
          <p className="dnt-small dnt-muted">
            Imtihon ekranida so&apos;zlar soni avtomatik ko&apos;rsatiladi, shuning uchun ularni sanashga vaqt
            sarflamang.
          </p>
        </div>
      </div>

      <div className="dnt-grid2">
        <div className="dnt-card">
          <h2 className="dnt-h2">Dastur qanday ishlaydi</h2>
          <ul className="dnt-ul">
            <li>
              Har kuni <b>bitta yangi dars</b> ochiladi. Darsni tugatish uchun ko&apos;rsatilgan aniqlik va tezlik bilan
              kerakli marta muvaffaqiyatli yozish kerak.
            </li>
            <li>
              Har haftaning 7-kuni <b>test kuni</b>. Test natijasi haftalik maqsad bilan solishtiriladi.
            </li>
            <li>
              Darsni tugatgach, <b>Hisobot</b> bo&apos;limidagi kartani o&apos;qituvchingizga yuboring.
            </li>
            <li>
              Qo&apos;shimcha mashq uchun <b>Erkin mashq</b> bo&apos;limidan foydalaning.
            </li>
            <li>Natijalaringiz hisobingizda saqlanadi, istalgan kompyuterdan davom etishingiz mumkin.</li>
          </ul>
        </div>
        <div className="dnt-card">
          <h2 className="dnt-h2">Atamalar</h2>
          <ul className="dnt-ul">
            <li>
              <b>WPM</b> (words per minute): bir daqiqada yozilgan so&apos;zlar soni. Har 5 ta to&apos;g&apos;ri belgi 1
              so&apos;z deb hisoblanadi.
            </li>
            <li>
              <b>Aniqlik</b>: to&apos;g&apos;ri bosilgan tugmalar ulushi. Xatoni tuzatsangiz ham, xato bosish hisobga
              olinadi.
            </li>
            <li>
              <b>Xom tezlik</b>: xatolar bilan birga hisoblangan tezlik.
            </li>
            <li>
              <b>IELTS uchun kerakli tezlik</b>: 60 daqiqada 400+ so&apos;z yozish uchun 35–40 WPM yetarli. 50+ WPM esa
              rejalash va tekshirishga ko&apos;proq vaqt qoldiradi.
            </li>
          </ul>
          <p className="dnt-small dnt-muted" style={{ marginTop: 12 }}>
            Savollar bo&apos;lsa: Davronbek Nabiev · Telegram: @DN_IELTS
          </p>
        </div>
      </div>
    </>
  );
}

function Combo({ keys }: { keys: string[] }) {
  return (
    <>
      {keys.map((k, i) => (
        <span key={k}>
          {i > 0 && (k === "→" && keys[i - 1] === "←" ? " " : "+")}
          <kbd>{k}</kbd>
        </span>
      ))}
    </>
  );
}

/** Instructor only: checks a report card a student sent. */
export function VerifyView() {
  const [form, setForm] = useState({ name: "", day: "", value: "", date: "", code: "" });
  const [out, setOut] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  const check = async () => {
    const day = parseInt(form.day, 10);
    if (!form.name.trim() || !day || !form.value.trim() || !form.date.trim() || !form.code.trim()) {
      setOut({ ok: false, text: "Barcha maydonlarni to'ldiring." });
      return;
    }
    setBusy(true);
    try {
      const response = await fetch("/api/typing/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: form.name, day, value: form.value, date: form.date, code: form.code }),
      });
      const data = (await response.json().catch(() => ({}))) as { ok?: boolean };
      if (!response.ok) setOut({ ok: false, text: "Tekshirib bo'lmadi." });
      else
        setOut(
          data.ok
            ? { ok: true, text: "Kod to'g'ri: natija haqiqiy." }
            : { ok: false, text: "Kod mos kelmadi: ma'lumotlar o'zgartirilgan bo'lishi mumkin." },
        );
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="dnt-pagehead">
        <div>
          <h1>Hisobot kodini tekshirish</h1>
          <p className="dnt-muted">O&apos;qituvchi uchun: o&apos;quvchi yuborgan kartadagi ma&apos;lumotlarni kiriting.</p>
        </div>
      </div>
      <div className="dnt-card dnt-verify">
        <label>
          Ism familiya
          <input type="text" autoComplete="off" value={form.name} onChange={set("name")} />
        </label>
        <label>
          Kun raqami (1–42)
          <input type="text" inputMode="numeric" autoComplete="off" value={form.day} onChange={set("day")} />
        </label>
        <label>
          Kartadagi asosiy natija (WPM yoki so&apos;zlar soni)
          <input type="text" inputMode="numeric" autoComplete="off" value={form.value} onChange={set("value")} />
        </label>
        <label>
          Sana (KK.OO.YYYY)
          <input type="text" placeholder="27.11.2026" autoComplete="off" value={form.date} onChange={set("date")} />
        </label>
        <label>
          Tekshiruv kodi
          <input type="text" placeholder="XXXX-XXXX" autoComplete="off" value={form.code} onChange={set("code")} />
        </label>
        <div className="dnt-row">
          <button className="dnt-btn dnt-btn-pri" type="button" disabled={busy} onClick={() => void check()}>
            Tekshirish
          </button>
          {out && <span className={`dnt-verify-out ${out.ok ? "ok" : "bad"}`}>{out.text}</span>}
        </div>
      </div>
    </>
  );
}
