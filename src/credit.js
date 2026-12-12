// Credit clients + billing API (clients, ledger transactions, bills, Excel sync of Credit_Clients.xlsx).
import { bad, json, str, num, r2, intId, isDate, todayPK, addDays, audit, chunk } from './util.js';

const summarySQL = (where) => `
SELECT c.id, c.name, c.phone, c.opening_balance, c.active,
  COALESCE(t.fuel,0) AS fuel, COALESCE(t.pay,0) AS pay,
  ROUND(c.opening_balance + COALESCE(t.fuel,0) - COALESCE(t.pay,0), 2) AS balance,
  t.last_tx, t.last_pay, b.last_billed
FROM clients c
LEFT JOIN (SELECT client_id, SUM(fuel_amount) fuel, SUM(payment) pay, MAX(tx_date) last_tx,
                  MAX(CASE WHEN payment > 0 THEN tx_date END) last_pay FROM transactions GROUP BY client_id) t ON t.client_id = c.id
LEFT JOIN (SELECT client_id, MAX(period_end) last_billed FROM bills GROUP BY client_id) b ON b.client_id = c.id
${where} ORDER BY c.name`;

const phoneOk = (p) => { if (p && !/^\+?[0-9 -]{7,20}$/.test(p)) bad('Phone must be digits (e.g. 923001234567)'); };

