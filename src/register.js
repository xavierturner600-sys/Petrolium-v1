// Dashboard data (Daily sale register, purchases, dip stock, profit lines, renovation) + Excel upload of Daily_Sale_Register.xlsx.
import { bad, json, str, num, r2, isDate, audit, chunk } from './util.js';

const bump = (DB) => DB.prepare("UPDATE settings SET v = CAST(v AS INTEGER) + 1 WHERE k = 'version'");
const SALES_SQL = `SELECT id, src, 'sale' AS type, dkey AS "key", shift, fuel, lit, amt, exp, credit, owner, comp, cashcr, service_income, oil, racc, rcash, created_at AS createdAt
  FROM sales ORDER BY dkey, CASE src WHEN 'excel' THEN 0 ELSE 1 END, id`;
const PURCH_SQL = `SELECT id, src, 'purchase' AS type, dkey AS "key", fuel, qty, rate, cost, paid, due, supplier, invoice, remarks, opening, created_at AS createdAt
  FROM purchases ORDER BY dkey, CASE src WHEN 'excel' THEN 0 ELSE 1 END, id`;
const DIPS_SQL = `SELECT id, src, 'dip' AS type, dkey AS "key", timing, petrol_dip AS petrolDip, petrol_stock AS petrolStock, diesel_dip AS dieselDip, diesel_stock AS dieselStock, created_at AS createdAt
  FROM dips ORDER BY dkey, CASE src WHEN 'excel' THEN 0 ELSE 1 END, id`;
const ADJ_SQL = `SELECT id, 'web' AS src, 'adjustment' AS type, dkey AS "key", kind, category, amount, note, created_at AS createdAt FROM adjustments ORDER BY dkey, id`;

const parseJSON = (s, d) => { try { return JSON.parse(s); } catch { return d; } };

export async function dashboardData(env, sess) {
  const [s, p, d, a, f, st] = await env.DB.batch([
    env.DB.prepare(SALES_SQL), env.DB.prepare(PURCH_SQL), env.DB.prepare(DIPS_SQL), env.DB.prepare(ADJ_SQL),
    env.DB.prepare('SELECT dkey AS "key", pl, pa, pc, dl, da, dc FROM fifo_ref ORDER BY dkey'),
    env.DB.prepare('SELECT k, v FROM settings'),
  ]);
  const S = Object.fromEntries(st.results.map((r) => [r.k, r.v]));
  const info = parseJSON(S.register_info, {});
  return {
    sales: s.results, purch: p.results.map((r) => ({ ...r, opening: !!r.opening })), dips: d.results, adjustments: a.results, ref: f.results,
    settings: { displayName: sess.displayName, capacity: parseJSON(S.capacity, { Petrol: 10000, Diesel: 10000 }) },
    version: S.version,
    meta: { excel: 'Cloud database', modified: info.ts || 0, file: info.file || '', error: '', warnings: info.warnings || [], hasPurch: true, hasDip: true },
  };
}

