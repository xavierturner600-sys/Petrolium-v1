"use strict";
/* ============ helpers ============ */
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmtN = n => Math.round(n).toLocaleString("en-IN");
const rs = n => "Rs " + fmtN(n), lt = n => fmtN(n) + " L";
const pad = n => String(n).padStart(2, "0");
const RM = matchMedia("(prefers-reduced-motion: reduce)").matches, COARSE = matchMedia("(pointer: coarse)").matches;
const todayKey = () => { const d = new Date(); return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); };
const parseKey = k => new Date(k + "T00:00:00Z");
const fmtD = k => {
  const d = parseKey(k);
  if (window.PetroliumLanguage?.get?.() === "ur") {
    const day = String(d.getUTCDate()).padStart(2, "0");
    const month = d.toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" });
    return day + "-" + month + " " + d.getUTCFullYear();
  }
  return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
};
const fmtShort = k => parseKey(k).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const monthLabel = m => new Date(m + "-01T00:00:00Z").toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
const addDays = (k, n) => { const d = parseKey(k); d.setUTCDate(d.getUTCDate() + n); return d.getUTCFullYear() + "-" + pad(d.getUTCMonth() + 1) + "-" + pad(d.getUTCDate()); };
const sum = (a, k) => a.reduce((x, r) => x + (r[k] || 0), 0);

const ROLE_VIEWS = {
  admin: ["overview", "sales", "purchases", "profit", "renovation", "dips", "entry", "credit", "clients", "creditentry", "bill", "history", "regsync", "clisync", "users", "activity", "account"],
  viewer: ["overview", "sales", "purchases", "profit", "renovation", "dips", "credit", "clients", "history", "account"],
  dip: ["dips", "entry", "account"] };
const BILLING = new Set(["credit", "clients", "creditentry", "bill", "history", "regsync", "clisync", "activity", "account"]);   // pages that load their own data
const wires = {};   // view name -> function(host) that attaches events after the page is drawn (filled by billing.js / excel-ui.js)
const ROLE_NAME = { admin: "Admin", viewer: "Viewer", dip: "Dip entry" };
const VIEW_LABELS = { overview:"Overview", sales:"Sales", purchases:"Purchases", profit:"Profit", renovation:"Renovation", dips:"Dip stock", entry:"Add entry", credit:"Credit overview", clients:"Clients", creditentry:"Credit entry", bill:"Generate bill", history:"Bill history", regsync:"Daily sale register", clisync:"Credit clients", users:"Users", activity:"Activity log", account:"My account" };
const visibleViews = () => (ROLE_VIEWS[S.me.role] || []).filter(v => v === "account" || S.me.permissions?.[v] !== false);
const isAdmin = () => S.me.role === "admin", canDip = () => S.me.role === "admin" || S.me.role === "dip";
const canDel = r => r.src === "web" && (S.me.role === "admin" || (S.me.role === "dip" && r.type === "dip"));
const S = { clientId: null, data: null, me: null, view: "overview", range: { from: "", to: "", q: "all" }, mode: "daily", showAll: false, tab: "sale", ver: "", checked: null, profit: null, basis: "books" };

async function api(url, opt = {}) {
  const o = { method: opt.method || "GET", headers: {} };
  if (opt.body) { o.headers["Content-Type"] = "application/json"; o.body = JSON.stringify(opt.body); }
  o.headers["X-Requested-With"] = "fetch";
  const r = await fetch(url, o);
  if (r.status === 401) { location.href = "/login"; throw new Error("Signed out"); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || "Request failed");
  return j;
}
const byKey = (a, b) => a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
async function load() {
  const d = await api("/api/data");
  d.sales.sort(byKey); d.purch.sort(byKey); d.dips.sort(byKey);
  S.data = d; S.ver = d.version; S.checked = new Date();
  if (S.me.role !== "dip") { try { S.reno = await api("/api/renovation"); } catch (e) { S.reno = { rows: [], meta: { error: e.message, warnings: [] } }; } }
  if (S.view === "profit") await loadProfit();
  status();
}
function status() {
  const m = S.data.meta, t = S.checked.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  $("#live").className = "live" + (m.error ? " err" : "");
  $("#statusText").textContent = m.error ? "Problem" : "Live · " + (m.modified ? "Excel synced " + new Date(m.modified * 1000).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : "no Excel yet") + " · " + t;
  const b = $("#banner"), w = (m.warnings || []).filter(x => !/oil purchase sheet is present but is not imported|separate oil-purchase ledger/i.test(String(x)));
  if (m.error) { b.className = "banner"; b.textContent = m.error + ". The numbers below are the last ones that could be read."; }
  else if (w.length) { b.className = "banner warn"; b.innerHTML = "<b>Check your Excel file (from the last upload)</b><ul>" + w.map(x => "<li>" + esc(x) + "</li>").join("") + "</ul>"; }
  else { b.className = "banner hidden"; b.textContent = ""; }
}

/* ============ numbers ============ */
function stockOf(f, upto) {
  const openingDip = S.data.dips.find(d => d.key === "2026-12-01" && /morning/i.test(d.timing || "") && d[dipKey(f)] != null);
  const useDipOpening = !!openingDip && (!upto || upto >= openingDip.key);
  const P = S.data.purch.filter(p => p.fuel === f && (!useDipOpening || p.key >= openingDip.key));
  const Sl = S.data.sales.filter(s => s.fuel === f && (!useDipOpening || s.key >= openingDip.key) && (!upto || s.key <= upto));
  const open = useDipOpening ? openingDip[dipKey(f)] : sum(P.filter(p => p.opening), "qty");
  const bought = sum(P.filter(p => !p.opening && (!upto || p.key <= upto)), "qty"), sold = sum(Sl, "lit");
  const days = {}; Sl.forEach(s => days[s.key] = (days[s.key] || 0) + s.lit);
  const last = Object.keys(days).sort().slice(-7), avg = last.length ? last.reduce((a, k) => a + days[k], 0) / last.length : 0;
  return { open, bought, sold, left: open + bought - sold, avg };
}
const cap = f => S.data.settings.capacity[f];
const dipKey = f => f.toLowerCase() + "Stock";
const latestDip = f => { const a = S.data.dips.filter(d => d[dipKey(f)] != null); return a.length ? a[a.length - 1] : null; };
const inR = k => { const { from, to } = S.range; return (!from || k >= from) && (!to || k <= to); };
const lastRate = (type, f) => {
  const a = type === "sale" ? S.data.sales.filter(r => r.fuel === f && r.lit > 0).map(r => r.amt / r.lit) : S.data.purch.filter(r => r.fuel === f && r.rate > 0).map(r => r.rate);
  return a.length ? Math.round(a[a.length - 1] * 100) / 100 : "";
};
const gapHtml = v => { const c = Math.abs(v) <= 100 ? "" : v < 0 ? "neg" : "pos"; return '<span class="var ' + c + '">' + (v > 0 ? "+" : v < 0 ? "−" : "") + fmtN(Math.abs(v)) + " L</span>"; };

/* ============ tank ============ */
function levelT(frac) {
  if (frac <= 0) return 0; if (frac >= 1) return 1;
  const vol = t => { const u = 1 - 2 * t; return (Math.acos(u) - u * Math.sqrt(1 - u * u)) / Math.PI; };
  let lo = 0, hi = 1; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; vol(m) < frac ? lo = m : hi = m; } return (lo + hi) / 2;
}
function tankSVG(f, frac) {
  const X = 60, Y = 20, W = 570, D = 150, B = Y + D, R = 66, k = f.toLowerCase();
  const t = levelT(Math.max(0, Math.min(1, frac))), top = B - D * t;
  const wave = (amp, ph, yy) => { let d = "M" + (X - 130) + "," + (B + 4); for (let x = X - 130; x <= X + W + 130; x += 6) d += " L" + x + "," + (yy + amp * Math.sin(((x + ph) / 120) * 2 * Math.PI)); return d + " L" + (X + W + 130) + "," + (B + 4) + " Z"; };
  let ticks = ""; [0, .25, .5, .75, 1].forEach(q => { const y = B - D * levelT(q); ticks += '<line class="tk-tick" x1="' + (X - 14) + '" x2="' + (X - 6) + '" y1="' + y + '" y2="' + y + '"/><text class="tk-text" x="' + (X - 18) + '" y="' + (y + 4) + '" text-anchor="end" font-size="11">' + q * 100 + "%</text>"; });
  const id = "clip" + f;
  return '<svg viewBox="0 0 660 196" role="img" aria-label="' + f + " tank " + Math.round(frac * 100) + ' percent full"><defs><clipPath id="' + id + '"><rect x="' + X + '" y="' + Y + '" width="' + W + '" height="' + D + '" rx="' + R + '"/></clipPath>' +
    '<linearGradient id="g' + f + '" x1="0" y1="0" x2="0" y2="1"><stop class="st-' + k + '" offset="0" stop-opacity=".8"/><stop class="st-' + k + '" offset="1"/></linearGradient>' +
    '<linearGradient id="s' + f + '" x1="0" y1="0" x2="0" y2="1"><stop class="st-shine" offset="0" stop-opacity=".45"/><stop class="st-shine" offset="1" stop-opacity="0"/></linearGradient></defs>' +
    '<rect class="tk-glass" x="' + X + '" y="' + Y + '" width="' + W + '" height="' + D + '" rx="' + R + '"/>' +
    '<g clip-path="url(#' + id + ')"><g class="liq">' + (t > 0 ? '<g class="wave b" opacity=".5"><path class="fill-' + k + '" d="' + wave(3.5, 40, top - 2) + '"/></g><g class="wave"><path d="' + wave(3, 0, top) + '" fill="url(#g' + f + ')"/></g>' : "") + "</g>" +
    '<rect x="' + (X + 28) + '" y="' + (Y + 9) + '" width="' + (W - 56) + '" height="20" rx="10" fill="url(#s' + f + ')"/></g>' +
    '<rect class="tk-line" x="' + X + '" y="' + Y + '" width="' + W + '" height="' + D + '" rx="' + R + '"/>' + ticks + "</svg>";
}

