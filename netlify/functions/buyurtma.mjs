// Sahifadan kelgan buyurtmani tekshiradi, saqlaydi va Telegram guruhiga yuboradi.
// Narxlar mijozdan emas, menyu.json dan hisoblanadi — hech kim narxni o'zgartira olmaydi.
import data from "../../menyu.json";
import { telegram, tugmalar, HOLATLAR, pul, hozirgiVaqt, sanaKaliti, ochiqmi, ombor } from "../lib/telegram.mjs";

const javob = (obyekt, status = 200) =>
  new Response(JSON.stringify(obyekt), { status, headers: { "Content-Type": "application/json" } });

const xato = (matn, status = 400) => javob({ ok: false, xato: matn }, status);

// Har kuni #001 dan boshlanadi
async function keyingiRaqam(sana) {
  try {
    const o = ombor();
    const kalit = `hisoblagich/${sana}`;
    const n = (Number(await o.get(kalit)) || 0) + 1;
    await o.set(kalit, String(n));
    return String(n).padStart(3, "0");
  } catch (e) {
    console.error("Hisoblagich xatosi:", e);
    return "T" + String(Date.now()).slice(-5);   // ombor ishlamasa ham buyurtma yo'qolmasin
  }
}

export default async (req) => {
  if (req.method !== "POST") return xato("Faqat POST so'rov qabul qilinadi", 405);

  const { BOT_TOKEN, CHAT_ID } = process.env;
  if (!BOT_TOKEN || !CHAT_ID) return xato("Bot hali sozlanmagan (BOT_TOKEN yoki CHAT_ID yo'q)", 500);

  const k = data.kafe;
  if (!ochiqmi(k)) return xato(`Hozir yopiqmiz. Ish vaqti: ${k.ochilish} – ${k.yopilish}`, 403);

  let b;
  try { b = await req.json(); } catch { return xato("Noto'g'ri so'rov"); }

  const matnOl = (v, max) => String(v ?? "").trim().slice(0, max);
  const ism = matnOl(b.ism, 60);
  const telefon = matnOl(b.telefon, 30);
  const manzil = matnOl(b.manzil, 200);
  const izoh = matnOl(b.izoh, 300);
  const usul = b.usul === "olib" ? "olib" : "yetkazish";
  const tolov = b.tolov === "karta" ? "karta" : "naqd";

  if (!ism) return xato("Ismingizni kiriting");
  if (telefon.replace(/\D/g, "").length < 9) return xato("Telefon raqamni to'liq kiriting");
  if (usul === "yetkazish" && !manzil) return xato("Manzilni kiriting");

  // Savatni menyu bo'yicha tekshirish va hisoblash
  const barcha = data.menyu.flatMap(kat => kat.taomlar);
  const savat = (b.savat && typeof b.savat === "object") ? Object.entries(b.savat) : [];
  if (savat.length === 0) return xato("Savat bo'sh");
  if (savat.length > 40) return xato("Savatda juda ko'p taom");

  const taomlar = [];
  let summa = 0;
  for (const [id, soniXom] of savat) {
    const t = barcha.find(x => x.id === Number(id));
    const soni = Number(soniXom);
    if (!t || !Number.isInteger(soni) || soni < 1 || soni > 50) return xato("Savatda xato bor, sahifani yangilang");
    summa += t.narx * soni;
    taomlar.push({ nomi: t.nomi, soni, narx: t.narx });
  }

  let yetkazish = 0;
  if (usul === "yetkazish") {
    const bepul = k.bepulYetkazishDan > 0 && summa >= k.bepulYetkazishDan;
    yetkazish = bepul ? 0 : k.yetkazishNarxi;
  }
  const jami = summa + yetkazish;

  const sana = sanaKaliti();
  const raqam = await keyingiRaqam(sana);

  let m = `🧾 BUYURTMA #${raqam} · ${hozirgiVaqt()}\n`;
  m += `Holat: ${HOLATLAR.yangi}\n\n`;
  m += taomlar.map(t => `• ${t.nomi} × ${t.soni} = ${pul(t.narx * t.soni)}`).join("\n") + "\n\n";
  m += `Taomlar: ${pul(summa)}\n`;
  if (usul === "yetkazish") m += `Yetkazish: ${yetkazish === 0 ? "Bepul" : pul(yetkazish)}\n`;
  m += `💰 JAMI: ${pul(jami)}\n\n`;
  m += `${usul === "yetkazish" ? "🛵 Yetkazib berish" : "🏃 Olib ketish"}\n`;
  m += `👤 ${ism}\n📞 ${telefon}\n`;
  if (usul === "yetkazish") m += `📍 ${manzil}\n`;
  m += `To'lov: ${tolov === "naqd" ? "💵 Naqd" : "💳 Karta"}\n`;
  if (izoh) m += `💬 ${izoh}\n`;

  const natija = await telegram("sendMessage", { chat_id: CHAT_ID, text: m, reply_markup: tugmalar() });
  if (!natija.ok) {
    console.error("Telegram xatosi:", natija.description);
    return xato("Buyurtmani yuborib bo'lmadi, birozdan keyin qayta urinib ko'ring", 502);
  }

  // Hisobot uchun saqlab qo'yamiz (mijozning shaxsiy ma'lumotlarisiz)
  try {
    await ombor().setJSON(`kun/${sana}/${raqam}`, {
      raqam, vaqt: hozirgiVaqt(), taomlar, summa, yetkazish, jami, usul, tolov, holat: "yangi"
    });
  } catch (e) {
    console.error("Saqlash xatosi:", e);
  }

  return javob({ ok: true, raqam });
};
