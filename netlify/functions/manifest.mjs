// Har bir kafe uchun telefonga o'rnatiladigan ilova ma'lumotlari: /.netlify/functions/manifest?k=KOD
// Ilova nomi kafe nomidan olinadi. Sozlamalar varag'ida "ikon" (512×512 PNG havolasi) bo'lsa — ikonka ham o'shaniki.
import { menyuniOl } from "../lib/menyu.mjs";
import { kafeTop, kafeBilan } from "../lib/kafelar.mjs";

const STANDART = [
  { src: "/ikonkalar/ikon-192.png", sizes: "192x192", type: "image/png" },
  { src: "/ikonkalar/ikon-512.png", sizes: "512x512", type: "image/png" },
  { src: "/ikonkalar/ikon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" }
];

export default async (req) => {
  const kafe = (await kafeTop(new URL(req.url).searchParams.get("k") || "")) || (await kafeTop(""));
  return kafeBilan(kafe, async () => {
    let nomi = kafe.nomi, ikon = null;
    try { const { kafe: k } = await menyuniOl(); nomi = k.nomi || nomi; ikon = k.ikon || null; } catch (e) {}
    nomi = String(nomi).replace(/_/g, " ").trim();
    const m = {
      id: `/${kafe.kod}`,
      name: `${nomi} — Buyurtma`,
      short_name: nomi.slice(0, 24),
      description: "Taom tanlang va buyurtma bering",
      lang: "uz",
      start_url: `/${kafe.kod}?ilova=1`,
      scope: "/",
      display: "standalone",
      orientation: "portrait",
      background_color: "#f7f3ef",
      theme_color: "#1c1410",
      icons: ikon ? [{ src: ikon, sizes: "512x512", type: "image/png", purpose: "any" }] : STANDART
    };
    return new Response(JSON.stringify(m), {
      headers: { "Content-Type": "application/manifest+json; charset=utf-8", "Cache-Control": "public, max-age=300" }
    });
  });
};
