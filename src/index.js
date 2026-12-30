// Bismillah Mustafa Petroleum Service - one Cloudflare Worker: login (D1 sessions), dashboard API, billing API, static pages.
import { HttpError, bad, json, str, intId, now, safeEqual, b64url, sha256hex, hashPw, verifyPw, checkNewPassword, checkUsername, ROLES,
  getSession, sessionCookie, audit, secure, SESSION_IDLE, SESSION_MAX, LOCK_WINDOW, MAX_USER_FAILS, MAX_IP_FAILS } from './util.js';
import { credit } from './credit.js';
import { dashboardData, addEntry, deleteEntry, registerPreview, registerApply, renovationGet, renovationPreview, renovationApply } from './register.js';
import { todayPK, addDays } from './util.js';

// files anyone may load (login page only). Everything else needs a valid session.
const PUBLIC = new Set(['/login.html', '/js/login.js', '/js/theme.js', '/css/app.css', '/vendor/gsap.min.js', '/favicon.svg', '/img/logo.jpg', '/img/horizon.png', '/img/login-bg.jpg']);
const asset = (env, req, path) => env.ASSETS.fetch(new Request(new URL(path, req.url), { method: 'GET', headers: req.headers }));

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    try {
      if (url.pathname.startsWith('/api/')) return secure(await apiRoute(req, env, url), true);
      if (req.method !== 'GET' && req.method !== 'HEAD') return secure(new Response('Method not allowed', { status: 405 }), true);
      const p = url.pathname;
      if (p === '/login' || p === '/login.html') {
        if (await getSession(req, env, url)) return secure(Response.redirect(url.origin + '/', 302), true);
        return secure(await asset(env, req, '/login.html'), true);
      }
      if (PUBLIC.has(p)) return secure(await asset(env, req, p), false);
      if (!(await getSession(req, env, url))) {
        if (p === '/' || p === '/app.html') return secure(Response.redirect(url.origin + '/login', 302), true);
        return secure(new Response('Login required', { status: 401 }), true);
      }
      return secure(await asset(env, req, p === '/' ? '/app.html' : p), true);
    } catch (e) {
      console.error(e);
      return secure(new Response('Server error', { status: 500 }), true);
    }
  },
};