// ---------- typed entries (Add entry tab, Profit lines) ----------
const nn = (v, name, { req = false, max = 1e9 } = {}) => {
  if (v === '' || v == null) { if (req) bad(name + ' is required'); return null; }
  const n = +v; if (!isFinite(n) || n < 0 || n > max) bad(name + ' must be a number of 0 or more'); return n;
};
const dateKey = (v, name = 'Date') => { const k = String(v || ''); if (!isDate(k)) bad(name + ' must be a valid date'); if (k < '2026-12-01') bad(name + ' must be on or after 1 Dec 2026'); return k; };
const fuelOf = (v) => { if (v !== 'Petrol' && v !== 'Diesel') bad('Choose Petrol or Diesel'); return v; };
function cleanEntry(type, d) {
  if (type === 'sale') {
    const lit = nn(d.lit, 'Litres sold', { req: true, max: 1e6 }), rate = nn(d.rate, 'Rate per litre', { req: true, max: 1e5 });
    return { key: dateKey(d.key), shift: str(d.shift, 10, 'Shift', false), fuel: fuelOf(d.fuel), lit, amt: r2(lit * rate),
      exp: nn(d.exp, 'Expenses') || 0, credit: nn(d.credit, 'Credit sale') || 0, owner: nn(d.owner, 'Owner vehicles') || 0, comp: nn(d.comp, 'Company account') || 0,
      cashcr: nn(d.cashcr, 'Cash credit') || 0, service_income: nn(d.service_income, 'Service Station Income') || 0, oil: nn(d.oil, 'Oil sale') || 0, racc: nn(d.racc, 'Received in account') || 0, rcash: nn(d.rcash, 'Received in cash') || 0 };
  }
  if (type === 'purchase') {
    const qty = nn(d.qty, 'Litres', { req: true, max: 1e6 }), rate = nn(d.rate, 'Rate per litre', { req: true, max: 1e5 });
    const cost = nn(d.cost, 'Total cost') ?? r2(qty * rate), paid = nn(d.paid, 'Paid');
    return { key: dateKey(d.key), fuel: fuelOf(d.fuel), qty, rate, cost, paid, due: paid == null ? null : r2(cost - paid),
      supplier: str(d.supplier, 60, 'Supplier', false), invoice: str(d.invoice, 40, 'Invoice no', false), remarks: str(d.remarks, 200, 'Remarks', false) };
  }
  if (type === 'dip') {
    const e = { key: dateKey(d.key), timing: str(d.timing, 30, 'Dip timing', false), petrolDip: nn(d.petrolDip, 'Petrol dip', { max: 1e5 }), petrolStock: nn(d.petrolStock, 'Petrol stock', { max: 1e6 }),
      dieselDip: nn(d.dieselDip, 'Diesel dip', { max: 1e5 }), dieselStock: nn(d.dieselStock, 'Diesel stock', { max: 1e6 }) };
    if (e.petrolStock == null && e.dieselStock == null && e.petrolDip == null && e.dieselDip == null) bad('Enter at least one dip or stock value');
    return e;
  }
  if (type === 'adjustment') {
    const kind = d.kind === 'income' ? 'income' : d.kind === 'deduction' ? 'deduction' : bad('Choose Other income or Deduction');
    const amount = nn(d.amount, 'Amount', { req: true, max: 1e11 }); if (!(amount > 0)) bad('Amount must be more than 0');
    return { key: dateKey(d.key), kind, category: str(d.category, 40, 'Category'), amount, note: str(d.note, 200, 'Note', false) };
  }
  bad('Unknown entry type');
}
const TABLE = { sale: 'sales', purchase: 'purchases', dip: 'dips', adjustment: 'adjustments' };

