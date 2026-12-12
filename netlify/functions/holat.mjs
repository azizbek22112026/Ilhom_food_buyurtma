// Mijoz buyurtmasining holatini ko'radi: /.netlify/functions/holat?t=KALIT
import { ombor } from "../lib/telegram.mjs";
import { kafeTop, kafeBilan } from "../lib/kafelar.mjs";

const javob = (obyekt, status = 200) => new Response(JSON.stringify(obyekt), {
  status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
});

export default async (req) => {
  const kafe = await kafeTop(new URL(req.url).searchParams.get("k") || "");
  if (!kafe) return javob({ ok: false, xato: "Kafe topilmadi" }, 404);
  return kafeBilan(kafe, () => ishla(req));
};

async function ishla(req) {
  const token = new URL(req.url).searchParams.get("t") || "";
  if (!/^[a-f0-9]{32}$/.test(token)) return javob({ ok: false, xato: "Noto'g'ri havola" }, 400);
  const o = ombor();
  const iz = await o.get(`kuzat/${token}`, { type: "json" });
  const b = iz && await o.get(iz.kalit, { type: "json" });
  if (!b || b.token !== token) return javob({ ok: false, xato: "Buyurtma topilmadi" }, 404);

  // Kuryer joylashuvi faqat "Yo'lda" holatida va oxirgi 15 daqiqada yangilangan bo'lsa ko'rsatiladi
  const k = b.kuryer;
  const kuryer = b.holat === "yolda" && k && Date.now() - k.vaqt < 15 * 60 * 1000
    ? { lat: k.lat, lon: k.lon, yangilandi: Math.round((Date.now() - k.vaqt) / 1000) } : null;

  return javob({
    ok: true, raqam: b.raqam, vaqt: b.vaqt, holat: b.holat, izoh: b.izoh || "",
    usul: b.usul, tolov: b.tolov, jami: b.jami, taomlar: b.taomlar, kuryer,
    baho: b.baho || null, telegram: !!b.mijozChat
  });
}
