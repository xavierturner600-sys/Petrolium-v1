"use strict";
/* The two separate Excel systems:
   1) "Daily sale register"  -> Daily_Sale_Register.xlsx (+ Renovation Cost sheet)  -> dashboard data
   2) "Credit clients"       -> Credit_Clients.xlsx                                  -> billing data
   Files are read in the browser; the Worker only receives clean JSON, shows a comparison first, and applies it only after you confirm. */
(function () {
  const CUTOFF = "2026-12-01";
  const nf2 = v => { v = Number(v) || 0; return Math.abs(v - Math.round(v)) < 0.01 ? Math.round(v).toLocaleString("en-IN") : v.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };
  const dd = k => k ? fmtD(k) : "–";
  const title = t => '<h1 class="view__title" data-split>' + t + "</h1>";
  const guard = fn => async e => { try { await fn(e); } catch (x) { toast(x.message, true); } };
  const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  const readFile = async f => { await loadScript("/vendor/xlsx.full.min.js"); return new Uint8Array(await f.arrayBuffer()); };
  const pill = (c, t) => '<span class="tag ' + c + '">' + t + "</span>";
  const logTable = rows => rows.length ? '<div class="scroll"><table><thead><tr><th class="l">When (UTC)</th><th class="l">User</th><th class="l">File</th><th class="l">Result</th></tr></thead><tbody>' + rows.map(l => '<tr><td class="l">' + esc(l.ts) + '</td><td class="l">' + esc(l.username) + '</td><td class="l">' + esc(l.filename) + '</td><td class="l">' + esc(l.summary) + "</td></tr>").join("") + "</tbody></table></div>" : '<div class="empty">No uploads yet.</div>';
  const dropzone = (id, text) => '<div class="dropzone"><p class="muted">' + text + '</p><input type="file" id="' + id + '" accept=".xlsx,.xlsm"></div>';
  const pad2 = n => String(n).padStart(2, "0");
  const serial = k => Date.UTC(+k.slice(0, 4), +k.slice(5, 7) - 1, +k.slice(8, 10)) / 864e5 + 25569;
  const dateCell = k => ({ t: "n", v: serial(k), z: "dd-mmm-yyyy" });

  /* =============== 1) DAILY SALE REGISTER =============== */
  const R = { parsed: null, reno: null };
  views.regsync = async () => {
    const { log } = await api("/api/sync/log?kind=register");
    const m = S.data.meta;
    return title("Daily sale register") +
      '<div class="bento"><article class="card span-12" data-card><header class="card__head"><h2 class="card__title">Upload Daily Sale Register workbook</h2><span class="muted">' + (m.modified ? "last upload " + new Date(m.modified * 1000).toLocaleString("en-GB") + (m.file ? " · " + esc(m.file) : "") : "nothing uploaded yet") + "</span></header>" +
      '<ol class="steps"><li>Choose one workbook containing Daily sales, Fuel Purchase, Estimated Dip Stock and Renovation Cost. FIFO Daily Summary is optional.</li><li>Check the comparison with what is already in the cloud.</li><li>Tick the confirmation and apply. Nothing changes before that.</li></ol>' +
      dropzone("rgFile", "One upload handles daily sales, fuel purchases, dip stock and renovation costs. Only records dated 1 Dec 2026 onward are imported.") + '<div id="rgOut"></div></article>' +
      '<article class="card span-6" data-card><header class="card__head"><h2 class="card__title">Download</h2></header><p class="muted small">Everything in the cloud (uploaded rows and rows typed here) as one Excel file in the same layout, so it can be uploaded again. Keep a copy every week as an extra backup.</p>' +
      '<div class="toolbar"><button class="dark-btn" data-x="export">Download register (Excel)</button><button class="chip-btn" data-x="json">Full backup (JSON)</button></div></article>' +
      '<article class="card span-6" data-card><header class="card__head"><h2 class="card__title">Upload log</h2></header>' + logTable(log) + "</article></div>";
  };
  const statusTag = s => ({ match: pill("ok", "Match"), diff: pill("warn", "Changed"), new: pill("", "New"), removed: pill("bad", "Not in file") }[s]);
  function regPreview(pv, file) {
    const e = pv.excel, c = pv.cloud, dup = pv.duplicates, dups = dup.sales + dup.purchases + dup.dips;
    const row = (l, a, b) => '<tr><td class="l">' + l + "</td><td>" + a + "</td><td>" + b + "</td></tr>";
    return '<h3 class="subhead">Comparison: file ' + esc(file) + " vs cloud</h3>" + (pv.warnings.length ? '<div class="banner warn"><b>Check your Excel file</b><ul>' + pv.warnings.map(w => "<li>" + esc(w) + "</li>").join("") + "</ul></div>" : "") +
      '<div class="scroll"><table><thead><tr><th class="l"></th><th>In this file</th><th>Uploaded before</th></tr></thead><tbody>' + row("Daily sales rows", fmtN(e.sales), fmtN(c.sales)) + row("Litres sold", fmtN(e.litres), fmtN(c.litres)) + row("Sales amount (Rs)", fmtN(e.amount), fmtN(c.amount)) + row("Cash Credit (Rs)", fmtN(e.cash_credit), fmtN(c.cash_credit)) + row("Service Station Income (Rs)", fmtN(e.service_station_income), fmtN(c.service_station_income)) +
      row("Date range", e.from ? fmtD(e.from) + " – " + fmtD(e.to) : "–", c.from ? fmtD(c.from) + " – " + fmtD(c.to) : "–") + row("Fuel purchase rows", fmtN(e.purchases), fmtN(c.purchases)) + row("Purchase cost (Rs, excl. opening)", fmtN(e.purchase_cost), fmtN(c.purchase_cost)) +
      row("Dip stock rows", fmtN(e.dips), fmtN(c.dips)) + row("Renovation Cost rows", fmtN(e.renovation), fmtN(c.renovation)) + row("Renovation total (Rs)", fmtN(e.renovation_total), fmtN(c.renovation_total)) + row("FIFO Daily Summary rows", fmtN(e.fifo), fmtN(c.fifo)) + row("Pre-Dec records to remove", fmtN(pv.cleanup.before_cutoff), "—") + "</tbody></table></div>" +
      '<h3 class="subhead">By month (daily sales)</h3><div class="scroll"><table><thead><tr><th class="l">Month</th><th>Rows in file</th><th>Rows before</th><th>Sales in file</th><th>Sales before</th><th class="l">Status</th></tr></thead><tbody>' +
      pv.months.map(m => '<tr><td class="l">' + monthLabel(m.month) + "</td><td>" + m.excel_rows + "</td><td>" + m.cloud_rows + "</td><td>" + fmtN(m.excel_amt) + "</td><td>" + fmtN(m.cloud_amt) + '</td><td class="l">' + statusTag(m.status) + "</td></tr>").join("") + "</tbody></table></div>" +
      (pv.cleanup.before_cutoff ? '<p class="banner warn">Applying this upload permanently removes ' + fmtN(pv.cleanup.before_cutoff) + ' records dated before 1 Dec 2026, including manually entered records. Credit-client opening balances are carried forward so their current balances are preserved.</p>' : '<p class="muted small">No pre-December records were found to remove.</p>') +
      (pv.web_rows.sales + pv.web_rows.purchases + pv.web_rows.dips ? '<p class="muted small">Entries typed in the app from 1 Dec 2026 onward are kept unless they are duplicates of rows in the file.</p>' : "") +
      (dups ? '<label class="chk"><input type="checkbox" id="rgDup" checked> Remove ' + dups + " typed-in entries that this file already contains (" + dup.sales + " sales, " + dup.purchases + " purchases, " + dup.dips + " dips), so nothing is counted twice</label>" : "") +
      '<label class="chk"><input type="checkbox" id="rgOk"> I checked the comparison and want to apply this upload</label><div class="toolbar"><button class="dark-btn" id="rgApply" disabled>Apply to cloud</button><span class="form__err" id="rgErr" role="alert"></span></div>';
  }
  function renoPreview(pv, file) {
    return '<h3 class="subhead">Comparison</h3>' + (pv.warnings.length ? '<div class="banner warn"><ul>' + pv.warnings.map(w => "<li>" + esc(w) + "</li>").join("") + "</ul></div>" : "") +
      kv("Rows in file", fmtN(pv.excel.rows)) + kv("Total in file", rs(pv.excel.total)) + kv("Date range", pv.excel.from ? fmtD(pv.excel.from) + " – " + fmtD(pv.excel.to) : "–") + kv("Uploaded before", fmtN(pv.cloud.rows) + " rows · " + rs(pv.cloud.total)) +
      '<label class="chk"><input type="checkbox" id="rnOk"> I checked it and want to replace the renovation list</label><div class="toolbar"><button class="dark-btn" id="rnApply" disabled>Apply to cloud</button><span class="form__err" id="rnErr" role="alert"></span></div>';
  }
  function registerWorkbook(D, renovationRows) {
    const wb = XLSX.utils.book_new(), add = (rows, name, w) => { const ws = XLSX.utils.aoa_to_sheet(rows); ws["!cols"] = w.map(x => ({ wch: x })); XLSX.utils.book_append_sheet(wb, ws, name); return ws; };
    const sales = [["Date", "Shift", "Machine No", "Fuel Type", "Actual Liters Sold", "Actual Amount", "Expenses", "Credit Sale", "Owner Vehicles", "Company Account", "Cash Credit", "Service Station Income", "Oil Sale", "Received in Acc", "Received in Cash"]];
    D.sales.forEach(r => sales.push([null, r.shift, null, r.fuel, r.lit, r.amt, r.exp, r.credit, r.owner, r.comp, r.cashcr, r.service_income, r.oil, r.racc, r.rcash]));
    let ws = add(sales, "Daily sales", [12, 9, 11, 10, 16, 14, 11, 11, 14, 15, 11, 18, 10, 15, 15]); D.sales.forEach((r, i) => { ws[XLSX.utils.encode_cell({ r: i + 1, c: 0 })] = dateCell(r.key); });
    const pur = [["Date", "Invoice No", "Supplier", "Fuel Type", "Quantity Litres", "Total Cost", "Paid", "Balance", "Rates", "Remarks"]];
    D.purch.forEach(r => pur.push([null, r.invoice || "N/A", r.supplier || "N/A", r.fuel, r.qty, r.cost, r.paid, r.due, r.rate, r.remarks || (r.opening ? "Opening Stock" : "")]));
    ws = add(pur, "Fuel Purchase", [12, 14, 24, 10, 15, 14, 14, 12, 10, 36]); D.purch.forEach((r, i) => { ws[XLSX.utils.encode_cell({ r: i + 1, c: 0 })] = dateCell(r.key); });
    const dip = [["Date", "Dip Timing", "Petrol Dip", "Petrol Stock", "Diesel Dip", "Diesel Stock"]];
    D.dips.forEach(r => dip.push([null, r.timing, r.petrolDip, r.petrolStock, r.dieselDip, r.dieselStock]));
    ws = add(dip, "Estimated Dip Stock", [12, 14, 12, 14, 12, 14]); D.dips.forEach((r, i) => { ws[XLSX.utils.encode_cell({ r: i + 1, c: 0 })] = dateCell(r.key); });
    const ren = [["Date", "Category", "Amount", "Payment Method", "Remark"]];
    (renovationRows || []).forEach(r => ren.push([null, r.category, r.amount, r.method, r.remark]));
    ws = add(ren, "Renovation Cost", [12, 24, 14, 18, 40]); (renovationRows || []).forEach((r, i) => { ws[XLSX.utils.encode_cell({ r: i + 1, c: 0 })] = dateCell(r.key); });
    return wb;
  }
  const HR = {
    regsync: {
      change: guard(async e => {
        const t = e.target;
        if (t.id === "rgFile" && t.files[0]) {
          const f = t.files[0]; $("#rgOut").innerHTML = '<p class="muted">Reading file…</p>';
          const buf = await readFile(f); R.parsed = ExcelParse.register(buf); R.reno = ExcelParse.renovation(buf); R.parsed.renovation = R.reno.rows; R.parsed.renovationWarnings = R.reno.warnings; R.parsed.renovationTotal = R.reno.sheetTotal; R.file = f.name;
          const pv = await api("/api/register/preview", { method: "POST", body: { ...R.parsed, filename: f.name } });
          $("#rgOut").innerHTML = regPreview(pv, f.name);
        }
        if (t.id === "rgOk") $("#rgApply").disabled = !t.checked;
      }),
      click: guard(async e => {
        const t = e.target.closest("button"); if (!t) return;
        if (t.id === "rgApply") {
          t.disabled = true; $("#rgErr").textContent = "";
          try { const r = await api("/api/register/apply", { method: "POST", body: { ...R.parsed, filename: R.file, remove_duplicates: !!($("#rgDup") && $("#rgDup").checked) } }); R.parsed = null; await load(); toast("Upload applied"); render(null); }
          catch (x) { $("#rgErr").textContent = x.message; t.disabled = false; }
        }
        if (t.dataset.x === "export") { await loadScript("/vendor/xlsx.full.min.js"); download(new Blob([XLSX.write(registerWorkbook(S.data, (S.reno || {}).rows || []), { bookType: "xlsx", type: "array" })], { type: XLSX_MIME }), "Daily_Sale_Register_export_" + todayKey() + ".xlsx"); }
        if (t.dataset.x === "json") download(new Blob([JSON.stringify({ exported_at: new Date().toISOString(), sales: S.data.sales, purchases: S.data.purch, dips: S.data.dips, adjustments: S.data.adjustments, renovation: (S.reno || {}).rows || [] }, null, 1)], { type: "application/json" }), "mustafa_petroleum_register_backup_" + todayKey() + ".json");
      }),
    },
  };

  /* =============== 2) CREDIT CLIENTS =============== */
  const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const numv = v => { if (typeof v === "number") return Number.isFinite(v) ? v : 0; const x = parseFloat(String(v ?? "").replace(/,/g, "")); return Number.isFinite(x) ? x : 0; };
  function toISO(v) {
    if (v == null || v === "") return null;
    if (typeof v === "number") { const p = XLSX.SSF.parse_date_code(v); return p && p.y >= 2000 && p.y < 2100 ? p.y + "-" + pad2(p.m) + "-" + pad2(p.d) : null; }
    if (v instanceof Date) return v.getFullYear() + "-" + pad2(v.getMonth() + 1) + "-" + pad2(v.getDate());
    const s = String(v).trim(); let m;
    if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) return m[1] + "-" + pad2(+m[2]) + "-" + pad2(+m[3]);
    if ((m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/))) return (m[3].length === 2 ? "20" + m[3] : m[3]) + "-" + pad2(+m[2]) + "-" + pad2(+m[1]);
    if ((m = s.match(/^(\d{1,2})[- ]([A-Za-z]{3})[A-Za-z]*[- ,]*(\d{2,4})$/))) { const i = MON.findIndex(x => x.toLowerCase() === m[2].toLowerCase()); if (i >= 0) return (m[3].length === 2 ? "20" + m[3] : m[3]) + "-" + pad2(i + 1) + "-" + pad2(+m[1]); }
    return null;
  }
  function parseClients(buf) {
    const wb = XLSX.read(buf, { type: "array" }), out = new Map(), warn = [], summaryBalances = new Map();
    const norm = v => String(v ?? "").trim().toLowerCase().replace(/\s+/g, " ");
    // The summary's Balance column is the authoritative closing balance.
    // Capture it before reading the individual client ledgers.
    for (const sn of wb.SheetNames) {
      const grid = XLSX.utils.sheet_to_json(wb.Sheets[sn], { header: 1, defval: null, raw: true });
      const hi = grid.findIndex(row => {
        const h = (row || []).map(norm);
        const hasName = h.some(x => x === "client" || x === "client name" || x === "name");
        const hasBalance = h.some(x => x === "balance" || x === "closing balance" || x.startsWith("current balance"));
        return hasName && hasBalance;
      });
      if (hi < 0) continue;
      const headers = grid[hi].map(norm);
      const ni = headers.findIndex(x => x === "client" || x === "client name" || x === "name");
      const bi = headers.findIndex(x => x === "balance" || x === "closing balance" || x.startsWith("current balance"));
      for (const row of grid.slice(hi + 1)) {
        const name = row && row[ni] != null ? String(row[ni]).trim() : "";
        if (!name) continue;
        const raw = row[bi];
        if (raw == null || raw === "" || !Number.isFinite(numv(raw))) continue;
        // Keep the raw summary balance as the authoritative closing balance.
        if (/^(grand\s+)?total$/i.test(name)) continue;
        if (/^client\s+\d+$/i.test(name) && numv(raw) === 0) continue;
        summaryBalances.set(norm(name), Math.round(numv(raw) * 100) / 100);
      }
    }
    for (const sn of wb.SheetNames) {
      if (/^(dashboard)$/i.test(sn.trim()) || /summary/i.test(sn)) continue;
      const ws = wb.Sheets[sn]; if (!ws["!ref"]) continue;
      const get = (r, c) => { const cell = ws[XLSX.utils.encode_cell({ r: r - 1, c: c - 1 })]; return cell ? cell.v : undefined; };
      const rn = get(2, 2), name = rn != null && String(rn).trim() ? String(rn).trim() : sn.trim();
      let ob = numv(get(5, 2)); let hr = 8;
      for (let r = 1; r < 15; r++) { const v = get(r, 1); if (v != null && String(v).trim().toLowerCase() === "date") { hr = r; break; } }
      const last = XLSX.utils.decode_range(ws["!ref"]).e.r + 1, rows = [];
      for (let r = hr + 1; r <= last; r++) {
        const dv = get(r, 1), desc = get(r, 2), pl = get(r, 3), dl = get(r, 5), fa = get(r, 7), pa = get(r, 8);
        if (dv == null && fa == null && pa == null) continue;
        const d = toISO(dv); if (!d) continue;
        const f = Math.round(numv(fa) * 100) / 100, p = Math.round(numv(pa) * 100) / 100; if (d < CUTOFF) { ob += f - p; continue; } if (f === 0 && p === 0) continue;
        let t = desc != null && String(desc).trim() ? String(desc).trim() : "";
        if (!t) { const parts = []; if (numv(dl) > 0) parts.push("Diesel " + numv(dl) + " Liters"); if (numv(pl) > 0) parts.push("Petrol " + numv(pl) + " Liters"); t = parts.join(" / ") || (p > 0 && f === 0 ? "Payment Received" : "Fuel Supply"); }
        rows.push({ d, t, f, p });
      }
      if (!rows.length && ob === 0 && !summaryBalances.has(norm(name))) continue;
      const key = norm(name);
      if (out.has(key)) { warn.push("Two sheets named “" + name + "” were merged."); out.get(key).rows.push(...rows); }
      else out.set(key, { name, sheet_name: sn, opening_balance: ob, rows });
    }
    // Preserve the summary's adjusted closing balance by folding the difference
    // into opening_balance. This keeps all transaction rows intact and makes
    // the result stable on every subsequent Excel sync/export.
    for (const [key, target] of summaryBalances) {
      let client = out.get(key);
      if (!client) { client = { name: key, sheet_name: "", opening_balance: target, rows: [] }; out.set(key, client); }
      const ledgerNet = client.rows.reduce((sum, row) => sum + row.f - row.p, 0);
      const correctedOpening = Math.round((target - ledgerNet) * 100) / 100;
      const calculated = Math.round((client.opening_balance + ledgerNet) * 100) / 100;
      if (Math.abs(calculated - target) >= 0.01)
        warn.push(client.name + ": summary balance was applied (opening balance adjusted by Rs " + Math.round((correctedOpening - client.opening_balance) * 100) / 100 + ") to preserve the Excel closing balance.");
      client.opening_balance = correctedOpening;
    }
    return { clients: [...out.values()], warn };
  }
  function clientsWorkbook(data) {
    const wb = XLSX.utils.book_new(), used = new Set(["clients summary", "dashboard"]), sum = [["Client", "Phone", "Opening Balance", "Total Fuel", "Total Paid", "Balance"]];
    for (const c of data.clients.filter(x => x.active)) {
      const fuel = c.rows.reduce((a, r) => a + r.f, 0), pay = c.rows.reduce((a, r) => a + r.p, 0);
      sum.push([c.name, c.phone, c.opening_balance, fuel, pay, Math.round((c.opening_balance + fuel - pay) * 100) / 100]);
      const base = c.name.replace(/[\[\]:*?/\\]/g, "").slice(0, 28) || "Client"; let nm = base, i = 2;
      while (used.has(nm.toLowerCase())) nm = base.slice(0, 26) + "_" + i++;
      used.add(nm.toLowerCase());
      const aoa = [[], ["Client", c.name], [], [], ["Opening Balance", c.opening_balance], [], [], ["Date", "Description", "Petrol (L)", "", "Diesel (L)", "", "Fuel Amount", "Payment Received", "Balance"]]; let run = c.opening_balance;
      for (const r of c.rows) { run = Math.round((run + r.f - r.p) * 100) / 100; aoa.push([null, r.t, null, null, null, null, r.f, r.p, run]); }
      const ws = XLSX.utils.aoa_to_sheet(aoa); c.rows.forEach((r, k) => { ws[XLSX.utils.encode_cell({ r: 8 + k, c: 0 })] = dateCell(r.d); });
      ws["!cols"] = [{ wch: 14 }, { wch: 38 }]; XLSX.utils.book_append_sheet(wb, ws, nm);
    }
    const ss = XLSX.utils.aoa_to_sheet(sum); ss["!cols"] = [{ wch: 32 }, { wch: 16 }, { wch: 16 }, { wch: 14 }, { wch: 14 }, { wch: 14 }];
    XLSX.utils.book_append_sheet(wb, ss, "Clients Summary"); wb.SheetNames.unshift(wb.SheetNames.pop());
    return wb;
  }
  const stPill = { match: pill("ok", "Match"), diff: pill("warn", "Difference"), new: pill("", "New client"), missing: pill("bad", "Not in Excel") };
  const C = { cl: null, file: "" };
  views.clisync = async () => {
    const { log } = await api("/api/sync/log?kind=clients");
    return title("Credit clients Excel") + '<div class="bento"><article class="card span-12" data-card><header class="card__head"><h2 class="card__title">Upload Credit_Clients.xlsx</h2></header>' +
      '<ol class="steps"><li>Choose your client workbook (one sheet per client).</li><li>Check the comparison with the cloud, client by client.</li><li>Tick the confirmation and apply. Nothing changes before that.</li></ol>' +
      dropzone("clFile", "Excel rows of each client in the file replace that client’s earlier Excel rows and opening balance. Entries typed here are kept, unless the file now has the same entry.") + '<div id="clOut"></div></article>' +
      '<article class="card span-6" data-card><header class="card__head"><h2 class="card__title">Download</h2></header><p class="muted small">All clients and ledgers in the same layout you upload, plus a full JSON backup.</p><div class="toolbar"><button class="dark-btn" data-x="cexport">Download Excel (Credit_Clients_export.xlsx)</button><button class="chip-btn" data-x="cjson">Full backup (JSON)</button></div></article>' +
      '<article class="card span-6" data-card><header class="card__head"><h2 class="card__title">Upload log</h2></header>' + logTable(log) + "</article></div>";
  };
  const HC = {
    clisync: {
      change: guard(async e => {
        const t = e.target;
        if (t.id === "clFile" && t.files[0]) {
          const f = t.files[0]; $("#clOut").innerHTML = '<p class="muted">Reading file…</p>';
          const { clients, warn } = parseClients(await readFile(f)); C.cl = clients; C.file = f.name;
          if (!clients.length) { $("#clOut").innerHTML = '<div class="banner">No client sheets found in this file.</div>'; return; }
          C.summaryOnly = clients.every(c => !c.rows.length);
          if (C.summaryOnly) {
            const total = clients.reduce((a, c) => a + Number(c.opening_balance || 0), 0);
            $("#clOut").innerHTML = '<div class="banner warn"><b>Balance summary detected</b><p>This file contains closing balances, not transaction ledgers. Applying it will preserve every existing transaction and bill, adjust each listed client’s opening balance to match this summary, and mark clients not listed here as inactive.</p></div>' +
              '<h3 class="subhead">' + clients.length + ' named clients · Total balance Rs ' + nf2(total) + '</h3>' +
              '<div class="scroll tall"><table><thead><tr><th class="l">Client</th><th>Closing balance (Rs)</th></tr></thead><tbody>' +
              clients.map(c => '<tr><td class="l">' + esc(c.name) + '</td><td>' + nf2(c.opening_balance) + '</td></tr>').join('') + '</tbody></table></div>' +
              '<label class="chk"><input type="checkbox" id="clSummaryOk"> I confirm these are the 23 active clients and these are their correct balances</label><div class="toolbar"><button class="dark-btn" id="clSummaryApply" disabled>Apply balances safely</button></div><div id="clProg" class="msgs"></div>';
            return;
          }
          const { summary, details } = await api("/api/sync/reconcile", { method: "POST", body: { clients } });
          const ok = summary.filter(s => s.status === "match").length;
          $("#clOut").innerHTML = (warn.length ? '<div class="banner warn"><ul>' + warn.map(w => "<li>" + esc(w) + "</li>").join("") + "</ul></div>" : "") + '<h3 class="subhead">' + ok + " of " + summary.length + " clients match the cloud</h3>" +
            '<div class="scroll tall"><table><thead><tr><th class="l">Client</th><th>Excel balance</th><th>Cloud balance</th><th>Difference</th><th>Rows to add</th><th>Rows only in cloud</th><th class="l">Status</th></tr></thead><tbody>' +
            summary.map(s => '<tr><td class="l"><b>' + esc(s.client) + "</b></td><td>" + (s.excel_balance == null ? "–" : nf2(s.excel_balance)) + "</td><td>" + (s.cloud_balance == null ? "–" : nf2(s.cloud_balance)) + "</td><td>" + (s.difference == null ? "–" : nf2(s.difference)) + "</td><td>" + s.to_add + "</td><td>" + s.only_cloud + '</td><td class="l">' + stPill[s.status] + "</td></tr>").join("") + "</tbody></table></div>" +
            Object.entries(details).map(([n, d]) => '<details class="ref"><summary>Row differences: ' + esc(n) + "</summary>" + (d.in_excel_not_cloud.length ? "<p><b>In Excel, not in cloud</b></p>" + d.in_excel_not_cloud.map(r => '<div class="small">' + dd(r.date) + " · fuel " + nf2(r.fuel) + " · payment " + nf2(r.payment) + "</div>").join("") : "") +
              (d.in_cloud_not_excel.length ? "<p><b>In cloud, not in Excel</b></p>" + d.in_cloud_not_excel.map(r => '<div class="small">' + dd(r.date) + " · fuel " + nf2(r.fuel) + " · payment " + nf2(r.payment) + "</div>").join("") : "") + "</details>").join("") +
            '<label class="chk"><input type="checkbox" id="clOk"> I checked the differences and want to apply this upload</label><div class="toolbar"><button class="dark-btn" id="clApply" disabled>Apply to cloud</button></div><div id="clProg" class="msgs"></div>';
        }
        if (t.id === "clOk") $("#clApply").disabled = !t.checked;
        if (t.id === "clSummaryOk") $("#clSummaryApply").disabled = !t.checked;
      }),
      click: guard(async e => {
        const t = e.target.closest("button"); if (!t) return;
        if (t.id === "clSummaryApply") {
          t.disabled = true; $("#clSummaryOk").disabled = true;
          const r = await api("/api/sync/apply-summary", { method: "POST", body: { clients: C.cl.map(c => ({ name: c.name, balance: c.opening_balance })) } });
          await api("/api/sync/finish", { method: "POST", body: { filename: C.file, summary: "summary balances applied=" + r.updated + ", clients activated=" + r.active } }).catch(() => {});
          toast("Client balances updated; transaction history preserved"); render(null); return;
        }
        if (t.id === "clApply") {
          t.disabled = true; $("#clOk").disabled = true;
          const tot = { clients_created: 0, clients_updated: 0, rows_loaded: 0, typed_duplicates_removed: 0 };
          let completed = false;
          try {
            for (let i = 0; i < C.cl.length; i++) {
              $("#clProg").innerHTML = "<p>Applying " + (i + 1) + " / " + C.cl.length + ": " + esc(C.cl[i].name) + "…</p>";
              const r = await api("/api/sync/apply-client", { method: "POST", body: { client: C.cl[i] } });
              tot[r.created ? "clients_created" : "clients_updated"]++; tot.rows_loaded += r.rows; tot.typed_duplicates_removed += r.duplicates_removed;
            }
            completed = true;
          } finally {
            const s = Object.entries(tot).map(([k, v]) => k + "=" + v).join(", ");
            const payload = { filename: C.file, summary: s };
            if (completed) payload.active_client_names = C.cl.map(c => c.name);
            await api("/api/sync/finish", { method: "POST", body: payload }).catch(() => {});
          }
          toast("Upload applied"); render(null);
        }
        if (t.dataset.x === "cexport") { await loadScript("/vendor/xlsx.full.min.js"); download(new Blob([XLSX.write(clientsWorkbook(await api("/api/clients-export")), { bookType: "xlsx", type: "array" })], { type: XLSX_MIME }), "Credit_Clients_export_" + todayKey() + ".xlsx"); }
        if (t.dataset.x === "cjson") download(new Blob([JSON.stringify(await api("/api/clients-export"), null, 1)], { type: "application/json" }), "mustafa_petroleum_clients_backup_" + todayKey() + ".json");
      }),
    },
  };
  const host = $("#view"), HH = Object.assign({}, HR, HC);
  ["click", "change"].forEach(ev => host.addEventListener(ev, e => { const h = HH[S.view]; if (h && h[ev]) h[ev](e); }));
})();
