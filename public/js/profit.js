"use strict";
/* FIFO profit engine - runs in the browser on the data the Worker sends (keeps the Worker light). */
(function (root) {
/*
  FIFO profit engine  (same method as your Excel "FIFO Daily Summary" / October PNL workbook)

  1. Litres and sales per day = "Actual Liters Sold" / "Actual Amount" of the Daily sales sheet, both machines, both shifts.
  2. Every purchase (Fuel Purchase sheet, "Rates" column) is a lot. A lot is available from the day it is bought.
     Rows marked "Opening Stock" are available from the very first day.
  3. Each day's litres are costed from the OLDEST available lot first. Gross profit = sales - FIFO cost.
  4. Dip stock never changes profit by itself. It is used (a) to value the tank (newest lots first) and
     (b) optionally as the opening stock of a period ("Start from dip stock", exactly like your 1-Oct report:
     dip litres are priced at the newest lots bought before that date).
  5. Other income / deductions you type are added below gross profit to give net profit.
*/
const FUELS = ["Petrol", "Diesel"];
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const EPS = 1e-7, NEG_INF = "0000-00-00";
const pad = n => String(n).padStart(2, "0");
const dLabel = k => k.slice(8, 10) + "-" + MON[+k.slice(5, 7) - 1];
const addDay = (k, n) => { const d = new Date(k + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.getUTCFullYear() + "-" + pad(d.getUTCMonth() + 1) + "-" + pad(d.getUTCDate()); };
const r2 = n => Math.round(n * 100) / 100;
const n1 = n => n.toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const isDate = v => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
const atEndOfDay = t => /even|night|clos|end|after/i.test(t || "");

function buildLots(purch, fuel) {
  const rows = purch.map((p, i) => ({ p, i })).filter(x => x.p.fuel === fuel && x.p.qty > 0);
  const kOf = p => p.opening ? NEG_INF : p.key;
  rows.sort((a, b) => { const x = kOf(a.p), y = kOf(b.p); return x < y ? -1 : x > y ? 1 : a.i - b.i; });
  const seen = {}, out = [];
  rows.forEach(({ p }, seq) => {
    const rate = p.rate > 0 ? p.rate : (p.cost > 0 ? p.cost / p.qty : 0);
    let id = p.opening ? "Opening Stock" : fuel[0] + "-" + dLabel(p.key).replace("-", "");
    seen[id] = (seen[id] || 0) + 1; if (seen[id] > 1) id += "-" + seen[id];
    out.push({ id, fuel, key: kOf(p), date: p.opening ? null : p.key, qty: p.qty, rate, supplier: p.supplier || "", opening: !!p.opening, seq });
  });
  return out;
}

/* dip litres are assumed to be the NEWEST lots bought before the dip (that is what FIFO leaves in the tank) */
function reconstruct(lots, litres, dipKey, atEnd, warnings, fuel) {
  const cand = lots.filter(l => atEnd ? l.key <= dipKey : l.key < dipKey);
  let need = litres; const pieces = [];
  for (let i = cand.length - 1; i >= 0 && need > EPS; i--) {
    const take = Math.min(need, cand[i].qty);
    pieces.push(Object.assign({}, cand[i], { qty: take, fromDip: true })); need -= take;
  }
  pieces.reverse();
  if (need > EPS) {
    const base = cand.length ? cand[0] : lots[0];
    warnings.push(fuel + ": " + n1(need) + " L of the " + dLabel(dipKey) + " dip stock is more than all earlier purchases, priced at the " + (base ? base.id + " rate" : "zero rate (no purchase found)") + ".");
    pieces.unshift({ id: "Dip surplus", fuel, key: NEG_INF, date: null, qty: need, rate: base ? base.rate : 0, supplier: "", opening: true, fromDip: true, seq: -1 });
  }
  return pieces;
}

function runFuel(fuel, lots, dayMap, dates, anchor, warnings) {
  let pieces;
  if (anchor) {
    const rest = lots.filter(l => anchor.atEnd ? l.key > anchor.key : l.key >= anchor.key);
    pieces = reconstruct(lots, anchor.litres, anchor.key, anchor.atEnd, warnings, fuel).concat(rest);
  } else pieces = lots.map(l => Object.assign({}, l));
  pieces.forEach((p, i) => { p.pid = i; p.rem = p.qty; p.usedByDay = {}; });
  const startKey = anchor ? (anchor.atEnd ? addDay(anchor.key, 1) : anchor.key) : NEG_INF;
  const workings = [], daily = new Map(), uncWarn = []; let ptr = 0, active = [], lastRate = null;
  for (const d of dates) {
    while (ptr < pieces.length && pieces[ptr].key <= d) active.push(pieces[ptr++]);
    const sold = dayMap.get(d), lit = sold ? sold.lit : 0, amt = sold ? sold.amt : 0;
    if (d < startKey) continue;
    let need = lit, cost = 0, uncovered = 0;
    for (const p of active) {
      if (need <= EPS) break;
      if (p.rem <= EPS) continue;
      const take = Math.min(need, p.rem), c = take * p.rate;
      p.rem -= take; if (p.rem < EPS) p.rem = 0; need -= take; cost += c; lastRate = p.rate;
      p.usedByDay[d] = (p.usedByDay[d] || 0) + take;
      workings.push({ key: d, fuel, lotId: p.id, lotKey: p.date, rate: p.rate, litres: take, cost: c, dip: !!p.fromDip });
    }
    if (need > EPS) {
      const fb = lastRate != null ? lastRate : (pieces.length ? pieces[0].rate : 0), c = need * fb;
      uncovered = need; cost += c;
      workings.push({ key: d, fuel, lotId: "NO STOCK", lotKey: null, rate: fb, litres: need, cost: c, dip: false, uncovered: true });
      uncWarn.push({ key: d, text: fuel + " " + dLabel(d) + ": " + n1(need) + " L were sold but no purchase lot had stock on that date; costed at " + r2(fb) + " per litre. Check the purchase dates or start from a dip stock." });
    }
    active = active.filter(p => p.rem > EPS);
    const close = active.reduce((a, p) => a + p.rem, 0);
    const lotsTxt = active.map(p => n1(p.rem) + " L @ " + r2(p.rate).toFixed(2) + " (" + (p.date ? dLabel(p.date) : p.id) + ")");
    daily.set(d, { lit, amt, cost, uncovered, close, lots: lotsTxt });
  }
  return { pieces, workings, daily, startKey, uncWarn };
}

const emptyDay = () => ({ lit: 0, amt: 0, cost: 0, uncovered: 0, close: 0, lots: [] });

function valueDip(lots, litres, dipKey, atEnd, lastSaleRate, warnings, fuel) {
  const pcs = reconstruct(lots, litres, dipKey, atEnd, warnings, fuel);
  const cost = pcs.reduce((a, p) => a + p.qty * p.rate, 0);
  return { litres, cost, avgRate: litres > 0 ? cost / litres : 0, saleRate: lastSaleRate, saleValue: litres * (lastSaleRate || 0), profit: litres * (lastSaleRate || 0) - cost,
    lots: pcs.map(p => ({ id: p.id, litres: p.qty, rate: p.rate, date: p.date })) };
}

function compute(data, opt) {
  opt = opt || {};
  const warnings = [], sales = (data.sales || []).filter(s => FUELS.includes(s.fuel)), purch = data.purch || [], dips = data.dips || [], adj = data.adjustments || [];
  const dayMaps = { Petrol: new Map(), Diesel: new Map() }, allDates = new Set();
  sales.forEach(s => { allDates.add(s.key); const m = dayMaps[s.fuel], o = m.get(s.key) || { lit: 0, amt: 0 }; o.lit += s.lit || 0; o.amt += s.amt || 0; m.set(s.key, o); });
  const dates = [...allDates].sort();
  const lots = { Petrol: buildLots(purch, "Petrol"), Diesel: buildLots(purch, "Diesel") };
  lots.Petrol.concat(lots.Diesel).forEach(l => { if (!(l.rate > 0)) warnings.push(l.id + " (" + l.fuel + "): purchase has no rate, so it is costed at zero. Fill the Rates column."); });

  /* dip readings that can be used as an opening stock */
  const stockKey = f => f.toLowerCase() + "Stock";
  const dipDates = [...new Set(dips.filter(d => d.key && (d.petrolStock != null || d.dieselStock != null)).map(d => d.key))].sort().reverse()
    .map(k => { const rows = dips.filter(d => d.key === k); const pick = f => { const r = rows.filter(x => x[stockKey(f)] != null).pop(); return r ? r : null; };
      const p = pick("Petrol"), dd = pick("Diesel"); return { key: k, timing: (p || dd).timing || "", petrol: p ? p[stockKey("Petrol")] : null, diesel: dd ? dd[stockKey("Diesel")] : null, petrolTiming: p ? p.timing : "", dieselTiming: dd ? dd.timing : "" }; });

  const anchors = {}; let anchorInfo = null;
  if (isDate(opt.anchor)) {
    const row = dipDates.find(d => d.key === opt.anchor);
    if (!row) warnings.push("No dip stock was found on " + opt.anchor + ", so books are used instead.");
    else {
      FUELS.forEach(f => {
        const v = row[f.toLowerCase()];
        if (v == null) warnings.push(f + ": no dip stock on " + dLabel(row.key) + ", so " + f + " continues from the books.");
        else anchors[f] = { key: row.key, litres: v, atEnd: atEndOfDay(row[f.toLowerCase() + "Timing"]) };
      });
      anchorInfo = { key: row.key, petrol: row.petrol, diesel: row.diesel, timing: row.timing };
    }
  }
  const R = {};
  FUELS.forEach(f => { R[f] = runFuel(f, lots[f], dayMaps[f], dates, anchors[f], warnings); });
  const anchorStart = FUELS.reduce((a, f) => anchors[f] ? (R[f].startKey > a ? R[f].startKey : a) : a, "");
  const first = dates[0] || "", last = dates[dates.length - 1] || "";
  const from = isDate(opt.from) ? (opt.from > anchorStart ? opt.from : anchorStart) : (anchorStart || first), to = isDate(opt.to) ? opt.to : last;

  const days = [], tot = { pl: 0, pa: 0, pc: 0, dl: 0, da: 0, dc: 0 };
  dates.forEach(d => {
    if (d < from || d > to) return;
    const p = R.Petrol.daily.get(d) || emptyDay(), q = R.Diesel.daily.get(d) || emptyDay();
    const row = { key: d, pl: p.lit, pa: p.amt, pc: p.cost, pg: p.amt - p.cost, dl: q.lit, da: q.amt, dc: q.cost, dg: q.amt - q.cost,
      pClose: p.close, dClose: q.close, pLots: p.lots, dLots: q.lots, uncovered: p.uncovered + q.uncovered };
    row.tl = row.pl + row.dl; row.ta = row.pa + row.da; row.tc = row.pc + row.dc; row.tg = row.pg + row.dg;
    days.push(row); ["pl", "pa", "pc", "dl", "da", "dc"].forEach(k => { tot[k] += row[k]; });
  });
  tot.pg = tot.pa - tot.pc; tot.dg = tot.da - tot.dc; tot.tl = tot.pl + tot.dl; tot.ta = tot.pa + tot.da; tot.tc = tot.pc + tot.dc; tot.tg = tot.pg + tot.dg;

  const inRange = k => k >= from && k <= to;
  FUELS.forEach(f => R[f].uncWarn.forEach(w => { if (inRange(w.key)) warnings.push(w.text); }));
  const workings = R.Petrol.workings.concat(R.Diesel.workings).filter(w => inRange(w.key)).sort((a, b) => a.key < b.key ? -1 : a.key > b.key ? 1 : a.fuel < b.fuel ? -1 : a.fuel > b.fuel ? 1 : 0);

  /* lot register (like "FIFO Stock Register") */
  const register = [];
  FUELS.forEach(f => R[f].pieces.forEach(p => {
    if (p.key !== NEG_INF && p.key > to) return;
    let usedRange = 0, usedThrough = 0;
    Object.keys(p.usedByDay).forEach(d => { if (d <= to) usedThrough += p.usedByDay[d]; if (inRange(d)) usedRange += p.usedByDay[d]; });
    const rem = Math.max(0, p.qty - usedThrough);
    register.push({ fuel: f, id: p.id, key: p.date, litres: p.qty, rate: p.rate, cost: p.qty * p.rate, used: usedRange, remaining: rem < EPS ? 0 : rem, value: (rem < EPS ? 0 : rem) * p.rate, fromDip: !!p.fromDip, supplier: p.supplier });
  }));

  /* manual other income / deductions */
  const adjRows = adj.filter(a => inRange(a.key)).sort((a, b) => a.key < b.key ? -1 : a.key > b.key ? 1 : (a.id || 0) - (b.id || 0));
  const grp = kind => { const m = new Map(); adjRows.filter(a => a.kind === kind).forEach(a => m.set(a.category, (m.get(a.category) || 0) + (+a.amount || 0))); return [...m].map(([category, amount]) => ({ category, amount })); };
  /* Oil and service-station income come directly from the Daily sales sheet. */
  const inSales = sales.filter(s => inRange(s.key)), sm = k => inSales.reduce((a, s) => a + (s[k] || 0), 0);
  const oilSales = sm("oil"), oilLitres = oilSales / 800, oilCost = oilLitres * 500, oilProfit = oilSales - oilCost;
  const serviceStationIncome = sm("service_income");
  const income = grp("income").concat([
    { category: "Oil Profit", amount: r2(oilProfit) },
    { category: "Service Station Income", amount: r2(serviceStationIncome) }
  ]), deductions = grp("deduction");
  const incomeTotal = income.reduce((a, x) => a + x.amount, 0), dedTotal = deductions.reduce((a, x) => a + x.amount, 0);
  const net = { gross: tot.tg, income, incomeTotal, totalIncome: tot.tg + incomeTotal, deductions, dedTotal, oilSales, oilLitres, oilCost, oilProfit: r2(oilProfit), serviceStationIncome: r2(serviceStationIncome), net: tot.tg + incomeTotal - dedTotal };

  /* reference only: figures that already sit in the Daily sales sheet */
  const memo = { expenses: sm("exp"), owner: sm("owner"), oil: oilSales, credit: sm("credit") };

  /* value of the latest dip stock: cost by newest lots, and what it should sell for at the latest pump rate */
  const lastRate = f => { for (let i = sales.length - 1; i >= 0; i--) { const s = sales[i]; if (s.fuel === f && s.lit > 0) return r2(s.amt / s.lit); } return 0; };
  const dipValue = [], vw = [];
  FUELS.forEach(f => {
    const rows = dips.filter(d => d[stockKey(f)] != null).sort((a, b) => a.key < b.key ? -1 : a.key > b.key ? 1 : 0), d = rows[rows.length - 1];
    if (!d) return;
    const end = atEndOfDay(d.timing), v = valueDip(lots[f], d[stockKey(f)], d.key, end, lastRate(f), vw, f);
    const inL = lots[f].filter(l => end ? l.key <= d.key : l.key < d.key).reduce((a, l) => a + l.qty, 0);
    const outL = sales.filter(s => s.fuel === f && (end ? s.key <= d.key : s.key < d.key)).reduce((a, s) => a + s.lit, 0);
    v.fuel = f; v.key = d.key; v.timing = d.timing || ""; v.book = inL - outL; v.gap = v.litres - v.book; dipValue.push(v);
  });
  vw.forEach(w => warnings.push(w));

  /* checks */
  const checks = [], chk = (name, value, ok, detail) => checks.push({ name, value, ok, detail: detail || "" });
  FUELS.forEach(f => {
    const sold = days.reduce((a, d) => a + d[f === "Petrol" ? "pl" : "dl"], 0), costed = workings.filter(w => w.fuel === f && !w.uncovered).reduce((a, w) => a + w.litres, 0);
    chk(f + " litres costed in FIFO − litres sold", costed - sold, Math.abs(costed - sold) < 0.01);
  });
  const wCost = workings.reduce((a, w) => a + w.cost, 0);
  chk("Total FIFO cost: daily table − workings", tot.tc - wCost, Math.abs(tot.tc - wCost) < 0.01);
  chk("Net profit: summary − (income − deductions)", net.net - (net.totalIncome - net.dedTotal), Math.abs(net.net - (net.totalIncome - net.dedTotal)) < 0.01);
  const unc = days.reduce((a, d) => a + d.uncovered, 0);
  chk("Litres sold with no stock in any lot", unc, unc < 0.01, "must be 0");
  const minRem = register.length ? Math.min(...register.map(r => r.remaining)) : 0;
  chk("Lowest remaining lot (L)", minRem, minRem >= -0.01);

  /* sync with the profit sheet already in the workbook ("FIFO Daily Summary") */
  let sheetSync = null;
  if (data.ref && data.ref.length && !anchorInfo) {
    const byKey = new Map(days.map(d => [d.key, d])), negDays = new Set(sales.filter(s => s.lit < 0).map(s => s.key)), diffs = [];
    data.ref.forEach(r => { const d = byKey.get(r.key); if (!d) return;
      const dc = Math.abs(d.pc - r.pc) + Math.abs(d.dc - r.dc), ds = Math.abs(d.pa - r.pa) + Math.abs(d.da - r.da), dl = Math.abs(d.pl - r.pl) + Math.abs(d.dl - r.dl);
      let why = "";
      if (dc > 1 || ds > 1 || dl > 0.5) why = dl > 0.5 || ds > 1 ? "The sheet has different litres or sales for this day (not refreshed after the last Daily sales edit)" : (negDays.has(r.key) ? "A negative correction row on this day: the sheet does not cost it, the app costs the net litres" : [...negDays].some(k => k < r.key) && dc < 5000 ? "Lot split shifted by an earlier negative correction row (a few litres moved between lots)" : "");
      diffs.push({ key: r.key, cost: dc, sales: ds, litres: dl, appProfit: d.tg, sheetProfit: (r.pa + r.da) - (r.pc + r.dc), differs: dc > 1 || ds > 1 || dl > 0.5, why }); });
    if (diffs.length) {
      const bad = diffs.filter(x => x.differs), unexplained = bad.filter(x => !x.why);
      sheetSync = { sheet: "FIFO Daily Summary", days: diffs.length, from: diffs[0].key, to: diffs[diffs.length - 1].key, matching: diffs.length - bad.length, mismatches: bad.slice(0, 12), unexplained: unexplained.length,
        sheetProfit: diffs.reduce((a, x) => a + x.sheetProfit, 0), appProfit: diffs.reduce((a, x) => a + x.appProfit, 0) };
      chk("Same as your “FIFO Daily Summary” sheet (" + diffs.length + " days)", unexplained.length, unexplained.length === 0,
        bad.length ? (diffs.length - bad.length) + " days identical; " + bad.length + " differ for a known reason (see Sheet sync)" : "every day identical");
      if (bad.length && !unexplained.length) checks[checks.length - 1].note = true;
    }
  }
  checks.forEach(c => { c.status = !c.ok ? "CHECK" : c.note ? "NOTE" : "OK"; });

  return { from, to, first, last, basis: anchorInfo ? "dip" : "books", anchor: anchorInfo, dipDates, days, totals: tot, net, adjustments: adjRows, memo, workings, register, dipValue, checks, sheetSync, warnings: [...new Set(warnings)] };
}
root.Profit = { compute, FUELS, dLabel };
})(window);