export async function addEntry(env, sess, type, data) {
  if (sess.role !== 'admin' && !(sess.role === 'dip' && type === 'dip')) bad(`Your account (${sess.role}) is not allowed to do that`, 403);
  const e = cleanEntry(type, data || {}), DB = env.DB, u = sess.username;
  let st;
  if (type === 'sale') st = DB.prepare(`INSERT INTO sales (src,dkey,shift,fuel,lit,amt,exp,credit,owner,comp,cashcr,service_income,oil,racc,rcash,added_by) VALUES ('web',?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15)`)
    .bind(e.key, e.shift, e.fuel, e.lit, e.amt, e.exp, e.credit, e.owner, e.comp, e.cashcr, e.service_income, e.oil, e.racc, e.rcash, u);
  else if (type === 'purchase') st = DB.prepare(`INSERT INTO purchases (src,dkey,fuel,qty,rate,cost,paid,due,supplier,invoice,remarks,opening,added_by) VALUES ('web',?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,0,?11)`)
    .bind(e.key, e.fuel, e.qty, e.rate, e.cost, e.paid, e.due, e.supplier, e.invoice, e.remarks, u);
  else if (type === 'dip') st = DB.prepare(`INSERT INTO dips (src,dkey,timing,petrol_dip,petrol_stock,diesel_dip,diesel_stock,added_by) VALUES ('web',?1,?2,?3,?4,?5,?6,?7)`)
    .bind(e.key, e.timing, e.petrolDip, e.petrolStock, e.dieselDip, e.dieselStock, u);
  else st = DB.prepare(`INSERT INTO adjustments (dkey,kind,category,amount,note,added_by) VALUES (?1,?2,?3,?4,?5,?6)`).bind(e.key, e.kind, e.category, e.amount, e.note, u);
  await DB.batch([st, bump(DB)]);
  await audit(env, u, 'entry_added', `${type} ${e.key}`);
}
export async function deleteEntry(env, sess, type, id) {
  if (!TABLE[type]) bad('Unknown entry type');
  if (sess.role !== 'admin' && !(sess.role === 'dip' && type === 'dip')) bad(`Your account (${sess.role}) is not allowed to do that`, 403);
  const where = type === 'adjustment' ? 'id = ?1' : "id = ?1 AND src = 'web'";
  const [r] = await env.DB.batch([env.DB.prepare(`DELETE FROM ${TABLE[type]} WHERE ${where}`).bind(id), bump(env.DB)]);
  if (!r.meta.changes) bad('Entry not found (rows that came from Excel cannot be deleted here; upload a corrected Excel file instead)', 404);
  await audit(env, sess.username, 'entry_deleted', `${type} ${id}`);
}

// ---------- Daily_Sale_Register.xlsx upload ----------
const D = (v, what) => { if (!isDate(v)) bad(`${what}: a date could not be read`); return v; };
const N = (v, max = 1e11) => { const n = Number(v); return Number.isFinite(n) && Math.abs(n) <= max ? n : 0; };
const NN = (v) => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
function cleanRegister(b) {
  const cutoff = '2026-12-01';
  if (!Array.isArray(b.renovation)) bad('The uploaded workbook must include the Renovation Cost sheet.');
  const sales = Array.isArray(b.sales) ? b.sales : [], purch = Array.isArray(b.purch) ? b.purch : [], dips = Array.isArray(b.dips) ? b.dips : [], ref = Array.isArray(b.fifoRef) ? b.fifoRef : [];
  const reno = cleanReno({ rows: b.renovation, warnings: b.renovationWarnings, sheetTotal: b.renovationTotal });
  if (sales.length > 60000 || purch.length > 10000 || dips.length > 10000 || ref.length > 5000) bad('The file is too big for one upload');
  return {
    sales: sales.map((r) => ({ key: D(r.key, 'Daily sales'), shift: String(r.shift || '').slice(0, 20), fuel: fuelOf(r.fuel), lit: N(r.lit), amt: N(r.amt), exp: N(r.exp), credit: N(r.credit), owner: N(r.owner), comp: N(r.comp), cashcr: N(r.cashcr), service_income: N(r.service_income), oil: N(r.oil), racc: N(r.racc), rcash: N(r.rcash) })).filter(r => r.key >= cutoff),
    purch: purch.map((r) => ({ key: D(r.key, 'Fuel Purchase'), fuel: fuelOf(r.fuel), qty: N(r.qty), rate: N(r.rate, 1e7), cost: N(r.cost), paid: NN(r.paid), due: NN(r.due), supplier: String(r.supplier || '').slice(0, 80), invoice: String(r.invoice || '').slice(0, 60), remarks: String(r.remarks || '').slice(0, 400), opening: r.opening ? 1 : 0 })).filter(r => r.key >= cutoff),
    dips: dips.map((r) => ({ key: D(r.key, 'Estimated Dip Stock'), timing: String(r.timing || '').slice(0, 40), petrolDip: NN(r.petrolDip), petrolStock: NN(r.petrolStock), dieselDip: NN(r.dieselDip), dieselStock: NN(r.dieselStock) })).filter(r => r.key >= cutoff),
    ref: ref.map((r) => ({ key: D(r.key, 'FIFO Daily Summary'), pl: N(r.pl), pa: N(r.pa), pc: N(r.pc), dl: N(r.dl), da: N(r.da), dc: N(r.dc) })).filter(r => r.key >= cutoff),
    renovation: reno.rows, renovationSheetTotal: reno.sheetTotal,
    warnings: (Array.isArray(b.warnings) ? b.warnings : []).concat(reno.warnings || []).slice(0, 30).map((w) => String(w).slice(0, 300)),
    filename: String(b.filename || '').slice(0, 200),
  };
}
const k2 = (x) => Number(x).toFixed(2);
const sKey = (r) => [r.key, r.fuel, k2(r.lit), k2(r.amt), r.shift || ''].join('|');
const pKey = (r) => [r.key, r.fuel, k2(r.qty), k2(r.cost)].join('|');
const dKey = (r) => [r.key, r.timing || '', r.petrolStock ?? '', r.dieselStock ?? '', r.petrolDip ?? '', r.dieselDip ?? ''].join('|');
function findDup(webRows, incoming, keyOf) {      // typed-in rows that the Excel file now contains too
  const c = new Map(); for (const r of incoming) { const k = keyOf(r); c.set(k, (c.get(k) || 0) + 1); }
  const ids = [];
  for (const w of webRows) { const k = keyOf(w); if ((c.get(k) || 0) > 0) { c.set(k, c.get(k) - 1); ids.push(w.id); } }
  return ids;
}
async function webRowsOf(DB) {
  const [s, p, d] = await DB.batch([
    DB.prepare("SELECT id, dkey AS \"key\", shift, fuel, lit, amt FROM sales WHERE src='web' AND dkey >= '2026-12-01'"),
    DB.prepare("SELECT id, dkey AS \"key\", fuel, qty, cost FROM purchases WHERE src='web' AND dkey >= '2026-12-01'"),
    DB.prepare("SELECT id, dkey AS \"key\", timing, petrol_dip AS petrolDip, petrol_stock AS petrolStock, diesel_dip AS dieselDip, diesel_stock AS dieselStock FROM dips WHERE src='web' AND dkey >= '2026-12-01'"),
  ]);
  return { s: s.results, p: p.results, d: d.results };
}

