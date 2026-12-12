// Telegram shu manzilga xabar beradi:
//  - guruhda buyurtma tugmalari bosilganda holat yangilanadi
//  - "Bekor" bosilganda sabab tanlanadi yoki yoziladi — mijoz uni kuzatish sahifasida ko'radi
//  - kuryer buyurtmaga javob qilib jonli lokatsiya yuborsa, mijoz uni xaritada ko'radi
//  - "/hisobot ..." buyrug'i istalgan davr uchun hisobot va Excel fayl yuboradi
import { telegram, tugmalar, HOLATLAR, BEKOR_SABABLARI, hozirgiVaqt, sanaKaliti, ombor,
         davrniTushun, davrniOl, hisobotMatni, hisobotCsv, faylYubor, HISOBOT_YORDAM,
         mijozgaXabar, bahoniSaqla, bahoTugmalari, faolYangila, umumiyOmbor, kafeSahifasi } from "../lib/telegram.mjs";
import { kafeTop, kafeBilan, kafeTokeni, umumiyBotKafesi, joriyChat, joriyToken, joriyKafe, KOD_SHAKLI } from "../lib/kafelar.mjs";

const ok = () => new Response("ok");
const html = t => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const YAKUNIY = new Set(["topshirildi", "bekor"]);
let SAYT = "";   // sayt manzili (har bir so'rovda aniqlanadi) — mijozga "Kuzatish" havolasi uchun

// Holat o'zgardi: mijozga xabar va jonli navbatni yangilash
async function holatOzgardi(kalit, b, holat) {
  await faolYangila(kalit, holat);
  try { await mijozgaXabar(b, holat, SAYT); } catch (e) { console.error("Mijozga xabar:", e); }
}