export async function credit({ env, url, path, parts, method, read, body, sess }) {
  const DB = env.DB;

  // ----- credit overview -----
  if (path === 'credit/dashboard' && read) {
    const today = todayPK(env), monthStart = today.slice(0, 7) + '-01', week = addDays(today, -6);
    const [cs, mo, k, rec] = await DB.batch([
      DB.prepare(summarySQL('WHERE c.active = 1')),
      DB.prepare(`SELECT substr(t.tx_date,1,7) m, ROUND(SUM(t.fuel_amount),2) fuel, ROUND(SUM(t.payment),2) pay
                  FROM transactions t JOIN clients c ON c.id = t.client_id WHERE c.active = 1 GROUP BY m ORDER BY m DESC LIMIT 6`),
      DB.prepare(`SELECT ROUND(COALESCE(SUM(CASE WHEN t.tx_date >= ?1 THEN t.fuel_amount END),0),2) m_fuel,
                         ROUND(COALESCE(SUM(CASE WHEN t.tx_date >= ?1 THEN t.payment END),0),2) m_pay,
                         ROUND(COALESCE(SUM(CASE WHEN t.tx_date >= ?2 THEN t.fuel_amount END),0),2) w_fuel,
                         ROUND(COALESCE(SUM(CASE WHEN t.tx_date >= ?2 THEN t.payment END),0),2) w_pay
                  FROM transactions t JOIN clients c ON c.id = t.client_id WHERE c.active = 1`).bind(monthStart, week),
      DB.prepare(`SELECT t.id, t.tx_date, c.name, t.description, t.fuel_amount, t.payment FROM transactions t
                  JOIN clients c ON c.id = t.client_id WHERE c.active = 1 ORDER BY t.tx_date DESC, t.id DESC LIMIT 15`),
    ]);
    const clients = cs.results, owing = clients.filter((c) => c.balance > 0), cutoff = addDays(today, -30);
    return json({
      today, kpi: {
        receivable: r2(owing.reduce((a, c) => a + c.balance, 0)), clients_total: clients.length, clients_owing: owing.length,
        advance_held: r2(-clients.filter((c) => c.balance < 0).reduce((a, c) => a + c.balance, 0)), ...k.results[0],
      },
      top: [...owing].sort((a, b) => b.balance - a.balance).slice(0, 10).map((c) => ({ id: c.id, name: c.name, balance: c.balance })),
      months: mo.results.reverse(),
      stale: owing.filter((c) => !c.last_pay || c.last_pay < cutoff).sort((a, b) => b.balance - a.balance).slice(0, 50),
      recent: rec.results,
    });
  }

  // ----- clients -----
  if (parts[0] === 'clients') {
    if (parts.length === 1 && read) return json({ clients: (await DB.prepare(summarySQL('WHERE c.active = 1')).all()).results });
    if (parts.length === 1 && method === 'POST') {
      const b = await body();
      const name = str(b.name, 120, 'Name'), phone = str(b.phone, 20, 'Phone', false); phoneOk(phone);
      const ob = num(b.opening_balance ?? 0, 'Opening balance');
      try { await DB.prepare('INSERT INTO clients (name, phone, opening_balance) VALUES (?1, ?2, ?3)').bind(name, phone, ob).run(); }
      catch (e) { if (String(e).includes('UNIQUE')) bad('A client with this name already exists', 409); throw e; }
      await audit(env, sess.username, 'client_added', name);
      return json({ ok: true });
    }
    const id = intId(parts[1]);
    if (parts.length === 2 && read) {
      const [c, tx, lb] = await DB.batch([
        DB.prepare(summarySQL('WHERE c.id = ?1')).bind(id),
        DB.prepare('SELECT id, tx_date, description, fuel_amount, payment, source FROM transactions WHERE client_id = ?1 ORDER BY tx_date, id').bind(id),
        DB.prepare('SELECT period_end, closing_balance FROM bills WHERE client_id = ?1 ORDER BY period_end DESC, id DESC LIMIT 1').bind(id),
      ]);
      if (!c.results[0]) bad('Client not found', 404);
      return json({ client: c.results[0], transactions: tx.results, last_bill: lb.results[0] || null });
    }
    if (parts.length === 2 && method === 'PUT') {
      const b = await body();
      const name = str(b.name, 120, 'Name'), phone = str(b.phone, 20, 'Phone', false); phoneOk(phone);
      try {
        await DB.prepare('UPDATE clients SET name=?2, phone=?3, opening_balance=?4, active=?5 WHERE id=?1')
          .bind(id, name, phone, num(b.opening_balance, 'Opening balance'), b.active === false ? 0 : 1).run();
      } catch (e) { if (String(e).includes('UNIQUE')) bad('A client with this name already exists', 409); throw e; }
      await audit(env, sess.username, 'client_edited', `${id} ${name}`);
      return json({ ok: true });
    }
  }

  // ----- ledger entries -----
  if (parts[0] === 'transactions') {
    if (parts.length === 1 && method === 'POST') {
      const b = await body();
      const cid = intId(b.client_id);
      if (!isDate(b.tx_date)) bad('Date is invalid');
      if (b.tx_date < '2026-12-01') bad('Date must be on or after 1 Dec 2026');
      if (b.tx_date > addDays(todayPK(env), 1)) bad('Date is in the future');
      const fuel = num(b.fuel_amount ?? 0, 'Fuel amount', { min: 0, max: 1e9 }), pay = num(b.payment ?? 0, 'Payment', { min: 0, max: 1e9 });
      if ((fuel > 0) === (pay > 0)) bad('Enter either a fuel amount or a payment');
      const desc = str(b.description, 200, 'Description', false) || (pay > 0 ? 'Payment Received' : 'Fuel Supply');
      const ex = await DB.prepare('SELECT 1 x FROM clients WHERE id = ?1 AND active = 1').bind(cid).first();
      if (!ex) bad('Client not found', 404);
      await DB.prepare(`INSERT INTO transactions (client_id, tx_date, description, fuel_amount, payment, source, created_by)
                        VALUES (?1,?2,?3,?4,?5,'app',?6)`).bind(cid, b.tx_date, desc, fuel, pay, sess.username).run();
      await audit(env, sess.username, 'tx_added', `client ${cid} ${b.tx_date} fuel ${fuel} pay ${pay}`);
      return json({ ok: true });
    }
    if (parts.length === 2 && method === 'DELETE') {
      const id = intId(parts[1]);
      const t = await DB.prepare('SELECT source, client_id, tx_date, fuel_amount, payment FROM transactions WHERE id = ?1').bind(id).first();
      if (!t) bad('Entry not found', 404);
      if (t.source !== 'app') bad('Entries that came from Excel cannot be deleted here. Fix them in Excel and upload again.', 409);
      await DB.prepare('DELETE FROM transactions WHERE id = ?1').bind(id).run();
      await audit(env, sess.username, 'tx_deleted', `client ${t.client_id} ${t.tx_date} fuel ${t.fuel_amount} pay ${t.payment}`);
      return json({ ok: true });
    }
  }

  // ----- bills -----
  if (parts[0] === 'bills') {
    if (parts.length === 1 && read) {
      const rows = (await DB.prepare(`SELECT b.id, c.name client, b.bill_date, b.period_start, b.period_end, b.previous_balance, b.total_fuel,
        b.total_payments, b.closing_balance, b.created_by, b.created_at FROM bills b JOIN clients c ON c.id = b.client_id ORDER BY b.id DESC LIMIT 500`).all()).results;
      return json({ bills: rows });
    }
    if (parts.length === 1 && method === 'POST') {
      const b = await body();
      const cid = intId(b.client_id);
      if (!isDate(b.start) || !isDate(b.end) || !isDate(b.bill_date)) bad('Dates are invalid');
      if (b.start < '2026-12-01' || b.bill_date < '2026-12-01') bad('Bill dates must be on or after 1 Dec 2026');
      if (b.start > b.end) bad('Period start is after period end');
      const [c, tx] = await DB.batch([
        DB.prepare('SELECT id, name, opening_balance FROM clients WHERE id = ?1').bind(cid),
        DB.prepare('SELECT tx_date, description, fuel_amount, payment FROM transactions WHERE client_id = ?1 ORDER BY tx_date, id').bind(cid),
      ]);
      const cl = c.results[0];
      if (!cl) bad('Client not found', 404);
      let prev = cl.opening_balance;
      for (const t of tx.results) if (t.tx_date < b.start) prev += t.fuel_amount - t.payment;
      prev = Math.abs(prev) < 0.01 ? 0 : r2(prev);
      if (b.previous_balance != null) prev = num(b.previous_balance, 'Previous balance');
      let bal = prev, fuel = 0, pay = 0;
      const rows = [];
      for (const t of tx.results) {
        if (t.tx_date < b.start || t.tx_date > b.end) continue;
        bal = r2(bal + t.fuel_amount - t.payment); fuel += t.fuel_amount; pay += t.payment;
        rows.push({ d: t.tx_date, t: t.description, f: t.fuel_amount, p: t.payment, bal });
      }
      const snap = { client_name: cl.name, bill_date: b.bill_date, period_start: b.start, period_end: b.end, previous_balance: prev,
        rows, total_fuel: r2(fuel), total_payments: r2(pay), closing_balance: r2(bal) };
      const res = await DB.prepare(`INSERT INTO bills (client_id, bill_date, period_start, period_end, previous_balance, total_fuel, total_payments,
        closing_balance, snapshot, created_by) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10)`)
        .bind(cid, b.bill_date, b.start, b.end, prev, snap.total_fuel, snap.total_payments, snap.closing_balance, JSON.stringify(snap), sess.username).run();
      await audit(env, sess.username, 'bill_created', `${cl.name} ${b.start}..${b.end} closing ${snap.closing_balance}`);
      return json({ id: res.meta.last_row_id, snapshot: snap });
    }
    const id = intId(parts[1]);
    if (parts.length === 2 && read) {
      const r = await DB.prepare('SELECT snapshot FROM bills WHERE id = ?1').bind(id).first();
      if (!r) bad('Bill not found', 404);
      return json({ snapshot: JSON.parse(r.snapshot) });
    }
    if (parts.length === 2 && method === 'DELETE') {
      await DB.prepare('DELETE FROM bills WHERE id = ?1').bind(id).run();
      await audit(env, sess.username, 'bill_deleted', String(id));
      return json({ ok: true });
    }
  }

  // ----- Credit_Clients.xlsx sync / reconciliation (admin) -----
  if (parts[0] === 'sync') {
    if (path === 'sync/log' && read) {
      const k = url.searchParams.get('kind'), kind = ['clients', 'register', 'renovation'].includes(k) ? k : 'clients';
      return json({ log: (await DB.prepare('SELECT ts, username, filename, summary FROM sync_log WHERE kind = ?1 ORDER BY id DESC LIMIT 50').bind(kind).all()).results });
    }
    const clean = (c) => {
      const name = str(c?.name, 120, 'Client name');
      const rows = Array.isArray(c.rows) ? c.rows : bad('Rows missing');
      if (rows.length > 20000) bad('Too many rows');
      const cleaned = rows.map((r) => {
        if (!isDate(r.d)) bad(`Bad date in ${name}`);
        return { d: r.d, t: String(r.t ?? '').slice(0, 200), f: num(r.f ?? 0, 'Fuel', { min: 0, max: 1e9 }), p: num(r.p ?? 0, 'Payment', { min: 0, max: 1e9 }) };
      });
      const carry = cleaned.filter(r => r.d < '2026-12-01').reduce((sum, r) => sum + r.f - r.p, 0);
      return {
        name, sheet_name: str(c.sheet_name ?? '', 100, 'Sheet', false), opening_balance: r2(num(c.opening_balance ?? 0, 'Opening balance') + carry),
        rows: cleaned.filter(r => r.d >= '2026-12-01'),
      };
    };
    const key = (d, f, p) => `${d}|${Number(f).toFixed(2)}|${Number(p).toFixed(2)}`;
    const count = (arr) => { const m = new Map(); for (const k of arr) m.set(k, (m.get(k) || 0) + 1); return m; };
    const minus = (a, b) => { const out = []; for (const [k, n] of a) { const d = n - (b.get(k) || 0); for (let i = 0; i < d; i++) out.push(k); } return out; };
    const unkey = (k) => { const [d, f, p] = k.split('|'); return { date: d, fuel: Number(f), payment: Number(p) }; };

    if (path === 'sync/reconcile' && method === 'POST') {
      const b = await body();
      if (!Array.isArray(b.clients) || b.clients.length > 500) bad('Invalid workbook data');
      const incoming = b.clients.map(clean);
      const [cs, tx] = await DB.batch([DB.prepare(summarySQL('')), DB.prepare('SELECT client_id, tx_date, fuel_amount, payment FROM transactions')]);
      const byClient = new Map();
      for (const t of tx.results) { if (!byClient.has(t.client_id)) byClient.set(t.client_id, []); byClient.get(t.client_id).push(key(t.tx_date, t.fuel_amount, t.payment)); }
      const dbBy = new Map(cs.results.map((c) => [c.name.toLowerCase(), c]));
      const seen = new Set(), summary = [], details = {};
      for (const c of incoming) {
        const lk = c.name.toLowerCase(); seen.add(lk);
        const xb = r2(c.opening_balance + c.rows.reduce((a, r) => a + r.f - r.p, 0));
        const rec = dbBy.get(lk);
        if (!rec) { summary.push({ client: c.name, excel_balance: xb, cloud_balance: null, difference: null, to_add: c.rows.length, only_cloud: 0, status: 'new' }); continue; }
        const xc = count(c.rows.map((r) => key(r.d, r.f, r.p))), dc = count(byClient.get(rec.id) || []);
        const missing = minus(xc, dc), extra = minus(dc, xc), diff = r2(xb - rec.balance);
        summary.push({ client: c.name, excel_balance: xb, cloud_balance: rec.balance, difference: diff, to_add: missing.length, only_cloud: extra.length,
          status: Math.abs(diff) < 0.5 && !missing.length && !extra.length ? 'match' : 'diff' });
        if (missing.length || extra.length) details[c.name] = { in_excel_not_cloud: missing.slice(0, 200).map(unkey), in_cloud_not_excel: extra.slice(0, 200).map(unkey) };
      }
      for (const [lk, rec] of dbBy) if (!seen.has(lk) && rec.active) summary.push({ client: rec.name, excel_balance: null, cloud_balance: rec.balance, difference: null, to_add: 0, only_cloud: 0, status: 'missing' });
      return json({ summary, details });
    }
    if (path === 'sync/apply-summary' && method === 'POST') {
      if (sess.role !== 'admin') bad('Admin access required', 403);
      const b = await body();
      if (!Array.isArray(b.clients) || !b.clients.length || b.clients.length > 500) bad('Invalid client summary');
      const incoming = b.clients.map((c) => ({
        name: str(c?.name, 120, 'Client name'),
        balance: num(c?.balance, 'Closing balance', { min: -1e9, max: 1e9 }),
      }));
      const nameKey = (value) => value.trim().replace(/\s+/g, ' ').toLowerCase();
      const names = new Set();
      for (const c of incoming) {
        const key = nameKey(c.name);
        if (names.has(key)) bad('Duplicate client name in summary: ' + c.name);
        names.add(key);
      }
      const existing = (await DB.prepare(`SELECT c.id, c.name, COALESCE(SUM(t.fuel_amount),0) fuel, COALESCE(SUM(t.payment),0) pay
        FROM clients c LEFT JOIN transactions t ON t.client_id = c.id GROUP BY c.id`).all()).results;
      const byName = new Map(existing.map((c) => [nameKey(c.name), c]));
      const keep = [];
      for (const c of incoming) {
        const old = byName.get(nameKey(c.name));
        if (old) {
          const opening = r2(c.balance - (old.fuel - old.pay));
          await DB.prepare('UPDATE clients SET opening_balance = ?2, active = 1 WHERE id = ?1').bind(old.id, opening).run();
          keep.push(old.id);
        } else {
          const res = await DB.prepare('INSERT INTO clients (name, opening_balance, active) VALUES (?1, ?2, 1)').bind(c.name, c.balance).run();
          keep.push(res.meta.last_row_id);
        }
      }
      await DB.prepare('UPDATE clients SET active = CASE WHEN id IN (SELECT value FROM json_each(?1)) THEN 1 ELSE 0 END')
        .bind(JSON.stringify(keep)).run();
      await audit(env, sess.username, 'client_summary_applied', `${incoming.length} closing balances; transaction and bill history preserved`);
      return json({ ok: true, updated: incoming.length, active: keep.length });
    }

    if (path === 'sync/apply-client' && method === 'POST') {
      const b = await body();
      const c = clean(b.client);
      const ex = await DB.prepare('SELECT id FROM clients WHERE name = ?1').bind(c.name).first();
      let dupIds = [];
      if (ex) {
        const app = (await DB.prepare("SELECT id, tx_date, fuel_amount, payment FROM transactions WHERE client_id = ?1 AND source = 'app'").bind(ex.id).all()).results;
        const xc = count(c.rows.map((r) => key(r.d, r.f, r.p)));
        for (const a of app) { const k = key(a.tx_date, a.fuel_amount, a.payment); if ((xc.get(k) || 0) > 0) { xc.set(k, xc.get(k) - 1); dupIds.push(a.id); } }
      }
      const stmts = [
        DB.prepare(`INSERT INTO clients (name, opening_balance, sheet_name, active) VALUES (?1, ?2, ?3, 1)
          ON CONFLICT(name) DO UPDATE SET opening_balance = excluded.opening_balance, sheet_name = excluded.sheet_name, active = 1`).bind(c.name, c.opening_balance, c.sheet_name),
        DB.prepare("DELETE FROM transactions WHERE source = 'excel' AND client_id = (SELECT id FROM clients WHERE name = ?1)").bind(c.name),
      ];
      for (const part of chunk(c.rows, 300)) {
        stmts.push(DB.prepare(`INSERT INTO transactions (client_id, tx_date, description, fuel_amount, payment, source, created_by)
          SELECT (SELECT id FROM clients WHERE name = ?1), json_extract(value,'$.d'), json_extract(value,'$.t'), json_extract(value,'$.f'), json_extract(value,'$.p'), 'excel', ?2
          FROM json_each(?3)`).bind(c.name, sess.username, JSON.stringify(part)));
      }
      if (dupIds.length) stmts.push(DB.prepare('DELETE FROM transactions WHERE id IN (SELECT value FROM json_each(?1))').bind(JSON.stringify(dupIds)));
      await DB.batch(stmts);   // one atomic transaction per client
      return json({ ok: true, created: !ex, rows: c.rows.length, duplicates_removed: dupIds.length });
    }
    if (path === 'sync/finish' && method === 'POST') {
      const b = await body();
      const s = str(b.summary, 500, 'Summary', false), f = str(b.filename, 200, 'Filename', false);
      let active = null;
      if (Array.isArray(b.active_client_names)) {
        if (!b.active_client_names.length || b.active_client_names.length > 500) bad('Invalid active client list');
        const normName = (v) => String(v).trim().replace(/\\s+/g, ' ').toLowerCase();
        const wanted = new Set(b.active_client_names.map((n) => normName(str(n, 120, 'Client name'))));
        const all = (await DB.prepare('SELECT id, name FROM clients').all()).results;
        const keep = all.filter((c) => wanted.has(normName(c.name))).map((c) => c.id);
        await DB.prepare('UPDATE clients SET active = CASE WHEN id IN (SELECT value FROM json_each(?1)) THEN 1 ELSE 0 END')
          .bind(JSON.stringify(keep)).run();
        active = keep.length;
      }
      const detail = s + (active == null ? '' : `; active clients=${active}`);
      await DB.prepare("INSERT INTO sync_log (kind, username, filename, summary) VALUES ('clients', ?1, ?2, ?3)").bind(sess.username, f, detail).run();
      await audit(env, sess.username, 'excel_sync_clients', `${f}: ${detail}`);
      return json({ ok: true, active });
    }
  }

  // ----- full clients export / backup -----
  if (path === 'clients-export' && read) {
    const [cs, tx] = await DB.batch([
      DB.prepare('SELECT id, name, phone, opening_balance, active FROM clients ORDER BY name'),
      DB.prepare('SELECT client_id, tx_date d, description t, fuel_amount f, payment p, source FROM transactions ORDER BY tx_date, id'),
    ]);
    const by = new Map();
    for (const t of tx.results) { if (!by.has(t.client_id)) by.set(t.client_id, []); by.get(t.client_id).push({ d: t.d, t: t.t, f: t.f, p: t.p, source: t.source }); }
    return json({ exported_at: new Date().toISOString(), clients: cs.results.map((c) => ({ ...c, rows: by.get(c.id) || [] })) });
  }
  return null;
}
