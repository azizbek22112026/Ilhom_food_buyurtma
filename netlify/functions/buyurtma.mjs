// Sahifadan kelgan buyurtmani tekshiradi, saqlaydi va Telegram guruhiga yuboradi.
// Narxlar mijozdan emas, menyu.json dan hisoblanadi — hech kim narxni o'zgartira olmaydi.
import { randomUUID } from "node:crypto";
import { menyuniOl } from "../lib/menyu.mjs";
import { kafeTop, kafeBilan, joriyToken, joriyChat, joriyKafe } from "../lib/kafelar.mjs";
import { telegram, tugmalar, HOLATLAR, pul, hozirgiVaqt, sanaKaliti, ochiqmi, ombor, umumiyOmbor, tgFoydalanuvchi, faolYangila } from "../lib/telegram.mjs";

const javob = (obyekt, status = 200) =>
  new Response(JSON.stringify(obyekt), { status, headers: { "Content-Type": "application/json" } });

const xato = (matn, status = 400) => javob({ ok: false, xato: matn }, status);

// To'lov chekini (rasm) buyurtma xabariga javob qilib yuborish
async function chekYubor(chek, chatId, izoh, javobId) {
  const fd = new FormData();
  fd.append("chat_id", chatId);
  fd.append("caption", izoh);
  if (javobId) fd.append("reply_parameters", JSON.stringify({ message_id: javobId }));
  fd.append("photo", new Blob([chek.baytlar], { type: chek.tur }), "chek." + chek.tur.split("/")[1]);
  try {
    const j = await fetch(`https://api.telegram.org/bot${joriyToken()}/sendPhoto`, { method: "POST", body: fd });
    return await j.json();
  } catch (e) {
    return { ok: false, description: String(e) };
  }
}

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
  const kafe = await kafeTop(new URL(req.url).searchParams.get("k") || "");
  if (!kafe) return xato("Kafe topilmadi", 404);
  if (kafe.toxtatilgan) return xato("Bu kafe hozir onlayn buyurtma qabul qilmayapti", 403);
  return kafeBilan(kafe, () => qabulQil(req));
};

