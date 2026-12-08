"use strict";
/* Profit report (Excel workbook with live formulas, and daily CSV) built in the browser. */
(function (root) {
// Builds the profit report workbook (xlsx) and the daily CSV from the result of profit.compute().
const XLSX = new Proxy({}, { get: (_, k) => root.XLSX[k] });
const NUM = "#,##0.00", INT = "#,##0", DATE = "dd-mmm-yy";
const serial = k => Math.round(Date.UTC(+k.slice(0, 4), +k.slice(5, 7) - 1, +k.slice(8, 10)) / 864e5) + 25569;
const dt = k => k ? { t: "n", v: serial(k), z: DATE } : "";
const n = (v, z) => ({ t: "n", v: +v || 0, z: z || NUM });
const f = (v, fm, z) => ({ t: "n", v: +v || 0, f: fm, z: z || NUM });
const dd = k => k.slice(8, 10) + "-" + ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][+k.slice(5, 7) - 1] + "-" + k.slice(2, 4);
const period = r => (r.days.length ? dd(r.from) + " to " + dd(r.to) + "  (" + r.days.length + " days)" : "no sales in this period");
const basis = r => r.basis === "dip" ? "Opening stock = dip stock of " + dd(r.anchor.key) + " (petrol " + (r.anchor.petrol == null ? "n/a" : r.anchor.petrol) + " L, diesel " + (r.anchor.diesel == null ? "n/a" : r.anchor.diesel) + " L), priced at the newest lots; then FIFO" : "FIFO from the first day in the Daily sales sheet (continuous books)";

function sheet(rows, widths) {
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws["!cols"] = widths.map(w => ({ wch: w }));
  return ws;
}
const col = i => String.fromCharCode(65 + i);

function dailySheet(r, which) {            // which: "both" | "Petrol" | "Diesel"
  const head = ["Date"], keys = [];
  const add = (h, k) => { head.push(h); keys.push(k); };
  if (which === "both") { ["Petrol Litres", "Petrol Sales", "Petrol Cost", "Petrol Gross Profit", "Diesel Litres", "Diesel Sales", "Diesel Cost", "Diesel Gross Profit", "Total Litres", "Total Sales", "Total FIFO Cost", "Total Gross Profit", "Petrol Closing Stock (L)", "Diesel Closing Stock (L)", "Petrol Remaining by Purchase Lot", "Diesel Remaining by Purchase Lot"].forEach((h, i) => add(h, i)); }
  const rows = [["Bismillah Mustafa Petroleum | " + (which === "both" ? "Daily profit, petrol and diesel" : "Daily " + which.toLowerCase() + " profit") + " | " + period(r)], [basis(r)], []];
  const H = rows.length + 1;                // header row number (1-based)
  if (which === "both") {
    rows.push(head);
    r.days.forEach((d, i) => { const x = H + 1 + i;
      rows.push([dt(d.key), n(d.pl, INT), n(d.pa), n(d.pc), f(d.pg, "C" + x + "-D" + x), n(d.dl, INT), n(d.da), n(d.dc), f(d.dg, "G" + x + "-H" + x), f(d.tl, "B" + x + "+F" + x, INT), f(d.ta, "C" + x + "+G" + x), f(d.tc, "D" + x + "+H" + x), f(d.tg, "K" + x + "-L" + x), n(d.pClose, INT), n(d.dClose, INT), d.pLots.join(";  "), d.dLots.join(";  ")]); });
    const a = H + 1, b = H + r.days.length, t = b + 1, T = r.totals, S = c => "SUM(" + c + a + ":" + c + b + ")";
    rows.push(["Total", f(T.pl, S("B"), INT), f(T.pa, S("C")), f(T.pc, S("D")), f(T.pg, "C" + t + "-D" + t), f(T.dl, S("F"), INT), f(T.da, S("G")), f(T.dc, S("H")), f(T.dg, "G" + t + "-H" + t), f(T.tl, "B" + t + "+F" + t, INT), f(T.ta, "C" + t + "+G" + t), f(T.tc, "D" + t + "+H" + t), f(T.tg, "K" + t + "-L" + t)]);
    return sheet(rows, [12, 12, 14, 14, 16, 12, 14, 14, 16, 12, 14, 14, 16, 14, 14, 44, 44]);
  }
  const p = which === "Petrol", L = p ? "pl" : "dl", A = p ? "pa" : "da", C = p ? "pc" : "dc", G = p ? "pg" : "dg", CL = p ? "pClose" : "dClose", LT = p ? "pLots" : "dLots";
  rows.push(["Date", "Litres Sold", "Sales (Rs)", "Sale Rate / L", "FIFO Cost (Rs)", "Cost / L", "Gross Profit (Rs)", "Profit / L", "Closing Stock (L)", "Remaining by Purchase Lot"]);
  r.days.forEach((d, i) => { const x = H + 1 + i;
    rows.push([dt(d.key), n(d[L], INT), n(d[A]), f(d[L] ? d[A] / d[L] : 0, "IF(B" + x + ">0,C" + x + "/B" + x + ",0)"), n(d[C]), f(d[L] ? d[C] / d[L] : 0, "IF(B" + x + ">0,E" + x + "/B" + x + ",0)"), f(d[G], "C" + x + "-E" + x), f(d[L] ? d[G] / d[L] : 0, "IF(B" + x + ">0,G" + x + "/B" + x + ",0)"), n(d[CL], INT), d[LT].join(";  ")]); });
  const a = H + 1, b = H + r.days.length, t = b + 1, T = r.totals, S = c => "SUM(" + c + a + ":" + c + b + ")";
  rows.push(["Total", f(T[L], S("B"), INT), f(T[A], S("C")), f(T[L] ? T[A] / T[L] : 0, "IF(B" + t + ">0,C" + t + "/B" + t + ",0)"), f(T[C], S("E")), f(T[L] ? T[C] / T[L] : 0, "IF(B" + t + ">0,E" + t + "/B" + t + ",0)"), f(T[G], "C" + t + "-E" + t), f(T[L] ? T[G] / T[L] : 0, "IF(B" + t + ">0,G" + t + "/B" + t + ",0)")]);
  return sheet(rows, [12, 12, 15, 13, 15, 11, 16, 11, 16, 50]);
}

function summarySheet(r) {
  const T = r.totals, N = r.net, rows = [["PROFIT SUMMARY"], ["Bismillah Mustafa Petroleum | " + period(r)], [basis(r)], [],
    ["1. SALES & GROSS PROFIT BY FUEL"], ["Fuel", "Litres Sold", "Sales (Rs)", "FIFO Cost (Rs)", "Gross Profit (Rs)", "Gross Profit / L"],
    ["Petrol", n(T.pl, INT), n(T.pa), n(T.pc), f(T.pg, "C7-D7"), f(T.pl ? T.pg / T.pl : 0, "IF(B7>0,E7/B7,0)")],
    ["Diesel", n(T.dl, INT), n(T.da), n(T.dc), f(T.dg, "C8-D8"), f(T.dl ? T.dg / T.dl : 0, "IF(B8>0,E8/B8,0)")],
    ["Total", f(T.tl, "B7+B8", INT), f(T.ta, "C7+C8"), f(T.tc, "D7+D8"), f(T.tg, "E7+E8"), f(T.tl ? T.tg / T.tl : 0, "IF(B9>0,E9/B9,0)")], [],
    ["2. NET PROFIT"], ["Description", "", "", "", "Amount (Rs)"]];
  let row = rows.length;                    // rows written so far
  const line = (label, cell) => { rows.push([label, "", "", "", cell]); row++; return row; };
  const gross = line("Gross profit (petrol + diesel)", f(N.gross, "E9"));
  const inc = [];
  N.income.forEach(x => inc.push(line("Add: " + x.category, n(x.amount))));
  const ti = line("Total income", f(N.totalIncome, inc.length ? "E" + gross + "+SUM(E" + inc[0] + ":E" + inc[inc.length - 1] + ")" : "E" + gross));
  const ded = [];
  N.deductions.forEach(x => ded.push(line("Less: " + x.category, n(x.amount))));
  const td = line("Total deductions", ded.length ? f(N.dedTotal, "SUM(E" + ded[0] + ":E" + ded[ded.length - 1] + ")") : n(0));
  line("NET PROFIT", f(N.net, "E" + ti + "-E" + td));
  rows.push([], ["Reference only (already inside Daily sales, not counted above)"],
    ["Expenses column", "", "", "", n(r.memo.expenses)], ["Owner vehicles column (personal fuel)", "", "", "", n(r.memo.owner)], ["Oil sale column", "", "", "", n(r.memo.oil)]);
  if (r.dipValue.length) {
    rows.push([], ["3. LATEST DIP STOCK VALUE"], ["Fuel", "Dip date", "Stock (L)", "Cost of stock (Rs)", "Latest pump rate / L", "Estimated sale value (Rs)", "Estimated profit (Rs)"]);
    r.dipValue.forEach(v => rows.push([v.fuel, dt(v.key), n(v.litres, INT), n(v.cost), n(v.saleRate), n(v.saleValue), n(v.profit)]));
  }
  return sheet(rows, [44, 14, 16, 18, 18, 22, 18]);
}

function workbook(r) {
  const wb = XLSX.utils.book_new(), add = (ws, name) => XLSX.utils.book_append_sheet(wb, ws, name);
  add(summarySheet(r), "Profit Summary");
  add(dailySheet(r, "both"), "Daily Profit");
  add(dailySheet(r, "Petrol"), "Petrol Profit");
  add(dailySheet(r, "Diesel"), "Diesel Profit");
  const W = [["FIFO Workings | lot-by-lot costing of every day's sales | " + period(r)], [], ["Date", "Fuel", "Lot ID", "Lot Purchase Date", "Rate / Litre (Rs)", "Litres Taken From Lot", "Cost (Rs)"]];
  r.workings.forEach(w => W.push([dt(w.key), w.fuel, w.lotId, w.lotKey ? dt(w.lotKey) : (w.uncovered ? "no stock" : "Opening / dip stock"), n(w.rate), n(w.litres), n(w.cost)]));
  add(sheet(W, [12, 10, 16, 20, 16, 20, 16]), "FIFO Workings");
  const L = [["FIFO Stock Register | " + period(r)], [], ["Fuel", "Lot ID", "Purchase Date", "Litres In", "Rate / Litre (Rs)", "Cost (Rs)", "Used in Period (L)", "Remaining at End (L)", "Remaining Value (Rs)", "Supplier"]];
  r.register.forEach(l => L.push([l.fuel, l.id, l.key ? dt(l.key) : (l.fromDip ? "from dip stock" : "Opening"), n(l.litres), n(l.rate), n(l.cost), n(l.used), n(l.remaining), n(l.value), l.supplier]));
  add(sheet(L, [10, 16, 16, 12, 16, 16, 18, 20, 20, 24]), "FIFO Stock Register");
  const A = [["Other income and deductions entered in the app | " + period(r)], [], ["Date", "Type", "Category", "Amount (Rs)", "Note"]];
  r.adjustments.forEach(a => A.push([dt(a.key), a.kind === "income" ? "Other income" : "Deduction", a.category, n(a.amount), a.note || ""]));
  add(sheet(A, [12, 14, 30, 16, 50]), "Income & Deductions");
  const C = [["Checks & notes | " + period(r)], [], ["Check", "Result", "Status", "Detail"]];
  r.checks.forEach(c => C.push([c.name, n(c.value), c.status, c.detail]));
  C.push([], ["Method"], ["1. FIFO: each day's litres are costed from the oldest available purchase lot; a lot is available from its purchase date. Rates = Rates column of Fuel Purchase."],
    ["2. Litres and sales per day = Actual Liters Sold / Actual Amount of the Daily sales sheet (net of negative correction rows), both machines, both shifts."],
    ["3. Dip stock is not charged to profit. When 'start from dip stock' is used, the dip litres are priced at the newest lots bought before that date."],
    ["4. Net profit = gross profit + other income − deductions you entered."]);
  r.warnings.forEach(w => C.push(["Warning: " + w]));
  add(sheet(C, [60, 16, 10, 60]), "Checks & Notes");
  return XLSX.write(wb, { type: "array", bookType: "xlsx" });
}

const q = v => { const s = String(v == null ? "" : v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
const r2 = v => Math.round((v + 0) * 100) / 100;
function csv(r) {
  const h = ["Date", "Petrol Litres", "Petrol Sales", "Petrol Cost", "Petrol Gross Profit", "Diesel Litres", "Diesel Sales", "Diesel Cost", "Diesel Gross Profit", "Total Litres", "Total Sales", "Total FIFO Cost", "Total Gross Profit", "Petrol Closing Stock (L)", "Diesel Closing Stock (L)"];
  const out = [h.join(",")];
  r.days.forEach(d => out.push([d.key, d.pl, d.pa, d.pc, d.pg, d.dl, d.da, d.dc, d.dg, d.tl, d.ta, d.tc, d.tg, d.pClose, d.dClose].map((v, i) => i ? r2(v) : v).map(q).join(",")));
  const T = r.totals; out.push(["Total", T.pl, T.pa, T.pc, T.pg, T.dl, T.da, T.dc, T.dg, T.tl, T.ta, T.tc, T.tg, "", ""].map((v, i) => i && v !== "" ? r2(v) : v).map(q).join(","));
  return "\ufeff" + out.join("\r\n") + "\r\n";
}
root.Report = { workbook, csv };
})(window);