export async function registerPreview(env, b) {
  const x = cleanRegister(b), DB = env.DB;
  const [cs, cp, cd, cf, ms, web, cr, old] = await Promise.all([
    DB.prepare("SELECT COUNT(*) n, COALESCE(SUM(lit),0) lit, COALESCE(SUM(amt),0) amt, COALESCE(SUM(cashcr),0) cash_credit, COALESCE(SUM(service_income),0) service_station_income, MIN(dkey) a, MAX(dkey) b FROM sales WHERE src='excel'").first(),
    DB.prepare("SELECT COUNT(*) n, COALESCE(SUM(qty),0) qty, COALESCE(SUM(cost),0) cost FROM purchases WHERE src='excel'").first(),
    DB.prepare("SELECT COUNT(*) n FROM dips WHERE src='excel'").first(),
    DB.prepare('SELECT COUNT(*) n FROM fifo_ref').first(),
    DB.prepare("SELECT substr(dkey,1,7) m, COUNT(*) n, COALESCE(SUM(lit),0) lit, COALESCE(SUM(amt),0) amt FROM sales WHERE src='excel' GROUP BY m").all(),
    webRowsOf(DB),
    DB.prepare('SELECT COUNT(*) n, COALESCE(SUM(amount),0) total FROM renovation').first(),
    DB.prepare(`SELECT
      (SELECT COUNT(*) FROM sales WHERE dkey < '2026-12-01') +
      (SELECT COUNT(*) FROM purchases WHERE dkey < '2026-12-01') +
      (SELECT COUNT(*) FROM dips WHERE dkey < '2026-12-01') +
      (SELECT COUNT(*) FROM adjustments WHERE dkey < '2026-12-01') +
      (SELECT COUNT(*) FROM fifo_ref WHERE dkey < '2026-12-01') +
      (SELECT COUNT(*) FROM renovation WHERE dkey < '2026-12-01') +
      (SELECT COUNT(*) FROM transactions WHERE tx_date < '2026-12-01') +
      (SELECT COUNT(*) FROM bills WHERE period_start < '2026-12-01' OR bill_date < '2026-12-01') AS total`).first(),
  ]);
  const sum = (a, f) => r2(a.reduce((t, r) => t + f(r), 0));
  const keys = x.sales.map((r) => r.key).sort();
  const inc = new Map();
  for (const r of x.sales) { const m = r.key.slice(0, 7), o = inc.get(m) || { n: 0, lit: 0, amt: 0 }; o.n++; o.lit += r.lit; o.amt += r.amt; inc.set(m, o); }
  const cloud = new Map(ms.results.map((r) => [r.m, r]));
  const months = [...new Set([...inc.keys(), ...cloud.keys()])].sort().map((m) => {
    const a = inc.get(m) || { n: 0, lit: 0, amt: 0 }, c = cloud.get(m) || { n: 0, lit: 0, amt: 0 };
    return { month: m, excel_rows: a.n, cloud_rows: c.n, excel_lit: r2(a.lit), cloud_lit: r2(c.lit), excel_amt: r2(a.amt), cloud_amt: r2(c.amt),
      status: !c.n ? 'new' : !a.n ? 'removed' : (a.n === c.n && Math.abs(a.amt - c.amt) < 0.5 && Math.abs(a.lit - c.lit) < 0.05) ? 'match' : 'diff' };
  });
  return {
    excel: { sales: x.sales.length, purchases: x.purch.length, dips: x.dips.length, fifo: x.ref.length, renovation: x.renovation.length, renovation_total: sum(x.renovation, (r) => r.amount), cash_credit: sum(x.sales, (r) => r.cashcr), service_station_income: sum(x.sales, (r) => r.service_income), litres: sum(x.sales, (r) => r.lit), amount: sum(x.sales, (r) => r.amt),
      purchased_litres: sum(x.purch.filter((p) => !p.opening), (r) => r.qty), purchase_cost: sum(x.purch.filter((p) => !p.opening), (r) => r.cost), from: keys[0] || null, to: keys[keys.length - 1] || null },
    cloud: { sales: cs.n, purchases: cp.n, dips: cd.n, fifo: cf.n, litres: r2(cs.lit), amount: r2(cs.amt), cash_credit: r2(cs.cash_credit), service_station_income: r2(cs.service_station_income), purchased_litres: r2(cp.qty), purchase_cost: r2(cp.cost), renovation: cr.n, renovation_total: r2(cr.total), from: cs.a, to: cs.b },
    web_rows: { sales: web.s.length, purchases: web.p.length, dips: web.d.length },
    duplicates: { sales: findDup(web.s, x.sales, sKey).length, purchases: findDup(web.p, x.purch, pKey).length, dips: findDup(web.d, x.dips, dKey).length },
    months, cleanup: { before_cutoff: old.total || 0 }, warnings: x.warnings,
  };
}