async function qabulQil(req) {
  const BOT_TOKEN = joriyToken(), CHAT_ID = joriyChat();
  if (!BOT_TOKEN || !CHAT_ID) return xato("Bot hali sozlanmagan (bot tokeni yoki guruh ID yo'q)", 500);

  const data = await menyuniOl();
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
  // Mijozning joylashuvi (ixtiyoriy, faqat yetkazib berishda)
  let joy = null;
  if (usul === "yetkazish" && b.joy && typeof b.joy === "object") {
    const lat = Number(b.joy.lat), lon = Number(b.joy.lon);
    if (Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && !(lat === 0 && lon === 0)) {
      joy = { lat: +lat.toFixed(6), lon: +lon.toFixed(6), aniqlik: Math.min(Math.round(Number(b.joy.aniqlik) || 0), 100000) };
    }
  }
  if (usul === "yetkazish" && !manzil && !joy) return xato("Manzilni yozing yoki joylashuvingizni yuboring");

  // Karta orqali to'lovda chek majburiy (Sozlamalar varag'ida karta raqami bo'lsa)
  let chek = null;
  if (tolov === "karta" && k.karta) {
    const m = String(b.chek || "").match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
    if (!m) return xato("To'lov chekini (skrinshot) yuklang");
    const baytlar = Buffer.from(m[2], "base64");
    if (baytlar.length > 4 * 1024 * 1024) return xato("Chek rasmi juda katta, boshqa rasm tanlang");
    chek = { tur: m[1], baytlar };
  }

  // Savatni menyu bo'yicha tekshirish va hisoblash
  const barcha = data.menyu.flatMap(kat => kat.taomlar);
  const savat = (b.savat && typeof b.savat === "object") ? Object.entries(b.savat) : [];
  if (savat.length === 0) return xato("Savat bo'sh");
  if (savat.length > 40) return xato("Savatda juda ko'p taom");

  const taomlar = [];
  let summa = 0;
  for (const [id, soniXom] of savat) {
    const t = barcha.find(x => String(x.id) === String(id));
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
  if (usul === "yetkazish" && manzil) m += `📍 ${manzil}\n`;
  if (joy) {
    m += `🗺 Xarita${joy.aniqlik ? ` (±${joy.aniqlik} m)` : ""}: https://yandex.uz/maps/?pt=${joy.lon},${joy.lat}&z=17&l=map\n`;
  }
  m += `To'lov: ${tolov === "naqd" ? "💵 Naqd" : chek ? "💳 Karta — chek pastda ⬇️, tekshiring" : "💳 Karta"}\n`;
  if (izoh) m += `💬 ${izoh}\n`;

  const natija = await telegram("sendMessage", { chat_id: CHAT_ID, text: m, reply_markup: tugmalar() });
  if (!natija.ok) {
    console.error("Telegram xatosi:", natija.description);
    return xato("Buyurtmani yuborib bo'lmadi, birozdan keyin qayta urinib ko'ring", 502);
  }

  // To'lov cheki
  let chekXabar = null;
  if (chek) {
    const c = await chekYubor(chek, CHAT_ID, `💳 #${raqam} to'lov cheki · ${pul(jami)}`, natija.result?.message_id);
    chekXabar = c.result?.message_id || null;
    if (!c.ok) {
      console.error("Chek yuborilmadi:", c.description);
      await telegram("sendMessage", { chat_id: CHAT_ID, text: `⚠️ #${raqam} buyurtmaning to'lov chekini yuborib bo'lmadi. Mijozdan qayta so'rang.` });
    }
  }

  // Joylashuvni xaritadagi nuqta sifatida buyurtmaga javob qilib yuboramiz
  let joyXabar = null;
  if (joy) {
    const jx = await telegram("sendLocation", {
      chat_id: CHAT_ID, latitude: joy.lat, longitude: joy.lon,
      ...(natija.result?.message_id ? { reply_parameters: { message_id: natija.result.message_id } } : {})
    });
    joyXabar = jx.result?.message_id || null;
  }

  // Hisobot uchun saqlab qo'yamiz (mijozning shaxsiy ma'lumotlarisiz)
  // Mijoz buyurtmani kuzatishi uchun maxfiy kalit (faqat shu mijozda bo'ladi)
  const token = randomUUID().replace(/-/g, "");
  // Telegram ilovasi (Mini App) ichidan berilgan bo'lsa — holat haqida mijozga Telegram'da xabar yuboramiz
  const tgMijoz = tgFoydalanuvchi(b.tg);
  try {
    await ombor().setJSON(`kun/${sana}/${raqam}`, {
      raqam, vaqt: hozirgiVaqt(), taomlar, summa, yetkazish, jami, usul, tolov, holat: "yangi", joyXabar, chekXabar,
      token, xabar: natija.result?.message_id || null, mijozChat: tgMijoz ? tgMijoz.id : null
    });
    await ombor().setJSON(`kuzat/${token}`, { kalit: `kun/${sana}/${raqam}` });
    await faolYangila(`kun/${sana}/${raqam}`, "yangi");
  } catch (e) {
    console.error("Saqlash xatosi:", e);
  }

  if (tgMijoz) {
    // Umumiy botda mijoz keyin botga yozsa, qaysi kafe ekanini bilish uchun
    await umumiyOmbor().setJSON(`mijoz-kafe/${joriyToken().split(":")[0]}/${tgMijoz.id}`, { kod: joriyKafe()?.kod, vaqt: Date.now() }).catch(() => {});
    await telegram("sendMessage", { chat_id: tgMijoz.id,
      text: `🧾 #${raqam} buyurtmangiz qabul qilindi! Jami: ${pul(jami)}.\nHolati o'zgarganda shu yerda xabar beraman.` });
  }
  return javob({ ok: true, raqam, token, telegram: !!tgMijoz });
}
