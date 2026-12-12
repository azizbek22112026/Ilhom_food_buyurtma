// CSV matnini qatorlarga ajratadi (Google Sheets "Internetda chop etish" → CSV)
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

