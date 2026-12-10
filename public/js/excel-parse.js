"use strict";
/* Reads the two Excel workbooks IN THE BROWSER (same rules the old local server used), then sends clean JSON to the Worker.
   register: Daily_Sale_Register.xlsx  -> sheets "Daily sales", "Fuel Purchase", "Estimated Dip Stock", "FIFO Daily Summary"
   renovation: Mustafa_Petroleum.xlsx  -> sheet "Renovation Cost" */
(function (root) {
  const XLSX = new Proxy({}, { get: (_, k) => root.XLSX[k] });
  const CUTOFF = "2026-12-01";   // xlsx.full.min.js is loaded only when needed
  const register = (function () {
// Reads Daily_Sale_Register.xlsx into plain JSON. Same logic as the old Fuel_Dashboard.html,
// moved to the server so the browser only ever receives clean data.


const isNum = v => typeof v === "number" && isFinite(v);
const num = v => {
  if (isNum(v)) return v;
  if (typeof v === "string" && v.trim() !== "" && isFinite(+v.replace(/,/g, ""))) return +v.replace(/,/g, "");
  return 0;
};
const norm = s => String(s == null ? "" : s).toLowerCase().replace(/\s+/g, " ").trim();
const pad = n => String(n).padStart(2, "0");
const keyOfUTC = d => d.getUTCFullYear() + "-" + pad(d.getUTCMonth() + 1) + "-" + pad(d.getUTCDate());

const MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
const ymd = (y, m, d) => {
  y = +y; m = +m; d = +d; if (y < 100) y += 2000;
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? y + "-" + pad(m) + "-" + pad(d) : null;
};
function toKey(v) {
  if (isNum(v) && v > 30000 && v < 80000) return keyOfUTC(new Date(Math.round((v - 25569) * 864e5)));
  if (v instanceof Date && !isNaN(v)) return v.getFullYear() + "-" + pad(v.getMonth() + 1) + "-" + pad(v.getDate());
  if (typeof v === "string" && v.trim()) {
    const t = v.trim(); let m;
    if ((m = t.match(/^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})/))) return ymd(m[1], m[2], m[3]);
    if ((m = t.match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{2,4})/))) return ymd(m[3], m[2], m[1]);          // day first (Pakistan style)
    if ((m = t.match(/^(\d{1,2})[\s-]+([A-Za-z]{3,9})[\s,-]+(\d{2,4})/)) && MON[m[2].slice(0, 3).toLowerCase()]) return ymd(m[3], MON[m[2].slice(0, 3).toLowerCase()], m[1]);
  }
  return null;
}
const fuelOf = v => { const s = norm(v); return s.startsWith("petrol") ? "Petrol" : s.startsWith("diesel") ? "Diesel" : null; };

function findSheet(wb, ...needles) {
  const name = wb.SheetNames.find(n => needles.every(x => norm(n).includes(x)));
  return name ? wb.Sheets[name] : null;
}
function rowsOf(ws, mustHave) {
  const a = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null });
  const h = a.findIndex(r => r && mustHave.every(m => r.some(c => norm(c).includes(m))));
  if (h < 0) throw new Error("Header row not found (" + mustHave.join(" / ") + ")");
  const head = a[h].map(norm);
  const col = (...names) => { for (const n of names) { const i = head.indexOf(n); if (i >= 0) return i; } return -1; };
  return { rows: a.slice(h + 1), col };
}

