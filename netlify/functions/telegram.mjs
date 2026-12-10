// Telegram shu manzilga xabar beradi:
//  - guruhda buyurtma tugmasi bosilsa, "Holat:" qatori yangilanadi
//  - guruhga /hisobot@botnomi yozilsa, bugungi hisobot yuboriladi (/hisobot kecha — kechagisi)
import { telegram, tugmalar, HOLATLAR, hozirgiVaqt, sanaKaliti, ombor, kunlikHisobot } from "../lib/telegram.mjs";

const ok = () => new Response("ok");

async function holatniSaqla(xabar, holat) {
  try {
    const raqam = (xabar.text || "").match(/#(\w+)/)?.[1];
    if (!raqam) return;
    const sana = sanaKaliti(new Date(xabar.date * 1000));
    const kalit = `kun/${sana}/${raqam}`;
    const o = ombor();
    const b = await o.get(kalit, { type: "json" });
    if (b) { b.holat = holat; await o.setJSON(kalit, b); }
  } catch (e) {
    console.error("Holatni saqlash xatosi:", e);
  }
}

export default async (req) => {
  // Faqat haqiqiy Telegram so'rovlari (maxfiy so'z orqali tekshiriladi)
  if (!process.env.WEBHOOK_SECRET ||
      req.headers.get("x-telegram-bot-api-secret-token") !== process.env.WEBHOOK_SECRET) {
    return new Response("Ruxsat yo'q", { status: 401 });
  }

  let yangilanish;
  try { yangilanish = await req.json(); } catch { return ok(); }

  const msg = yangilanish.message;

  /* ---------- Mijoz botga yozsa: "Buyurtma berish" tugmasi ---------- */
  if (msg && msg.chat?.type === "private") {
    const sayt = new URL(req.url).origin;
    const ism = msg.from?.first_name ? `, ${msg.from.first_name}` : "";
    await telegram("sendMessage", {
      chat_id: msg.chat.id,
      text: `Assalomu alaykum${ism}! 👋\n\nMenyuni ochib, taom tanlang va buyurtma bering. Buyurtmangiz darhol oshxonaga yetib boradi.`,
      reply_markup: { inline_keyboard: [[{ text: "🍔 Menyu va buyurtma", web_app: { url: sayt } }]] }
    });
    return ok();
  }

  /* ---------- /hisobot buyrug'i ---------- */
  if (msg && typeof msg.text === "string" && msg.text.startsWith("/hisobot")) {
    if (String(msg.chat.id) !== String(process.env.CHAT_ID)) return ok();
    const kecha = /kecha/i.test(msg.text);
    const sana = sanaKaliti(new Date(Date.now() - (kecha ? 86400000 : 0)));
    let matn;
    try { matn = await kunlikHisobot(sana); } catch (e) { matn = "Hisobotni tayyorlab bo'lmadi: " + e.message; }
    await telegram("sendMessage", { chat_id: msg.chat.id, text: matn });
    return ok();
  }

  /* ---------- Holat tugmalari ---------- */
  const q = yangilanish.callback_query;
  if (!q || !q.message || typeof q.data !== "string" || !q.data.startsWith("h:")) return ok();
  if (String(q.message.chat.id) !== String(process.env.CHAT_ID)) return ok();

  const holat = q.data.slice(2);
  if (!HOLATLAR[holat]) return ok();

  const kim = q.from?.first_name || "Xodim";
  const yangiQator = `Holat: ${HOLATLAR[holat]} — ${kim}, ${hozirgiVaqt()}`;
  const matn = (q.message.text || "")
    .split("\n")
    .map(qator => qator.startsWith("Holat:") ? yangiQator : qator)
    .join("\n");

  const parametrlar = { chat_id: q.message.chat.id, message_id: q.message.message_id, text: matn };
  // Topshirilgan yoki bekor qilingan buyurtmada tugmalar olib tashlanadi
  if (holat !== "topshirildi" && holat !== "bekor") parametrlar.reply_markup = tugmalar();

  await telegram("editMessageText", parametrlar);
  await telegram("answerCallbackQuery", { callback_query_id: q.id, text: HOLATLAR[holat] });
  await holatniSaqla(q.message, holat);
  return ok();
};