/* ============ pieces ============ */
const cnt = (v, fmt) => '<span data-count="' + v + '"' + (fmt ? ' data-fmt="' + fmt + '"' : "") + ">" + (fmt === "pct" ? Math.round(v) + "%" : fmtN(v)) + "</span>";
const kv = (a, b) => '<div class="kv"><span>' + a + "</span><b>" + b + "</b></div>";
function table(cols, rows, foot) {
  if (!rows.length) return '<div class="empty">Nothing to show for this period.</div>';
  return '<div class="scroll"><table><thead><tr>' + cols.map(c => '<th class="' + (c.l ? "l" : "") + '">' + c.h + "</th>").join("") + "</tr></thead><tbody>" +
    rows.map(r => '<tr class="' + (r._new ? "is-new" : "") + '">' + cols.map(c => '<td class="' + (c.l ? "l" : "") + '">' + c.f(r) + "</td>").join("") + "</tr>").join("") + "</tbody>" +
    (foot ? "<tfoot><tr>" + cols.map(c => '<td class="' + (c.l ? "l" : "") + '">' + (foot[c.h] == null ? "" : foot[c.h]) + "</td>").join("") + "</tr></tfoot>" : "") + "</table></div>";
}
function rangeBar(spanOverride) {
  const q = S.range.q, s = S.data.sales, span = spanOverride != null ? spanOverride : s.length ? "Data: " + fmtD(s[0].key) + " – " + fmtD(s[s.length - 1].key) : "";
  return '<div class="range"><div class="seg-choice" id="quick">' + [["all", "All time"], ["month", "Latest month"], ["30", "Last 30 days"], ["7", "Last 7 days"]].map(([v, l]) => '<button data-q="' + v + '" class="' + (q === v ? "on" : "") + '">' + l + "</button>").join("") + "</div>" +
    '<label>From <input type="date" id="rFrom" value="' + S.range.from + '"></label><label>To <input type="date" id="rTo" value="' + S.range.to + '"></label><span class="range__info">' + span + "</span></div>";
}
function setQuick(q) {
  const s = S.data.sales; S.range.q = q; S.showAll = false;
  if (!s.length || q === "all") { S.range.from = S.range.to = ""; return; }
  const last = s[s.length - 1].key;
  if (q === "month") { S.range.from = last.slice(0, 7) + "-01"; S.range.to = last; } else { S.range.from = addDays(last, -(+q - 1)); S.range.to = last; }
}
const daily = Sl => { const m = new Map(); Sl.forEach(r => { const o = m.get(r.key) || { key: r.key, pl: 0, dl: 0, pa: 0, da: 0, exp: 0, credit: 0, owner: 0, comp: 0, oil: 0, rcash: 0, cashcr: 0, service_income: 0 };
  if (r.fuel === "Petrol") { o.pl += r.lit; o.pa += r.amt; } else { o.dl += r.lit; o.da += r.amt; }
  o.exp += r.exp; o.credit += r.credit; o.owner += r.owner; o.comp += r.comp; o.oil += r.oil; o.rcash += r.rcash; o.cashcr += r.cashcr; o.service_income += r.service_income; m.set(r.key, o); });
  return [...m.values()].sort(byKey); };

