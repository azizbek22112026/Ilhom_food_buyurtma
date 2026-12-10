// Sayt menyuni shu manzildan oladi: /.netlify/functions/menyu
import { menyuniOl } from "../lib/menyu.mjs";

export default async () => {
  const { kafe, menyu, manba } = await menyuniOl();
  // "manba" ichidagi jadval havolalari mijozga yuborilmaydi
  const { manba: _m, ...ochiqKafe } = kafe;
  return new Response(JSON.stringify({ kafe: ochiqKafe, menyu, manba }), {
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "public, max-age=30" }
  });
};
