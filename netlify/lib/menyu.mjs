// Menyu va kafe sozlamalarini Google Sheets jadvalidan o'qiydi.
// Jadval ishlamasa (havola yo'q, internet xatosi, jadval buzilgan) — menyu.json dagi zaxira ishlatiladi.
// Shu sababli jadvaldagi o'zgarish uchun deploy kerak emas.
import zaxira from "../../menyu.json";

const KESH_MS = 60 * 1000;          // jadvalni ko'pi bilan daqiqada bir marta o'qiymiz
let kesh = null, keshVaqti = 0;

/* ---------- CSV o'qish (qo'shtirnoq, vergul va qator ichidagi yangi qator bilan) ---------- */
export function csvOqi(matn) {
  const qatorlar = [];
  let qator = [], katak = "", qoshtirnoqda = false;
  matn = matn.replace(/^﻿/, "");
  for (let i = 0; i < matn.length; i++) {
    const b = matn[i];
    if (qoshtirnoqda) {
      if (b === '"') {
        if (matn[i + 1] === '"') { katak += '"'; i++; } else qoshtirnoqda = false;
      } else katak += b;
    } else if (b === '"') qoshtirnoqda = true;
    else if (b === ",") { qator.push(katak); katak = ""; }
    else if (b === "\n" || b === "\r") {
      if (b === "\r" && matn[i + 1] === "\n") i++;
      qator.push(katak); qatorlar.push(qator); qator = []; katak = "";
    } else katak += b;
  }
  if (katak !== "" || qator.length) { qator.push(katak); qatorlar.push(qator); }
  return qatorlar.filter(q => q.some(k => k.trim() !== ""));
}

const sarlavha = s => s.trim().toLowerCase().replace(/[‘’ʻʼ`']/g, "").replace(/\s+/g, "");
// "32 000", "32,000", "32000.00" — hammasi 32000
const raqam = v => Number(String(v ?? "").trim().replace(/[.,]\d{1,2}$/, "").replace(/[^\d]/g, "")) || 0;
const slug = s => s.toLowerCase().replace(/[‘’ʻʼ`']/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "taom";
const yoq = v => /^(yo.?q|yoq|нет|no|0|false|tugadi|tugagan)$/i.test(String(v ?? "").trim());

// "Menyu" varag'i: kategoriya | nomi | tavsif | narx | rasm | belgi | bor | id
export function menyuQur(qatorlar) {
  if (qatorlar.length < 2) throw new Error("Menyu varag'i bo'sh");
  const ust = qatorlar[0].map(sarlavha);
  const qayer = nom => ust.indexOf(nom);
  const k = { kategoriya: qayer("kategoriya"), nomi: qayer("nomi"), tavsif: qayer("tavsif"), narx: qayer("narx"),
              rasm: qayer("rasm"), belgi: qayer("belgi"), bor: qayer("bor"), id: qayer("id") };
  if (k.nomi < 0 || k.narx < 0) throw new Error("Menyu varag'ida 'nomi' va 'narx' ustunlari bo'lishi shart");

  const kategoriyalar = [];
  const ishlatilgan = new Set();
  let oxirgiKat = "Menyu";
  for (const q of qatorlar.slice(1)) {
    const ol = i => (i >= 0 ? String(q[i] ?? "").trim() : "");
    // kategoriya bo'sh bo'lsa — yuqoridagi qatorniki olinadi (yashirin qatorlarniki ham)
    const katNomi = ol(k.kategoriya) || oxirgiKat;
    oxirgiKat = katNomi;
    const nomi = ol(k.nomi);
    const narx = raqam(ol(k.narx));
    if (!nomi || !narx) continue;                 // bo'sh yoki narxsiz qatorlar o'tkazib yuboriladi
    if (k.bor >= 0 && yoq(ol(k.bor))) continue;   // "bor" ustunida "yo'q" bo'lsa — vaqtincha yashirin

    let id = ol(k.id) || slug(nomi);
    while (ishlatilgan.has(id)) id += "-2";
    ishlatilgan.add(id);

    let kat = kategoriyalar.find(x => x.kategoriya === katNomi);
    if (!kat) { kat = { kategoriya: katNomi, taomlar: [] }; kategoriyalar.push(kat); }
    const taom = { id, nomi, tavsif: ol(k.tavsif), narx, rasm: ol(k.rasm) || "🍽️" };
    if (ol(k.belgi)) taom.belgi = ol(k.belgi);
    kat.taomlar.push(taom);
  }
  if (!kategoriyalar.length) throw new Error("Menyu varag'ida birorta ham taom topilmadi");
  return kategoriyalar;
}

// "Sozlamalar" varag'i: kalit | qiymat
export function sozlamaQur(qatorlar, asos) {
  const kafe = { ...asos };
  const sonli = new Set(["yetkazishnarxi", "bepulyetkazishdan", "tayyorlashdaqiqa"]);
  const nomlar = { nomi: "nomi", shior: "shior", manzil: "manzil", xarita: "xarita", ochilish: "ochilish",
                   yopilish: "yopilish", yetkazishnarxi: "yetkazishNarxi", bepulyetkazishdan: "bepulYetkazishDan",
                   karta: "karta", kartaegasi: "kartaEgasi", logo: "logo", fon: "fon",
                   joylashuv: "joylashuv", tayyorlashdaqiqa: "tayyorlashDaqiqa" };
  for (const q of qatorlar) {
    const kalit = sarlavha(String(q[0] ?? ""));
    const qiymat = String(q[1] ?? "").trim();
    if (!nomlar[kalit]) continue;
    if (sonli.has(kalit)) kafe[nomlar[kalit]] = raqam(qiymat);
    else if (qiymat) kafe[nomlar[kalit]] = qiymat;
  }
  for (const v of ["ochilish", "yopilish"]) {
    const m = String(kafe[v] || "").match(/^(\d{1,2})[:.](\d{2})/);
    kafe[v] = m ? `${m[1].padStart(2, "0")}:${m[2]}` : zaxira.kafe[v];
  }
  return kafe;
}

async function csvYukla(url) {
  const nazorat = new AbortController();
  const vaqt = setTimeout(() => nazorat.abort(), 5000);
  try {
    const javob = await fetch(url, { signal: nazorat.signal, redirect: "follow" });
    if (!javob.ok) throw new Error("Jadval javobi: " + javob.status);
    const matn = await javob.text();
    if (/^\s*<!doctype html|<html/i.test(matn)) throw new Error("Jadval CSV sifatida chop etilmagan");
    return csvOqi(matn);
  } finally {
    clearTimeout(vaqt);
  }
}

export async function menyuniOl() {
  if (kesh && Date.now() - keshVaqti < KESH_MS) return kesh;
  const manba = zaxira.manba || {};
  let natija = { kafe: zaxira.kafe, menyu: zaxira.menyu, manba: "zaxira" };

  if (manba.menyu) {
    try {
      const [mq, sq] = await Promise.all([
        csvYukla(manba.menyu),
        manba.sozlamalar ? csvYukla(manba.sozlamalar).catch(e => { console.error("Sozlamalar:", e.message); return []; }) : []
      ]);
      natija = { kafe: sozlamaQur(sq, zaxira.kafe), menyu: menyuQur(mq), manba: "jadval" };
    } catch (e) {
      console.error("Jadvalni o'qib bo'lmadi, zaxira ishlatiladi:", e.message);
      if (kesh && kesh.manba === "jadval") return kesh;   // oxirgi yaxshi nusxa zaxiradan afzal
    }
  }
  kesh = natija; keshVaqti = Date.now();
  return natija;
}