/* ============ views ============ */
const daysBetween = (a, b) => Math.round((parseKey(b) - parseKey(a)) / 864e5);
function tankCard(f) {
  const k = f.toLowerCase(), dip = latestDip(f), book = stockOf(f), c = cap(f);
  const litres = dip ? dip[dipKey(f)] : book.left, frac = litres / c, pct = Math.max(0, frac * 100);
  const lvl = pct <= 15 ? ["crit", "Critical – reorder"] : pct <= 35 ? ["low", "Getting low"] : ["ok", "Stock OK"];
  const days = book.avg > 0 && litres > 0 ? litres / book.avg : null;
  let info;
  if (dip) {
    const age = daysBetween(dip.key, todayKey());
    const sold = sum(S.data.sales.filter(s => s.fuel === f && s.key > dip.key), "lit");
    const when = age <= 0 ? "today" : age === 1 ? "yesterday" : age + " days ago";
    info = '<div class="dipline"><span>Dip taken <b>' + fmtShort(dip.key) + (dip.timing ? " · " + esc(dip.timing) : "") + '</b> <span class="' + (age >= 2 ? "var neg" : "muted") + '">(' + when + (age >= 2 ? " – time to update" : "") + ")</span></span>" +
      (sold > 0 ? '<span class="muted">Sold since: <b>' + lt(sold) + "</b></span>" : "") +
      '<span class="grow"></span>' + (canDip() ? '<button class="chip-btn sm" data-act="add-dip">Update dip</button>' : "") + '</div>';
  } else info = '<div class="dipline"><span class="muted">No dip estimate yet, so this shows book stock.</span><span class="grow"></span>' + (canDip() ? '<button class="chip-btn sm" data-act="add-dip">Add dip</button>' : "") + '</div>';
  const warn = litres < 0 ? '<span class="var neg">Stock is negative – check entries</span>' : frac > 1 ? '<span class="var pos">Above the capacity you set</span>' : "";
  return '<article class="card tank span-6" data-card><header class="card__head"><h2 class="card__title"><i class="sw sw--' + k + '"></i>' + f + '</h2><span class="badge ' + lvl[0] + '">' + Math.round(pct) + "% · " + lvl[1] + "</span></header>" +
    '<p class="big">' + cnt(litres) + "<small>" + (dip ? "litres from dip estimate" : "litres (book stock)") + "</small></p>" + tankSVG(f, frac) +
    '<div class="tank__foot">' + "<span>Opening <b>" + lt(book.open) + "</b></span><span>Purchased <b>" + lt(book.bought) + "</b></span><span>Sold <b>" + lt(book.sold) + "</b></span>" +
    (days != null ? "<span>≈ <b>" + days.toFixed(1) + " days</b> left at " + lt(book.avg) + "/day</span>" : "") + "<span>Capacity <b>" + lt(c) + "</b></span>" + warn + "</div>" + info + "</article>";
}
function chartCard(Sl) {
  const days = daily(Sl).slice(-14), max = Math.max(1, ...days.map(d => d.pl + d.dl));
  const bars = days.map(d => '<div class="bar" data-tip="' + fmtD(d.key) + " — Petrol " + lt(d.pl) + ", Diesel " + lt(d.dl) + '"><div class="bar__stack"><div class="bar__d" style="height:' + d.dl / max * 100 + '%"></div><div class="bar__p" style="height:' + d.pl / max * 100 + '%"></div></div><span class="bar__x">' + parseKey(d.key).getUTCDate() + "</span></div>").join("");
  return '<article class="card span-7" data-card><header class="card__head"><h2 class="card__title">Litres per day</h2><span class="muted">latest 14 days in range</span></header><div class="legend"><span><i class="sw sw--petrol"></i>Petrol</span><span><i class="sw sw--bar"></i>Diesel</span></div>' +
    (days.length ? '<div class="bars"><span class="tip"></span>' + bars + "</div>" : '<div class="empty">No sales in this period.</div>') + "</article>";
}
function purchCard(P) {
  const last = P[P.length - 1];
  return '<article class="card span-5" data-card><header class="card__head"><h2 class="card__title">Fuel purchases</h2></header>' +
    kv("Petrol bought", lt(sum(P.filter(r => r.fuel === "Petrol"), "qty"))) + kv("Diesel bought", lt(sum(P.filter(r => r.fuel === "Diesel"), "qty"))) + kv("Purchase cost", rs(sum(P, "cost"))) + kv("Paid", rs(sum(P, "paid"))) + kv("Balance due", rs(sum(P, "due"))) +
    (last ? kv("Last delivery", fmtD(last.key) + " · " + esc(last.fuel)) : "") + "</article>";
}
function accCard(Sl) {
  const g = [["Cash received", [["Received in cash", "rcash"], ["Received in account", "racc"], ["Cash Credit", "cashcr"]]], ["Given out or on credit", [["Expenses", "exp"], ["Credit sale", "credit"], ["Owner vehicles", "owner"], ["Company account", "comp"]]], ["Other sales", [["Oil sale (lubricants)", "oil"], ["Service Station Income", "service_income"]]]];
  return '<article class="card span-5" data-card><header class="card__head"><h2 class="card__title">Cash flow</h2></header><div id="acc">' + g.map((x, i) => '<section class="acc__item"><h3><button class="acc__head" type="button" aria-expanded="' + !i + '">' + x[0] + '<svg class="ico acc__chev"><use href="#i-chev"/></svg></button></h3><div class="acc__body"' + (i ? " hidden" : "") + '><div class="inner">' + x[1].map(([l, k]) => kv(l, rs(sum(Sl, k)))).join("") + "</div></div></section>").join("") + "</div></article>";
}
function vOverview() {
  const D = S.data, Sl = D.sales.filter(r => inR(r.key)), P = D.purch.filter(r => inR(r.key) && !r.opening);
  const by = f => Sl.filter(r => r.fuel === f), pL = sum(by("Petrol"), "lit"), dL = sum(by("Diesel"), "lit"), pA = sum(by("Petrol"), "amt"), dA = sum(by("Diesel"), "amt");
  const tot = pA + dA, days = new Set(Sl.map(r => r.key)).size, ps = tot ? Math.round(pA / tot * 100) : 50, ds = tot ? 100 - ps : 50;
  const h = new Date().getHours(), greet = h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
  return '<h1 class="hello__title" data-split>' + greet + ", " + esc(S.me.displayName || D.settings.displayName) + "</h1>" +
    '<div class="hello__row"><div class="rail" aria-label="Share of fuel sale"><div class="seg seg--petrol" style="--w:' + ps + '"><span class="seg__label">Petrol sale</span><span class="seg__bar"><i class="seg__fill" data-fill></i><b class="seg__num">' + cnt(ps, "pct") + '</b></span></div>' +
    '<div class="seg seg--diesel" style="--w:' + ds + '"><span class="seg__label">Diesel sale</span><span class="seg__bar"><i class="seg__fill" data-fill></i><b class="seg__num">' + cnt(ds, "pct") + "</b></span></div></div>" +
    '<dl class="stats"><div class="stat"><dt class="stat__lab"><svg class="ico"><use href="#i-cash"/></svg>Fuel sale</dt><dd class="stat__num"><small class="pre">Rs</small>' + cnt(tot) + "</dd></div>" +
    '<div class="stat"><dt class="stat__lab"><svg class="ico"><use href="#i-drop"/></svg>Litres sold</dt><dd class="stat__num">' + cnt(pL + dL) + '<small class="post">L</small></dd></div>' +
    '<div class="stat"><dt class="stat__lab"><svg class="ico"><use href="#i-cal"/></svg>Days</dt><dd class="stat__num">' + cnt(days) + "</dd></div></dl></div>" + rangeBar() +
    '<div class="bento">' + tankCard("Petrol") + tankCard("Diesel") + chartCard(Sl) + purchCard(P) +
    accCard(Sl) + "</div>";
}
function vSales() {
  const Sl = S.data.sales.filter(r => inR(r.key));
  let html;
  if (S.mode === "daily") {
    const all = daily(Sl).reverse(), rows = S.showAll ? all : all.slice(0, 45), t = k => sum(all, k);
    html = table([{ h: "Date", l: 1, f: r => fmtD(r.key) }, { h: "Petrol L", f: r => fmtN(r.pl) }, { h: "Diesel L", f: r => fmtN(r.dl) }, { h: "Total L", f: r => fmtN(r.pl + r.dl) }, { h: "Petrol Rs", f: r => fmtN(r.pa) }, { h: "Diesel Rs", f: r => fmtN(r.da) },
      { h: "Total sale", f: r => "<b>" + fmtN(r.pa + r.da) + "</b>" }, { h: "Expenses", f: r => fmtN(r.exp) }, { h: "Credit sale", f: r => fmtN(r.credit) }, { h: "Owner veh.", f: r => fmtN(r.owner) }, { h: "Company acc.", f: r => fmtN(r.comp) }, { h: "Oil sale", f: r => fmtN(r.oil) }, { h: "Cash recd", f: r => fmtN(r.rcash) }, { h: "Cash Credit", f: r => fmtN(r.cashcr) }, { h: "Service Station Income", f: r => fmtN(r.service_income) }], rows,
      { Date: "Total (" + all.length + " days)", "Petrol L": fmtN(t("pl")), "Diesel L": fmtN(t("dl")), "Total L": fmtN(t("pl") + t("dl")), "Petrol Rs": fmtN(t("pa")), "Diesel Rs": fmtN(t("da")), "Total sale": fmtN(t("pa") + t("da")), Expenses: fmtN(t("exp")), "Credit sale": fmtN(t("credit")), "Owner veh.": fmtN(t("owner")), "Company acc.": fmtN(t("comp")), "Oil sale": fmtN(t("oil")), "Cash recd": fmtN(t("rcash")), "Cash Credit": fmtN(t("cashcr")), "Service Station Income": fmtN(t("service_income")) }) +
      (all.length > 45 ? '<div class="toolbar" style="margin:14px 0 0"><button class="chip-btn" data-act="more">' + (S.showAll ? "Show latest 45 days only" : "Show all " + all.length + " days") + "</button></div>" : "");
  } else {
    const m = new Map(), g = k => { if (!m.has(k)) m.set(k, { k, pl: 0, dl: 0, amt: 0, exp: 0, credit: 0, cashcr: 0, service_income: 0, bq: 0, bc: 0 }); return m.get(k); };
    Sl.forEach(r => { const o = g(r.key.slice(0, 7)); r.fuel === "Petrol" ? o.pl += r.lit : o.dl += r.lit; o.amt += r.amt; o.exp += r.exp; o.credit += r.credit; o.cashcr += r.cashcr; o.service_income += r.service_income; });
    S.data.purch.filter(r => inR(r.key) && !r.opening).forEach(r => { const o = g(r.key.slice(0, 7)); o.bq += r.qty; o.bc += r.cost; });
    html = table([{ h: "Month", l: 1, f: r => monthLabel(r.k) }, { h: "Petrol L", f: r => fmtN(r.pl) }, { h: "Diesel L", f: r => fmtN(r.dl) }, { h: "Total L", f: r => fmtN(r.pl + r.dl) }, { h: "Fuel sale Rs", f: r => "<b>" + fmtN(r.amt) + "</b>" }, { h: "Expenses", f: r => fmtN(r.exp) }, { h: "Credit sale", f: r => fmtN(r.credit) }, { h: "Cash Credit", f: r => fmtN(r.cashcr) }, { h: "Service Station Income", f: r => fmtN(r.service_income) }, { h: "Purchased L", f: r => fmtN(r.bq) }, { h: "Purchase cost Rs", f: r => fmtN(r.bc) }],
      [...m.values()].sort((a, b) => b.k.localeCompare(a.k)));
  }
  return '<h1 class="view__title" data-split>Sales</h1>' + rangeBar() + '<div class="toolbar"><div class="seg-choice" id="mode"><button data-m="daily" class="' + (S.mode === "daily" ? "on" : "") + '">Daily</button><button data-m="monthly" class="' + (S.mode === "monthly" ? "on" : "") + '">Monthly</button></div></div><div class="card" data-card>' + html + "</div>";
}
const srcTag = r => '<span class="tag ' + r.src + '">' + (r.src === "web" ? "Added here" : "Excel") + "</span>";
const delBtn = r => canDel(r) ? '<button class="x-btn" data-del="' + r.type + ":" + r.id + '">Delete</button>' : "";
function vPurchases() {
  const rows = S.data.purch.filter(r => inR(r.key)).slice().reverse(), real = rows.filter(r => !r.opening), t = k => sum(real, k);
  return '<h1 class="view__title" data-split>Fuel purchases</h1>' + rangeBar() + '<div class="card" data-card>' + table([
    { h: "Date", l: 1, f: r => fmtD(r.key) }, { h: "Fuel", l: 1, f: r => '<i class="sw sw--' + r.fuel.toLowerCase() + '"></i>' + r.fuel }, { h: "Supplier", l: 1, f: r => esc(r.supplier || "–") },
    { h: "Litres", f: r => fmtN(r.qty) }, { h: "Rate", f: r => r.rate ? r.rate.toFixed(2) : "–" }, { h: "Total cost", f: r => fmtN(r.cost) }, { h: "Paid", f: r => r.paid == null ? "–" : fmtN(r.paid) },
    { h: "Balance", f: r => r.due == null ? "–" : fmtN(r.due) }, { h: "Remarks", l: 1, f: r => esc(r.remarks) }, { h: "Source", l: 1, f: srcTag }, { h: "", f: delBtn }], rows,
    { Date: "Total (excl. opening stock)", Litres: fmtN(t("qty")), "Total cost": fmtN(t("cost")), Paid: fmtN(t("paid")), Balance: fmtN(t("due")) }) + "</div>";
}
function vDips() {
  const rows = S.data.dips.slice().reverse();
  const side = (f, r) => { const st = r[dipKey(f)], dp = r[f.toLowerCase() + "Dip"]; return [dp == null ? "–" : String(+dp.toFixed(2)), st == null ? "–" : fmtN(st)]; };
  const cols = [{ h: "Date", l: 1, f: r => fmtD(r.key) }, { h: "Timing", l: 1, f: r => esc(r.timing || "–") }];
  ["Petrol", "Diesel"].forEach(f => [["dip", 0], ["dip stock L", 1]].forEach(([n, i]) => cols.push({ h: f + " " + n, f: r => side(f, r)[i] })));
  cols.push({ h: "Source", l: 1, f: srcTag }, { h: "", f: delBtn });
  return '<h1 class="view__title" data-split>Dip stock</h1><div class="toolbar">' + (canDip() ? '<button class="dark-btn" data-act="add-dip"><svg class="ico"><use href="#i-plus"/></svg>Add dip reading</button>' : "") + '</div><div class="card" data-card>' +
    (rows.length ? table(cols, rows) : '<div class="empty">No dip readings yet. Use Add dip reading, or upload your Daily Sale Register Excel.</div>') + "</div>";
}
const fld = (n, l, o = {}) => '<label class="field">' + l + (o.sel ? '<select name="' + n + '">' + o.sel.map(x => "<option" + (x === o.val ? " selected" : "") + ">" + x + "</option>").join("") + "</select>" : '<input name="' + n + '" type="' + (o.type || "number") + '" ' + (o.type === "text" || o.type === "date" ? "" : 'inputmode="decimal" step="any" min="0" ') + (o.val != null ? 'value="' + esc(o.val) + '" ' : "") + (o.ph ? 'placeholder="' + o.ph + '" ' : "") + (o.max ? 'maxlength="' + o.max + '" ' : "") + (o.req ? "required" : "") + ">") + (o.hint ? '<span class="field__hint">' + o.hint + "</span>" : "") + "</label>";
function entryForm() {
  if (S.tab === "sale") { const r = lastRate("sale", "Petrol");
    return fld("key", "Date", { type: "date", val: todayKey(), req: 1 }) + fld("shift", "Shift", { sel: ["Day", "Night"] }) + fld("fuel", "Fuel", { sel: ["Petrol", "Diesel"] }) + fld("lit", "Litres sold", { req: 1 }) + fld("rate", "Rate per litre", { val: r, req: 1, hint: "Filled from the last sale" }) +
      fld("exp", "Expenses") + fld("credit", "Credit sale") + fld("owner", "Owner vehicles") + fld("comp", "Company account") + fld("cashcr", "Cash Credit") + fld("service_income", "Service Station Income") + fld("oil", "Oil sale") + fld("racc", "Received in account") + fld("rcash", "Received in cash") + '<p class="preview" id="prev" style="grid-column:1/-1"></p>'; }
  if (S.tab === "purchase") return fld("key", "Date", { type: "date", val: todayKey(), req: 1 }) + fld("fuel", "Fuel", { sel: ["Petrol", "Diesel"] }) + fld("supplier", "Supplier", { type: "text", max: 60 }) + fld("invoice", "Invoice no", { type: "text", max: 40 }) +
    fld("qty", "Litres", { req: 1 }) + fld("rate", "Rate per litre", { val: lastRate("purchase", "Petrol"), req: 1 }) + fld("cost", "Total cost", { hint: "Leave empty to use litres × rate" }) + fld("paid", "Paid so far") + fld("remarks", "Remarks", { type: "text", max: 200 }) + '<p class="preview" id="prev" style="grid-column:1/-1"></p>';
  return fld("key", "Date", { type: "date", val: todayKey(), req: 1 }) + fld("timing", "Dip timing", { type: "text", max: 30, ph: "e.g. Morning" }) + fld("petrolDip", "Petrol dip reading") + fld("petrolStock", "Petrol stock (litres)") + fld("dieselDip", "Diesel dip reading") + fld("dieselStock", "Diesel stock (litres)");
}
function vEntry() {
  if (!isAdmin()) S.tab = "dip";
  const web = [...S.data.sales, ...S.data.purch, ...S.data.dips].filter(r => r.src === "web" && (isAdmin() || r.type === "dip")).sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || "")).slice(0, 12);
  const sm = r => r.type === "sale" ? r.fuel + " " + lt(r.lit) + " · " + rs(r.amt) + (r.shift ? " · " + esc(r.shift) : "") : r.type === "purchase" ? r.fuel + " " + lt(r.qty) + " · " + rs(r.cost) + (r.supplier ? " · " + esc(r.supplier) : "") : "Petrol " + (r.petrolStock == null ? "–" : lt(r.petrolStock)) + " · Diesel " + (r.dieselStock == null ? "–" : lt(r.dieselStock));
  const titles = { sale: "Add a sale", purchase: "Add a fuel purchase", dip: "Add a dip reading" };
  return '<h1 class="view__title" data-split>Add entry</h1><div class="toolbar"><div class="seg-choice" id="etabs">' + [["sale", "Sale"], ["purchase", "Purchase"], ["dip", "Dip reading"]].filter(x => isAdmin() || x[0] === "dip").map(([v, l]) => '<button data-e="' + v + '" class="' + (S.tab === v ? "on" : "") + '">' + l + "</button>").join("") + "</div></div>" +
    '<div class="bento"><article class="card span-7" data-card><header class="card__head"><h2 class="card__title">' + titles[S.tab] + '</h2></header><form class="form" id="entryForm" novalidate>' + entryForm() + '<div class="form__foot"><button class="dark-btn" type="submit">Save entry</button><span class="form__err" id="formErr" role="alert"></span></div></form></article>' +
    '<article class="card span-5" data-card><header class="card__head"><h2 class="card__title">Added here</h2></header>' + (web.length ? web.map(r => '<div class="kv"><span><span class="tag web">' + r.type + "</span> " + fmtShort(r.key) + '<br><span class="muted">' + sm(r) + '</span></span>' + (canDel(r) ? '<button class="x-btn" data-del="' + r.type + ":" + r.id + '">Delete</button>' : "") + '</div>').join("") : '<div class="empty">Entries you add here show up in the totals straight away. If you later upload an Excel file that already contains them, the duplicates can be removed automatically.</div>') + "</article></div>";
}
let USERS = [];
function vUsers() {
  const roleSel = (v, n) => '<select name="' + n + '">' + Object.keys(ROLE_NAME).map(r => '<option value="' + r + '"' + (r === v ? " selected" : "") + ">" + ROLE_NAME[r] + "</option>").join("") + "</select>";
  const rows = USERS.map(u => '<tr data-user="' + esc(u.username) + '"><td class="l"><b>' + esc(u.username) + (u.username === S.me.user ? ' <span class="tag">you</span>' : "") + '</b></td><td class="l">' + esc(u.displayName) + '</td><td class="l">' + roleSel(u.role, "role") + '</td><td class="l"><select name="active"><option value="1"' + (u.active ? " selected" : "") + '>Active</option><option value="0"' + (u.active ? "" : " selected") + '>Disabled</option></select>' + (u.must_change ? ' <span class="tag">must change pw</span>' : "") + '</td><td class="l"><input type="password" name="pw" placeholder="New password" autocomplete="new-password" minlength="10"></td><td class="l"><button class="chip-btn sm" data-uact="save">Save</button> ' + (u.username === S.me.user ? "" : '<button class="x-btn" data-uact="del">Delete</button>') + "</td></tr>").join("");
  const manageable = USERS;
  if (!S.accessUser || !manageable.some(u => u.username === S.accessUser)) S.accessUser = manageable[0]?.username || "";
  const selected = manageable.find(u => u.username === S.accessUser);
  const options = manageable.map(u => '<option value="' + esc(u.username) + '"' + (u.username === S.accessUser ? " selected" : "") + ">" + esc(u.username) + " · " + ROLE_NAME[u.role] + (u.username === S.me.user ? " · You" : "") + "</option>").join("");
  const switches = selected ? (ROLE_VIEWS[selected.role] || []).map(view => {
    const on = view === "account" || !selected.permissions || selected.permissions[view] !== false;
    return '<label class="access-switch"><span><b>' + esc(VIEW_LABELS[view] || view) + '</b><small>' + (view === "account" ? "Always available" : on ? "Visible in this user's panel" : "Hidden from this user's panel") + '</small></span><input type="checkbox" data-permission="' + view + '"' + (on ? " checked" : "") + (view === "account" ? " disabled" : "") + '><i aria-hidden="true"></i></label>';
  }).join("") : '<p class="empty">No user accounts are available to configure.</p>';
  return '<h1 class="view__title" data-split>Users</h1><div class="bento"><article class="card span-7" data-card><header class="card__head"><h2 class="card__title">Accounts</h2><span class="muted">change a role or password, then press Save</span></header><div class="scroll"><table><thead><tr><th class="l">Username</th><th class="l">Name</th><th class="l">Role</th><th class="l">Status</th><th class="l">Reset password</th><th class="l"></th></tr></thead><tbody>' + rows + "</tbody></table></div></article>" +
    '<article class="card span-5" data-card><header class="card__head"><h2 class="card__title">Add a user</h2></header><form class="form" id="userForm" novalidate>' + fld("username", "Username", { type: "text", max: 30, req: 1 }) + fld("displayName", "First name", { type: "text", max: 24 }) +
    '<label class="field">Password<input name="password" type="password" minlength="10" autocomplete="new-password" required><span class="field__hint">10+ characters with letters and numbers. Viewer accounts can sign in immediately; other roles must change their password at first sign-in.</span></label><label class="field">Role' + roleSel("viewer", "role") + '</label><div class="form__foot"><button class="dark-btn" type="submit">Create user</button><span class="form__err" id="userErr" role="alert"></span></div></form></article>' +
    '<article class="card span-12" data-card><header class="card__head"><h2 class="card__title">Control section switches</h2><span class="muted">Manage what each account can see</span></header>' +
    (manageable.length ? '<label class="field access-user">Choose user<select id="accessUser">' + options + '</select></label><div class="access-grid">' + switches + '</div><p class="field__hint">Switch OFF to hide a section for this account. Changes save immediately. Other users will need to sign in again; changes to your own account take effect after refresh. My Account always stays available.</p>' : switches) +
    "</article>" +
    '<article class="card span-12" data-card><header class="card__head"><h2 class="card__title">What each role can do</h2></header>' + kv('<span class="badge">Admin</span>', "Sees and edits everything, changes settings, adds users and assigns roles") + kv('<span class="badge">Viewer</span>', "Read-only access to sections enabled by admin switches") + kv('<span class="badge">Dip entry</span>', "Can only access Dip stock and add Estimated Dip Stock readings, if enabled") + kv('<span class="badge">Billing</span>', "Viewer can see enabled client, balance and bill-history sections; Admin manages billing.") + "</article></div>";
}
/* ============ renovation (read from the "Renovation Cost" sheet of Mustafa_Petroleum.xlsx) ============ */
const groupSum = (rows, f) => { const m = new Map(); rows.forEach(r => { const k = f(r); const o = m.get(k) || { k, amount: 0, n: 0 }; o.amount += r.amount; o.n++; m.set(k, o); }); return [...m.values()].sort((a, b) => b.amount - a.amount); };
function renoList(rows) {
  const q = (S.rq || "").toLowerCase(), m = S.rm || "all";
  const list = rows.filter(r => (m === "all" || r.method === m) && (!q || (r.category + " " + r.remark + " " + r.method).toLowerCase().includes(q)))
    .sort((a, b) => a.key < b.key ? 1 : a.key > b.key ? -1 : b.id - a.id);
  return table([{ h: "Date", l: 1, f: r => fmtD(r.key) }, { h: "Category", l: 1, f: r => esc(r.category) }, { h: "Amount (Rs)", f: r => "<b>" + fmtN(r.amount) + "</b>" }, { h: "Payment method", l: 1, f: r => esc(r.method) }, { h: "Remark", l: 1, f: r => esc(r.remark || "–") }], list,
    { Date: "Total (" + list.length + " entries)", "Amount (Rs)": fmtN(sum(list, "amount")) });
}
function vRenovation() {
  const title = '<h1 class="view__title" data-split>Renovation</h1>', R = S.reno;
  if (!R) return title + '<div class="empty">Loading…</div>';
  const M = R.meta;
  if (M.error && !R.rows.length) return title + '<div class="banner">' + esc(M.error) + "</div>";
  const rows = R.rows.filter(r => inR(r.key)), total = sum(rows, "amount");
  const cats = groupSum(rows, r => r.category), mets = groupSum(rows, r => r.method), months = groupSum(rows, r => r.key.slice(0, 7)).sort((a, b) => b.k.localeCompare(a.k));
  const top = cats.slice(0, 12), rest = cats.slice(12), mx = Math.max(1, cats.length ? cats[0].amount : 1, sum(rest, "amount"));
  const bar = (name, v, n) => '<div class="hb"><span class="hb__name" title="' + esc(name) + '">' + esc(name) + '</span><span class="hb__track"><i class="hb__fill" data-fill style="width:' + Math.max(1.5, v / mx * 100) + '%"></i></span><span class="hb__val">' + fmtN(v) + "<small>" + (total ? Math.round(v / total * 100) : 0) + "%</small></span></div>";
  const warn = M.error ? '<div class="banner">' + esc(M.error) + ". Showing the last rows that could be read.</div>" : "";
  const warn2 = (M.warnings || []).length ? '<div class="banner warn"><b>Check your Excel file</b><ul>' + M.warnings.map(w => "<li>" + esc(w) + "</li>").join("") + "</ul></div>" : "";
  const methods = ["all", ...new Set(R.rows.map(r => r.method))];
  return title + warn + warn2 + rangeBar(R.rows.length ? "Data: " + fmtD(R.rows.reduce((m, r) => r.key < m ? r.key : m, R.rows[0].key)) + " – " + fmtD(R.rows.reduce((m, r) => r.key > m ? r.key : m, R.rows[0].key)) : "") +
    '<dl class="stats pstats"><div class="stat"><dt class="stat__lab"><svg class="ico"><use href="#i-cash"/></svg>Total spent</dt><dd class="stat__num"><small class="pre">Rs</small>' + cnt(total) + "</dd></div>" +
    '<div class="stat"><dt class="stat__lab"><svg class="ico"><use href="#i-cal"/></svg>Entries</dt><dd class="stat__num">' + cnt(rows.length) + "</dd></div>" +
    '<div class="stat"><dt class="stat__lab"><svg class="ico"><use href="#i-hammer"/></svg>Categories</dt><dd class="stat__num">' + cnt(cats.length) + "</dd></div></dl>" +
    '<div class="bento"><article class="card span-7" data-card><header class="card__head"><h2 class="card__title">Where the money went</h2><span class="muted">by category</span></header>' +
    (top.length ? top.map(c => bar(c.k, c.amount)).join("") + (rest.length ? bar(rest.length + " other categories", sum(rest, "amount")) : "") : '<div class="empty">No renovation entries in this period.</div>') + "</article>" +
    '<article class="card span-5" data-card><header class="card__head"><h2 class="card__title">How it was paid</h2></header>' + mets.map(c => kv(esc(c.k) + ' <span class="muted">· ' + c.n + "</span>", rs(c.amount) + ' <span class="muted">' + (total ? Math.round(c.amount / total * 100) : 0) + "%</span>")).join("") +
    '<h3 class="subhead">By month</h3>' + months.map(c => kv(monthLabel(c.k), rs(c.amount))).join("") + "</article>" +
    '<article class="card span-12" data-card><header class="card__head"><h2 class="card__title">All entries</h2><span class="muted">from ' + esc(M.file) + " · Renovation Cost sheet · " + (M.modified ? "uploaded " + new Date(M.modified * 1000).toLocaleDateString("en-GB") : "not uploaded yet") + "</span></header>" +
    '<div class="reno-tools" id="renoTools"><input class="search" id="renoQ" type="search" placeholder="Search category or remark" value="' + esc(S.rq || "") + '" maxlength="60"><div class="seg-choice" id="renoM">' + methods.map(m => '<button data-rm="' + esc(m) + '" class="' + ((S.rm || "all") === m ? "on" : "") + '">' + (m === "all" ? "All methods" : esc(m)) + "</button>").join("") + '</div></div><div id="renoList">' + renoList(rows) + "</div></article></div>";
}
const views = { renovation: vRenovation, users: vUsers, overview: vOverview, sales: vSales, purchases: vPurchases, profit: vProfit, dips: vDips, entry: vEntry };

