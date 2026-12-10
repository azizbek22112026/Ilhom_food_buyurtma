// Telegram shu manzilga xabar beradi: guruhda kimdir buyurtma tugmasini bossa,
// buyurtmadagi "Holat:" qatori yangilanadi.
import { telegram, tugmalar, HOLATLAR, hozirgiVaqt } from "../lib/telegram.mjs";

const ok = () => new Response("ok");

export default async (req) => {
  // Faqat haqiqiy Telegram so'rovlari (maxfiy so'z orqali tekshiriladi)
  if (!process.env.WEBHOOK_SECRET ||
      req.headers.get("x-telegram-bot-api-secret-token") !== process.env.WEBHOOK_SECRET) {
    return new Response("Ruxsat yo'q", { status: 401 });
  }

  let yangilanish;
  try { yangilanish = await req.json(); } catch { return ok(); }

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
  return ok();
};
