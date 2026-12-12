// Sayt menyuni shu manzildan oladi: /.netlify/functions/menyu?k=KAFE_KODI
// Javobda jonli navbat va bot nomi ham bor (alohida so'rov yubormaslik uchun)
import { menyuniOl } from "../lib/menyu.mjs";
import { navbat, botNomi } from "../lib/telegram.mjs";
import { kafeTop, kafeBilan } from "../lib/kafelar.mjs";

const json = (obyekt, status = 200, kesh = "public, max-age=30") => new Response(JSON.stringify(obyekt), {
  status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": kesh }
});

export default async (req) => {
  const kafe = await kafeTop(new URL(req.url).searchParams.get("k") || "");
  if (!kafe) return json({ ok: false, topilmadi: true, xato: "Bunday kafe topilmadi" }, 404, "no-store");
  if (kafe.toxtatilgan) return json({ ok: false, toxtatilgan: true, kafe: { nomi: kafe.nomi, kod: kafe.kod } }, 200, "no-store");

  return kafeBilan(kafe, async () => {
    const { kafe: k, menyu, manba } = await menyuniOl();
    const [nv, bot] = await Promise.all([navbat(k.tayyorlashDaqiqa || 8), botNomi().catch(() => null)]);
    return json({ kafe: { ...k, bot }, menyu, manba, navbat: nv });
  });
};