/* ============ profit ============ */
const INCOME_CATS = ["Service Pump Income", "Outside Supplies Profit", "Oil Sale Profit", "Other Income"];
const DEDUCT_CATS = ["Employees Pay", "Electricity & Internet Bills", "Other Expenses", "Personal Fuel", "Other Deduction"];
const pv = v => '<span class="var ' + (Math.round(v) < 0 ? "neg" : Math.round(v) > 0 ? "pos" : "") + '">' + (Math.round(v) < 0 ? "−" : "") + fmtN(Math.abs(v)) + "</span>";
async function loadProfit() {
  const D = S.data;
  S.profit = Profit.compute({ sales: D.sales, purch: D.purch, dips: D.dips, adjustments: D.adjustments, ref: D.ref || [] }, { from: S.range.from || "", to: S.range.to || "", anchor: S.basis !== "books" ? S.basis : "books" });
}
const loadScript = src => (loadScript.c = loadScript.c || {})[src] || (loadScript.c[src] = new Promise((ok, no) => { const e = document.createElement("script"); e.src = src; e.onload = ok; e.onerror = () => no(new Error("Could not load " + src)); document.head.appendChild(e); }));
function download(blob, name) { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000); }
async function exportProfit(fmt) {
  const P = S.profit, name = "Profit_" + (P.from || "all") + "_to_" + (P.to || "all");
  if (fmt === "csv") return download(new Blob([Report.csv(P)], { type: "text/csv;charset=utf-8" }), name + ".csv");
  await loadScript("/vendor/xlsx.full.min.js");
  download(new Blob([Report.workbook(P)], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), name + ".xlsx");
}
async function rerender(mode) { if (S.view === "profit") { try { await loadProfit(); } catch (x) { toast(x.message, true); } } render(mode); }
function profitChart(P) {
  const days = P.days.slice(-31);
  if (!days.length) return '<div class="empty">No sales in this period.</div>';
  const W = 700, H = 230, top = 16, bot = 190, L = 54, n = days.length, slot = (W - L - 8) / n, bw = Math.max(3, Math.min(16, slot / 2 - 2));
  const vals = days.flatMap(d => [d.pg, d.dg]), mx = Math.max(0, ...vals), mn = Math.min(0, ...vals), span = (mx - mn) || 1, y = v => top + (mx - v) / span * (bot - top), z = y(0);
  let g = '<line class="pz" x1="' + L + '" x2="' + (W - 4) + '" y1="' + z + '" y2="' + z + '"/>';
  [mx, mn].forEach(v => { if (Math.abs(v) > 0) g += '<text class="pt" x="' + (L - 6) + '" y="' + (y(v) + 4) + '" text-anchor="end">' + (v < 0 ? "−" : "") + fmtN(Math.abs(v)) + "</text>"; });
  g += '<text class="pt" x="' + (L - 6) + '" y="' + (z + 4) + '" text-anchor="end">0</text>';
  days.forEach((d, i) => {
    const cx = L + slot * i + slot / 2, tip = fmtD(d.key) + " — Petrol " + (d.pg < 0 ? "−" : "") + "Rs " + fmtN(Math.abs(d.pg)) + ", Diesel " + (d.dg < 0 ? "−" : "") + "Rs " + fmtN(Math.abs(d.dg));
    const bar = (v, x, c) => '<rect class="' + c + '" x="' + x + '" y="' + Math.min(y(v), z) + '" width="' + bw + '" height="' + Math.max(1, Math.abs(y(v) - z)) + '" rx="3"/>';
    g += "<g><title>" + esc(tip) + "</title>" + bar(d.pg, cx - bw - 1, "pb-p") + bar(d.dg, cx + 1, "pb-d") + "</g>";
    if (n <= 16 || i % 2 === 0) g += '<text class="pt" x="' + cx + '" y="' + (H - 12) + '" text-anchor="middle">' + parseKey(d.key).getUTCDate() + "</text>";
  });
  return '<div class="legend"><span><i class="sw sw--petrol"></i>Petrol</span><span><i class="sw sw--bar"></i>Diesel</span></div><svg class="pchart" viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Daily gross profit, petrol and diesel">' + g + "</svg>";
}
function adjCard(P) {
  const N = P.net, row = a => '<div class="kv"><span>' + fmtShort(a.key) + " · " + esc(a.category) + (a.note ? '<br><span class="muted">' + esc(a.note) + "</span>" : "") + '</span><span class="adjr"><b>' + fmtN(a.amount) + "</b>" + (a.src === "web" && isAdmin() ? '<button class="x-btn" data-del="adjustment:' + a.id + '">Delete</button>' : "") + "</span></div>";
  const inc = N.income, ded = P.adjustments.filter(a => a.kind === "deduction");
  const incomeRow = a => '<div class="kv"><span>' + esc(a.category) + '</span><b>' + fmtN(a.amount) + '</b></div>';
  const opt = a => a.map(x => '<option value="' + esc(x) + '">').join("");
  return '<article class="card span-7" data-card><header class="card__head"><h2 class="card__title">Net profit</h2><span class="badge ' + (N.net < 0 ? "crit" : "ok") + '">' + (N.net < 0 ? "Loss" : "Profit") + " Rs " + fmtN(Math.abs(N.net)) + "</span></header>" +
    kv("Gross profit (petrol + diesel)", pv(N.gross)) +
    '<h3 class="subhead">Add: other income</h3>' + (inc.length ? inc.map(incomeRow).join("") : '<p class="muted small">None entered for this period.</p>') + '<details class="ref"><summary>Oil profit calculation</summary>' + kv("Oil sale amount", rs(N.oilSales)) + kv("Litres sold (sale ÷ Rs 800)", fmtN(N.oilLitres)) + kv("Oil purchase cost (litres × Rs 500)", rs(N.oilCost)) + kv("Oil profit", rs(N.oilProfit)) + "</details>" + kv("Total income", "<b>" + fmtN(N.totalIncome) + "</b>") +
    '<h3 class="subhead">Less: deductions</h3>' + (ded.length ? ded.map(row).join("") : '<p class="muted small">None entered for this period.</p>') + kv("Total deductions", "<b>" + fmtN(N.dedTotal) + "</b>") +
    '<div class="kv kv--net"><span>NET PROFIT</span><b>' + pv(N.net) + "</b></div>" +
    (isAdmin() ? '<h3 class="subhead">Add your own line</h3><form class="form" id="adjForm" novalidate>' +
    fld("kind", "Type", { sel: ["Deduction", "Other income"] }) + '<label class="field">Category<input name="category" list="catList" maxlength="40" required placeholder="e.g. Employees Pay"></label><datalist id="catList">' + opt(DEDUCT_CATS) + "</datalist>" +
    fld("key", "Date", { type: "date", val: P.to || todayKey(), req: 1 }) + fld("amount", "Amount (Rs)", { req: 1 }) + fld("note", "Note (optional)", { type: "text", max: 200 }) +
    '<div class="form__foot"><button class="dark-btn" type="submit">Add line</button><span class="form__err" id="adjErr" role="alert"></span></div></form>' : "") +
    '<p class="muted small">Amounts count in the period that contains their date. Deductions: salaries, bills, expenses, personal fuel, anything you want taken off. Other income: service pump, outside supplies, oil sale profit.</p>' +
    '<details class="ref"><summary>Already inside your Daily sales sheet (reference only, not counted above)</summary>' + kv("Expenses column", rs(P.memo.expenses)) + kv("Owner vehicles column (personal fuel)", rs(P.memo.owner)) + kv("Oil sale column (sale amount, not profit)", rs(P.memo.oil)) + "</details></article>";
}
function dipValueCard(P) {
  if (!P.dipValue.length) return '<article class="card span-5" data-card><header class="card__head"><h2 class="card__title">Dip stock value</h2></header><div class="empty">Add a dip reading to see what the stock in the tank cost and what it should sell for.</div></article>';
  return '<article class="card span-5" data-card><header class="card__head"><h2 class="card__title">Dip stock value</h2><span class="muted">estimate, not in profit</span></header>' + P.dipValue.map(v =>
    '<section class="dv"><h3 class="subhead"><i class="sw sw--' + v.fuel.toLowerCase() + '"></i>' + v.fuel + " · dip " + fmtShort(v.key) + (v.timing ? " · " + esc(v.timing) : "") + "</h3>" +
    kv("Stock in tank (dip)", lt(v.litres)) + kv("Cost of that stock (newest lots first)", rs(v.cost) + ' <span class="muted">@ ' + v.avgRate.toFixed(2) + "</span>") +
    kv("Latest pump rate", v.saleRate ? v.saleRate.toFixed(2) + " / L" : "–") + kv("Estimated sale value", rs(v.saleValue)) + kv("Estimated profit when sold", pv(v.profit)) +
    '<p class="muted small">' + v.lots.map(l => fmtN(l.litres) + " L @ " + l.rate.toFixed(2) + (l.date ? " (" + fmtShort(l.date) + ")" : "")).join("; ") + "</p></section>").join("") + "</article>";
}
function vProfit() {
  const P = S.profit; if (!P) return '<h1 class="view__title" data-split>Profit</h1><div class="empty">Loading…</div>';
  const T = P.totals, N = P.net, qs = new URLSearchParams(); if (P.from) qs.set("from", P.from); if (P.to) qs.set("to", P.to); if (S.basis !== "books") qs.set("anchor", S.basis);
  
  const basisOpts = '<option value="books"' + (S.basis === "books" ? " selected" : "") + ">Continuous books (FIFO from the first day)</option>" + P.dipDates.map(d => '<option value="' + d.key + '"' + (S.basis === d.key ? " selected" : "") + ">Start from dip stock of " + fmtD(d.key) + " (" + (d.petrol == null ? "–" : fmtN(d.petrol)) + " L petrol, " + (d.diesel == null ? "–" : fmtN(d.diesel)) + " L diesel)</option>").join("");
  const unc = P.days.some(d => d.uncovered > 0.01);
  const warn = P.warnings.length ? '<div class="banner warn"><b>Please check</b><ul>' + P.warnings.slice(0, 6).map(w => "<li>" + esc(w) + "</li>").join("") + (P.warnings.length > 6 ? "<li>… and " + (P.warnings.length - 6) + " more</li>" : "") + "</ul>" + (unc && S.basis === "books" ? "<p>Tip: use “Start from dip stock” below to restart the FIFO from a real tank reading.</p>" : "") + "</div>" : "";
  const all = P.days.slice().reverse(), rows = S.showAll ? all : all.slice(0, 45), t = k => T[k];
  const stk = (v, l) => '<span title="' + esc(l.join("\n")) + '">' + fmtN(v) + "</span>";
  const daily = table([{ h: "Date", l: 1, f: r => fmtD(r.key) }, { h: "Petrol L", f: r => fmtN(r.pl) }, { h: "Petrol sales", f: r => fmtN(r.pa) }, { h: "Petrol cost", f: r => fmtN(r.pc) }, { h: "Petrol profit", f: r => "<b>" + pv(r.pg) + "</b>" },
    { h: "Diesel L", f: r => fmtN(r.dl) }, { h: "Diesel sales", f: r => fmtN(r.da) }, { h: "Diesel cost", f: r => fmtN(r.dc) }, { h: "Diesel profit", f: r => "<b>" + pv(r.dg) + "</b>" }, { h: "Total profit", f: r => "<b>" + pv(r.tg) + "</b>" },
    { h: "Petrol stock", f: r => stk(r.pClose, r.pLots) }, { h: "Diesel stock", f: r => stk(r.dClose, r.dLots) }], rows,
    { Date: "Total (" + all.length + " days)", "Petrol L": fmtN(t("pl")), "Petrol sales": fmtN(t("pa")), "Petrol cost": fmtN(t("pc")), "Petrol profit": fmtN(t("pg")), "Diesel L": fmtN(t("dl")), "Diesel sales": fmtN(t("da")), "Diesel cost": fmtN(t("dc")), "Diesel profit": fmtN(t("dg")), "Total profit": fmtN(t("tg")) }) +
    (all.length > 45 ? '<div class="toolbar" style="margin:14px 0 0"><button class="chip-btn" data-act="more">' + (S.showAll ? "Show latest 45 days only" : "Show all " + all.length + " days") + "</button></div>" : "");
  const lotRows = P.register.filter(l => l.used > 0.005 || l.remaining > 0.005);
  const lots = table([{ h: "Fuel", l: 1, f: r => '<i class="sw sw--' + r.fuel.toLowerCase() + '"></i>' + r.fuel }, { h: "Lot", l: 1, f: r => esc(r.id) + (r.fromDip ? ' <span class="tag">dip</span>' : "") }, { h: "Bought", l: 1, f: r => r.key ? fmtShort(r.key) : "Opening" }, { h: "Litres in", f: r => fmtN(r.litres) }, { h: "Rate / L", f: r => r.rate.toFixed(2) },
    { h: "Used in period", f: r => fmtN(r.used) }, { h: "Remaining", f: r => fmtN(r.remaining) }, { h: "Remaining value", f: r => fmtN(r.value) }], lotRows);
  const S2 = P.sheetSync, sync = S2 ? '<h3 class="subhead">Sync with your “' + esc(S2.sheet) + '” sheet</h3><p class="small">' + S2.matching + " of " + S2.days + " days (" + fmtShort(S2.from) + " – " + fmtShort(S2.to) + ") are identical to the sheet. " +
    (S2.mismatches.length ? "Differences:</p>" + S2.mismatches.map(m => '<div class="kv"><span>' + fmtShort(m.key) + '<br><span class="muted small">' + esc(m.why || "Unexplained, please check") + "</span></span><b>" + pv(m.appProfit - m.sheetProfit) + "</b></div>").join("") + '<p class="muted small">Figures are app profit minus sheet profit for that day.</p>' : "Nothing differs.</p>") : "";
  const checks = P.checks.map(c => '<div class="kv"><span>' + esc(c.name) + (c.detail ? '<br><span class="muted small">' + esc(c.detail) + "</span>" : "") + '</span><span class="badge ' + (c.status === "OK" ? "ok" : c.status === "NOTE" ? "low" : "crit") + '">' + c.status + "</span></div>").join("");
  return '<h1 class="view__title" data-split>Profit</h1>' + rangeBar() +
    '<div class="toolbar"><label class="field basis">Stock basis<select id="basisSel">' + basisOpts + '</select></label><span class="grow"></span><button class="dark-btn" data-act="export-xlsx"><svg class="ico"><use href="#i-out"/></svg>Export Excel</button><button class="chip-btn" data-act="export-csv">Daily CSV</button></div>' +
    (S.basis !== "books" && P.from ? '<p class="muted small" style="margin:-6px 0 14px">Profit counted from ' + fmtD(P.from) + ": dip litres are priced at the newest lots bought before that date, then FIFO continues.</p>" : "") + warn +
    '<dl class="stats pstats"><div class="stat"><dt class="stat__lab"><svg class="ico"><use href="#i-cash"/></svg>Gross profit</dt><dd class="stat__num"><small class="pre">Rs</small>' + cnt(T.tg) + "</dd></div>" +
    '<div class="stat"><dt class="stat__lab"><i class="sw sw--petrol"></i>Petrol profit</dt><dd class="stat__num">' + cnt(T.pg) + "</dd></div>" +
    '<div class="stat"><dt class="stat__lab"><i class="sw sw--bar"></i>Diesel profit</dt><dd class="stat__num">' + cnt(T.dg) + "</dd></div>" +
    '<div class="stat"><dt class="stat__lab"><svg class="ico"><use href="#i-drop"/></svg>Net profit</dt><dd class="stat__num"><small class="pre">Rs</small>' + cnt(N.net) + "</dd></div></dl>" +
    '<div class="bento"><article class="card span-7" data-card><header class="card__head"><h2 class="card__title">Daily gross profit</h2><span class="muted">latest 31 days in range</span></header>' + profitChart(P) + "</article>" +
    '<article class="card span-5" data-card><header class="card__head"><h2 class="card__title">Petrol vs diesel</h2></header>' +
    [["Petrol", "pl", "pa", "pc", "pg"], ["Diesel", "dl", "da", "dc", "dg"]].map(([f, l, a, c, g]) => '<section class="dv"><h3 class="subhead"><i class="sw sw--' + f.toLowerCase() + '"></i>' + f + "</h3>" + kv("Litres sold", lt(T[l])) + kv("Sales", rs(T[a])) + kv("FIFO cost", rs(T[c])) + kv("Gross profit", pv(T[g])) + kv("Profit per litre", T[l] ? (T[g] / T[l] < 0 ? "−" : "") + (Math.abs(T[g] / T[l])).toFixed(2) : "–") + "</section>").join("") + "</article>" +
    adjCard(P) + dipValueCard(P) +
    '<article class="card span-12" data-card><header class="card__head"><h2 class="card__title">Daily profit, petrol and diesel</h2><span class="muted">hover a stock figure to see the lots</span></header>' + daily + "</article>" +
    '<article class="card span-7" data-card><header class="card__head"><h2 class="card__title">FIFO lots</h2><span class="muted">oldest lot is used first</span></header>' + lots + "</article>" +
    '<article class="card span-5" data-card><header class="card__head"><h2 class="card__title">Checks</h2></header>' + checks + sync + "</article></div>";
}
function wireAdj() {
  const f = $("#adjForm"); if (!f) return;
  const sync = () => $("#catList").innerHTML = (f.elements.kind.value === "Deduction" ? DEDUCT_CATS : INCOME_CATS).map(x => '<option value="' + esc(x) + '">').join("");
  f.elements.kind.addEventListener("change", sync);
  f.addEventListener("submit", async e => {
    e.preventDefault(); $("#adjErr").textContent = ""; const btn = $("button[type=submit]", f); btn.disabled = true;
    const d = formData(f); d.kind = d.kind === "Deduction" ? "deduction" : "income";
    try { await api("/api/entries", { method: "POST", body: { type: "adjustment", data: d } }); await load(); toast("Line added"); render(null); }
    catch (x) { $("#adjErr").textContent = x.message; btn.disabled = false; }
  });
}

