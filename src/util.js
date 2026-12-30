// Shared helpers: errors, validation, passwords (PBKDF2 + secret pepper), D1 sessions, audit log, security headers.
export const enc = new TextEncoder();
export const SESSION_IDLE = 5 * 60;          // logged out after 5 minutes without activity
export const SESSION_MAX = 7 * 24 * 3600;     // and never longer than 7 days in total
export const LOCK_WINDOW = 15 * 60;           // failed-login window
export const MAX_USER_FAILS = 5, MAX_IP_FAILS = 20;
export const ROLES = ['admin', 'viewer', 'dip'];

export class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
export const bad = (msg, status = 400) => { throw new HttpError(status, msg); };
export const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', ...headers } });

export const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
export const unhex = (s) => Uint8Array.from(s.match(/../g).map((h) => parseInt(h, 16)));
export const b64url = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const sha256hex = async (s) => hex(await crypto.subtle.digest('SHA-256', enc.encode(s)));
export const now = () => Math.floor(Date.now() / 1000);
export const r2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
export function safeEqual(a, b) {
  a = a instanceof Uint8Array ? a : enc.encode(String(a)); b = b instanceof Uint8Array ? b : enc.encode(String(b));
  let d = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) d |= (a[i] || 0) ^ (b[i] || 0);
  return d === 0;
}
export const isDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s + 'T00:00:00Z')) && new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s;
export const todayPK = (env) => new Date(Date.now() + Number(env.TZ_OFFSET_HOURS || 5) * 3600e3).toISOString().slice(0, 10);
export const addDays = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
export function str(v, max, name, required = true) {
  if (v == null) v = '';
  if (typeof v !== 'string') bad(`${name} is invalid`);
  v = v.trim();
  if (required && !v) bad(`${name} is required`);
  if (v.length > max) bad(`${name} is too long`);
  return v;
}
export function num(v, name, { min = -1e10, max = 1e10 } = {}) {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
  if (typeof n !== 'number' || !Number.isFinite(n) || n < min || n > max) bad(`${name} is invalid`);
  return r2(n);
}
export const intId = (s) => { const n = Number(s); if (!Number.isInteger(n) || n < 1) bad('Invalid id'); return n; };
export const chunk = (a, n) => { const o = []; for (let i = 0; i < a.length; i += n) o.push(a.slice(i, i + n)); return o; };

// ---------- passwords ----------
async function derive(env, pw, salt, iter) {
  if (!env.PEPPER) bad('Server is not configured (PEPPER secret missing)', 500);
  const hk = await crypto.subtle.importKey('raw', enc.encode(env.PEPPER), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const pre = new Uint8Array(await crypto.subtle.sign('HMAC', hk, enc.encode(pw)));
  const k = await crypto.subtle.importKey('raw', pre, 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, k, 256));
}
export async function hashPw(env, pw) {
  const iter = Math.min(100000, Math.max(10000, Number(env.PBKDF2_ITER) || 100000));
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return `pbkdf2$${iter}$${hex(salt)}$${hex(await derive(env, pw, salt, iter))}`;
}
export async function verifyPw(env, pw, stored) {
  try {
    const [, iter, salt, h] = stored.split('$');
    return safeEqual(await derive(env, pw, unhex(salt), Number(iter)), unhex(h));
  } catch { return false; }
}
export function checkNewPassword(pw, username) {
  if (typeof pw !== 'string' || pw.length < 10) bad('Password must be at least 10 characters');
  if (pw.length > 200) bad('Password is too long');
  if (pw.toLowerCase().includes(String(username).toLowerCase())) bad('Password must not contain the username');
  if (!/[A-Za-z]/.test(pw) || !/[0-9]/.test(pw)) bad('Password needs at least one letter and one number');
}
export function checkUsername(u) {
  u = str(u, 40, 'Username');
  if (!/^[A-Za-z0-9_.-]{3,40}$/.test(u)) bad('Username: 3-40 letters, numbers, . _ -');
  return u;
}

// ---------- sessions (stored in D1; the browser only holds a random token, hashed in the database) ----------
export const secureReq = (url) => url.protocol === 'https:';
export const cookieName = (url) => (secureReq(url) ? '__Host-session' : 'session');
export const sessionCookie = (url, token, maxAge) =>
  `${cookieName(url)}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secureReq(url) ? '; Secure' : ''}`;
function readCookie(req, name) {
  for (const part of (req.headers.get('cookie') || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return null;
}
export async function getSession(req, env, url) {
  const token = readCookie(req, cookieName(url));
  if (!token || token.length < 20 || token.length > 100) return null;
  const th = await sha256hex(token);
  // Keep existing installations working if the optional per-user permissions
  // migration has not yet been applied to the production D1 database.
  let row;
  try {
    row = await env.DB.prepare(
      `SELECT s.created_at, s.last_seen, u.id, u.username, u.display_name, u.role, u.must_change, u.view_permissions
       FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?1 AND u.active = 1`).bind(th).first();
  } catch (e) {
    if (!String(e).toLowerCase().includes('view_permissions') && !String(e).toLowerCase().includes('no such column')) throw e;
    row = await env.DB.prepare(
      `SELECT s.created_at, s.last_seen, u.id, u.username, u.display_name, u.role, u.must_change
       FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?1 AND u.active = 1`).bind(th).first();
  }
  if (!row) return null;
  const t = now();
  if (t - row.last_seen > SESSION_IDLE || t - row.created_at > SESSION_MAX) {
    await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?1').bind(th).run();
    return null;
  }
  if (t - row.last_seen > 60) await env.DB.prepare('UPDATE sessions SET last_seen = ?2 WHERE token_hash = ?1').bind(th, t).run();
  return { id: row.id, username: row.username, displayName: row.display_name || row.username, role: row.role, must_change: !!row.must_change, permissions: (() => { try { return JSON.parse(row.view_permissions || '{}'); } catch { return {}; } })(), th };
}
export async function audit(env, user, action, detail = '') {
  await env.DB.prepare('INSERT INTO audit_log (username, action, detail) VALUES (?1, ?2, ?3)').bind(user, action, String(detail).slice(0, 500)).run();
}

// ---------- response hardening ----------
export function secure(resp, noStore) {
  const r = new Response(resp.body, resp);
  const h = r.headers;
  h.set('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
  h.set('X-Content-Type-Options', 'nosniff');
  h.set('X-Frame-Options', 'DENY');
  h.set('Referrer-Policy', 'no-referrer');
  h.set('Permissions-Policy', 'camera=(), microphone=(self), geolocation=()');
  h.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  if (noStore) h.set('Cache-Control', 'no-store');
  return r;
}
