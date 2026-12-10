// Har kuni Toshkent vaqti bilan 23:30 da guruhga kunlik hisobot yuboradi.
// Vaqtni o'zgartirish: pastdagi schedule qatori UTC vaqtida yoziladi (Toshkent = UTC + 5).
//   "30 18 * * *"  →  har kuni 23:30 Toshkent vaqti
import { telegram, sanaKaliti, kunlikHisobot } from "../lib/telegram.mjs";

export default async () => {
  if (!process.env.BOT_TOKEN || !process.env.CHAT_ID) return;
  let matn;
  try { matn = await kunlikHisobot(sanaKaliti()); }
  catch (e) { matn = "Kunlik hisobotni tayyorlab bo'lmadi: " + e.message; }
  await telegram("sendMessage", { chat_id: process.env.CHAT_ID, text: matn });
};

export const config = { schedule: "30 18 * * *" };