function parseWorkbook(file) {
  const wb = XLSX.read(file, { type: "array", cellDates: false });
  const sSheet = findSheet(wb, "daily", "sale");
  const pSheet = findSheet(wb, "purchase", "fuel") || findSheet(wb, "purchase");
  const dSheet = findSheet(wb, "dip");
  if (!sSheet) throw new Error("Sheet “Daily sales” not found in the workbook");

  const S = rowsOf(sSheet, ["date", "fuel"]), c = S.col;
  const ix = {
    d: c("date"), shift: c("shift"), m: c("machine no", "machine"), f: c("fuel type", "fuel"),
    lit: c("actual liters sold", "actual litres sold", "litres sold", "liters sold"),
    amt: c("actual amount", "amount"),
    exp: c("expenses"), cr: c("credit sale"), own: c("owner vehicles"), comp: c("company account"),
    cc: c("cash cedit", "cash credit"), si: c("service station income"), oil: c("oil sale"), racc: c("received in acc"), rcash: c("received in cash")
  };
  if (ix.d < 0 || ix.f < 0 || ix.lit < 0 || ix.amt < 0)
    throw new Error("Daily sales sheet is missing Date / Fuel Type / Actual Liters Sold / Actual Amount columns");
  const g = (r, i) => i >= 0 ? num(r[i]) : 0;
  const sales = [];
  for (const r of S.rows) {
    if (!r) continue;
    const key = toKey(r[ix.d]), fuel = fuelOf(r[ix.f]);
    if (!key || !fuel || key < CUTOFF) continue;
    sales.push({ src: "excel", key, fuel, shift: ix.shift >= 0 && r[ix.shift] ? String(r[ix.shift]) : "", lit: g(r, ix.lit), amt: g(r, ix.amt),
      exp: g(r, ix.exp), credit: g(r, ix.cr), owner: g(r, ix.own), comp: g(r, ix.comp),
      cashcr: g(r, ix.cc), service_income: g(r, ix.si), oil: g(r, ix.oil), racc: g(r, ix.racc), rcash: g(r, ix.rcash) });
  }

  const purch = [];
  if (pSheet) {
    const P = rowsOf(pSheet, ["date", "fuel"]), pc = P.col;
    const px = { d: pc("date"), inv: pc("invoice no"), sup: pc("supplier"), f: pc("fuel type", "fuel"), q: pc("quantity litres", "quantity", "litres"),
      cost: pc("total cost"), paid: pc("paid"), rate: pc("rates", "rate"), rem: pc("remarks") };
    for (const r of P.rows) {
      if (!r) continue;
      const key = toKey(r[px.d]), fuel = fuelOf(r[px.f]);
      if (!key || !fuel || key < CUTOFF) continue;
      const qty = num(r[px.q]), rate = num(r[px.rate]);
      const cost = isNum(r[px.cost]) ? r[px.cost] : qty * rate;
      const paid = isNum(r[px.paid]) ? r[px.paid] : null;
      const remarks = r[px.rem] == null ? "" : String(r[px.rem]);
      purch.push({ src: "excel", key, fuel, qty, rate, cost, paid, due: paid == null ? null : cost - paid,
        supplier: r[px.sup] && norm(r[px.sup]) !== "n/a" ? String(r[px.sup]) : "",
        invoice: r[px.inv] && norm(r[px.inv]) !== "n/a" ? String(r[px.inv]) : "",
        remarks, opening: /opening/i.test(remarks) });
    }
  }

  // "Estimated Dip Stock": typed by hand — Date, Dip Timing, Petrol Dip, Petrol Stock, Diesel Dip, Diesel Stock
  const dips = [], warnings = [];
  if (findSheet(wb, "oil", "purchase")) warnings.push("The Oil Purchase sheet is present but is not imported; the site does not yet have a separate oil-purchase ledger.");
  if (dSheet) {
    const a = XLSX.utils.sheet_to_json(dSheet, { header: 1, raw: true, defval: null });
    const h = a.findIndex(r => r && r.some(x => norm(x) === "date"));
    if (h < 0) warnings.push("Estimated Dip Stock: header row with “Date” not found");
    else {
      const head = a[h].map(norm), col = (...n) => { for (const x of n) { const i = head.indexOf(x); if (i >= 0) return i; } return -1; };
      const dx = { d: col("date"), t: col("dip timing", "timing", "time"), pd: col("petrol dip"), ps: col("petrol stock"), dd: col("diesel dip"), ds: col("diesel stock") };
      if (dx.ps < 0 && dx.ds < 0) warnings.push("Estimated Dip Stock: columns “Petrol Stock” / “Diesel Stock” not found");
      // accepts 4200, "4,200", "4200 L", "4200 ltr"
      const val = (r, i) => { if (i < 0 || r[i] == null || r[i] === "") return null; if (isNum(r[i])) return r[i]; const m = String(r[i]).replace(/,/g, "").match(/-?\d+(\.\d+)?/); return m ? +m[0] : null; };
      a.slice(h + 1).forEach((r, n) => {
        if (!r) return;
        const e = { src: "excel", key: toKey(r[dx.d]), timing: dx.t >= 0 && r[dx.t] != null ? String(r[dx.t]).trim() : "",
          petrolDip: val(r, dx.pd), petrolStock: val(r, dx.ps), dieselDip: val(r, dx.dd), dieselStock: val(r, dx.ds) };
        const hasNum = e.petrolStock != null || e.dieselStock != null || e.petrolDip != null || e.dieselDip != null;
        if (!hasNum) return;
        if (!e.key) { warnings.push("Estimated Dip Stock, row " + (h + n + 2) + ": date can’t be read, so the row was skipped"); return; }
        if (e.key < CUTOFF) return;
        dips.push(e);
      });
    }
  } else warnings.push("Sheet “Estimated Dip Stock” not found in the workbook");
  // "FIFO Daily Summary": profit sheet already kept in the workbook; used only to cross-check the app's own FIFO
  const fifoRef = [], fSheet = findSheet(wb, "fifo", "daily");
  if (fSheet) {
    try {
      const F = rowsOf(fSheet, ["date", "petrol"]), fc = F.col;
      const fx = { d: fc("date"), pl: fc("petrol litres"), pa: fc("petrol sales"), pc: fc("petrol cost"), dl: fc("diesel litres"), da: fc("diesel sales"), dc: fc("diesel cost") };
      if (Object.values(fx).every(i => i >= 0))
        for (const r of F.rows) { if (!r) continue; const key = toKey(r[fx.d]); if (!key || key < CUTOFF) continue;
          fifoRef.push({ key, pl: num(r[fx.pl]), pa: num(r[fx.pa]), pc: num(r[fx.pc]), dl: num(r[fx.dl]), da: num(r[fx.da]), dc: num(r[fx.dc]) }); }
    } catch (e) { /* optional sheet: ignore if it is laid out differently */ }
  }
  return { sales, purch, dips, fifoRef, warnings, hasPurchSheet: !!pSheet, hasDipSheet: !!dSheet };
}
return parseWorkbook;
})();
  const renovation = (function () {
// Reads the "Renovation Cost" sheet of Mustafa_Petroleum.xlsx (Date, Category, Amount, Payment Method, Remark).
// Read-only, like Daily_Sale_Register.xlsx: the app never changes your workbook.

const isNum = v => typeof v === "number" && isFinite(v);
const norm = s => String(s == null ? "" : s).toLowerCase().replace(/\s+/g, " ").trim();
const pad = n => String(n).padStart(2, "0");
const MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
const ymd = (y, m, d) => { y = +y; m = +m; d = +d; if (y < 100) y += 2000; const t = new Date(Date.UTC(y, m - 1, d)); return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? y + "-" + pad(m) + "-" + pad(d) : null; };
function toKey(v) {
  if (isNum(v) && v > 30000 && v < 80000) { const d = new Date(Math.round((v - 25569) * 864e5)); return d.getUTCFullYear() + "-" + pad(d.getUTCMonth() + 1) + "-" + pad(d.getUTCDate()); }
  if (v instanceof Date && !isNaN(v)) return v.getFullYear() + "-" + pad(v.getMonth() + 1) + "-" + pad(v.getDate());
  if (typeof v === "string" && v.trim()) {
    const t = v.trim(); let m;
    if ((m = t.match(/^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})/))) return ymd(m[1], m[2], m[3]);
    if ((m = t.match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{2,4})/))) return ymd(m[3], m[2], m[1]);   // day first
    if ((m = t.match(/^(\d{1,2})[\s-]+([A-Za-z]{3,9})[\s,-]+(\d{2,4})/)) && MON[m[2].slice(0, 3).toLowerCase()]) return ymd(m[3], MON[m[2].slice(0, 3).toLowerCase()], m[1]);
  }
  return null;
}
const amt = v => isNum(v) ? v : (typeof v === "string" && v.trim() !== "" && isFinite(+v.replace(/,/g, "")) ? +v.replace(/,/g, "") : null);

