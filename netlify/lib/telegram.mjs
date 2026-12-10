// Ikkala funksiya ishlatadigan umumiy yordamchilar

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

export const hozirgiVaqt = () =>
  new Date().toLocaleTimeString("en-GB", { timeZone: "Asia/Tashkent", hour: "2-digit", minute: "2-digit" });
