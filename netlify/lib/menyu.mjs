// Joriy kafening menyusi va sozlamalarini uning Google Sheets jadvalidan o'qiydi.
// Jadval ishlamasa (havola yo'q, internet xatosi, jadval buzilgan) — menyu.json dagi zaxira ishlatiladi.
// Shu sababli jadvaldagi o'zgarish uchun deploy kerak emas.
import zaxira from "../../menyu.json";
import { csvOqi } from "./csv.mjs";
import { joriyKafe } from "./kafelar.mjs";

const KESH_MS = 60 * 1000;          // har bir kafe jadvali ko'pi bilan daqiqada bir marta o'qiladi
const keshlar = new Map();          // kafe kodi → { natija, vaqt }

export { csvOqi };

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
                   joylashuv: "joylashuv", tayyorlashdaqiqa: "tayyorlashDaqiqa", ikon: "ikon" };
  for (const q of qatorlar) {
    const kalit = sarlavha(String(q[0] ?? ""));
    const qiymat = String(q[1] ?? "").trim();
    if (!nomlar[kalit]) continue;
    if (sonli.has(kalit)) kafe[nomlar[kalit]] = raqam(qiymat);
    else if (qiymat) kafe[nomlar[kalit]] = qiymat;
  }
  for (const v of ["ochilish", "yopilish"]) {
    const m = String(kafe[v] || "").match(/^(\d{1,2})[:.](\d{2})/);
    kafe[v] = m ? `${m[1].padStart(2, "0")}:${m[2]}` : (asos[v] || "");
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
  const kafe = joriyKafe() || { kod: "asosiy", asosiy: true, menyu: zaxira.manba?.menyu, sozlamalar: zaxira.manba?.sozlamalar };
  const k = keshlar.get(kafe.kod);
  if (k && Date.now() - k.vaqt < KESH_MS) return k.natija;

  // Asosiy kafe menyu.json zaxirasidan foydalanadi; boshqa kafelar uchun boshlang'ich sozlama — faqat nomi
  // (ish vaqti bo'sh = 24 soat ochiq, toki o'z "Sozlamalar" varag'ida yozilmaguncha)
  const asos = kafe.asosiy ? { ...zaxira.kafe } : { nomi: kafe.nomi, yetkazishNarxi: 0, ochilish: "", yopilish: "" };
  let natija = { kafe: asos, menyu: kafe.asosiy ? zaxira.menyu : [], manba: "zaxira" };

  if (kafe.menyu) {
    try {
      const [mq, sq] = await Promise.all([
        csvYukla(kafe.menyu),
        kafe.sozlamalar ? csvYukla(kafe.sozlamalar).catch(e => { console.error(kafe.kod, "sozlamalar:", e.message); return []; }) : []
      ]);
      natija = { kafe: sozlamaQur(sq, asos), menyu: menyuQur(mq), manba: "jadval" };
    } catch (e) {
      console.error(kafe.kod, "jadvalini o'qib bo'lmadi, zaxira ishlatiladi:", e.message);
      if (k && k.natija.manba === "jadval") return k.natija;   // oxirgi yaxshi nusxa zaxiradan afzal
    }
  }
  natija.kafe = { ...natija.kafe, kod: kafe.kod };
  keshlar.set(kafe.kod, { natija, vaqt: Date.now() });
  return natija;
}
