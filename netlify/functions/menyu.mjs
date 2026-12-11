// Sayt menyuni shu manzildan oladi: /.netlify/functions/menyu
// Javobda jonli navbat va bot nomi ham bor (alohida so'rov yubormaslik uchun)
import { menyuniOl } from "../lib/menyu.mjs";
import { navbat, botNomi } from "../lib/telegram.mjs";

export default async () => {
  const { kafe, menyu, manba } = await menyuniOl();
  const [nv, bot] = await Promise.all([navbat(kafe.tayyorlashDaqiqa || 8), botNomi().catch(() => null)]);
  return new Response(JSON.stringify({ kafe: { ...kafe, bot }, menyu, manba, navbat: nv }), {
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "public, max-age=30" }
  });
};
