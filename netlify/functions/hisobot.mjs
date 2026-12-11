// Har kuni Toshkent vaqti bilan 23:30 da guruhga kunlik hisobot yuboradi.
// Vaqtni o'zgartirish: pastdagi schedule qatori UTC vaqtida yoziladi (Toshkent = UTC + 5).
//   "30 18 * * *"  →  har kuni 23:30 Toshkent vaqti
import { telegram, sanaKaliti, kunlikHisobot, kunniOl } from "../lib/telegram.mjs";

export default async () => {
  if (!process.env.BOT_TOKEN || !process.env.CHAT_ID) return;
  let matn;
  try { matn = await kunlikHisobot(sanaKaliti()); }
  catch (e) { matn = "Kunlik hisobotni tayyorlab bo'lmadi: " + e.message; }
  await telegram("sendMessage", { chat_id: process.env.CHAT_ID, text: matn });
  // 2 kun oldingi kunni tez o'qiladigan yig'maga o'tkazib qo'yamiz
  try { await kunniOl(sanaKaliti(new Date(Date.now() - 2 * 86400000))); } catch (e) {}
};

export const config = { schedule: "30 18 * * *" };