function wireUsers() {
  const f = $("#userForm");
  f.addEventListener("submit", async e => {
    e.preventDefault(); $("#userErr").textContent = "";
    try { await api("/api/users", { method: "POST", body: formData(f) }); USERS = (await api("/api/users")).users; toast("User created"); render(null); }
    catch (x) { $("#userErr").textContent = x.message; }
  });
}
/* ============ motion ============ */
const fmtCount = (el, v) => el.dataset.fmt === "pct" ? Math.round(v) + "%" : fmtN(v);
function split(t) { if (t.dataset.done) return; const s = t.textContent; t.setAttribute("aria-label", s); t.innerHTML = s.split(" ").map(w => '<span class="w">' + [...w].map(c => '<span class="ch" aria-hidden="true">' + esc(c) + "</span>").join("") + "</span>").join(" "); t.dataset.done = 1; }
function enter(root, mode) {
  if (RM || !mode || !window.gsap) return;
  const tl = gsap.timeline({ defaults: { ease: "power3.out" } });
  const full = mode === "full", t = $("[data-split]", root);
  if (full && t) { split(t); tl.from($$(".ch", t), { yPercent: 110, opacity: 0, duration: .8, stagger: .026 }, 0); }
  if (full) tl.from($$("[data-card]", root), { y: 28, opacity: 0, duration: .8, stagger: .07 }, .15);
  $$("[data-count]", root).forEach(el => { const to = +el.dataset.count, o = { v: 0 }; el.textContent = fmtCount(el, 0); tl.to(o, { v: to, duration: 1.3, ease: "power2.out", onUpdate: () => { el.textContent = fmtCount(el, o.v); }, onComplete: () => { el.textContent = fmtCount(el, to); } }, .2); });
  tl.from($$("[data-fill]", root), { scaleX: 0, duration: 1.1, stagger: .08, ease: "power3.inOut" }, .3);
  tl.from($$(".bar__p,.bar__d", root), { scaleY: 0, duration: .8, stagger: .03 }, .4);
  tl.from($$(".liq", root), { y: 160, duration: 1.5 }, .25);
  if (full) tl.from($$("tbody tr", root).slice(0, 24), { opacity: 0, x: -10, duration: .5, stagger: .02 }, .35);
}
function movePillTo(a, animate) {
  if (!a || !$("#pill") || !window.gsap) return;
  const p = { x: a.offsetLeft, y: a.offsetTop, width: a.offsetWidth, height: a.offsetHeight };
  animate && !RM ? gsap.to("#pill", Object.assign({ duration: .32, ease: "power3.out", overwrite: true }, p)) : gsap.set("#pill", p);
}
function movePill(animate) { movePillTo($(".tab.is-active"), animate); }
const tabsNav = $("#tabs");
if (tabsNav) {
  tabsNav.addEventListener("pointerover", e => {
    if (matchMedia("(max-width:900px)").matches) return;
    const tab = e.target.closest(".tab");
    if (tab && tabsNav.contains(tab)) movePillTo(tab, true);
  });
  tabsNav.addEventListener("pointerleave", () => movePill(true));
}
function toast(msg, bad) {
  const t = $("#toast"); t.textContent = msg; t.classList.toggle("bad", !!bad);
  if (RM) { t.style.opacity = 1; t.style.transform = "translate(-50%,0)"; clearTimeout(toast.t); toast.t = setTimeout(() => { t.style.opacity = 0; }, 2600); return; }
  gsap.killTweensOf(t); gsap.fromTo(t, { y: 30, opacity: 0 }, { y: 0, opacity: 1, duration: .4, ease: "power3.out" }); gsap.to(t, { y: 30, opacity: 0, duration: .3, delay: 2.6 });
}