export async function registerApply(env, sess, b) {
  const x = cleanRegister(b), DB = env.DB;
  if (!x.sales.length) bad('The file has no Daily sales rows, so nothing was changed.');
  const st = [
    // Carry pre-December credit-client balances forward, then remove their old ledger rows.
    DB.prepare(`UPDATE clients SET opening_balance = ROUND(opening_balance + COALESCE((SELECT SUM(t.fuel_amount - t.payment) FROM transactions t WHERE t.client_id = clients.id AND t.tx_date < '2026-12-01'), 0), 2)
      WHERE EXISTS (SELECT 1 FROM transactions t WHERE t.client_id = clients.id AND t.tx_date < '2026-12-01')`),
    DB.prepare("DELETE FROM transactions WHERE tx_date < '2026-12-01'"),
    DB.prepare("DELETE FROM bills WHERE period_start < '2026-12-01' OR bill_date < '2026-12-01'"),
    DB.prepare("DELETE FROM sales WHERE dkey < '2026-12-01'"),
    DB.prepare("DELETE FROM purchases WHERE dkey < '2026-12-01'"),
    DB.prepare("DELETE FROM dips WHERE dkey < '2026-12-01'"),
    DB.prepare("DELETE FROM adjustments WHERE dkey < '2026-12-01'"),
    DB.prepare("DELETE FROM renovation"),
    DB.prepare("DELETE FROM sales WHERE src = 'excel'"), DB.prepare("DELETE FROM purchases WHERE src = 'excel'"),
    DB.prepare("DELETE FROM dips WHERE src = 'excel'"), DB.prepare('DELETE FROM fifo_ref'),
  ];
  let removed = 0;
  if (b.remove_duplicates) {
    const web = await webRowsOf(DB);
    for (const [ids, tbl] of [[findDup(web.s, x.sales, sKey), 'sales'], [findDup(web.p, x.purch, pKey), 'purchases'], [findDup(web.d, x.dips, dKey), 'dips']]) {
      if (ids.length) { removed += ids.length; st.push(DB.prepare(`DELETE FROM ${tbl} WHERE src = 'web' AND id IN (SELECT value FROM json_each(?1))`).bind(JSON.stringify(ids))); }
    }
  }
  const ins = (table, cols, rows, size) => {
    for (const part of chunk(rows, size)) st.push(DB.prepare(`INSERT INTO ${table} (${cols.map((c) => c[0]).join(',')}) SELECT ${cols.map((c) => c[1] === "'excel'" ? c[1] : `json_extract(value,'$.${c[1]}')`).join(',')} FROM json_each(?1)`).bind(JSON.stringify(part)));
  };
  ins('sales', [['src', "'excel'"], ['dkey', 'key'], ['shift', 'shift'], ['fuel', 'fuel'], ['lit', 'lit'], ['amt', 'amt'], ['exp', 'exp'], ['credit', 'credit'], ['owner', 'owner'], ['comp', 'comp'], ['cashcr', 'cashcr'], ['service_income', 'service_income'], ['oil', 'oil'], ['racc', 'racc'], ['rcash', 'rcash']], x.sales, 200);
  ins('purchases', [['src', "'excel'"], ['dkey', 'key'], ['fuel', 'fuel'], ['qty', 'qty'], ['rate', 'rate'], ['cost', 'cost'], ['paid', 'paid'], ['due', 'due'], ['supplier', 'supplier'], ['invoice', 'invoice'], ['remarks', 'remarks'], ['opening', 'opening']], x.purch, 120);
  ins('dips', [['src', "'excel'"], ['dkey', 'key'], ['timing', 'timing'], ['petrol_dip', 'petrolDip'], ['petrol_stock', 'petrolStock'], ['diesel_dip', 'dieselDip'], ['diesel_stock', 'dieselStock']], x.dips, 300);
  ins('fifo_ref', [['dkey', 'key'], ['pl', 'pl'], ['pa', 'pa'], ['pc', 'pc'], ['dl', 'dl'], ['da', 'da'], ['dc', 'dc']], x.ref, 300);
  ins('renovation', [['dkey', 'key'], ['category', 'category'], ['amount', 'amount'], ['method', 'method'], ['remark', 'remark']], x.renovation, 250);
  const summary = `sales ${x.sales.length}, purchases ${x.purch.length}, dips ${x.dips.length}, renovation ${x.renovation.length}, FIFO ref ${x.ref.length}; removed pre-Dec records` + (removed ? `, typed duplicates removed ${removed}` : '');
  const info = { ts: Math.floor(Date.now() / 1000), file: x.filename, user: sess.username, warnings: x.warnings };
  st.push(DB.prepare("UPDATE settings SET v = ?1 WHERE k = 'register_info'").bind(JSON.stringify(info)),
    DB.prepare("INSERT INTO settings (k, v) VALUES ('renovation_info', ?1) ON CONFLICT(k) DO UPDATE SET v = excluded.v").bind(JSON.stringify({ ts: info.ts, file: x.filename, warnings: x.warnings, sheetTotal: x.renovationSheetTotal })), bump(DB),
    DB.prepare("INSERT INTO sync_log (kind, username, filename, summary) VALUES ('register', ?1, ?2, ?3)").bind(sess.username, x.filename, summary));
  await DB.batch(st);      // everything or nothing
  await audit(env, sess.username, 'excel_sync_register', `${x.filename}: ${summary}`);
  return { ok: true, summary };
}

