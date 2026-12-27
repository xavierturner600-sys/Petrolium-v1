"use strict";
/* Credit-client billing pages, drawn in the dashboard's own style (cards, stats, tables).
   Uses the helpers of app.js (api, table helpers, toast, S, views ...). */
(function () {
  const nf2 = v => { v = Number(v) || 0; return Math.abs(v - Math.round(v)) < 0.01 ? Math.round(v).toLocaleString("en-IN") : v.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };
  const nf0 = v => Math.round(Number(v) || 0).toLocaleString("en-IN");
  const bal = v => '<span class="var ' + (v > 0 ? "neg" : v < 0 ? "pos" : "") + '">Rs ' + nf0(v) + "</span>";
  const dd = k => k ? fmtD(k) : "–";
  const CL = { list: [] };
  const title = t => '<h1 class="view__title" data-split>' + t + "</h1>";
  const stat = (lab, val, pre) => '<div class="stat"><dt class="stat__lab">' + lab + '</dt><dd class="stat__num">' + (pre ? '<small class="pre">Rs</small>' : "") + val + "</dd></div>";
  const sel = (n, l, opts, cur) => '<label class="field">' + l + '<select name="' + n + '">' + opts + "</select></label>";
  const clientOpts = (list, cur) => list.map(c => '<option value="' + c.id + '"' + (+cur === c.id ? " selected" : "") + ">" + esc(c.name) + "</option>").join("");
  const guard = fn => async e => { try { await fn(e); } catch (x) { toast(x.message, true); } };
  function tbl(cols, rows, o = {}) {
    if (!rows.length) return '<div class="empty">' + (o.empty || "Nothing to show.") + "</div>";
    return '<div class="scroll"><table><thead><tr>' + cols.map(c => '<th class="' + (c.l ? "l" : "") + '">' + c.h + "</th>").join("") + "</tr></thead><tbody>" +
      rows.map(r => "<tr" + (o.attr ? " " + o.attr(r) + ' class="link-row"' : "") + ">" + cols.map(c => '<td class="' + (c.l ? "l" : "") + (c.wrap ? " wrap" : "") + '">' + c.f(r) + "</td>").join("") + "</tr>").join("") + "</tbody></table></div>";
  }
  function openClient(id) { S.pendingClient = id; if (S.view === "clients") { S.clientId = id; S.pendingClient = null; render("light"); } else location.hash = "clients"; }

  /* ---------------- credit overview ---------------- */
  views.credit = async () => {
    const d = await api("/api/credit/dashboard"), k = d.kpi;
    const mx = Math.max(1, ...d.top.map(t => t.balance));
    const bar = t => '<div class="hb" data-cid="' + t.id + '" style="cursor:pointer"><span class="hb__name" title="' + esc(t.name) + '">' + esc(t.name) + '</span><span class="hb__track"><i class="hb__fill" data-fill style="width:' + Math.max(1.5, t.balance / mx * 100) + '%"></i></span><span class="hb__val">' + nf0(t.balance) + "</span></div>";
    return title("Credit overview") +
      '<dl class="stats pstats">' + stat('<svg class="ico"><use href="#i-cash"/></svg>Total receivable', cnt(k.receivable), 1) + stat('<svg class="ico"><use href="#i-users"/></svg>Clients with dues', cnt(k.clients_owing) + '<small class="post">of ' + k.clients_total + "</small>") +
      stat('<svg class="ico"><use href="#i-cart"/></svg>Credit fuel this month', cnt(k.m_fuel), 1) + stat('<svg class="ico"><use href="#i-coin"/></svg>Payments this month', cnt(k.m_pay), 1) + "</dl>" +
      '<div class="bento"><article class="card span-7" data-card><header class="card__head"><h2 class="card__title">Top 10 outstanding</h2><span class="muted">tap a client to open</span></header>' +
      (d.top.length ? d.top.map(bar).join("") : '<div class="empty">Nothing outstanding.</div>') + "</article>" +
      '<article class="card span-5" data-card><header class="card__head"><h2 class="card__title">Last 7 days</h2></header>' + kv("Collected", rs(k.w_pay)) + kv("Credit sales", rs(k.w_fuel)) + kv("Advance held", rs(k.advance_held)) + kv("No payment in 30+ days", d.stale.length + " clients") +
      '<h3 class="subhead">Last 6 months</h3>' + (d.months.length ? d.months.slice().reverse().map(m => kv(monthLabel(m.m), "Fuel " + fmtN(m.fuel) + ' <span class="muted">· paid ' + fmtN(m.pay) + "</span>")).join("") : '<p class="muted small">No data yet.</p>') + "</article>" +
      '<article class="card span-12" data-card><header class="card__head"><h2 class="card__title">Needs follow-up</h2><span class="muted">balance due, no payment in 30+ days</span></header>' +
      tbl([{ h: "Client", l: 1, f: r => "<b>" + esc(r.name) + "</b>" }, { h: "Phone", l: 1, f: r => esc(r.phone || "–") }, { h: "Balance", f: r => bal(r.balance) }, { h: "Last payment", l: 1, f: r => dd(r.last_pay) }, { h: "Last activity", l: 1, f: r => dd(r.last_tx) }], d.stale, { attr: r => 'data-cid="' + r.id + '"', empty: "Everyone with dues has paid within 30 days." }) + "</article>" +
      '<article class="card span-12" data-card><header class="card__head"><h2 class="card__title">Recent entries</h2></header>' +
      tbl([{ h: "Date", l: 1, f: r => dd(r.tx_date) }, { h: "Client", l: 1, f: r => esc(r.name) }, { h: "Description", l: 1, f: r => esc(r.description) }, { h: "Fuel (Rs)", f: r => nf2(r.fuel_amount) }, { h: "Payment (Rs)", f: r => nf2(r.payment) }], d.recent, { empty: "No entries yet." }) + "</article></div>";
  };


  /* ---------------- Urdu current udhaar list PDF ---------------- */
  function urduName(value) {
    const words = String(value || "").trim().split(/(\s+)/);
    const pairs = { kh:"خ", gh:"غ", sh:"ش", ch:"چ", zh:"ژ", th:"تھ", ph:"ف", bh:"بھ", dh:"دھ", aa:"ا", ee:"ی", oo:"و", ou:"و", ai:"ے", ay:"ے" };
    const chars = { a:"ا", b:"ب", c:"ک", d:"د", e:"ے", f:"ف", g:"گ", h:"ہ", i:"ی", j:"ج", k:"ک", l:"ل", m:"م", n:"ن", o:"و", p:"پ", q:"ق", r:"ر", s:"س", t:"ٹ", u:"و", v:"و", w:"و", x:"کس", y:"ی", z:"ز" };
    return words.map(word => {
      if (/^\s+$/.test(word)) return word;
      if (!/[A-Za-z]/.test(word)) return word;
      let out = "";
      for (let i = 0; i < word.length;) {
        const pair = word.slice(i, i + 2).toLowerCase();
        if (pairs[pair]) { out += pairs[pair]; i += 2; continue; }
        const ch = word[i], low = ch.toLowerCase();
        out += chars[low] || ch;
        i++;
      }
      return out;
    }).join("");
  }
  async function openUdhaarList() {
    const rows = CL.list.filter(c => !isPlaceholder(c) && Number(c.balance || 0) > 0.009)
      .slice().sort((x, y) => Number(y.balance || 0) - Number(x.balance || 0));
    if (!rows.length) { toast("No outstanding client balances to download"); return; }
    const money = v => Math.round(Number(v) || 0).toLocaleString("en-US");
    const sum = key => rows.reduce((n, c) => n + Number(c[key] || 0), 0);
    const date = todayKey().split("-").reverse().join("-");
    const host = document.createElement("div");
    host.dir = "rtl";
    host.lang = "ur";
    host.style.cssText = "position:fixed;left:-12000px;top:0;width:794px;background:#fff;z-index:-1";
    const body = rows.map((c, i) => '<tr><td>' + (i + 1) + '</td><td class="name">' + esc(urduName(c.name)) +
      '</td><td>' + money(c.fuel) + '</td><td>' + money(c.pay) + '</td><td class="balance">' + money(c.balance) + '</td></tr>').join("");
    host.innerHTML = '<style>@import url("https://fonts.googleapis.com/css2?family=Noto+Nastaliq+Urdu:wght@400;700&display=swap");*{box-sizing:border-box}#udhaarSheet{font-family:"Noto Nastaliq Urdu",serif;color:#172b45;background:#fff;padding:34px 38px;width:794px}header{text-align:center;margin:0 0 22px}h1{font-size:27px;margin:0 0 5px;font-weight:700}h2{font-size:19px;margin:0 0 6px}.date{font-size:14px;color:#333}table{width:100%;border-collapse:collapse;table-layout:fixed;font-size:13px}th,td{border:1px solid #aeb5bf;padding:8px 6px;text-align:center;vertical-align:middle}thead th{background:#203d61;color:white;font-weight:700}tbody tr:nth-child(even){background:#f0f3f8}.name{text-align:right;font-weight:700;direction:rtl}.balance{color:#a62f50;font-weight:700}tfoot td{background:#203d61;color:white;font-weight:700}.note{text-align:center;font-size:11px;color:#667;margin-top:15px}</style>' +
      '<section id="udhaarSheet"><header><h1>بسم اللہ مصطفیٰ پٹرولیم</h1><h2>پٹرول پمپ بقایا جات</h2><div class="date">تاریخ: ' + date + '</div></header>' +
      '<table><thead><tr><th style="width:7%">نمبر</th><th style="width:30%">کلائنٹ کا نام</th><th style="width:23%">کل تیل (روپے)</th><th style="width:20%">وصولی (روپے)</th><th style="width:20%">بقایا (روپے)</th></tr></thead><tbody>' + body +
      '</tbody><tfoot><tr><td colspan="2">میزان</td><td>' + money(sum("fuel")) + '</td><td>' + money(sum("pay")) + '</td><td>' + money(sum("balance")) + '</td></tr></tfoot></table>' +
      '<p class="note">یہ فہرست آج کی تاریخ کے موجودہ بقایا بیلنس کے مطابق زیادہ سے کم ترتیب دی گئی ہے۔</p></section>';
    document.body.appendChild(host);
    try {
      await loadScript("/vendor/jspdf.umd.min.js");
      try { await document.fonts.load('700 18px "Noto Nastaliq Urdu"'); } catch (_) {}
      await document.fonts.ready;
      const sheet = host.querySelector("#udhaarSheet");
      // Render the report with the browser's native SVG foreignObject support.
      // This avoids a third-party CDN dependency (which can be blocked on mobile networks).
      const width = 794, height = Math.ceil(sheet.scrollHeight);
      const markup = '<div xmlns="http://www.w3.org/1999/xhtml">' + sheet.outerHTML + '</div>';
      const svg = '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xhtml="http://www.w3.org/1999/xhtml" width="' + width + '" height="' + height + '"><foreignObject width="100%" height="100%">' + markup + '</foreignObject></svg>';
      const svgUrl = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml;charset=utf-8" }));
      const image = new Image();
      try {
        image.src = svgUrl;
        await new Promise((resolve, reject) => { image.onload = resolve; image.onerror = () => reject(new Error("Could not render Urdu report")); });
      } finally { URL.revokeObjectURL(svgUrl); }
      const canvas = document.createElement("canvas");
      canvas.width = width * 2; canvas.height = height * 2;
      const context = canvas.getContext("2d");
      context.fillStyle = "#ffffff"; context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const { jsPDF } = window.jspdf;
      const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4", compress: true });
      const pageW = 190, pageH = 273;
      const sliceH = Math.floor(canvas.width * pageH / pageW);
      let y = 0, page = 0;
      while (y < canvas.height) {
        const h = Math.min(sliceH, canvas.height - y);
        const part = document.createElement("canvas");
        part.width = canvas.width; part.height = h;
        part.getContext("2d").drawImage(canvas, 0, y, canvas.width, h, 0, 0, canvas.width, h);
        if (page) pdf.addPage();
        pdf.addImage(part.toDataURL("image/jpeg", 0.94), "JPEG", 10, 12, pageW, h * pageW / canvas.width, undefined, "FAST");
        y += h; page++;
      }
      const blob = pdf.output("blob");
      const filename = "Urdu_Udhaar_List_" + todayKey() + ".pdf";
      download(blob, filename);
      toast("Urdu client PDF downloaded");
    } catch (e) {
      toast("PDF could not be generated: " + e.message, true);
    } finally {
      host.remove();
    }
  }

  /* ---------------- clients ---------------- */
  const isPlaceholder = c => /^client\s+\d+$/i.test(String(c.name || "").trim()) && !Number(c.balance || 0) && !Number(c.fuel || 0) && !Number(c.pay || 0) && !Number(c.opening_balance || 0);
  const clientRows = (list, q) => { q = (q || "").trim().toLowerCase(); return list.filter(c => !isPlaceholder(c) && (!q || c.name.toLowerCase().includes(q) || (c.phone || "").includes(q))).slice().sort((a, b) => Number(b.balance || 0) - Number(a.balance || 0)); };
  const clientTable = rows => tbl([{ h: "Client", l: 1, f: r => "<b>" + esc(r.name) + "</b>" }, { h: "Phone", l: 1, f: r => esc(r.phone || "–") }, { h: "Balance", f: r => bal(r.balance) }, { h: "Last activity", l: 1, f: r => dd(r.last_tx) }, { h: "Last payment", l: 1, f: r => dd(r.last_pay) }, { h: "Billed till", l: 1, f: r => dd(r.last_billed) }], rows,
    { attr: r => 'data-cid="' + r.id + '"', empty: "No clients found. Add one below, or upload your Credit clients Excel file." });
  views.clients = async () => {
    if (S.clientId) return clientDetail(S.clientId);
    CL.list = (await api("/api/clients")).clients.filter(c => !isPlaceholder(c));
    const balanceTotal = CL.list.reduce((a, c) => a + Number(c.balance || 0), 0);
    return title("Clients") + '<dl class="stats pstats">' + stat("Active clients", cnt(CL.list.length)) + stat("Total balance", nf0(balanceTotal), 1) + "</dl>" +
      '<div class="toolbar" style="margin:0 0 14px"><button class="dark-btn" id="udhaarPdf">Generate Urdu Bill PDF</button></div>' + '<article class="card" data-card><div class="reno-tools"><input class="search" id="clQ" type="search" placeholder="Search client or phone" maxlength="60"></div><div id="clList">' + clientTable(clientRows(CL.list, "")) + "</div></article>" +
      (isAdmin() ? '<article class="card" data-card style="margin-top:18px"><header class="card__head"><h2 class="card__title">Add a new client</h2></header><form class="form" id="addClient" novalidate>' + fld("name", "Client name", { type: "text", max: 120, req: 1 }) +
        fld("phone", "Phone (WhatsApp, e.g. 923001234567)", { type: "text", max: 20 }) + '<label class="field">Opening balance (Rs)<input name="opening_balance" type="number" step="0.01" value="0"></label><div class="form__foot"><button class="dark-btn" type="submit">Add client</button><span class="form__err" id="acErr" role="alert"></span></div></form></article>' : "");
  };
  async function clientDetail(id) {
    const { client: c, transactions: tx } = await api("/api/clients/" + id);
    let run = c.opening_balance;
    const led = tx.map(t => ({ ...t, bal: (run = Math.round((run + t.fuel_amount - t.payment) * 100) / 100) })).reverse();
    const wa = (c.phone || "").replace(/\D/g, ""), msg = "Assalam o Alaikum " + c.name + ", your outstanding balance at Bismillah Mustafa Petroleum is Rs. " + nf2(c.balance) + ". Thank you.";
    return '<div class="toolbar"><button class="chip-btn" data-act="cl-back">← All clients</button></div>' + title(esc(c.name)) +
      '<dl class="stats pstats">' + stat("Current balance", bal(c.balance)) + stat("Total fuel taken", cnt(c.fuel), 1) + stat("Total paid", cnt(c.pay), 1) + stat("Last payment", '<span style="font-size:.6em">' + dd(c.last_pay) + "</span>") + "</dl>" +
      '<div class="toolbar">' + (wa ? '<a class="chip-btn" target="_blank" rel="noopener" href="https://wa.me/' + wa + "?text=" + encodeURIComponent(msg) + '">Send balance on WhatsApp</a>' : "") + (isAdmin() ? '<button class="dark-btn" data-act="cl-bill" data-id="' + c.id + '">Generate bill</button>' : "") +
      '<span class="muted">Opening balance ' + rs(c.opening_balance) + " · " + tx.length + " entries</span></div>" +
      '<article class="card" data-card><header class="card__head"><h2 class="card__title">Ledger</h2></header>' +
      tbl([{ h: "Date", l: 1, f: r => dd(r.tx_date) }, { h: "Description", l: 1, wrap: 1, f: r => esc(r.description) }, { h: "Fuel (Rs)", f: r => nf2(r.fuel_amount) }, { h: "Payment (Rs)", f: r => nf2(r.payment) }, { h: "Balance (Rs)", f: r => "<b>" + nf0(r.bal) + "</b>" },
        { h: "Source", l: 1, f: r => '<span class="tag ' + (r.source === "app" ? "web" : "") + '">' + (r.source === "app" ? "Added here" : "Excel") + "</span>" }, { h: "", f: r => isAdmin() && r.source === "app" ? '<button class="x-btn" data-deltx="' + r.id + '">Delete</button>' : "" }], led, { empty: "No entries yet." }) + "</article>" +
      (isAdmin() ? '<article class="card" data-card style="margin-top:18px"><header class="card__head"><h2 class="card__title">Edit client</h2></header><form class="form" id="editClient" data-id="' + c.id + '" novalidate>' + fld("name", "Name", { type: "text", max: 120, val: c.name, req: 1 }) + fld("phone", "Phone", { type: "text", max: 20, val: c.phone }) +
        '<label class="field">Opening balance (Rs)<input name="opening_balance" type="number" step="0.01" value="' + c.opening_balance + '"></label>' + sel("active", "Status", '<option value="1">Active</option><option value="0">Hidden (inactive)</option>') + '<div class="form__foot"><button class="dark-btn" type="submit">Save</button><span class="form__err" id="ecErr" role="alert"></span></div></form></article>' : "");
  }

  /* ---------------- credit entry ---------------- */
  views.creditentry = async () => {
    CL.list = (await api("/api/clients")).clients;
    if (!CL.list.length) return title("Credit entry") + '<div class="empty">Add a client first (Clients page) or upload your Credit clients Excel file.</div>';
    return title("Credit entry") + '<div class="bento"><article class="card span-7" data-card><header class="card__head"><h2 class="card__title">Fuel on credit / payment received</h2></header><form class="form" id="ceForm" novalidate>' +
      sel("cid", "Client", clientOpts(CL.list)) + fld("kind", "Type", { sel: ["Fuel on credit", "Payment received"] }) + fld("d", "Date", { type: "date", val: todayKey(), req: 1 }) +
      fld("pl", "Petrol (litres)", { hint: "Optional, used in the description" }) + fld("dl", "Diesel (litres)", { hint: "Optional, used in the description" }) + fld("amt", "Amount (Rs)", { req: 1 }) +
      fld("note", "Description (optional)", { type: "text", max: 200, ph: "Cash / JazzCash / Bank / vehicle no." }) + '<p class="preview" id="ceBal" style="grid-column:1/-1"></p><div class="form__foot"><button class="dark-btn" type="submit">Save entry</button><span class="form__err" id="ceErr" role="alert"></span></div></form></article></div>';
  };
  const showBal = () => { const f = $("#ceForm"); if (!f) return; const c = CL.list.find(x => x.id === +f.elements.cid.value); $("#ceBal").innerHTML = c ? "Current balance: " + bal(c.balance) : ""; };
  wires.creditentry = showBal;

  /* ---------------- generate bill ---------------- */
  const B = { d: null, dirty: false };
  views.bill = async () => {
    CL.list = (await api("/api/clients")).clients;
    if (!CL.list.length) return title("Generate bill") + '<div class="empty">No clients yet.</div>';
    const id = S.billClient && CL.list.some(c => c.id === +S.billClient) ? +S.billClient : CL.list[0].id; S.billClient = id;
    const d = B.d = await api("/api/clients/" + id); B.dirty = false;
    const tx = d.transactions, last = d.last_bill;
    let start = last ? addDays(last.period_end, 1) : (tx[0] ? tx[0].tx_date : todayKey()); const end = tx.length ? tx[tx.length - 1].tx_date : todayKey(); if (start > end) start = end;
    return title("Generate bill") + '<article class="card" data-card><form class="form" id="billForm">' + sel("bc", "Client", clientOpts(CL.list, id)) + "</form></article>" +
      '<dl class="stats pstats" style="margin-top:18px">' + stat("Last bill sent till", '<span style="font-size:.55em">' + (last ? dd(last.period_end) : "Never billed") + "</span>") + stat("Last billed balance", last ? nf0(last.closing_balance) : "0", 1) + stat("Current balance", bal(d.client.balance)) + "</dl>" +
      '<article class="card" data-card><form class="form" id="billOpts"><label class="field">Period start<input id="bs" type="date" value="' + start + '"></label><label class="field">Period end<input id="be" type="date" value="' + end + '"></label>' +
      '<label class="field">Bill date (printed)<input id="bd" type="date" value="' + todayKey() + '"></label><label class="field">Previous balance<input id="bp" type="number" step="0.01"><span class="field__hint">Worked out automatically. Change only if it was settled outside the system.</span></label></form>' +
      '<p id="bsum" style="margin:14px 0 4px;font-weight:600"></p><div id="bt"></div><div class="toolbar" style="margin-top:14px"><button class="dark-btn" id="bg">Generate official PDF bill</button></div><div id="bout"></div></article>';
  };
  const calcPrev = () => { const c = B.d.client; let p = c.opening_balance; for (const t of B.d.transactions) if (t.tx_date < $("#bs").value) p += t.fuel_amount - t.payment; return Math.abs(p) < 0.01 ? 0 : Math.round(p * 100) / 100; };
  function billPreview() {
    const s = $("#bs").value, e = $("#be").value, prev = Number($("#bp").value || 0); let run = prev, f = 0, p = 0; const rows = [];
    for (const t of B.d.transactions) if (t.tx_date >= s && t.tx_date <= e) { run = Math.round((run + t.fuel_amount - t.payment) * 100) / 100; f += t.fuel_amount; p += t.payment; rows.push({ d: t.tx_date, t: t.description, f: t.fuel_amount, p: t.payment, bal: run }); }
    $("#bsum").innerHTML = "Previous <b>" + nf0(prev) + "</b> + fuel <b>" + rs(f) + "</b> − payments <b>" + rs(p) + "</b> = net due <b>" + nf0(run) + "</b>";
    $("#bt").innerHTML = tbl([{ h: "Date", l: 1, f: r => dd(r.d) }, { h: "Description", l: 1, wrap: 1, f: r => esc(r.t) }, { h: "Fuel", f: r => nf2(r.f) }, { h: "Payment", f: r => nf2(r.p) }, { h: "Balance", f: r => nf2(r.bal) }], rows, { empty: "No entries in this period. You can still generate a balance-reminder bill." });
  }
  wires.bill = () => { if (!$("#bs")) return; $("#bp").value = calcPrev(); billPreview(); };

  /* ---------------- PDF ---------------- */
  let imgCache;
  async function loadImgs() {
    if (imgCache) return imgCache;
    const toURL = b => new Promise(ok => { const f = new FileReader(); f.onload = () => ok(f.result); f.readAsDataURL(b); });
    const circularLogo = async data => {
      const img = new Image();
      img.src = data;
      if (img.decode) await img.decode();
      else await new Promise((ok, fail) => { img.onload = ok; img.onerror = fail; });
      const size = Math.min(img.naturalWidth, img.naturalHeight), canvas = document.createElement("canvas");
      canvas.width = size; canvas.height = size;
      const ctx = canvas.getContext("2d");
      ctx.beginPath(); ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2); ctx.clip();
      ctx.drawImage(img, (img.naturalWidth - size) / 2, (img.naturalHeight - size) / 2, size, size, 0, 0, size, size);
      return canvas.toDataURL("image/png");
    };
    const files = { logo: "/img/logo.jpg", horizon: "/img/horizon.png", watermark: "/img/watermark.jpg", stamp: "/img/stamp.png", signature: "/img/signature.png" }, out = {};
    for (const [k, u] of Object.entries(files)) out[k] = await toURL(await (await fetch(u, { credentials: "same-origin" })).blob());
    out.horizon = await circularLogo(out.horizon);
    return (imgCache = out);
  }
  async function makePdf(snap) {
    await loadScript("/vendor/jspdf.umd.min.js"); await loadScript("/vendor/jspdf.plugin.autotable.min.js"); await loadScript("/js/bill-pdf.js?v=header-round-logo-20261208");
    return window.MPBill.build(window.jspdf.jsPDF, snap, await loadImgs()).output("blob");
  }
  const pdfName = s => s.client_name.replace(/[^A-Za-z0-9 _-]/g, "_").trim().replace(/ +/g, "_") + "_Bill_" + s.period_start + "_to_" + s.period_end + ".pdf";
  async function sharePdf(blob, name) { const f = new File([blob], name, { type: "application/pdf" }); if (navigator.canShare && navigator.canShare({ files: [f] })) await navigator.share({ files: [f], title: name }); else download(blob, name); }

  /* ---------------- history / activity / account ---------------- */
  views.history = async () => {
    const { bills } = await api("/api/bills");
    return title("Bill history") + '<article class="card" data-card>' + tbl([{ h: "Client", l: 1, f: r => "<b>" + esc(r.client) + "</b>" }, { h: "Bill date", l: 1, f: r => dd(r.bill_date) }, { h: "Period", l: 1, f: r => fmtShort(r.period_start) + " → " + fmtD(r.period_end) },
      { h: "Previous", f: r => nf2(r.previous_balance) }, { h: "Fuel", f: r => nf2(r.total_fuel) }, { h: "Payments", f: r => nf2(r.total_payments) }, { h: "Closing", f: r => "<b>" + nf2(r.closing_balance) + "</b>" }, { h: "By", l: 1, f: r => esc(r.created_by) },
      { h: "", f: r => '<button class="chip-btn sm" data-pdf="' + r.id + '">PDF</button> ' + (isAdmin() ? '<button class="x-btn" data-bdel="' + r.id + '">Delete</button>' : "") }], bills, { empty: "No bills generated yet." }) + "</article>";
  };
  views.activity = async () => {
    const { log } = await api("/api/audit");
    return title("Activity log") + '<article class="card" data-card><header class="card__head"><h2 class="card__title">Last 300 events</h2><span class="muted">sign-ins (including failed), edits, bills, Excel uploads</span></header>' +
      tbl([{ h: "When (UTC)", l: 1, f: r => esc(r.ts) }, { h: "User", l: 1, f: r => esc(r.username) }, { h: "Action", l: 1, f: r => esc(r.action) }, { h: "Detail", l: 1, wrap: 1, f: r => esc(r.detail) }], log) + "</article>";
  };
  views.account = async () => title("My account") +
    (S.me.must_change ? '<div class="banner warn"><b>Choose a new password</b><p>You are using a temporary password. Set your own to continue.</p></div>' : "") +
    '<div class="bento"><article class="card span-6" data-card><header class="card__head"><h2 class="card__title">Change password</h2></header><form class="form" id="pwForm" novalidate style="grid-template-columns:1fr">' +
    '<label class="field">Current password<input name="c" type="password" autocomplete="current-password" required></label><label class="field">New password<input name="n" type="password" autocomplete="new-password" required><span class="field__hint">10+ characters with letters and numbers.</span></label>' +
    '<label class="field">Repeat new password<input name="n2" type="password" autocomplete="new-password" required></label><div class="form__foot"><button class="dark-btn" type="submit">Change password</button><span class="form__err" id="pwErr" role="alert"></span></div></form></article>' +
    '<article class="card span-6" data-card><header class="card__head"><h2 class="card__title">Signed in as</h2></header>' + kv("Username", esc(S.me.user)) + kv("Role", ROLE_NAME[S.me.role]) + kv("Name", esc(S.me.displayName)) + "</article></div>" +
    (S.me.role === "admin" ? '<article class="card span-12" data-card><header class="card__head"><h2 class="card__title">My dashboard tabs</h2><span class="muted">Control what you see in your own account</span></header><div class="access-grid">' +
      ROLE_VIEWS.admin.filter(v => v !== "account").map(view => { const on = S.me.permissions?.[view] !== false; return '<label class="access-switch"><span><b>' + esc(VIEW_LABELS[view] || view) + '</b><small>' + (on ? "Visible in your panel" : "Hidden from your panel") + '</small></span><input type="checkbox" data-own-view="' + view + '"' + (on ? " checked" : "") + '><i aria-hidden="true"></i></label>'; }).join("") +
      '</div><p class="field__hint">These switches affect only your own navigation. They do not change your admin permissions or what other users can see.</p></article>' : "");

  /* ---------------- events (one set of listeners, dispatched by the current page) ---------------- */
  const H = {
    credit: { click: e => { const r = e.target.closest("[data-cid]"); if (r) openClient(+r.dataset.cid); } },
    clients: {
      click: guard(async e => {
        const t = e.target, r = t.closest("[data-cid]"), b = t.closest("button");
        if (b && b.id === "udhaarPdf") { openUdhaarList(); return; }
        if (b && b.dataset.act === "cl-back") { S.clientId = null; return render("light"); }
        if (b && b.dataset.act === "cl-bill") { S.billClient = +b.dataset.id; location.hash = "bill"; return; }
        if (b && b.dataset.deltx) { if (!confirm("Delete this entry? This cannot be undone.")) return; await api("/api/transactions/" + b.dataset.deltx, { method: "DELETE" }); toast("Entry deleted"); return render(null); }
        if (r && !b && !t.closest("a")) openClient(+r.dataset.cid);
      }),
      input: e => { if (e.target.id === "clQ") $("#clList").innerHTML = clientTable(clientRows(CL.list, e.target.value)); },
      submit: guard(async e => {
        const f = e.target; e.preventDefault();
        if (f.id === "addClient") { $("#acErr").textContent = ""; try { await api("/api/clients", { method: "POST", body: { name: f.name.value, phone: f.phone.value, opening_balance: Number(f.opening_balance.value || 0) } }); toast("Client added"); render(null); } catch (x) { $("#acErr").textContent = x.message; } }
        if (f.id === "editClient") { $("#ecErr").textContent = ""; try { await api("/api/clients/" + f.dataset.id, { method: "PUT", body: { name: f.name.value, phone: f.phone.value, opening_balance: Number(f.opening_balance.value), active: f.active.value === "1" } }); toast("Saved"); if (f.active.value !== "1") S.clientId = null; render(null); } catch (x) { $("#ecErr").textContent = x.message; } }
      }),
    },
    creditentry: {
      change: e => { if (e.target.name === "cid") showBal(); },
      submit: guard(async e => {
        const f = e.target; if (f.id !== "ceForm") return; e.preventDefault(); $("#ceErr").textContent = "";
        const amt = Number(f.amt.value), fuel = f.kind.value === "Fuel on credit"; let desc = f.note.value.trim();
        if (fuel && !desc) { const p = []; if (+f.dl.value) p.push("Diesel " + +f.dl.value + " Liters"); if (+f.pl.value) p.push("Petrol " + +f.pl.value + " Liters"); desc = p.join(" / "); }
        try {
          await api("/api/transactions", { method: "POST", body: { client_id: +f.cid.value, tx_date: f.d.value, description: desc, fuel_amount: fuel ? amt : 0, payment: fuel ? 0 : amt } });
          CL.list = (await api("/api/clients")).clients; f.amt.value = f.pl.value = f.dl.value = f.note.value = ""; showBal(); toast("Entry saved");
        } catch (x) { $("#ceErr").textContent = x.message; }
      }),
    },
    bill: {
      submit: e => e.preventDefault(),
      change: e => { const t = e.target; if (t.name === "bc") { S.billClient = +t.value; return render("light"); } if (t.id === "bs" || t.id === "be") { B.dirty = false; $("#bp").value = calcPrev(); billPreview(); } },
      input: e => { if (e.target.id === "bp") { B.dirty = true; billPreview(); } },
      click: guard(async e => {
        const t = e.target.closest("button"); if (!t) return;
        if (t.id === "bg") {
          t.disabled = true;
          try {
            const body = { client_id: B.d.client.id, start: $("#bs").value, end: $("#be").value, bill_date: $("#bd").value }; if (B.dirty) body.previous_balance = Number($("#bp").value || 0);
            const { snapshot } = await api("/api/bills", { method: "POST", body });
            const blob = await makePdf(snapshot), name = pdfName(snapshot); download(blob, name);
            $("#bout").innerHTML = '<div class="banner" style="margin-top:14px;background:var(--newrow);color:var(--ink)">Bill saved to history: <b>' + esc(name) + '</b><div class="toolbar" style="margin:10px 0 0"><button class="chip-btn" id="bdl">Download again</button><button class="chip-btn" id="bsh">Share (WhatsApp…)</button></div></div>';
            B.blob = blob; B.name = name; toast("Bill created");
          } finally { t.disabled = false; }
        }
        if (t.id === "bdl") download(B.blob, B.name);
        if (t.id === "bsh") await sharePdf(B.blob, B.name);
      }),
    },
    history: {
      click: guard(async e => {
        const t = e.target.closest("button"); if (!t) return;
        if (t.dataset.pdf) { t.disabled = true; try { const { snapshot } = await api("/api/bills/" + t.dataset.pdf); download(await makePdf(snapshot), pdfName(snapshot)); } finally { t.disabled = false; } }
        if (t.dataset.bdel) { if (!confirm("Delete this bill record?")) return; await api("/api/bills/" + t.dataset.bdel, { method: "DELETE" }); render(null); }
      }),
    },
    account: {
      change: async e => {
        const t = e.target;
        if (!t.matches("[data-own-view]")) return;
        const permissions = Object.assign({}, S.me.permissions || {}, { [t.dataset.ownView]: t.checked });
        t.disabled = true;
        try {
          const result = await api("/api/me/preferences", { method: "PUT", body: { permissions } });
          S.me.permissions = result.permissions || permissions;
          toast("Your dashboard preferences are saved");
          setTimeout(() => location.reload(), 250);
        } catch (x) { toast(x.message, true); t.checked = !t.checked; t.disabled = false; }
      },
      submit: async e => {
        const f = e.target; if (f.id !== "pwForm") return; e.preventDefault(); $("#pwErr").textContent = "";
        if (f.n.value !== f.n2.value) return void ($("#pwErr").textContent = "The new passwords do not match");
        try { await api("/api/password", { method: "POST", body: { current: f.c.value, new: f.n.value } }); toast("Password changed"); setTimeout(() => { location.hash = ""; location.reload(); }, 600); }
        catch (x) { $("#pwErr").textContent = x.message; }
      },
    },
  };
  const host = $("#view");
  ["click", "submit", "input", "change"].forEach(ev => host.addEventListener(ev, e => { const h = H[S.view]; if (h && h[ev]) h[ev](e); }));
})();