/* ============ routing / rendering ============ */
async function go(v, mode) {
  S.view = v;
  $$(".tab").forEach(t => { const on = t.dataset.view === v; t.classList.toggle("is-active", on); on ? t.setAttribute("aria-current", "page") : t.removeAttribute("aria-current"); });
  movePill(mode === "full" && !go.first);
  const host = $("#view");
  if (mode === "full" && !RM && host.children.length) await new Promise(r => gsap.to(host, { opacity: 0, y: 12, duration: .24, ease: "power2.inOut", onComplete: r }));
  if (v === "profit") { try { await loadProfit(); } catch (x) { S.profit = null; } }
  if (v === "users") { try { USERS = (await api("/api/users")).users; } catch (x) { toast(x.message, true); } }
  render(mode);
  if (!RM && mode === "full") gsap.fromTo(host, { opacity: 0, y: 12 }, { opacity: 1, y: 0, duration: .34, ease: "power3.out", clearProps: "opacity,transform" });
  else gsap.set(host, { opacity: 1, y: 0 });
  go.first = false;
}
function render(mode) {
  const host = $("#view"), v = S.view, out = views[v]();
  const done = html => {
    if (S.view !== v) return;                                   // user already moved to another page
    host.innerHTML = html;
    if (v === "entry") wireForm(); if (v === "profit") wireAdj(); if (v === "users") wireUsers(); if (wires[v]) wires[v](host);
    wireTips(host); enter(host, mode);
  };
  if (out && typeof out.then === "function") {
    if (!host.children.length || mode) host.innerHTML = '<div class="empty">Loading…</div>';
    out.then(done).catch(x => { if (S.view === v) host.innerHTML = '<div class="banner">' + esc(x.message) + "</div>"; });
  } else done(out);
}
function wireTips(root) {
  const tip = $(".tip", root); if (!tip || !window.gsap) return;
  $$(".bar", root).forEach(b => {
    b.addEventListener("pointerenter", () => { tip.textContent = b.dataset.tip; const r = b.getBoundingClientRect(), p = tip.parentElement.getBoundingClientRect(); gsap.set(tip, { x: Math.min(Math.max(0, r.left - p.left + r.width / 2 - tip.offsetWidth / 2), p.width - tip.offsetWidth), y: 0 }); gsap.to(tip, { opacity: 1, duration: .15 }); });
    b.addEventListener("pointerleave", () => gsap.to(tip, { opacity: 0, duration: .15 }));
  });
}
function toggleAcc(btn) {
  const body = btn.parentElement.nextElementSibling, open = btn.getAttribute("aria-expanded") === "true";
  btn.setAttribute("aria-expanded", String(!open));
  if (RM) { body.hidden = open; return; }
  if (open) gsap.to(body, { height: 0, duration: .35, ease: "power3.inOut", onComplete: () => { body.hidden = true; body.style.height = ""; } });
  else { body.hidden = false; gsap.fromTo(body, { height: 0 }, { height: "auto", duration: .4, ease: "power3.out", onComplete: () => { body.style.height = ""; } }); }
}