/* ---------- Buyurtma yozuvini topish ---------- */
function buyurtmaKaliti(xabar) {
  const raqam = (xabar?.text || "").match(/BUYURTMA #(\w+)/)?.[1];
  if (!raqam) return null;
  return `kun/${sanaKaliti(new Date(xabar.date * 1000))}/${raqam}`;
}
async function yozuvniOl(kalit) {
  try { return kalit ? await ombor().get(kalit, { type: "json" }) : null; } catch { return null; }
}
async function yozuvniYoz(kalit, b) {
  try { await ombor().setJSON(kalit, b); } catch (e) { console.error("Saqlash xatosi:", e); }
}

/* ---------- Xabardagi "Holat:" qatorini yangilash ---------- */
function holatQatori(matn, holat, kim) {
  const yangi = `Holat: ${HOLATLAR[holat]} — ${kim}, ${hozirgiVaqt()}`;
  return matn.split("\n").map(q => (q.startsWith("Holat:") ? yangi : q)).join("\n");
}

// O'chirib bo'lmasa: bitta qisqa qator + bosib ochiladigan tafsilot
function yigilganMatn(asl, holat, kim, izoh) {
  const qatorlar = asl.split("\n");
  const raqam = (qatorlar[0].match(/#(\w+)/) || [])[1] || "";
  const jami = (qatorlar.find(q => q.includes("JAMI:")) || "").replace(/^.*JAMI:\s*/, "");
  const tafsilot = qatorlar.slice(1).filter(q => !q.startsWith("Holat:")).join("\n").trim();
  const sarlavha = `${holat === "bekor" ? "❌" : "🟢"} <b>#${html(raqam)}</b> · ${holat === "bekor" ? "Bekor qilindi" : "Topshirildi"}` +
    (jami ? ` · ${html(jami)}` : "") + ` — ${html(kim)}, ${hozirgiVaqt()}` + (izoh ? `\nSabab: ${html(izoh)}` : "");
  return `${sarlavha}\n<blockquote expandable>${html(qatorlar[0])}\n\n${html(tafsilot)}</blockquote>`;
}

/* ---------- Buyurtmani yakunlash: saqlash va guruhdan olib tashlash ---------- */
async function yakunla({ chat_id, message_id, matn, kalit, holat, izoh, kim }) {
  const b = await yozuvniOl(kalit);
  if (b) {
    b.holat = holat;
    if (izoh) b.izoh = izoh;
    b.yakunlandi = hozirgiVaqt();
    await yozuvniYoz(kalit, b);
    await holatOzgardi(kalit, b, holat);
  }
  const ochdi = await telegram("deleteMessage", { chat_id, message_id });
  if (ochdi.ok) {
    // chek, mijoz lokatsiyasi va kuryer lokatsiyasi xabarlari ham olib tashlanadi
    for (const id of [b?.joyXabar, b?.chekXabar, b?.kuryerXabar]) if (id) await telegram("deleteMessage", { chat_id, message_id: id });
    return true;
  }
  // 48 soatdan eski xabarni Telegram o'chirmaydi — bir qatorga yig'amiz
  console.error("O'chirib bo'lmadi:", ochdi.description);
  const r = matn && await telegram("editMessageText", { chat_id, message_id, text: yigilganMatn(matn, holat, kim, izoh), parse_mode: "HTML" });
  if (!r || !r.ok) await telegram("editMessageReplyMarkup", { chat_id, message_id, reply_markup: { inline_keyboard: [] } });
  return false;
}

/* ---------- Tugmalar ---------- */
const tasdiqTugmalari = () => ({ inline_keyboard: [[
  { text: "🟢 Ha, topshirildi", callback_data: "t:topshirildi" },
  { text: "↩ Ortga", callback_data: "h:ortga" }
]] });
const sababTugmalari = () => ({ inline_keyboard: [
  [{ text: "Mahsulot tugadi", callback_data: "s:tugadi" }, { text: "Manzil uzoq", callback_data: "s:uzoq" }],
  [{ text: "Mijoz javob bermadi", callback_data: "s:javob" }, { text: "Hozir band", callback_data: "s:band" }],
  [{ text: "✍️ Boshqa sabab yozish", callback_data: "s:boshqa" }, { text: "↩ Ortga", callback_data: "h:ortga" }]
] });

/* ---------- Bot va mijoz bog'lanishini eslab qolish (umumiy botda mijoz bir nechta kafega yozishi mumkin) ---------- */
const mijozKaliti = (tur, chatId, token = joriyToken()) => `${tur}/${token.split(":")[0]}/${chatId}`;
const kafeniEsla = chatId => umumiyOmbor().setJSON(mijozKaliti("mijoz-kafe", chatId), { kod: joriyKafe()?.kod, vaqt: Date.now() }).catch(() => {});

// Umumiy botga kelgan xabar qaysi kafeniki ekanini aniqlash
async function umumiyKafeniAniqla(y) {
  const token = process.env.BOT_TOKEN || "";
  const cq = y.callback_query;
  if (cq?.data?.startsWith("r:")) {
    const q = cq.data.split(":");
    return kafeTop(q.length === 4 ? q[1] : "");             // eski tugmalar (kodsiz) — asosiy kafe
  }
  const m = y.message || y.edited_message || cq?.message;
  if (!m?.chat) return null;
  if (m.chat.type !== "private") return umumiyBotKafesi(m.chat.id);

  const start = (m.text || "").match(/^\/start\s+(\S+)/);
  if (start) {
    const p = start[1];
    const kt = p.match(/^([a-z0-9-]{2,20})_[a-f0-9]{32}$/);
    if (kt) return kafeTop(kt[1]);
    if (/^[a-f0-9]{32}$/.test(p)) return kafeTop("");
    if (KOD_SHAKLI.test(p)) return kafeTop(p);
  }
  const o = umumiyOmbor();
  for (const tur of ["baho-izoh", "mijoz-kafe"]) {
    const v = await o.get(mijozKaliti(tur, m.chat.id, token), { type: "json" }).catch(() => null);
    if (v?.kod) { const k = await kafeTop(v.kod); if (k) return k; }
  }
  return null;
}

export default async (req) => {
  // Faqat haqiqiy Telegram so'rovlari (maxfiy so'z orqali tekshiriladi)
  if (!process.env.WEBHOOK_SECRET ||
      req.headers.get("x-telegram-bot-api-secret-token") !== process.env.WEBHOOK_SECRET) {
    return new Response("Ruxsat yo'q", { status: 401 });
  }
  let y;
  try { y = await req.json(); } catch { return ok(); }
  const url = new URL(req.url);
  SAYT = url.origin;

  // ?k=KOD — kafening o'z boti; k bo'lmasa — umumiy bot
  const k = url.searchParams.get("k");
  let kafe = null;
  if (k) { kafe = await kafeTop(k); if (!kafe) return ok(); }
  const token = kafe ? kafeTokeni(kafe) : (process.env.BOT_TOKEN || "");

  // /id — istalgan guruhda guruh ID'sini ko'rsatadi (yangi kafe ulashda kerak bo'ladi)
  const m0 = y.message;
  if (m0?.chat && m0.chat.type !== "private" && /^\/id(@\w+)?$/i.test((m0.text || "").trim())) {
    const ulangan = kafe || await umumiyBotKafesi(m0.chat.id);
    await kafeBilan(null, () => telegram("sendMessage", { chat_id: m0.chat.id, parse_mode: "HTML",
      text: `🆔 Guruh ID: <code>${m0.chat.id}</code>\n` + (ulangan && String(ulangan.chat) === String(m0.chat.id)
        ? `✅ Bu guruh «${html(ulangan.nomi)}» kafesiga ulangan.` : "Bu guruh hali hech bir kafega ulanmagan. ID'ni kafelar ro'yxatiga yozing.") }), token);
    return ok();
  }

  if (!kafe) kafe = await umumiyKafeniAniqla(y);
  if (!kafe) {
    if (m0?.chat?.type === "private") {
      await kafeBilan(null, () => telegram("sendMessage", { chat_id: m0.chat.id,
        text: "Assalomu alaykum! 👋\n\nBuyurtma berish uchun kafe sahifasidagi havola yoki QR-kod orqali kiring." }), token);
    }
    return ok();
  }
  return kafeBilan(kafe, () => ishlov(y), token);
};

async function ishlov(y) {
  const CHAT = joriyChat();
  const msg = y.message;

  /* ---------- Mijoz baho tugmasini bosdi (shaxsiy chatda) ---------- */
  const cq = y.callback_query;
  if (cq?.data?.startsWith("r:")) {
    const qism = cq.data.split(":");
    const [token, n] = qism.length === 4 ? [qism[2], qism[3]] : [qism[1], qism[2]];
    const baho = Math.min(5, Math.max(1, Number(n) || 0));
    const iz = /^[a-f0-9]{32}$/.test(token) ? await ombor().get(`kuzat/${token}`, { type: "json" }).catch(() => null) : null;
    const b = iz && await yozuvniOl(iz.kalit);
    if (!b || String(b.mijozChat) !== String(cq.from?.id)) { await telegram("answerCallbackQuery", { callback_query_id: cq.id }); return ok(); }
    if (b.baho) { await telegram("answerCallbackQuery", { callback_query_id: cq.id, text: "Siz allaqachon baho bergansiz, rahmat!" }); return ok(); }
    await bahoniSaqla(iz.kalit, baho);
    await telegram("editMessageText", { chat_id: cq.message.chat.id, message_id: cq.message.message_id,
      text: `${cq.message.text?.split("\n")[0] || ""}\n\nBahoingiz: ${"⭐".repeat(baho)} — rahmat!` });
    if (baho <= 3) {
      await umumiyOmbor().setJSON(mijozKaliti("baho-izoh", cq.message.chat.id), { kod: joriyKafe()?.kod, kalit: iz.kalit, vaqt: Date.now() }).catch(() => {});
      await telegram("sendMessage", { chat_id: cq.message.chat.id, text: "Nima yoqmadi? Bir-ikki so'z bilan yozib yuboring, albatta ko'rib chiqamiz 🙏" });
    }
    await telegram("answerCallbackQuery", { callback_query_id: cq.id, text: "Rahmat!" });
    return ok();
  }

  /* ---------- Mijoz botga yozsa ---------- */
  if (msg && msg.chat?.type === "private") {
    const sayt = SAYT;
    // Saytdagi "Telegram'da kuzatish" havolasi: /start KOD_KALIT (eski havolalar: /start KALIT)
    const start = (msg.text || "").match(/^\/start\s+(?:[a-z0-9-]{2,20}_)?([a-f0-9]{32})$/);
    if (/^\/start\b/.test(msg.text || "")) await kafeniEsla(msg.chat.id);
    if (start) {
      const iz = await ombor().get(`kuzat/${start[1]}`, { type: "json" }).catch(() => null);
      const b = iz && await yozuvniOl(iz.kalit);
      if (b) {
        b.mijozChat = msg.chat.id;
        await yozuvniYoz(iz.kalit, b);
        await telegram("sendMessage", { chat_id: msg.chat.id,
          text: `✅ #${b.raqam} buyurtmangiz kuzatilmoqda.\nHozirgi holat: ${HOLATLAR[b.holat] || b.holat}\n\nHolat o'zgarsa, shu yerda xabar beraman.`,
          reply_markup: { inline_keyboard: [[{ text: "📍 Buyurtmani kuzatish", url: `${kafeSahifasi(sayt)}?kuzat=${start[1]}` }]] } });
        if (b.holat === "topshirildi" && !b.baho) await mijozgaXabar(b, "topshirildi", sayt);
        return ok();
      }
    }
    // Past bahodan keyin yozilgan izoh
    if (msg.text && !msg.text.startsWith("/")) {
      const bk = mijozKaliti("baho-izoh", msg.chat.id);
      const kut = await umumiyOmbor().get(bk, { type: "json" }).catch(() => null);
      if (kut && kut.kod === joriyKafe()?.kod && Date.now() - kut.vaqt < 24 * 3600 * 1000) {
        await bahoniSaqla(kut.kalit, null, msg.text.trim());
        await umumiyOmbor().delete(bk).catch(() => {});
        await telegram("sendMessage", { chat_id: msg.chat.id, text: "Rahmat! Izohingiz oshxonaga yetkazildi. Keyingi safar albatta yaxshiroq qilamiz 🙏" });
        return ok();
      }
    }
    const ism = msg.from?.first_name ? `, ${msg.from.first_name}` : "";
    await telegram("sendMessage", {
      chat_id: msg.chat.id,
      text: `Assalomu alaykum${ism}! 👋\n\nMenyuni ochib, taom tanlang va buyurtma bering. Buyurtmangiz darhol oshxonaga yetib boradi.`,
      reply_markup: { inline_keyboard: [[{ text: "🍔 Menyu va buyurtma", web_app: { url: kafeSahifasi(sayt) } }]] }
    });
    return ok();
  }

  /* ---------- /hisobot buyrug'i ---------- */
  if (msg && typeof msg.text === "string" && /^\/hisobot/i.test(msg.text)) {
    if (String(msg.chat.id) !== CHAT) return ok();
    const davr = davrniTushun(msg.text);
    if (davr.yordam || davr.xato) {
      await telegram("sendMessage", { chat_id: msg.chat.id, text: davr.yordam ? HISOBOT_YORDAM : davr.xato });
      return ok();
    }
    try {
      const buyurtmalar = await davrniOl(davr.boshi, davr.oxiri);
      await telegram("sendMessage", { chat_id: msg.chat.id, text: hisobotMatni(buyurtmalar, davr.boshi, davr.oxiri) });
      if (buyurtmalar.length) {
        const nom = davr.boshi === davr.oxiri ? `hisobot_${davr.boshi}.csv` : `hisobot_${davr.boshi}_${davr.oxiri}.csv`;
        await faylYubor(msg.chat.id, nom, hisobotCsv(buyurtmalar), "📎 Barcha buyurtmalar ro'yxati (Excel'da ochiladi)");
      }
    } catch (e) {
      await telegram("sendMessage", { chat_id: msg.chat.id, text: "Hisobotni tayyorlab bo'lmadi: " + e.message });
    }
    return ok();
  }

  /* ---------- Kuryer buyurtmaga javob qilib lokatsiya yubordi ---------- */
  if (msg?.location && String(msg.chat.id) === CHAT && msg.reply_to_message) {
    const kalit = buyurtmaKaliti(msg.reply_to_message);
    const b = await yozuvniOl(kalit);
    if (!b || YAKUNIY.has(b.holat)) return ok();
    const kim = msg.from?.first_name || "Kuryer";
    b.kuryer = { lat: msg.location.latitude, lon: msg.location.longitude, vaqt: Date.now(), ism: kim };
    b.kuryerXabar = msg.message_id;
    const avval = b.holat;
    b.holat = "yolda";
    await yozuvniYoz(kalit, b);
    await ombor().setJSON(`kuryer-xabar/${msg.message_id}`, { kalit }).catch(() => {});
    if (avval !== "yolda") await holatOzgardi(kalit, b, "yolda");
    await telegram("editMessageText", {
      chat_id: msg.chat.id, message_id: msg.reply_to_message.message_id,
      text: holatQatori(msg.reply_to_message.text || "", "yolda", kim), reply_markup: tugmalar()
    });
    if (!msg.location.live_period) {
      await telegram("sendMessage", { chat_id: msg.chat.id, reply_parameters: { message_id: msg.message_id },
        text: "ℹ️ Bu oddiy lokatsiya, u bir marta yuborildi. Mijoz kuryerni harakatda ko'rishi uchun «Jonli lokatsiya» (Live Location) yuboring." });
    }
    return ok();
  }

  /* ---------- Jonli lokatsiya yangilandi ---------- */
  const tahrir = y.edited_message;
  if (tahrir?.location && String(tahrir.chat.id) === CHAT) {
    const iz = await ombor().get(`kuryer-xabar/${tahrir.message_id}`, { type: "json" }).catch(() => null);
    const b = iz && await yozuvniOl(iz.kalit);
    if (b && !YAKUNIY.has(b.holat)) {
      b.kuryer = { ...(b.kuryer || {}), lat: tahrir.location.latitude, lon: tahrir.location.longitude, vaqt: Date.now() };
      await yozuvniYoz(iz.kalit, b);
    }
    return ok();
  }

  /* ---------- Sotuvchi bekor qilish sababini yozdi (so'rovga javob qilib) ---------- */
  if (msg?.text && String(msg.chat.id) === CHAT && msg.reply_to_message) {
    const kut = await ombor().get(`sabab-kutish/${msg.reply_to_message.message_id}`, { type: "json" }).catch(() => null);
    if (kut) {
      const izoh = msg.text.trim().slice(0, 200);
      const kim = msg.from?.first_name || "Xodim";
      await yakunla({ chat_id: msg.chat.id, message_id: kut.xabar, matn: kut.matn, kalit: kut.kalit, holat: "bekor", izoh, kim });
      await telegram("deleteMessage", { chat_id: msg.chat.id, message_id: msg.reply_to_message.message_id });
      await telegram("deleteMessage", { chat_id: msg.chat.id, message_id: msg.message_id });   // bot admin bo'lsa o'chadi
      await ombor().delete(`sabab-kutish/${msg.reply_to_message.message_id}`).catch(() => {});
    }
    return ok();
  }

  /* ---------- Buyurtma tugmalari ---------- */
  const q = cq;
  if (!q || !q.message || typeof q.data !== "string" || !/^[hts]:/.test(q.data)) return ok();
  if (String(q.message.chat.id) !== CHAT) return ok();

  const [tur, qiymat] = q.data.split(":");
  const chat_id = q.message.chat.id, message_id = q.message.message_id;
  const matn = q.message.text || "";
  const kalit = buyurtmaKaliti(q.message);
  const kim = q.from?.first_name || "Xodim";
  const javob = text => telegram("answerCallbackQuery", { callback_query_id: q.id, text });

  // ↩ Ortga — oddiy tugmalarni qaytaramiz
  if (qiymat === "ortga") {
    await telegram("editMessageReplyMarkup", { chat_id, message_id, reply_markup: tugmalar() });
    await javob("Bekor qilinmadi");
    return ok();
  }

  // Bekor: avval sabab tanlanadi
  if (tur === "h" && qiymat === "bekor") {
    await telegram("editMessageReplyMarkup", { chat_id, message_id, reply_markup: sababTugmalari() });
    await javob("Bekor qilish sababini tanlang — mijoz uni ko'radi");
    return ok();
  }
  if (tur === "s" && qiymat === "boshqa") {
    const raqam = matn.match(/#(\w+)/)?.[1] || "";
    const sorov = await telegram("sendMessage", {
      chat_id, reply_parameters: { message_id },
      text: `✍️ #${raqam} buyurtmani bekor qilish sababini shu xabarga javob qilib yozing. Mijoz uni ko'radi.`,
      reply_markup: { force_reply: true, selective: true, input_field_placeholder: "Bekor qilish sababi" }
    });
    if (sorov.ok) {
      await ombor().setJSON(`sabab-kutish/${sorov.result.message_id}`, { xabar: message_id, matn, kalit }).catch(() => {});
      await telegram("editMessageReplyMarkup", { chat_id, message_id, reply_markup: { inline_keyboard: [[{ text: "↩ Ortga", callback_data: "h:ortga" }]] } });
    }
    await javob("Sababni javob qilib yozing");
    return ok();
  }
  if (tur === "s" && BEKOR_SABABLARI[qiymat]) {
    await yakunla({ chat_id, message_id, matn, kalit, holat: "bekor", izoh: BEKOR_SABABLARI[qiymat], kim });
    await javob("❌ Bekor qilindi — mijozga sabab ko'rsatildi");
    return ok();
  }

  if (!HOLATLAR[qiymat]) return ok();

  // Topshirildi: tasdiq so'raymiz, keyin yakunlaymiz
  if (qiymat === "topshirildi" && tur === "h") {
    await telegram("editMessageReplyMarkup", { chat_id, message_id, reply_markup: tasdiqTugmalari() });
    await javob("Tasdiqlang: buyurtma guruhdan o'chiriladi");
    return ok();
  }
  if (qiymat === "topshirildi" && tur === "t") {
    await yakunla({ chat_id, message_id, matn, kalit, holat: "topshirildi", kim });
    await javob("🟢 Topshirildi — guruhdan olib tashlandi");
    return ok();
  }

  // Oraliq holatlar: Qabul, Tayyor, Yo'lda
  if (YAKUNIY.has(qiymat)) return ok();
  await telegram("editMessageText", { chat_id, message_id, text: holatQatori(matn, qiymat, kim), reply_markup: tugmalar() });
  const b = await yozuvniOl(kalit);
  if (b && !YAKUNIY.has(b.holat) && b.holat !== qiymat) {
    b.holat = qiymat;
    await yozuvniYoz(kalit, b);
    await holatOzgardi(kalit, b, qiymat);
  }
  await javob(HOLATLAR[qiymat] + (qiymat === "yolda" ? " · Kuryer jonli lokatsiya yuborsin" : ""));
  return ok();
}