// ---------- Renovation Cost (Mustafa_Petroleum.xlsx) ----------
function cleanReno(b) {
  const rows = Array.isArray(b.rows) ? b.rows : [];
  if (rows.length > 20000) bad('Too many rows');
  return {
    rows: rows.map((r) => ({ key: D(r.key, 'Renovation Cost'), category: String(r.category || 'Uncategorised').slice(0, 80), amount: N(r.amount), method: String(r.method || 'Not stated').slice(0, 60), remark: String(r.remark || '').slice(0, 300) })).filter(r => r.key >= '2026-12-01'),
    warnings: (Array.isArray(b.warnings) ? b.warnings : []).slice(0, 30).map((w) => String(w).slice(0, 300)),
    sheetTotal: NN(b.sheetTotal), filename: String(b.filename || '').slice(0, 200),
  };
}
export async function renovationGet(env) {
  const [r, i] = await env.DB.batch([env.DB.prepare('SELECT id, dkey AS "key", category, amount, method, remark FROM renovation ORDER BY dkey, id'), env.DB.prepare("SELECT v FROM settings WHERE k='renovation_info'")]);
  const info = parseJSON(i.results[0]?.v, {});
  return { rows: r.results, meta: { file: info.file || 'Cloud database', modified: info.ts || 0, error: '', warnings: info.warnings || [], sheetTotal: info.sheetTotal ?? null } };
}
export async function renovationPreview(env, b) {
  const x = cleanReno(b);
  const c = await env.DB.prepare('SELECT COUNT(*) n, COALESCE(SUM(amount),0) total, MIN(dkey) a, MAX(dkey) b FROM renovation').first();
  const keys = x.rows.map((r) => r.key).sort();
  return { excel: { rows: x.rows.length, total: r2(x.rows.reduce((t, r) => t + r.amount, 0)), from: keys[0] || null, to: keys[keys.length - 1] || null, sheetTotal: x.sheetTotal },
    cloud: { rows: c.n, total: r2(c.total), from: c.a, to: c.b }, warnings: x.warnings };
}
export async function renovationApply(env, sess, b) {
  const x = cleanReno(b), DB = env.DB;
  if (!x.rows.length) bad('The file has no Renovation Cost rows, so nothing was changed.');
  const st = [DB.prepare('DELETE FROM renovation')];
  for (const part of chunk(x.rows, 250)) st.push(DB.prepare(`INSERT INTO renovation (dkey,category,amount,method,remark) SELECT json_extract(value,'$.key'),json_extract(value,'$.category'),json_extract(value,'$.amount'),json_extract(value,'$.method'),json_extract(value,'$.remark') FROM json_each(?1)`).bind(JSON.stringify(part)));
  const summary = `${x.rows.length} rows, Rs ${Math.round(x.rows.reduce((t, r) => t + r.amount, 0))}`;
  st.push(DB.prepare("INSERT INTO settings (k, v) VALUES ('renovation_info', ?1) ON CONFLICT(k) DO UPDATE SET v = excluded.v").bind(JSON.stringify({ ts: Math.floor(Date.now() / 1000), file: x.filename, warnings: x.warnings, sheetTotal: x.sheetTotal })),
    bump(DB), DB.prepare("INSERT INTO sync_log (kind, username, filename, summary) VALUES ('renovation', ?1, ?2, ?3)").bind(sess.username, x.filename, summary));
  await DB.batch(st);
  await audit(env, sess.username, 'excel_sync_renovation', `${x.filename}: ${summary}`);
  return { ok: true, summary };
}