function parseRenovation(file) {
  const wb = XLSX.read(file, { type: "array", cellDates: false });
  const name = wb.SheetNames.find(n => norm(n).includes("renovation"));
  if (!name) throw new Error("Sheet “Renovation Cost” not found in the uploaded file");
  const a = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: true, defval: null });
  const h = a.findIndex(r => r && r.some(c => norm(c) === "date") && r.some(c => norm(c).includes("amount")));
  if (h < 0) throw new Error("Renovation Cost: header row with Date and Amount not found");
  const head = a[h].map(norm), col = (...n) => { for (const x of n) { const i = head.findIndex(c => c === x || c.includes(x)); if (i >= 0) return i; } return -1; };
  const ix = { d: col("date"), c: col("category"), a: col("amount"), m: col("payment method", "method", "payment"), r: col("remark") };
  const warnings = [], rows = [], canon = new Map();
  let sheetTotal = null, excludedOld = 0;
  a.slice(h + 1).forEach((r, n) => {
    if (!r || r.every(c => c == null || c === "")) return;
    const line = h + n + 2, key = toKey(r[ix.d]), v = amt(r[ix.a]);
    const others = r.some((c, i) => i !== ix.a && c != null && c !== "");
    if (!key) {
      if (v != null && !others) sheetTotal = v;                       // the total cell at the bottom of the sheet
      else if (v) warnings.push("Renovation Cost, row " + line + ": date can’t be read, so Rs " + Math.round(v).toLocaleString("en-IN") + " was left out");
      return;
    }
    if (v == null) { if (others) warnings.push("Renovation Cost, row " + line + ": amount is missing or not a number"); return; }
    if (key < CUTOFF) { excludedOld++; return; }
    const raw = ix.c >= 0 && r[ix.c] != null ? String(r[ix.c]).trim().replace(/\s+/g, " ") : "";
    let category = "Uncategorised";
    if (raw) { const k = raw.toLowerCase(); if (!canon.has(k)) canon.set(k, raw.charAt(0).toUpperCase() + raw.slice(1)); category = canon.get(k); }
    const method = ix.m >= 0 && r[ix.m] != null && String(r[ix.m]).trim() ? String(r[ix.m]).trim() : "Not stated";
    rows.push({ id: line, key, category, amount: v, method, remark: ix.r >= 0 && r[ix.r] != null ? String(r[ix.r]).trim() : "" });
  });
  const total = rows.reduce((s, x) => s + x.amount, 0);
  if (excludedOld) warnings.push(excludedOld + " Renovation Cost rows dated before 1 Dec 2026 were excluded.");
  if (!excludedOld && sheetTotal != null && Math.abs(sheetTotal - total) > 0.5)
    warnings.push("The rows add up to Rs " + Math.round(total).toLocaleString("en-IN") + " but the total cell in the sheet says Rs " + Math.round(sheetTotal).toLocaleString("en-IN") + ". Check for a row the app could not read.");
  return { rows, warnings, sheetTotal, sheet: name };
}
return parseRenovation;
})();
  root.ExcelParse = { register, renovation };
})(window);