async function assistantAnswer(DB, env, sess, q, canView) {
  if (!env.GEMINI_API_KEY) bad('Gemini is not connected yet. Add GEMINI_API_KEY as a Cloudflare Worker secret.',503);
  const url='https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key='+encodeURIComponent(env.GEMINI_API_KEY);
  const schema={type:'OBJECT',properties:{intent:{type:'STRING',enum:['stock','sales','purchases','cash','bank','service','credit','overview','latest_sale','unknown']},fuel:{type:'STRING',enum:['all','petrol','diesel']},period:{type:'STRING',enum:['today','yesterday','last7','thismonth','all']},language:{type:'STRING',enum:['urdu','roman_urdu','english']}},required:['intent','fuel','period','language']};
  async function askGemini(prompt,structured=false){
    const r=await fetch(url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({contents:[{role:'user',parts:[{text:prompt}]}],generationConfig:structured?{temperature:0,responseMimeType:'application/json',responseSchema:schema}:{temperature:0.25}}),signal:AbortSignal.timeout(25000)});
    if(!r.ok){const detail=await r.text();console.error('Gemini error',r.status,detail.slice(0,300));if(r.status===429)bad('Gemini free-tier limit reached. Try again shortly.',429);if(r.status===401||r.status===403)bad('Gemini API key is invalid. Check it in Google AI Studio.',502);bad('Gemini is temporarily unavailable. Please try again.',502);}
    const d=await r.json(),t=d.candidates?.[0]?.content?.parts?.map(p=>p.text||'').join('').trim();if(!t)bad('Gemini returned an empty response.',502);return t;
  }
  const today=todayPK(env);
  let x;
  try{
    x=JSON.parse(await askGemini(
      'Classify the petrol pump dashboard question. Understand English, Urdu script and Roman Urdu. Return JSON only. '+
      'intent meanings: overview = user asks for everything, full report, complete summary, dashboard overview, monthly overview, December overview, total business, or several business figures together; '+
      'sales = only fuel sales; purchases = fuel purchases; cash = cash credit received; bank = bank/account receipts; service = service station income only; credit = credit-client balances; stock = latest dip stock. '+
      'If user says "tell me everything", "everything of December", "December overview", "poori report", "sab kuch", "mukammal tafseel", "December ka overview", classify overview. '+
      'latest_sale examples: last sale, latest sale, most recent sale, akhri sale, aakhri sale, آخری سیل, sab se aakhri sale. '+
      'Yesterday/previous-day examples: last day sale, last days sale, previous day, day before today, yesterday, kal ki sale, guzray kal ka hisaab, گزشتہ دن, کل کی سیل. '+
      'Do not confuse last sale (latest individual entry) with last day sale (yesterday total). '+
      'fuel: all, petrol, diesel. period: today, yesterday, last7, thismonth, all. language: urdu, roman_urdu, english. '+
      '"kal"/"کل" means yesterday, "aaj"/"آج" means today. If a month name is mentioned and it is the current month, use thismonth; December 2026 is the current month. '+
      'Pakistan date: '+today+'. User question: '+q,true
    ));
  }catch(e){if(e instanceof HttpError)throw e;console.error(e);bad('I could not interpret the question. Please try again.',502);}
  const lower=q.toLowerCase();
  const latestSaleQ=/(last (recorded )?sale|latest sale|most recent sale|akhri sale|aakhri sale|akhir(i|y) sale|آخری\s*سیل|سب سے آخری سیل)/i.test(q);
  const yesterdayQ=/(\blast day\b|last day'?s? sale|sale of (the )?last day|akhri din|aakhri din|pichla din|previous day|day before (today|now)|yesterday|kal ki sale|kal ka hisaab|guzray kal|گزشتہ دن|کل کی سیل|پچھلے دن کی سیل)/i.test(q);
  if(latestSaleQ)x.intent='latest_sale';
  if(yesterdayQ && !latestSaleQ)x.period='yesterday';
  const broadOverview=/(tell me everything|everything (of|about)|full (overview|report|summary)|complete (overview|report|summary)|december overview|monthly overview|overall business|poori report|sab kuch|mukammal tafseel|december ka overview|دسمبر.*(جائزہ|تفصیل)|مکمل.*(رپورٹ|تفصیل)|سب کچھ)/i.test(q);
  if(broadOverview)x.intent='overview';
  const ur=x.language==='urdu',ro=x.language==='roman_urdu',tr=(en,u,r=en)=>ur?u:ro?r:en;
  const p=['today','yesterday','last7','thismonth','all'].includes(x.period)?x.period:'all';
  let from='2026-12-01',to=today;
  if(p==='today')from=to=today;
  else if(p==='yesterday')from=to=addDays(today,-1);
  else if(p==='last7')from=addDays(today,-6);
  else if(p==='thismonth')from=today.slice(0,7)+'-01';
  const period=p==='today'?tr('today','آج','aaj'):p==='yesterday'?tr('yesterday','کل','kal'):p==='last7'?tr('the last 7 days','گزشتہ 7 دن','pichlay 7 din'):p==='thismonth'?tr('December 2026','دسمبر 2026','December 2026'):tr('1 December 2026 to '+today,'1 دسمبر 2026 سے '+today,'1 December 2026 se '+today);
  const fuel=x.fuel==='petrol'?'Petrol':x.fuel==='diesel'?'Diesel':null;
  const guard=v=>{if(!canView(v))bad(tr('Your account cannot view this information.','آپ کے اکاؤنٹ کو یہ معلومات دیکھنے کی اجازت نہیں ہے۔','Aap ke account ko ye maloomat dekhne ki ijazat nahi.'),403);};
  let facts={};
  if(x.intent==='latest_sale'){
    guard('sales');
    const r=fuel
      ? await DB.prepare('SELECT dkey,shift,fuel,lit,amt,oil,service_income,rcash,racc,cashcr FROM sales WHERE fuel=?1 ORDER BY dkey DESC,id DESC LIMIT 1').bind(fuel).first()
      : await DB.prepare('SELECT dkey,shift,fuel,lit,amt,oil,service_income,rcash,racc,cashcr FROM sales ORDER BY dkey DESC,id DESC LIMIT 1').first();
    facts=r?{type:'latest_recorded_sale',sale:r,note:'This is the most recently recorded individual sale row, not a total for the day.'}:{no_sales_recorded:true};
  }else if(x.intent==='stock'){
    guard('dips');
    const r=await DB.prepare('SELECT dkey,timing,petrol_stock,diesel_stock FROM dips ORDER BY dkey DESC,id DESC LIMIT 1').first();
    facts=r?{date:r.dkey,timing:r.timing,petrol_litres:r.petrol_stock,diesel_litres:r.diesel_stock,note:'Latest saved dip reading, not live sensor data.'}:{no_saved_stock_reading:true};
  }else if(x.intent==='sales'||x.intent==='purchases'){
    const sales=x.intent==='sales';guard(sales?'sales':'purchases');
    const table=sales?'sales':'purchases',qcol=sales?'lit':'qty',vcol=sales?'amt':'cost';
    const sql='SELECT fuel,COALESCE(SUM('+qcol+'),0) litres,COALESCE(SUM('+vcol+'),0) amount FROM '+table+' WHERE dkey BETWEEN ?1 AND ?2'+(fuel?' AND fuel=?3':'')+' GROUP BY fuel';
    const r=fuel?await DB.prepare(sql).bind(from,to,fuel).all():await DB.prepare(sql).bind(from,to).all();
    facts={type:x.intent,period,totals:r.results||[]};
  }else if(['cash','bank','service'].includes(x.intent)){
    guard('sales');
    const col=x.intent==='cash'?'rcash':x.intent==='bank'?'racc':'service_income';
    const r=await DB.prepare('SELECT COALESCE(SUM('+col+'),0) total FROM sales WHERE dkey BETWEEN ?1 AND ?2').bind(from,to).first();
    facts={type:x.intent,period,amount:r.total};
  }else if(x.intent==='credit'){
    guard('credit');
    const r=await DB.prepare("SELECT COUNT(*) clients,COALESCE(SUM(CASE WHEN balance>0 THEN balance ELSE 0 END),0) receivable FROM (SELECT c.id,c.opening_balance+COALESCE(SUM(t.fuel_amount-t.payment),0) balance FROM clients c LEFT JOIN transactions t ON t.client_id=c.id WHERE c.active=1 GROUP BY c.id)").first();
    facts={type:'credit_summary',active_clients:r.clients,receivable:r.receivable};
  }else if(x.intent==='overview'){
    guard('sales');
    const [byFuel,totals]=await DB.batch([
      DB.prepare('SELECT fuel,COALESCE(SUM(lit),0) litres,COALESCE(SUM(amt),0) amount FROM sales WHERE dkey BETWEEN ?1 AND ?2 GROUP BY fuel').bind(from,to),
      DB.prepare('SELECT COALESCE(SUM(amt),0) fuel_sales_amount,COALESCE(SUM(lit),0) fuel_sales_litres,COALESCE(SUM(oil),0) oil_sales,COALESCE(SUM(service_income),0) service_station_income,COALESCE(SUM(cashcr),0) cash_credit_received,COALESCE(SUM(rcash),0) cash_received,COALESCE(SUM(racc),0) bank_received,COALESCE(SUM(exp),0) recorded_expenses,COALESCE(SUM(credit),0) credit_sales,COALESCE(SUM(owner),0) owner_vehicle_sales,COALESCE(SUM(comp),0) company_account_sales FROM sales WHERE dkey BETWEEN ?1 AND ?2').bind(from,to)
    ]);
    const by=byFuel.results||[],t=totals.results?.[0]||{};
    facts={type:'complete_business_overview',period,from,to,fuel_sales_by_type:by,totals:t,
      definitions:{cash_credit_received:'Cash received from credit clients, recorded in cashcr',cash_received:'Cash receipts recorded in rcash',bank_received:'Bank/account receipts recorded in racc',oil_sales:'Oil sales amount recorded in oil',service_station_income:'Service station income recorded in service_income'},
      note:'All monetary values are Pakistani rupees. Fuel litres and amounts are grouped by Petrol and Diesel. Do not add cash_credit_received to fuel sales; it is a receipt category.'};
    if(canView('purchases')){
      const pr=await DB.prepare('SELECT fuel,COALESCE(SUM(qty),0) litres,COALESCE(SUM(cost),0) amount FROM purchases WHERE dkey BETWEEN ?1 AND ?2 AND opening=0 GROUP BY fuel').bind(from,to).all();
      facts.fuel_purchases=pr.results||[];
    }
    if(canView('credit')){
      const cr=await DB.prepare("SELECT COUNT(*) clients,COALESCE(SUM(CASE WHEN balance>0 THEN balance ELSE 0 END),0) receivable FROM (SELECT c.id,c.opening_balance+COALESCE(SUM(t.fuel_amount-t.payment),0) balance FROM clients c LEFT JOIN transactions t ON t.client_id=c.id WHERE c.active=1 GROUP BY c.id)").first();
      facts.credit_clients={active_clients:cr.clients,total_receivable:cr.receivable};
    }
    if(canView('dips')){
      const d=await DB.prepare('SELECT dkey,timing,petrol_stock,diesel_stock FROM dips ORDER BY dkey DESC,id DESC LIMIT 1').first();
      facts.latest_saved_dip=d?{date:d.dkey,timing:d.timing,petrol_litres:d.petrol_stock,diesel_litres:d.diesel_stock}:null;
    }
  }else facts={type:'not_supported_or_unclear'};
  return askGemini(
    'You are the clear, helpful business voice assistant for Bismillah Mustafa Petroleum in Pakistan. '+
    'Answer the user directly in the same language and script they used. For latest_recorded_sale, clearly state the recorded date, shift, fuel type, litres, amount, and any supplied oil/service/receipt values; say it is the latest recorded entry and not necessarily the last transaction in real-world time. For yesterday requests, give the full daily total for yesterday, not the latest individual row. Give a complete, organized spoken report when the intent is complete_business_overview. '+
    'For that report, state the reporting dates first, then Petrol total litres and sales amount, Diesel total litres and sales amount, combined fuel sales litres and amount, oil sales amount, service station income, cash credit received, other cash received, bank/account received, and any supplied purchase, credit-client and latest dip figures. '+
    'Keep these receipt categories separate; do not double-count or combine them as sales. Clearly say when a category is zero. Format amounts in Pakistani rupees and quantities in litres. Do not omit any supplied metric. '+
    'Use only verified database facts. Never invent or estimate figures. If a metric is unavailable, say it is unavailable. Never claim stock is live; dip is the latest saved reading. '+
    'Question: '+q+'\nVerified database facts: '+JSON.stringify(facts)
  );
}

