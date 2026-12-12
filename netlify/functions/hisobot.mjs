// Har kuni Toshkent vaqti bilan 23:30 da har bir kafening guruhiga kunlik hisobot yuboradi.
// Vaqtni o'zgartirish: pastdagi schedule qatori UTC vaqtida yoziladi (Toshkent = UTC + 5).
//   "30 18 * * *"  →  har kuni 23:30 Toshkent vaqti
import { telegram, sanaKaliti, kunlikHisobot, kunniOl } from "../lib/telegram.mjs";
import { kafelar, kafeBilan, joriyToken, joriyChat } from "../lib/kafelar.mjs";

export default async () => {
  for (const kafe of await kafelar()) {
    if (kafe.toxtatilgan) continue;
    await kafeBilan(kafe, async () => {
      if (!joriyToken() || !joriyChat()) return;
      let matn;
      try { matn = await kunlikHisobot(sanaKaliti()); }
      catch (e) { matn = "Kunlik hisobotni tayyorlab bo'lmadi: " + e.message; }
      await telegram("sendMessage", { chat_id: joriyChat(), text: matn });
      // 2 kun oldingi kunni tez o'qiladigan yig'maga o'tkazib qo'yamiz
      try { await kunniOl(sanaKaliti(new Date(Date.now() - 2 * 86400000))); } catch (e) {}
    }).catch(e => console.error(kafe.kod, "hisobot xatosi:", e));
  }
};

export const config = { schedule: "30 18 * * *" };
