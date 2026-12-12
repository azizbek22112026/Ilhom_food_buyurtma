// Admin panel uchun ma'lumot: /.netlify/functions/admin   (sahifa: /admin.html)
//   GET  — barcha kafelar, bugungi va shu oydagi buyurtmalar, tushum
//   POST { kod, holat: "toxtatilgan" | "faol" | null } — kafeni to'xtatish / yoqish
// Parol "X-Parol" sarlavhasida yuboriladi (Netlify'dagi ADMIN_PAROL).
import { timingSafeEqual, createHash } from "node:crypto";
import { kafelar, kafeTop, kafeBilan, kafeTokeni, ozBotimi, kafeHolatiniOzgartir } from "../lib/kafelar.mjs";
import { kunniOl, davrniOl, sanaKaliti, botNomi } from "../lib/telegram.mjs";

const json = (o, status = 200) => new Response(JSON.stringify(o), {
  status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
});
const xesh = s => createHash("sha256").update(String(s)).digest();
const parolTogri = p => !!process.env.ADMIN_PAROL && timingSafeEqual(xesh(p || ""), xesh(process.env.ADMIN_PAROL));

function yigindi(royxat) {
  const amalda = royxat.filter(b => b.holat !== "bekor");
  return {
    soni: amalda.length,
    tushum: amalda.reduce((s, b) => s + (Number(b.jami) || 0), 0),
    bekor: royxat.length - amalda.length
  };
}

async function kafeMalumoti(kafe, sayt) {
  return kafeBilan(kafe, async () => {
    const bugun = sanaKaliti();
    const oyBoshi = bugun.slice(0, 8) + "01";
    const natija = {
      kod: kafe.kod, nomi: kafe.nomi, asosiy: kafe.asosiy,
      toxtatilgan: kafe.toxtatilgan, holatManba: kafe.holatManba,
      havola: `${sayt}/${kafe.kod}`,
      botTuri: ozBotimi(kafe) ? "oz" : "umumiy",
      guruh: !!kafe.chat, tokenBor: !!kafeTokeni(kafe)
    };
    try {
      const [bugungi, oylik, bot] = await Promise.all([
        kunniOl(bugun), davrniOl(oyBoshi, bugun), botNomi().catch(() => null)
      ]);
      natija.bot = bot;
      natija.bugun = yigindi(bugungi);
      natija.oy = yigindi(oylik);
      natija.faol = bugungi.filter(b => !["topshirildi", "bekor"].includes(b.holat)).length;
      const oxirgi = bugungi.length ? bugungi[bugungi.length - 1] : (oylik.length ? oylik[oylik.length - 1] : null);
      natija.oxirgi = oxirgi ? { sana: oxirgi.sana, vaqt: oxirgi.vaqt } : null;
    } catch (e) {
      natija.xato = "Ma'lumotni o'qib bo'lmadi: " + e.message;
    }
    return natija;
  });
}

export default async (req) => {
  if (!process.env.ADMIN_PAROL) return json({ ok: false, xato: "Netlify'da ADMIN_PAROL sozlanmagan" }, 500);
  if (!parolTogri(req.headers.get("x-parol"))) return json({ ok: false, xato: "Parol noto'g'ri" }, 401);
  const sayt = new URL(req.url).origin;

  if (req.method === "POST") {
    let d;
    try { d = await req.json(); } catch { return json({ ok: false, xato: "Noto'g'ri so'rov" }, 400); }
    const kafe = await kafeTop(String(d.kod || ""));
    if (!kafe || !d.kod) return json({ ok: false, xato: "Kafe topilmadi" }, 404);
    const holat = d.holat === "toxtatilgan" || d.holat === "faol" ? d.holat : null;
    await kafeHolatiniOzgartir(kafe.kod, holat);
    return json({ ok: true });
  }

  const royxat = await kafelar();
  const malumot = [];
  for (let i = 0; i < royxat.length; i += 5)                 // bir vaqtda 5 tadan kafe
    malumot.push(...await Promise.all(royxat.slice(i, i + 5).map(k => kafeMalumoti(k, sayt))));
  return json({ ok: true, sana: sanaKaliti(), sayt, kafelar: malumot });
};