async function assistantVoice(env, text) {
  if (!env.GEMINI_API_KEY) bad('Gemini is not connected yet. Add GEMINI_API_KEY as a Cloudflare Worker secret.',503);
  const url='https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash-tts:generateContent?key='+encodeURIComponent(env.GEMINI_API_KEY);
  const r=await fetch(url,{
    method:'POST',
    headers:{'content-type':'application/json'},
    body:JSON.stringify({
      contents:[{role:'user',parts:[{text,speechMetadata:{style:'Speak fluent Urdu in a warm, clear, natural Pakistani conversational accent. Sound like a calm, confident, professional male business assistant. Use natural pacing and short pauses. Pronounce Pakistani rupee amounts and fuel quantities clearly.'}}]}],
      generationConfig:{responseModalities:['AUDIO'],speechConfig:{voiceConfig:{voice:'Algieba'}}}
    }),
    signal:AbortSignal.timeout(35000)
  });
  if(!r.ok){const detail=await r.text();console.error('Gemini TTS error',r.status,detail.slice(0,300));if(r.status===429)bad('Gemini voice limit reached. Try again shortly.',429);bad('Gemini voice is temporarily unavailable. Please try again.',502);}
  const d=await r.json();
  const audio=d.candidates?.[0]?.content?.parts?.find(p=>p.inlineData?.data)?.inlineData;
  if(!audio?.data)bad('Gemini did not return audio. Please try again.',502);
  return {audio:audio.data,mimeType:audio.mimeType||'audio/wav'};
}

