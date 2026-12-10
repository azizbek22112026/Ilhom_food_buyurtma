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
  topshirildi: "🟢 Topshirildi",
  bekor: "❌ Bekor qilindi"
};

export function tugmalar() {
  return {
    inline_keyboard: [
      [{ text: "✅ Qabul", callback_data: "h:qabul" }, { text: "🍳 Tayyor", callback_data: "h:tayyor" }],
      [{ text: "🟢 Topshirildi", callback_data: "h:topshirildi" }, { text: "❌ Bekor", callback_data: "h:bekor" }]
    ]
  };
}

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

export async function kunlikHisobot(sana) {
  const o = ombor();
  const { blobs } = await o.list({ prefix: `kun/${sana}/` });
  const buyurtmalar = (await Promise.all(blobs.map(b => o.get(b.key, { type: "json" })))).filter(Boolean);

  const sarlavha = `📊 HISOBOT · ${sana.split("-").reverse().join(".")}`;
  if (buyurtmalar.length === 0) return `${sarlavha}\n\nBu kunda buyurtma bo'lmadi.`;

  const amalda = buyurtmalar.filter(b => b.holat !== "bekor");
  const bekor = buyurtmalar.length - amalda.length;
  const tushum = amalda.reduce((s, b) => s + b.jami, 0);
  const yetkazish = amalda.filter(b => b.usul === "yetkazish").length;
  const naqd = amalda.filter(b => b.tolov === "naqd").reduce((s, b) => s + b.jami, 0);
  const tugallanmagan = amalda.filter(b => b.holat !== "topshirildi").length;

  const taomlar = {};
  for (const b of amalda) for (const t of b.taomlar) taomlar[t.nomi] = (taomlar[t.nomi] || 0) + t.soni;
  const top = Object.entries(taomlar).sort((a, b) => b[1] - a[1]).slice(0, 5);

  let m = `${sarlavha}\n\n`;
  m += `🧾 Buyurtmalar: ${amalda.length} ta`;
  if (bekor) m += ` (+${bekor} ta bekor qilingan)`;
  m += `\n💰 Tushum: ${pul(tushum)}\n`;
  m += `   💵 Naqd: ${pul(naqd)}\n   💳 Karta: ${pul(tushum - naqd)}\n`;
  if (amalda.length) m += `📈 O'rtacha chek: ${pul(Math.round(tushum / amalda.length))}\n`;
  m += `🛵 Yetkazib berish: ${yetkazish} ta · 🏃 Olib ketish: ${amalda.length - yetkazish} ta\n`;
  if (top.length) {
    m += `\n🏆 Eng ko'p sotilgan:\n`;
    top.forEach(([nomi, soni], i) => { m += `${i + 1}. ${nomi} — ${soni} ta\n`; });
  }
  if (tugallanmagan) m += `\n⚠️ "Topshirildi" belgilanmagan: ${tugallanmagan} ta`;
  return m.trim();
}
