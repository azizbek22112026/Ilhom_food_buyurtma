// Boshqaruv: barcha botlarni saytga ulaydi va har bir kafening holatini tekshiradi.
// Ochish: https://SAYT.netlify.app/.netlify/functions/ulash?parol=ADMIN_PAROL
// Yangi kafe qo'shgandan keyin (yoki bot tokeni o'zgarganda) shu sahifani bir marta oching.
import { kafelar, kafeTokeni, ozBotimi, tokenNomi } from "../lib/kafelar.mjs";

const matn = (t, status = 200) => new Response(t, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });

async function tg(token, metod, p = {}) {
  try {
    const j = await fetch(`https://api.telegram.org/bot${token}/${metod}`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(p)
    });
    return await j.json();
  } catch (e) { return { ok: false, description: String(e) }; }
}

const YANGILANISHLAR = ["message", "edited_message", "callback_query"];

export default async (req) => {
  const url = new URL(req.url);
  if (!process.env.ADMIN_PAROL || url.searchParams.get("parol") !== process.env.ADMIN_PAROL)
    return matn("Ruxsat yo'q. Manzil oxiriga ?parol=... qo'shing (Netlify'dagi ADMIN_PAROL).", 401);
  const sir = process.env.WEBHOOK_SECRET;
  if (!sir || !/^[A-Za-z0-9_-]{1,256}$/.test(sir))
    return matn("WEBHOOK_SECRET yo'q yoki noto'g'ri. Faqat lotin harf, raqam, _ va - ishlating.", 500);

  const sayt = url.origin;
  const q = [`📋 KAFELAR HOLATI · ${sayt}`, ""];

  // Umumiy bot
  const umumiy = process.env.BOT_TOKEN;
  if (umumiy) {
    const me = await tg(umumiy, "getMe");
    const wh = me.ok ? await tg(umumiy, "setWebhook", { url: `${sayt}/.netlify/functions/telegram`, secret_token: sir, allowed_updates: YANGILANISHLAR }) : me;
    q.push(me.ok ? `🤖 Umumiy bot: @${me.result.username} — ${wh.ok ? "✅ ulandi" : "❌ " + wh.description}` : `🤖 Umumiy bot: ❌ BOT_TOKEN noto'g'ri (${me.description})`);
  } else q.push("🤖 Umumiy bot: ⚠️ BOT_TOKEN yo'q — o'z boti bo'lmagan kafelar ishlamaydi");
  q.push("");

  for (const kafe of await kafelar()) {
    q.push(`━━ ${kafe.nomi} (${kafe.kod})${kafe.asosiy ? " · asosiy" : ""}`);
    q.push(`   🔗 ${sayt}/${kafe.kod}`);
    if (kafe.toxtatilgan) q.push("   ⏸ To'xtatilgan — buyurtma qabul qilinmaydi");

    const token = kafeTokeni(kafe);
    if (ozBotimi(kafe)) {
      const me = await tg(token, "getMe");
      if (!me.ok) q.push(`   🤖 O'z boti: ❌ ${tokenNomi(kafe)} noto'g'ri (${me.description})`);
      else {
        const wh = await tg(token, "setWebhook", { url: `${sayt}/.netlify/functions/telegram?k=${kafe.kod}`, secret_token: sir, allowed_updates: YANGILANISHLAR });
        await tg(token, "setChatMenuButton", { menu_button: { type: "web_app", text: "🍔 Menyu", web_app: { url: `${sayt}/${kafe.kod}` } } });
        q.push(`   🤖 O'z boti: @${me.result.username} — ${wh.ok ? "✅ ulandi" : "❌ " + wh.description}`);
      }
    } else if (kafe.bot) q.push(`   🤖 ⚠️ ${tokenNomi(kafe)} topilmadi — hozircha umumiy bot ishlatiladi`);
    else q.push("   🤖 Umumiy bot");

    if (!kafe.chat) q.push("   👥 Guruh: ⚠️ guruh ID yozilmagan — buyurtmalar hech qayerga bormaydi");
    else if (!token) q.push("   👥 Guruh: ⚠️ bot tokeni yo'q");
    else {
      const ch = await tg(token, "getChat", { chat_id: kafe.chat });
      q.push(ch.ok ? `   👥 Guruh: ✅ «${ch.result.title}»` : `   👥 Guruh: ❌ bot guruhda yo'q yoki ID noto'g'ri (${kafe.chat})`);
    }
    q.push("");
  }
  q.push("Ro'yxat manbasi: " + (process.env.KAFELAR_JADVAL ? "Google jadval (KAFELAR_JADVAL)" : "kafelar.json fayli"));
  return matn(q.join("\n"));
};