const parseJSON = (s, d) => { try { return JSON.parse(s); } catch { return d; } };

async function apiRoute(req, env, url) {
  try {
    const method = req.method;
    const path = url.pathname.slice(5).replace(/\/+$/, '');
    const parts = path.split('/');
    const read = method === 'GET' || method === 'HEAD';
    const DB = env.DB;
    if (!read) {
      if (req.headers.get('x-requested-with') !== 'fetch') bad('Bad request', 403);
      const o = req.headers.get('origin');
      if (o && o !== url.origin) bad('Bad origin', 403);
    }
    const body = async () => {
      try { const t = await req.text(); if (t.length > 8e6) bad('Request too large', 413); const b = JSON.parse(t); if (b && typeof b === 'object') return b; }
      catch (e) { if (e instanceof HttpError) throw e; }
      bad('Invalid JSON');
    };
    const ip = req.headers.get('cf-connecting-ip') || 'unknown';

    // ================= public =================
    if (path === 'status' && read) {
      const n = (await DB.prepare('SELECT COUNT(*) c FROM users').first()).c;
      return json({ needs_setup: n === 0, setup_enabled: !!(env.SETUP_KEY && env.PEPPER) });
    }
    if (path === 'setup' && method === 'POST') {
      const n = (await DB.prepare('SELECT COUNT(*) c FROM users').first()).c;
      if (n > 0) bad('Setup is already done', 403);
      if (!env.SETUP_KEY || !env.PEPPER) bad('Server secrets are not configured yet', 503);
      const fails = (await DB.prepare('SELECT COUNT(*) c FROM login_attempts WHERE key = ?1 AND ts > ?2').bind('setup:' + ip, now() - LOCK_WINDOW).first()).c;
      if (fails >= 5) bad('Too many attempts. Try again later.', 429);
      const b = await body();
      if (!safeEqual(String(b.setup_key || ''), env.SETUP_KEY)) {
        await DB.prepare('INSERT INTO login_attempts (key, ts) VALUES (?1, ?2)').bind('setup:' + ip, now()).run();
        bad('Wrong setup key', 403);
      }
      const username = checkUsername(b.username);
      checkNewPassword(b.password, username);
      const dn = str(b.displayName || username, 24, 'Name');
      await DB.prepare('INSERT INTO users (username, display_name, pw_hash, role) VALUES (?1, ?2, ?3, ?4)').bind(username, dn, await hashPw(env, b.password), 'admin').run();
      await audit(env, username, 'setup', 'first admin created');
      return json({ ok: true });
    }
    if (path === 'login' && method === 'POST') {
      const b = await body();
      const uname = String(b.username || '').trim().slice(0, 60), pw = String(b.password || '').slice(0, 200);
      const since = now() - LOCK_WINDOW;
      const [ru, ri] = await DB.batch([
        DB.prepare('SELECT COUNT(*) c FROM login_attempts WHERE key = ?1 AND ts > ?2').bind('u:' + uname.toLowerCase(), since),
        DB.prepare('SELECT COUNT(*) c FROM login_attempts WHERE key = ?1 AND ts > ?2').bind('ip:' + ip, since),
      ]);
      if (ru.results[0].c >= MAX_USER_FAILS || ri.results[0].c >= MAX_IP_FAILS) bad('Too many failed attempts. Try again in 15 minutes.', 429);
      const u = uname ? await DB.prepare('SELECT id, username, pw_hash, role, active, must_change FROM users WHERE username = ?1').bind(uname).first() : null;
      // same amount of hashing work whether or not the username exists, so timing does not reveal usernames
      const ok = u ? await verifyPw(env, pw, u.pw_hash) : (await verifyPw(env, pw, 'pbkdf2$100000$00000000000000000000000000000000$' + '0'.repeat(64)), false);
      if (!ok || !u.active) {
        await DB.batch([
          DB.prepare('INSERT INTO login_attempts (key, ts) VALUES (?1, ?3), (?2, ?3)').bind('u:' + uname.toLowerCase(), 'ip:' + ip, now()),
          DB.prepare('DELETE FROM login_attempts WHERE ts < ?1').bind(now() - 86400),
        ]);
        await audit(env, uname.slice(0, 40), 'login_failed', ip);
        bad('Wrong username or password', 401);
      }
      // Viewer and dip-entry accounts use the password assigned by the admin.
      // They can sign in directly to their restricted dashboards without a forced password-change screen.
      if ((u.role === 'viewer' || u.role === 'dip') && u.must_change) {
        await DB.prepare('UPDATE users SET must_change = 0 WHERE id = ?1').bind(u.id).run();
        u.must_change = 0;
      }
      const token = b64url(crypto.getRandomValues(new Uint8Array(32)));
      const t = now();
      await DB.batch([
        DB.prepare('INSERT INTO sessions (token_hash, user_id, created_at, last_seen, ip, ua) VALUES (?1, ?2, ?3, ?3, ?4, ?5)')
          .bind(await sha256hex(token), u.id, t, ip, (req.headers.get('user-agent') || '').slice(0, 200)),
        DB.prepare('DELETE FROM login_attempts WHERE key = ?1').bind('u:' + uname.toLowerCase()),
        DB.prepare('DELETE FROM sessions WHERE last_seen < ?1 OR created_at < ?2').bind(t - SESSION_IDLE, t - SESSION_MAX),
      ]);
      await audit(env, u.username, 'login', ip);
      return json({ ok: true, must_change: !!u.must_change }, 200, { 'set-cookie': sessionCookie(url, token, SESSION_MAX) });
    }

    // ================= needs a session =================
    const sess = await getSession(req, env, url);
    if (!sess) bad('Not logged in', 401);
    const admin = sess.role === 'admin', role = sess.role;
    const ROLE_VIEWS_API = {
      admin: ['overview','sales','purchases','profit','renovation','dips','entry','credit','clients','creditentry','bill','history','regsync','clisync','users','activity','account'],
      viewer: ['overview','sales','purchases','profit','renovation','dips','credit','clients','history','account'],
      dip: ['dips','entry','account']
    };
    const canView = (view) => view === 'account' || (ROLE_VIEWS_API[role] || []).includes(view) && sess.permissions?.[view] !== false;
    const requireView = (view) => { if (!canView(view)) bad('This section is disabled for your account', 403); };

    if (path === 'me/preferences' && method === 'PUT') {
      if (!admin) bad('Only your own admin account preferences can be changed here', 403);
      const b = await body(), allowed = ROLE_VIEWS_API.admin.filter(v => v !== 'account'), permissions = {};
      for (const view of allowed) permissions[view] = !(b.permissions && b.permissions[view] === false);
      await DB.prepare('UPDATE users SET view_permissions = ?2 WHERE id = ?1').bind(sess.id, JSON.stringify(permissions)).run();
      await audit(env, sess.username, 'own_view_preferences_updated', Object.entries(permissions).filter(([,v]) => !v).map(([k]) => k).join(', '));
      return json({ ok: true, permissions });
    }
    if (path === 'me') return json({ user: sess.username, role, displayName: sess.displayName, must_change: sess.must_change, permissions: sess.permissions || {} });
    if (path === 'logout' && method === 'POST') {
      await DB.prepare('DELETE FROM sessions WHERE token_hash = ?1').bind(sess.th).run();
      return json({ ok: true }, 200, { 'set-cookie': sessionCookie(url, '', 0) });
    }
    if (path === 'password' && method === 'POST') {
      const b = await body();
      const u = await DB.prepare('SELECT pw_hash FROM users WHERE id = ?1').bind(sess.id).first();
      if (!(await verifyPw(env, String(b.current || ''), u.pw_hash))) bad('Current password is wrong', 403);
      checkNewPassword(b.new, sess.username);
      if (b.new === b.current) bad('Choose a different password');
      await DB.batch([
        DB.prepare('UPDATE users SET pw_hash = ?2, must_change = 0 WHERE id = ?1').bind(sess.id, await hashPw(env, b.new)),
        DB.prepare('DELETE FROM sessions WHERE user_id = ?1 AND token_hash != ?2').bind(sess.id, sess.th),
      ]);
      await audit(env, sess.username, 'password_changed');
      return json({ ok: true });
    }
    if (sess.must_change) bad('You must change your password first', 403);

    // the "dip entry" login can only see dip stock and add dip readings
    const dipOk = ['version', 'data'].includes(path) || parts[0] === 'entries';
    if (role === 'dip' && !dipOk) bad('Your account (dip entry) is not allowed to do that', 403);
    if (!read && !admin && path !== 'assistant' && path !== 'assistant/voice' && !(role === 'dip' && parts[0] === 'entries')) bad('This account is read-only', 403);
    const adminOnly = () => { if (!admin) bad('Admin only', 403); };
    const viewForPath = path === 'renovation' ? 'renovation'
      : path === 'credit/dashboard' ? 'credit'
      : parts[0] === 'clients' ? 'clients'
      : parts[0] === 'transactions' ? 'creditentry'
      : parts[0] === 'bills' ? (method === 'POST' ? 'bill' : 'history')
      : path === 'entries' || parts[0] === 'entries' ? 'entry' : null;
    if (viewForPath) requireView(viewForPath);
    // /api/data is the shared read source for dashboard widgets; individual section routes are gated below.


    // ================= bilingual read-only business assistant =================
    if (path === 'assistant' && method === 'POST') {
      const b = await body();
      const q = String(b.question || '').trim().slice(0, 300);
      if (!q) bad('Please enter a question');
      if (role === 'dip') bad('This assistant is not available for dip-entry accounts', 403);
      const answer = await assistantAnswer(DB, env, sess, q, canView);
      return json({ answer, speak: true });
    }


    // ================= Gemini natural Urdu voice output =================
    if (path === 'assistant/voice' && method === 'POST') {
      if (role === 'dip') bad('This assistant is not available for dip-entry accounts', 403);
      const b = await body();
      const text = String(b.text || '').trim().slice(0, 2500);
      if (!text) bad('There is no answer to speak');
      return json(await assistantVoice(env, text));
    }

    // ================= dashboard =================
    if (path === 'version' && read) return json({ v: (await DB.prepare("SELECT v FROM settings WHERE k = 'version'").first()).v });
    if (path === 'data' && read) {
      const data = await dashboardData(env, sess);
      if (!canView('profit')) { data.adjustments = []; data.ref = []; }
      return json(data);
    }
    if (path === 'renovation' && read) return json(await renovationGet(env));
    if (path === 'entries' && method === 'POST') { const b = await body(); await addEntry(env, sess, b.type, b.data); return json({ ok: true }); }
    if (parts[0] === 'entries' && parts.length === 3 && method === 'DELETE') { await deleteEntry(env, sess, parts[1], intId(parts[2])); return json({ ok: true }); }
    if (path === 'settings' && method === 'PUT') {
      adminOnly();
      const b = await body(), cap = b.capacity || {};
      const c = (f) => { const v = +cap[f]; if (!(v >= 100 && v <= 1e6)) bad(f + ' capacity must be between 100 and 1,000,000 litres'); return v; };
      const dn = str(b.displayName, 24, 'Name');
      await DB.batch([
        DB.prepare('UPDATE users SET display_name = ?2 WHERE id = ?1').bind(sess.id, dn),
        DB.prepare("UPDATE settings SET v = ?1 WHERE k = 'capacity'").bind(JSON.stringify({ Petrol: c('Petrol'), Diesel: c('Diesel') })),
        DB.prepare("UPDATE settings SET v = CAST(v AS INTEGER) + 1 WHERE k = 'version'"),
      ]);
      return json({ ok: true });
    }

    // ================= Excel upload: Daily sale register + Renovation (admin) =================
    if (path === 'register/preview' && method === 'POST') { adminOnly(); return json(await registerPreview(env, await body())); }
    if (path === 'register/apply' && method === 'POST') { adminOnly(); return json(await registerApply(env, sess, await body())); }
    if (path === 'renovation/preview' && method === 'POST') { adminOnly(); return json(await renovationPreview(env, await body())); }
    if (path === 'renovation/apply' && method === 'POST') { adminOnly(); return json(await renovationApply(env, sess, await body())); }

    // ================= credit clients + billing =================
    const sensitive = path === 'sync/log' || parts[0] === 'sync' || path === 'clients-export';
    if (sensitive) adminOnly();
    const hit = await credit({ env, url, path, parts, method, read, body, sess });
    if (hit) return hit;

    // ================= users (admin) =================
    if (parts[0] === 'users') {
      adminOnly();
      const publicUser = 'id, username, display_name AS displayName, role, active, must_change, created_at';
      if (parts.length === 1 && read) {
        let rows;
        try {
          rows = (await DB.prepare(`SELECT ${publicUser}, view_permissions FROM users ORDER BY id`).all()).results;
        } catch (e) {
          // The user list must remain available on installations awaiting migration 0002.
          if (!String(e).toLowerCase().includes('view_permissions') && !String(e).toLowerCase().includes('no such column')) throw e;
          rows = (await DB.prepare(`SELECT ${publicUser} FROM users ORDER BY id`).all()).results;
        }
        return json({ users: rows.map(u => {
          let permissions = {};
          try { permissions = JSON.parse(u.view_permissions || '{}'); } catch {}
          const { view_permissions, ...user } = u;
          return { ...user, permissions };
        }) });
      }
      if (parts.length === 1 && method === 'POST') {
        const b = await body(), username = checkUsername(b.username);
        if (!ROLES.includes(b.role)) bad('Choose a role: admin, viewer or dip');
        checkNewPassword(b.password, username);
        try { await DB.prepare('INSERT INTO users (username, display_name, pw_hash, role, must_change) VALUES (?1,?2,?3,?4,?5)').bind(username, str(b.displayName || username, 24, 'Name'), await hashPw(env, b.password), b.role, (b.role === 'viewer' || b.role === 'dip') ? 0 : 1).run(); }
        catch (e) { if (String(e).includes('UNIQUE')) bad('Username already exists', 409); throw e; }
        await audit(env, sess.username, 'user_created', `${username} (${b.role})`);
        return json({ ok: true });
      }
      if (parts.length === 3 && parts[2] === 'permissions') {
        const name = decodeURIComponent(parts[1]);
        const u = await DB.prepare('SELECT id, username, role FROM users WHERE username = ?1').bind(name).first();
        if (!u) bad('User not found', 404);
        if (method === 'PUT') {
          const b = await body(), allowed = ROLE_VIEWS_API[u.role] || [], permissions = {};
          for (const view of allowed) permissions[view] = view === 'account' || !(b.permissions && b.permissions[view] === false);
          const statements = [DB.prepare('UPDATE users SET view_permissions = ?2 WHERE id = ?1').bind(u.id, JSON.stringify(permissions))];
          if (u.id === sess.id) statements.push(DB.prepare('DELETE FROM sessions WHERE user_id = ?1 AND token_hash != ?2').bind(u.id, sess.th));
          else statements.push(DB.prepare('DELETE FROM sessions WHERE user_id = ?1').bind(u.id));
          await DB.batch(statements);
          await audit(env, sess.username, 'user_permissions_updated', u.username + ': ' + Object.entries(permissions).filter(([k,v]) => k !== 'account' && !v).map(([k]) => k).join(', '));
          return json({ ok: true, permissions });
        }
        if (read) {
          let permissions = {}; const row = await DB.prepare('SELECT view_permissions FROM users WHERE id = ?1').bind(u.id).first();
          try { permissions = JSON.parse(row.view_permissions || '{}'); } catch {}
          return json({ permissions });
        }
      }
      if (parts.length === 2) {
        const name = decodeURIComponent(parts[1]);
        const u = await DB.prepare('SELECT id, username, role, active FROM users WHERE username = ?1').bind(name).first();
        if (!u) bad('User not found', 404);
        const otherAdmins = (await DB.prepare("SELECT COUNT(*) c FROM users WHERE role = 'admin' AND active = 1 AND id != ?1").bind(u.id).first()).c;
        if (method === 'PUT') {
          const b = await body();
          const newRole = b.role ?? u.role, active = b.active === undefined ? u.active : (b.active ? 1 : 0);
          if (!ROLES.includes(newRole)) bad('Choose a role: admin, viewer or dip');
          if (u.role === 'admin' && (newRole !== 'admin' || !active) && otherAdmins < 1) bad('There must be at least one active admin');
          if (u.id === sess.id && (newRole !== 'admin' || !active)) bad('You cannot remove your own admin access');
          const stmts = [DB.prepare('UPDATE users SET role = ?2, active = ?3 WHERE id = ?1').bind(u.id, newRole, active)];
          let revoke = newRole !== u.role || !active;
          if (b.displayName != null) stmts.push(DB.prepare('UPDATE users SET display_name = ?2 WHERE id = ?1').bind(u.id, str(b.displayName, 24, 'Name')));
          if (b.password) { checkNewPassword(b.password, u.username); stmts.push(DB.prepare('UPDATE users SET pw_hash = ?2, must_change = 1 WHERE id = ?1').bind(u.id, await hashPw(env, b.password))); revoke = true; }
          if (revoke) stmts.push(DB.prepare('DELETE FROM sessions WHERE user_id = ?1').bind(u.id));
          await DB.batch(stmts);
          await audit(env, sess.username, 'user_updated', `${u.username} role=${newRole} active=${active}${b.password ? ' password reset' : ''}`);
          return json({ ok: true });
        }
        if (method === 'DELETE') {
          if (u.id === sess.id) bad('You cannot delete your own account');
          if (u.role === 'admin' && otherAdmins < 1) bad('There must be at least one active admin');
          await DB.batch([DB.prepare('DELETE FROM sessions WHERE user_id = ?1').bind(u.id), DB.prepare('DELETE FROM users WHERE id = ?1').bind(u.id)]);
          await audit(env, sess.username, 'user_deleted', u.username);
          return json({ ok: true });
        }
      }
    }
    if (path === 'audit' && read) { adminOnly(); return json({ log: (await DB.prepare('SELECT ts, username, action, detail FROM audit_log ORDER BY id DESC LIMIT 300').all()).results }); }

    bad('Not found', 404);
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.message }, e.status);
    console.error(e);
    return json({ error: 'Server error' }, 500);
  }
}