/* ============ entry form ============ */
function formData(f) { const d = {}; new FormData(f).forEach((v, k) => { d[k] = v; }); return d; }
function wireForm() {
  const f = $("#entryForm"), prev = $("#prev");
  const calc = () => { if (!prev) return; const d = formData(f), a = S.tab === "sale" ? +d.lit * +d.rate : +d.cost || +d.qty * +d.rate; prev.textContent = a > 0 ? (S.tab === "sale" ? "Amount: " : "Total cost: ") + rs(a) : ""; };
  f.addEventListener("input", calc);
  f.elements.fuel && f.elements.fuel.addEventListener("change", () => { f.elements.rate.value = lastRate(S.tab, f.elements.fuel.value); calc(); });
  calc();
  f.addEventListener("submit", async e => {
    e.preventDefault(); $("#formErr").textContent = "";
    const btn = $("button[type=submit]", f); btn.disabled = true;
    try {
      await api("/api/entries", { method: "POST", body: { type: S.tab, data: formData(f) } });
      await load(); toast({ sale: "Sale saved", purchase: "Purchase saved", dip: "Dip reading saved" }[S.tab]);
      const keep = { key: f.elements.key.value }; render(null); $("#entryForm").elements.key.value = keep.key;
    } catch (x) { $("#formErr").textContent = x.message; btn.disabled = false; }
  });
}

