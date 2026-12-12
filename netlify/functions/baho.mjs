// Mijoz saytdagi kuzatish sahifasidan baho qoldiradi: POST /.netlify/functions/baho  { t, baho, izoh }
import { ombor, bahoniSaqla } from "../lib/telegram.mjs";
import { kafeTop, kafeBilan } from "../lib/kafelar.mjs";

const javob = (obyekt, status = 200) => new Response(JSON.stringify(obyekt), {
  status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
});

export default async (req) => {
  if (req.method !== "POST") return javob({ ok: false, xato: "Faqat POST" }, 405);
  let d;
  try { d = await req.json(); } catch { return javob({ ok: false, xato: "Noto'g'ri so'rov" }, 400); }
  const token = String(d.t || "");
  const baho = Number(d.baho);
  if (!/^[a-f0-9]{32}$/.test(token) || !Number.isInteger(baho) || baho < 1 || baho > 5) return javob({ ok: false, xato: "Noto'g'ri ma'lumot" }, 400);

  const kafe = await kafeTop(new URL(req.url).searchParams.get("k") || "");
  if (!kafe) return javob({ ok: false, xato: "Kafe topilmadi" }, 404);
  return kafeBilan(kafe, async () => {
  const iz = await ombor().get(`kuzat/${token}`, { type: "json" });
  const b = iz && await ombor().get(iz.kalit, { type: "json" });
  if (!b || b.token !== token) return javob({ ok: false, xato: "Buyurtma topilmadi" }, 404);
  if (b.holat !== "topshirildi") return javob({ ok: false, xato: "Baho faqat topshirilgan buyurtmaga qo'yiladi" }, 400);
  if (b.baho) return javob({ ok: false, xato: "Siz allaqachon baho bergansiz" }, 409);

  await bahoniSaqla(iz.kalit, baho, String(d.izoh || "").trim().slice(0, 300) || null);
  return javob({ ok: true });
  });
};
