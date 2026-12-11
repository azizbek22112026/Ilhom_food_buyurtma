// Barcha funksiyalar ishlatadigan umumiy yordamchilar
import { getStore } from "@netlify/blobs";

export async function telegram(metod, parametrlar) {
  try {
    const javob = await fetch(`https://api.telegram.org/bot${process.env.BOT_TOKEN}/${metod}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(parametrlar)
    });
    return await javob.json();
  } catch (e) {
    return { ok: false, description: String(e) };
  }
}

export const HOLATLAR = {
  yangi: "🟡 Yangi",
  qabul: "✅ Qabul qilindi",
  tayyor: "🍳 Tayyor",
  yolda: "🛵 Yo'lda",
  topshirildi: "🟢 Topshirildi",
  bekor: "❌ Bekor qilindi"
};

export function tugmalar() {
  return {
    inline_keyboard: [
      [{ text: "✅ Qabul", callback_data: "h:qabul" }, { text: "🍳 Tayyor", callback_data: "h:tayyor" }, { text: "🛵 Yo'lda", callback_data: "h:yolda" }],
      [{ text: "🟢 Topshirildi", callback_data: "h:topshirildi" }, { text: "❌ Bekor", callback_data: "h:bekor" }]
    ]
  };
}

// Bekor qilishning tayyor sabablari (mijoz shu matnni ko'radi)
export const BEKOR_SABABLARI = {
  tugadi: "Afsuski, buyurtmadagi mahsulot tugab qoldi",
  uzoq: "Afsuski, bu manzilga yetkazib bera olmaymiz",
  javob: "Siz bilan telefon orqali bog'lana olmadik",
  band: "Hozir buyurtmalar juda ko'p, qabul qila olmaymiz"
};

export const pul = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " ") + " so'm";

/* ---------- Toshkent vaqti ---------- */
const TZ = "Asia/Tashkent";

export const hozirgiVaqt = (sana = new Date()) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(sana);

// "2026-12-10" ko'rinishida
export const sanaKaliti = (sana = new Date()) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(sana);

const daqiqa = soat => {
  const [s, d] = String(soat).split(":").map(Number);
  return s * 60 + (d || 0);
};

// Ish vaqti ichidami? Tungi ish vaqti ham ishlaydi (masalan 10:00 – 02:00)
export function ochiqmi(kafe, sana = new Date()) {
  if (!kafe.ochilish || !kafe.yopilish) return true;
  const hozir = daqiqa(hozirgiVaqt(sana));
  const o = daqiqa(kafe.ochilish), y = daqiqa(kafe.yopilish);
  if (o === y) return true;                       // 24 soat ochiq
  return o < y ? (hozir >= o && hozir < y) : (hozir >= o || hozir < y);
}

/* ---------- Buyurtmalar ombori ---------- */
export const ombor = () => getStore("buyurtmalar");

/* ---------- Sanalar ---------- */
const KUN_MS = 86400000;
const sanaQosh = (sana, kun) => new Date(Date.parse(sana + "T12:00:00Z") + kun * KUN_MS).toISOString().slice(0, 10);
export const sanaKorinish = sana => sana.split("-").reverse().join(".");
function sanalar(boshi, oxiri) {
  const r = [];
  for (let s = boshi; s <= oxiri; s = sanaQosh(s, 1)) r.push(s);
  return r;
}
function oylar(boshi, oxiri) {
  const r = new Set();
  for (let s = boshi; s <= oxiri; s = sanaQosh(s, 1)) r.add(s.slice(0, 7));
  return [...r];
}
async function guruhlab(royxat, n, fn) {            // bir vaqtda n tadan so'rov
  const natija = [];
  for (let i = 0; i < royxat.length; i += n) natija.push(...await Promise.all(royxat.slice(i, i + n).map(fn)));
  return natija;
}

/* ---------- Davr bo'yicha buyurtmalarni o'qish ----------
   Har bir buyurtma "kun/SANA/RAQAM" da saqlanadi. Tez o'qish uchun o'tgan kunlar
   "kunlik/SANA" ga bitta yig'ma bo'lib yoziladi (birinchi so'ralganda yoki tungi hisobotda). */
export async function kunniOl(sana, kalitlar) {
  const o = ombor();
  const bugun = sanaKaliti();
  const eski = sana <= sanaQosh(bugun, -2);          // holati endi o'zgarmaydigan kunlar
  if (eski) {
    const yigma = await o.get(`kunlik/${sana}`, { type: "json" });
    if (yigma) return yigma;
  }
  if (!kalitlar) kalitlar = (await o.list({ prefix: `kun/${sana}/` })).blobs.map(b => b.key);
  const qatorlar = (await guruhlab(kalitlar, 25, k => o.get(k, { type: "json" }))).filter(Boolean)
    .map(b => ({ ...b, sana })).sort((a, b) => String(a.raqam).localeCompare(String(b.raqam)));
  if (eski) await o.setJSON(`kunlik/${sana}`, qatorlar).catch(() => {});
  return qatorlar;
}

export async function davrniOl(boshi, oxiri) {
  const o = ombor();
  // Qaysi kunlarda buyurtma bo'lganini oyma-oy bilib olamiz
  const kunKalitlari = {};
  await guruhlab(oylar(boshi, oxiri), 6, async oy => {
    const { blobs } = await o.list({ prefix: `kun/${oy}` });
    for (const b of blobs) {
      const sana = b.key.split("/")[1];
      if (sana >= boshi && sana <= oxiri) (kunKalitlari[sana] ||= []).push(b.key);
    }
  });
  const kunlar = Object.keys(kunKalitlari).sort();
  const natija = await guruhlab(kunlar, 20, sana => kunniOl(sana, kunKalitlari[sana]));
  return natija.flat();
}

/* ---------- Hisobot matni ---------- */
export function hisobotMatni(buyurtmalar, boshi, oxiri) {
  const birKun = boshi === oxiri;
  const sarlavha = `📊 HISOBOT · ${birKun ? sanaKorinish(boshi) : sanaKorinish(boshi) + " — " + sanaKorinish(oxiri)}`;
  if (buyurtmalar.length === 0) return `${sarlavha}\n\nBu davrda buyurtma bo'lmadi.`;

  const amalda = buyurtmalar.filter(b => b.holat !== "bekor");
  const bekor = buyurtmalar.length - amalda.length;
  const tushum = amalda.reduce((s, b) => s + b.jami, 0);
  const yetkazish = amalda.filter(b => b.usul === "yetkazish").length;
  const naqd = amalda.filter(b => b.tolov === "naqd").reduce((s, b) => s + b.jami, 0);
  const tugallanmagan = amalda.filter(b => b.holat !== "topshirildi").length;

  const taomlar = {};
  for (const b of amalda) for (const t of b.taomlar) {
    const x = (taomlar[t.nomi] ||= { soni: 0, summa: 0 });
    x.soni += t.soni; x.summa += t.soni * t.narx;
  }
  const top = Object.entries(taomlar).sort((a, b) => b[1].soni - a[1].soni).slice(0, birKun ? 5 : 10);

  let m = `${sarlavha}\n\n`;
  m += `🧾 Buyurtmalar: ${amalda.length} ta`;
  if (bekor) m += ` (+${bekor} ta bekor qilingan)`;
  m += `\n💰 Tushum: ${pul(tushum)}\n`;
  m += `   💵 Naqd: ${pul(naqd)}\n   💳 Karta: ${pul(tushum - naqd)}\n`;
  if (amalda.length) m += `📈 O'rtacha chek: ${pul(Math.round(tushum / amalda.length))}\n`;
  m += `🛵 Yetkazib berish: ${yetkazish} ta · 🏃 Olib ketish: ${amalda.length - yetkazish} ta\n`;

  if (!birKun) {
    const kunlik = {};
    for (const b of amalda) { const k = (kunlik[b.sana] ||= { soni: 0, summa: 0 }); k.soni++; k.summa += b.jami; }
    const kunlar = Object.keys(kunlik).sort();
    m += `📅 Ishlagan kunlar: ${kunlar.length} · o'rtacha kuniga ${pul(Math.round(tushum / Math.max(kunlar.length, 1)))}\n`;
    if (kunlar.length && kunlar.length <= 31) {
      m += `\nKunlar bo'yicha:\n`;
      for (const k of kunlar) m += `${sanaKorinish(k).slice(0, 5)} — ${kunlik[k].soni} ta · ${pul(kunlik[k].summa)}\n`;
    }
  }
  if (top.length) {
    m += `\n🏆 Eng ko'p sotilgan:\n`;
    top.forEach(([nomi, x], i) => { m += `${i + 1}. ${nomi} — ${x.soni} ta (${pul(x.summa)})\n`; });
  }
  if (tugallanmagan) m += `\n⚠️ "Topshirildi" belgilanmagan: ${tugallanmagan} ta`;
  return m.trim();
}

/* ---------- Excel uchun fayl (CSV, ";" bilan — Excel to'g'ridan-to'g'ri ochadi) ---------- */
export function hisobotCsv(buyurtmalar) {
  const holatNomi = { yangi: "Yangi", qabul: "Qabul qilindi", tayyor: "Tayyor", yolda: "Yo'lda", topshirildi: "Topshirildi", bekor: "Bekor qilindi" };
  const k = v => { const t = String(v ?? ""); return /[;"\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
  const qatorlar = [["Sana", "Vaqt", "Raqam", "Holat", "Taomlar", "Taomlar summasi", "Yetkazish", "Jami", "Usul", "To'lov", "Izoh"]];
  for (const b of buyurtmalar) qatorlar.push([
    sanaKorinish(b.sana), b.vaqt, "#" + b.raqam, holatNomi[b.holat] || b.holat,
    b.taomlar.map(t => `${t.nomi} × ${t.soni}`).join(", "),
    b.summa, b.yetkazish, b.jami,
    b.usul === "yetkazish" ? "Yetkazib berish" : "Olib ketish",
    b.tolov === "karta" ? "Karta" : "Naqd",
    b.izoh || ""
  ]);
  return "﻿" + qatorlar.map(q => q.map(k).join(";")).join("\r\n") + "\r\n";
}

export async function faylYubor(chatId, nom, matn, izoh) {
  const fd = new FormData();
  fd.append("chat_id", chatId);
  if (izoh) fd.append("caption", izoh);
  fd.append("document", new Blob([matn], { type: "text/csv" }), nom);
  try {
    const j = await fetch(`https://api.telegram.org/bot${process.env.BOT_TOKEN}/sendDocument`, { method: "POST", body: fd });
    return await j.json();
  } catch (e) { return { ok: false, description: String(e) }; }
}

/* ---------- "/hisobot ..." buyrug'idagi davrni tushunish ---------- */
export const HISOBOT_YORDAM =
`📊 Hisobot buyruqlari:
/hisobot — bugun
/hisobot kecha
/hisobot 15.12.2026 — bitta kun
/hisobot 12.2026 — butun oy
/hisobot 2026 — butun yil
/hisobot 01.12.2026-15.12.2026 — oraliq
/hisobot hafta — oxirgi 7 kun
/hisobot oy — shu oy boshidan

Har bir hisobot bilan Excel fayl ham keladi. Eng ko'pi 3 yillik davr.`;

export function davrniTushun(matn) {
  const bugun = sanaKaliti();
  const arg = matn.replace(/^\/hisobot(@\w+)?/i, "").trim().toLowerCase().replace(/\s+/g, "");
  const kun = (d, m, y) => {
    const s = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    const t = new Date(s + "T12:00:00Z");
    return isNaN(t) || t.toISOString().slice(0, 10) !== s ? null : s;
  };
  const birSana = t => {
    let m;
    if ((m = t.match(/^(\d{1,2})[./](\d{1,2})[./](\d{4})$/))) return kun(m[1], m[2], m[3]);
    if ((m = t.match(/^(\d{1,2})[./](\d{1,2})$/))) return kun(m[1], m[2], bugun.slice(0, 4));
    if ((m = t.match(/^(\d{4})-(\d{2})-(\d{2})$/))) return kun(m[3], m[2], m[1]);
    return null;
  };
  let boshi, oxiri, m;
  if (!arg || arg === "bugun") boshi = oxiri = bugun;
  else if (arg === "kecha") boshi = oxiri = sanaQosh(bugun, -1);
  else if (arg === "hafta") { boshi = sanaQosh(bugun, -6); oxiri = bugun; }
  else if (arg === "oy") { boshi = bugun.slice(0, 8) + "01"; oxiri = bugun; }
  else if (arg === "yordam" || arg === "help") return { yordam: true };
  else if ((m = arg.match(/^(\d{4})$/))) { boshi = `${m[1]}-01-01`; oxiri = `${m[1]}-12-31`; }
  else if ((m = arg.match(/^(\d{1,2})[./](\d{4})$/)) && +m[1] >= 1 && +m[1] <= 12) {
    boshi = `${m[2]}-${m[1].padStart(2, "0")}-01`;
    oxiri = sanaQosh(sanaQosh(boshi, 32).slice(0, 8) + "01", -1);
  }
  else if (arg.includes("-") && !/^\d{4}-\d{2}-\d{2}$/.test(arg)) {
    const [a, b] = arg.split(/[-–—]/); boshi = birSana(a); oxiri = birSana(b);
  }
  else boshi = oxiri = birSana(arg);

  if (!boshi || !oxiri) return { xato: "Sanani tushunmadim. Masalan: /hisobot 15.12.2026\n\n" + HISOBOT_YORDAM };
  if (boshi > oxiri) [boshi, oxiri] = [oxiri, boshi];
  if (oxiri > bugun) oxiri = bugun;
  if (boshi > bugun) return { xato: "Bu sana hali kelmagan." };
  const chegara = sanaQosh(bugun, -1096);
  if (boshi < chegara) return { xato: "Hisobot eng ko'pi bilan oxirgi 3 yil uchun olinadi." };
  return { boshi, oxiri };
}

// Tungi avtomatik hisobot uchun (eskicha nom saqlanadi)
export async function kunlikHisobot(sana) {
  return hisobotMatni(await kunniOl(sana), sana, sana);
}