/* ============ five-minute inactivity timeout ============ */
const IDLE_LIMIT = 5 * 60 * 1000;
let lastUserActivity = Date.now(), idleTimer = null, idleSigningOut = false;
function resetIdleTimer() {
  if (idleSigningOut) return;
  lastUserActivity = Date.now();
  clearTimeout(idleTimer);
  idleTimer = setTimeout(async () => {
    idleSigningOut = true;
    try { await fetch("/api/logout", { method: "POST", headers: { "X-Requested-With": "fetch" } }); } catch {}
    location.replace("/login?reason=idle");
  }, IDLE_LIMIT);
}
["pointerdown","keydown","touchstart","scroll","input","change","click"].forEach(type =>
  document.addEventListener(type, resetIdleTimer, { passive: true, capture: true })
);
resetIdleTimer();

/* ============ events ============ */
document.addEventListener("click", async e => {
  const t = e.target.closest("button,a"); if (!t) return;
  if (t.classList.contains("tab")) { if (t.dataset.view === S.view) { S.clientId = null; render("light"); } else location.hash = t.dataset.view; return; }
  if (t.dataset.act === "export-xlsx" || t.dataset.act === "export-csv") { try { await exportProfit(t.dataset.act === "export-csv" ? "csv" : "xlsx"); } catch (x) { toast(x.message, true); } return; }
  if (t.closest("#quick") && t.dataset.q) { setQuick(t.dataset.q); await rerender("light"); return; }
  if (t.closest("#renoM") && t.dataset.rm) { S.rm = t.dataset.rm; render(null); return; }
  if (t.closest("#mode") && t.dataset.m) { S.mode = t.dataset.m; S.showAll = false; render("light"); return; }
  if (t.closest("#etabs") && t.dataset.e) { S.tab = t.dataset.e; render("light"); return; }
  if (t.classList.contains("acc__head")) { toggleAcc(t); return; }
  if (t.dataset.act === "more") { S.showAll = !S.showAll; render(null); return; }
  if (t.dataset.act === "add-dip") { S.tab = "dip"; if (S.view === "entry") render("light"); else location.hash = "entry"; return; }
  if (t.dataset.uact) {
    const tr = t.closest("tr"), name = tr.dataset.user;
    try {
      if (t.dataset.uact === "del") { if (!confirm("Delete user " + name + "?")) return; await api("/api/users/" + encodeURIComponent(name), { method: "DELETE" }); toast("User deleted"); }
      else { const b = { role: tr.querySelector("[name=role]").value, active: tr.querySelector("[name=active]").value === "1" }; const pw = tr.querySelector("[name=pw]").value; if (pw) b.password = pw; await api("/api/users/" + encodeURIComponent(name), { method: "PUT", body: b }); toast("Saved"); }
      USERS = (await api("/api/users")).users; render(null);
    } catch (x) { toast(x.message, true); }
    return;
  }
  if (t.dataset.del) {
    const [type, id] = t.dataset.del.split(":");
    if (!confirm("Delete this entry? This cannot be undone.")) return;
    try { await api("/api/entries/" + type + "/" + id, { method: "DELETE" }); await load(); render(null); toast("Entry deleted"); } catch (x) { toast(x.message, true); }
  }
});
document.addEventListener("input", e => {
  if (e.target.id === "renoQ") { S.rq = e.target.value; $("#renoList").innerHTML = renoList(S.reno.rows.filter(r => inR(r.key))); }
});
document.addEventListener("change", async e => {
  if (e.target.id === "accessUser") { S.accessUser = e.target.value; render(null); return; }
  if (e.target.matches("[data-permission]")) {
    const user = USERS.find(u => u.username === S.accessUser), view = e.target.dataset.permission; if (!user) return;
    const permissions = Object.assign({}, user.permissions || {}, { [view]: e.target.checked }); e.target.disabled = true;
    try {
      const result = await api("/api/users/" + encodeURIComponent(user.username) + "/permissions", { method: "PUT", body: { permissions } });
      user.permissions = result.permissions || permissions;
      if (user.username === S.me.user) { S.me.permissions = user.permissions; toast("Your tab settings are saved"); location.reload(); }
      else { toast("Access updated. The selected user must sign in again."); render(null); }
    } catch (x) { toast(x.message, true); render(null); }
    return;
  }
  if (e.target.id === "rFrom" || e.target.id === "rTo") { S.range = { from: $("#rFrom").value, to: $("#rTo").value, q: "" }; S.showAll = false; rerender("light"); }
  if (e.target.id === "basisSel") { S.basis = e.target.value; S.showAll = false; rerender("light"); }
});
window.addEventListener("hashchange", () => { const v = location.hash.slice(1); if (S.data && views[v] && v !== S.view && !S.me.must_change && visibleViews().includes(v)) { S.showAll = false; S.clientId = S.pendingClient || null; S.pendingClient = null; go(v, "full"); } });
window.addEventListener("resize", () => movePill(false));
$("#status").addEventListener("click", async () => { try { await load(); render(null); toast("Refreshed"); } catch (x) { toast(x.message, true); } });
$("#btnOut").addEventListener("click", async () => { try { await api("/api/logout", { method: "POST" }); } finally { location.href = "/login"; } });

$("#btnTheme").addEventListener("click", e => { Theme.toggle(e.currentTarget); if (!RM) gsap.fromTo("#btnTheme", { rotate: -80 }, { rotate: 0, duration: .6, ease: "back.out(2)" }); });
const markTheme = () => $$("#themeSeg button").forEach(b => b.classList.toggle("on", b.dataset.tm === Theme.mode()));
$("#themeSeg").addEventListener("click", e => { const b = e.target.closest("[data-tm]"); if (b) { Theme.set(b.dataset.tm); markTheme(); } });
document.addEventListener("themechange", markTheme);
const dlg = $("#dlg");
if ($("#btnSettings")) $("#btnSettings").addEventListener("click", () => {
  const f = $("#dlgForm"), s = S.data.settings; f.displayName.value = s.displayName; f.cp.value = s.capacity.Petrol; f.cd.value = s.capacity.Diesel; $("#dlgErr").textContent = ""; markTheme();
  dlg.showModal(); if (!RM) gsap.fromTo($(".modal__body", dlg), { scale: .94, opacity: 0, y: 14 }, { scale: 1, opacity: 1, y: 0, duration: .4, ease: "power3.out", clearProps: "transform,opacity" });
});
dlg.addEventListener("click", e => { if (e.target === dlg || e.target.closest("[data-close]")) dlg.close(); });
$("#dlgForm").addEventListener("submit", async e => {
  e.preventDefault(); const f = e.target;
  try { await api("/api/settings", { method: "PUT", body: { displayName: f.displayName.value, capacity: { Petrol: f.cp.value, Diesel: f.cd.value } } }); dlg.close(); await load(); render("light"); toast("Settings saved"); }
  catch (x) { $("#dlgErr").textContent = x.message; }
});
if (!COARSE && !RM) document.addEventListener("pointermove", e => {
  // only the single nearest button is pulled, so neighbours never collide
  let best = null, bd = 1e9;
  const els = $$(".magnetic");
  els.forEach(el => { const r = el.getBoundingClientRect(), dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2), d = Math.hypot(dx, dy);
    if (d < bd && Math.abs(dx) < r.width / 2 + 10 && Math.abs(dy) < r.height / 2 + 10) { bd = d; best = { el, dx, dy }; } });
  els.forEach(el => { const on = best && best.el === el;
    gsap.to(el, { x: on ? Math.max(-5, Math.min(5, best.dx * .16)) : 0, y: on ? Math.max(-5, Math.min(5, best.dy * .2)) : 0, duration: on ? .25 : .5, ease: "power2.out", overwrite: "auto" }); });
});
setInterval(async () => {
  if (document.hidden || !S.data || Date.now() - lastUserActivity >= IDLE_LIMIT) return;
  try {
    const v = await api("/api/version");
    if (v.v !== S.ver) { await load(); const typing = document.activeElement && document.activeElement.closest("form,#renoTools"); if (!typing && !BILLING.has(S.view)) render(null); }
    else { S.checked = new Date(); status(); }
  } catch (e) { $("#live").className = "live err"; $("#statusText").textContent = "Can’t reach the server"; }
}, 15000);

/* ============ start ============ */
(async function init() {
  go.first = true;
  try {
    S.me = await api("/api/me");
    const allowed = S.me.must_change ? ["account"] : visibleViews();
    $$(".tab").forEach(t => { if (!allowed.includes(t.dataset.view)) t.remove(); });
    $$(".tabs__group").forEach(g => { if (!(g.nextElementSibling && g.nextElementSibling.classList.contains("tab"))) g.remove(); });
    if (!isAdmin()) $("#btnSettings").remove();
    $("#roleTag").textContent = ROLE_NAME[S.me.role] + " · " + S.me.user;
    $("#sideFoot").textContent = S.me.displayName + " · " + ROLE_NAME[S.me.role];
    await load();
    const v = location.hash.slice(1); await go(allowed.includes(v) ? v : allowed[0], "full");
  } catch (e) { $("#view").innerHTML = '<div class="banner">' + esc(e.message) + "</div>"; }
})();


/* Collapsible desktop navigation */
(function(){
  const btn=document.getElementById("btnSideToggle");
  if(!btn)return;
  const key="petrolium-sidebar-collapsed";
  const apply=collapsed=>{
    document.body.classList.toggle("sidebar-collapsed",collapsed);
    btn.setAttribute("aria-label",collapsed?"Show sidebar":"Hide sidebar");
    btn.title=collapsed?"Show sidebar":"Hide sidebar";
    const label=btn.querySelector("span"); if(label) label.textContent=collapsed?"Show":"Hide";
    const icon=btn.querySelector("use"); if(icon) icon.setAttribute("href","#i-side");
    window.dispatchEvent(new Event("resize"));
  };
  let collapsed=false;
  try{collapsed=localStorage.getItem(key)==="1"}catch(e){}
  apply(collapsed);
  btn.addEventListener("click",()=>{
    collapsed=!document.body.classList.contains("sidebar-collapsed");
    apply(collapsed);
    try{localStorage.setItem(key,collapsed?"1":"0")}catch(e){}
  });
})();
