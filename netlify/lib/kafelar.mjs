// Kafelar ro'yxati — hamma kafelar shu yerdan boshqariladi.
//
// Ro'yxat manbasi (birinchisi ishlaydi):
//   1) Netlify'dagi KAFELAR_JADVAL o'zgaruvchisi — Google jadvalning CSV havolasi (deploysiz o'zgaradi)
//   2) kafelar.json fayli (repo ichida)
//   3) hech biri bo'lmasa — eski usul: bitta kafe, BOT_TOKEN va CHAT_ID bilan
//
// Ustunlar: kod | nomi | menyu | sozlamalar | chat_id | bot | holat | ombor
//   kod        — sayt manzili: sayt.netlify.app/kod  (faqat kichik lotin harf, raqam va "-", 2–20 belgi)
//   chat_id    — xodimlar guruhining ID'si (birinchi kafeda bo'sh bo'lsa, CHAT_ID olinadi)
//   bot        — bo'sh = umumiy bot (BOT_TOKEN). "ALI" deb yozilsa — o'z boti, tokeni BOT_TOKEN_ALI da
//   holat      — "to'xtatilgan" yozilsa, sayt buyurtma qabul qilmaydi (masalan, to'lov qilinmasa)
//   ombor      — odatda bo'sh qoldiriladi
//
// Birinchi qatordagi kafe — asosiy: sayt bosh sahifasi (sayt.netlify.app) shu kafeni ochadi.
import { AsyncLocalStorage } from "node:async_hooks";
import { getStore } from "@netlify/blobs";
import royxatFayli from "../../kafelar.json";
import zaxira from "../../menyu.json";
import { csvOqi } from "./csv.mjs";

const KESH_MS = 60 * 1000;
let kesh = null, keshVaqti = 0;

export const KOD_SHAKLI = /^[a-z0-9-]{2,20}$/;
const sarlavha = s => s.trim().toLowerCase().replace(/[‘’ʻʼ`']/g, "").replace(/[\s_]+/g, "");

function tozala(x, i) {
  const kod = String(x.kod ?? "").trim().toLowerCase();
  if (!KOD_SHAKLI.test(kod)) return null;
  const bot = String(x.bot ?? "").trim().toUpperCase().replace(/[^A-Z0-9_]/g, "");
  const holat = String(x.holat ?? "").trim().toLowerCase();
  const k = {
    kod,
    nomi: String(x.nomi ?? "").trim() || kod,
    menyu: String(x.menyu ?? "").trim(),
    sozlamalar: String(x.sozlamalar ?? "").trim(),
    chat: String(x.chat_id ?? x.chat ?? "").trim(),
    bot,
    toxtatilgan: /^(to.?xtatilgan|toxtatilgan|stop|off|yopiq|o.?chiq)$/i.test(holat),
    asosiy: i === 0,
    ombor: String(x.ombor ?? "").trim()
  };
  if (k.asosiy) {
    // Asosiy kafe eski sozlamalarni meros oladi — mavjud buyurtmalar va hisobotlar saqlanib qoladi
    k.menyu ||= zaxira.manba?.menyu || "";
    k.sozlamalar ||= zaxira.manba?.sozlamalar || "";
    k.chat ||= String(process.env.CHAT_ID || "");
    k.ombor ||= "buyurtmalar";
  }
  k.ombor ||= `buyurtmalar-${kod}`;
  return k;
}

function royxatQur(qatorlar) {
  const korilgan = new Set();
  const kodi = x => String(x?.kod ?? "").trim().toLowerCase();
  return qatorlar
    .filter(x => KOD_SHAKLI.test(kodi(x)) && !korilgan.has(kodi(x)) && korilgan.add(kodi(x)))
    .map(tozala);
}

async function jadvaldanOl(url) {
  const nazorat = new AbortController();
  const vaqt = setTimeout(() => nazorat.abort(), 5000);
  try {
    const j = await fetch(url, { signal: nazorat.signal, redirect: "follow" });
    if (!j.ok) throw new Error("Kafelar jadvali javobi: " + j.status);
    const q = csvOqi(await j.text());
    if (q.length < 2) throw new Error("Kafelar jadvali bo'sh");
    const ust = q[0].map(sarlavha);
    const nom = { chatid: "chat_id", guruh: "chat_id", guruhid: "chat_id" };
    return q.slice(1).map(r => Object.fromEntries(ust.map((u, i) => [nom[u] || u, r[i] ?? ""])));
  } finally {
    clearTimeout(vaqt);
  }
}

export async function kafelar() {
  if (kesh && Date.now() - keshVaqti < KESH_MS) return kesh;
  let royxat = [];
  if (process.env.KAFELAR_JADVAL) {
    try { royxat = royxatQur(await jadvaldanOl(process.env.KAFELAR_JADVAL)); }
    catch (e) {
      console.error("Kafelar jadvalini o'qib bo'lmadi:", e.message);
      if (kesh) return kesh;                       // oxirgi yaxshi ro'yxat
    }
  }
  if (!royxat.length) royxat = royxatQur(royxatFayli.kafelar || []);
  if (!royxat.length) royxat = royxatQur([{ kod: "asosiy", nomi: zaxira.kafe?.nomi }]);

  // Admin paneldan berilgan "to'xtatish / yoqish" buyrug'i ro'yxatdagidan ustun turadi
  const panel = await panelHolatlari();
  for (const k of royxat) {
    if (panel[k.kod] === "toxtatilgan") { k.toxtatilgan = true; k.holatManba = "panel"; }
    else if (panel[k.kod] === "faol") { k.toxtatilgan = false; k.holatManba = "panel"; }
    else k.holatManba = "royxat";
  }
  kesh = royxat; keshVaqti = Date.now();
  return royxat;
}

/* ---------- Admin panel: kafeni to'xtatish / yoqish ---------- */
const HOLAT_KALITI = "kafe-holatlari";
async function panelHolatlari() {
  try { return (await getStore("umumiy").get(HOLAT_KALITI, { type: "json" })) || {}; }
  catch (e) { console.error("Panel holatlari:", e.message); return {}; }
}
// holat: "toxtatilgan" | "faol" | null (null — ro'yxatdagi holatga qaytarish)
export async function kafeHolatiniOzgartir(kod, holat) {
  const o = getStore("umumiy");
  const h = (await o.get(HOLAT_KALITI, { type: "json" })) || {};
  if (holat) h[kod] = holat; else delete h[kod];
  await o.setJSON(HOLAT_KALITI, h);
  kesh = null;                                     // shu nusxada darhol kuchga kiradi
}

// Kod bo'yicha kafe; kod bo'sh bo'lsa — asosiy kafe
export async function kafeTop(kod) {
  const r = await kafelar();
  if (!kod) return r[0];
  return r.find(k => k.kod === String(kod).toLowerCase()) || null;
}

/* ---------- Bot tokenlari ---------- */
// Kafening haqiqiy tokeni: o'z boti sozlangan bo'lsa — o'shaniki, aks holda umumiy bot
export const tokenNomi = kafe => (kafe?.bot ? `BOT_TOKEN_${kafe.bot}` : "BOT_TOKEN");
export const kafeTokeni = kafe => (kafe?.bot && process.env[tokenNomi(kafe)]) || process.env.BOT_TOKEN || "";
export const ozBotimi = kafe => !!(kafe?.bot && process.env[tokenNomi(kafe)] && process.env[tokenNomi(kafe)] !== process.env.BOT_TOKEN);

// Umumiy botga kelgan guruh xabari qaysi kafeniki?
export async function umumiyBotKafesi(chatId) {
  const r = await kafelar();
  return r.find(k => !ozBotimi(k) && k.chat && String(k.chat) === String(chatId)) || null;
}

/* ---------- Joriy so'rov qaysi kafe uchun ---------- */
const kontekst = new AsyncLocalStorage();
export const kafeBilan = (kafe, fn, token) => kontekst.run({ kafe, token: token || kafeTokeni(kafe) }, fn);
export const joriyKafe = () => kontekst.getStore()?.kafe || null;
export const joriyToken = () => kontekst.getStore()?.token || process.env.BOT_TOKEN || "";
export const joriyChat = () => String(joriyKafe()?.chat || "");
