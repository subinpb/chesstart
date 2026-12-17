/* Chesstart server: serves the site, accounts and saved progress. Node 22.13 or newer, no packages to install. */
'use strict';
const http = require('node:http'), fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto'), { promisify } = require('node:util');
const db = require('./db.js'), scrypt = promisify(crypto.scrypt);
const PORT = +process.env.PORT || 3000, PUB = path.join(__dirname, 'public'), PROD = process.env.NODE_ENV === 'production', PROXY = process.env.TRUST_PROXY === '1';
const DAYS = 90, MAXBODY = 200 * 1024, SP = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
let hashing = 0; // bounds memory used by password hashing
async function derive(p, salt) { if (hashing >= 4) throw Object.assign(Error('busy'), { code: 503 }); hashing++; try { return await scrypt(p.normalize('NFKC'), salt, 32, SP); } finally { hashing--; } }
async function hash(p) { const s = crypto.randomBytes(16); return s.toString('hex') + ':' + (await derive(p, s)).toString('hex'); }
async function check(p, h) { const [s, k] = h.split(':'); return crypto.timingSafeEqual(await derive(p, Buffer.from(s, 'hex')), Buffer.from(k, 'hex')); }
let DUMMY; const ready = hash(crypto.randomBytes(16).toString('hex')).then(h => { DUMMY = h; });
const newCode = () => { const A = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; let o = ''; for (let i = 0; i < 20; i++) o += (i && i % 5 === 0 ? '-' : '') + A[crypto.randomInt(A.length)]; return o; }, normCode = c => String(c).toUpperCase().replace(/[^A-Z0-9]/g, '');
const hits = new Map();
const limited = (k, max, min) => { const n = Date.now(), e = hits.get(k); return !!e && e.t > n - min * 6e4 && e.n >= max; };
const hit = (k, min) => { const n = Date.now(), e = hits.get(k); if (!e || e.t <= n - min * 6e4) hits.set(k, { t: n, n: 1 }); else e.n++; };
setInterval(() => { const n = Date.now(); for (const [k, e] of hits) if (e.t < n - 36e5) hits.delete(k); db.sweep(); }, 6e5).unref();
const COMMON = new Set('password password1 password12 password123 12345678 123456789 1234567890 qwertyui qwerty123 qwertyuiop 11111111 00000000 iloveyou sunshine princess football baseball superman letmein1 welcome1 abc12345 abcd1234 1q2w3e4r chess123 chessunlocked trustno1 88888888 87654321 passw0rd'.split(' '));
const badUser = u => typeof u !== 'string' || !/^[A-Za-z0-9_-]{3,20}$/.test(u) ? 'Usernames need 3 to 20 letters, numbers, dashes or underscores.' : '';
const badPass = (p, u) => typeof p !== 'string' || [...p].length < 8 ? 'Use at least 8 characters for your password.' : p.length > 200 ? 'That password is too long.' : COMMON.has(p.toLowerCase()) || p.toLowerCase() === String(u).toLowerCase() || /^(.)\1+$/.test(p) ? 'That password is too easy to guess. Please choose another.' : '';
const isObj = x => !!x && typeof x === 'object' && !Array.isArray(x);
const num = x => typeof x === 'number' && isFinite(x) && x >= 0;
function cleanProgress(p) { // keep only the fields the site uses, with the right shapes
  if (!isObj(p)) return null; const map = o => { const r = {}; if (isObj(o)) for (const k of Object.keys(o).slice(0, 300)) if (/^[\w-]{1,40}$/.test(k) && k !== '__proto__' && num(o[k])) r[k] = o[k]; return r; }, dt = d => /^\d{4}-\d{1,2}-\d{1,2}$/.test(d) ? d : '';
  const s = isObj(p.streak) ? p.streak : {}, o = isObj(p.opts) ? p.opts : {}, g = p.game; const out = { xp: num(p.xp) ? Math.floor(p.xp) : 0, les: map(p.les), pz: map(p.pz), best: map(p.best), wins: map(p.wins), quiz: map(p.quiz), streak: { d: dt(s.d), n: num(s.n) ? s.n : 0 }, pro: p.pro === true, sound: p.sound !== false, opts: { lv: Math.min(8, Math.max(1, Math.floor(+o.lv) || 2)), col: ['w', 'b', 'r'].includes(o.col) ? o.col : 'w', tm: num(o.tm) ? o.tm : 0, tab: [0, 1, 2].includes(o.tab) ? o.tab : 0 }, game: null };
  if (dt(p.daily)) out.daily = p.daily;
  if (isObj(g) && Array.isArray(g.mv) && g.mv.length <= 1200 && g.mv.every(m => /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(m)) && typeof g.fen === 'string' && /^[1-8pnbrqkPNBRQK/]{15,80} [wb] (-|[KQkq]{1,4}) (-|[a-h][36]) \d{1,4} \d{1,4}$/.test(g.fen) && ['w', 'b'].includes(g.col) && Number.isInteger(g.lv) && g.lv > 0 && g.lv < 9) {
    const x = { lv: g.lv, col: g.col, tm: num(g.tm) ? g.tm : 0, fen: g.fen, mv: g.mv, t: Array.isArray(g.t) && g.t.length === 2 && g.t.every(num) ? g.t : [0, 0], two: g.two === true, wars: g.wars === true, res: null }; if (typeof g.drill === 'string' && /^[a-z]{1,8}$/.test(g.drill)) x.drill = g.drill;
    const t = v => String(v).replace(/[<>&"]/g, '').slice(0, 60); if (isObj(g.res) && [-1, 0, 1].includes(g.res.w)) x.res = { w: g.res.w, h: t(g.res.h), x: t(g.res.x) }; out.game = x;
  } return out;
}
const HEAD = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin', 'X-Frame-Options': 'DENY', 'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' https:; worker-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'" };
const send = (res, code, o, h = {}) => { res.writeHead(code, { ...HEAD, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...h }); res.end(JSON.stringify({ service: 'chess-unlocked', ...o })); };
const body = req => new Promise((ok, no) => { let n = 0, big = false; const c = []; req.on('data', d => { n += d.length; if (n > MAXBODY) { big = true; c.length = 0; } else if (!big) c.push(d); if (n > MAXBODY * 10) req.destroy(); }); req.on('end', () => { if (big) return no(Object.assign(Error('big'), { code: 413 })); try { const j = JSON.parse(Buffer.concat(c).toString('utf8')); isObj(j) ? ok(j) : no(Object.assign(Error('json'), { code: 400 })); } catch (e) { no(Object.assign(Error('json'), { code: 400 })); } }); req.on('error', no); });
const ipOf = req => { const f = PROXY && req.headers['x-forwarded-for']; return f ? f.split(',').pop().trim() : req.socket.remoteAddress; };
const CK = PROD ? '__Host-cu' : 'cu', cookie = (t, age) => `${CK}=${t}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${PROD ? '; Secure' : ''}`;
const tokenOf = req => { for (const c of (req.headers.cookie || '').split(';')) { const [k, v] = c.trim().split('='); if (k === CK && v) return v; } return ''; };
const session = u => { const t = crypto.randomBytes(32).toString('base64url'); db.addSession(sha(t), u.id, Date.now() + DAYS * 864e5); return cookie(t, DAYS * 86400); };
const pub = u => ({ user: { name: u.name, pro: !!u.pro }, rev: u.rev, progress: JSON.parse(u.progress) });
const E = t => ({ error: t }), SLOW = E('Too many tries. Please wait 15 minutes and try again.'), WRONG = E('That username and password do not match.');

async function api(req, res, route) {
  const tok = tokenOf(req), me = tok ? db.bySession(sha(tok)) : null, ip = ipOf(req);
  if (route === 'me' && req.method === 'GET') return send(res, 200, me ? pub(me) : { user: null });
  if (req.method !== (route === 'progress' ? 'PUT' : 'POST')) return send(res, 404, E('Not found.'));
  if (!/^application\/json\b/i.test(req.headers['content-type'] || '')) return send(res, 415, E('Send JSON.'));
  if (req.headers.origin) { let h = ''; try { h = new URL(req.headers.origin).host; } catch (e) { } if (h !== req.headers.host) return send(res, 403, E('This request came from another site.')); }
  if (req.headers['sec-fetch-site'] === 'cross-site') return send(res, 403, E('This request came from another site.'));
  const b = await body(req);
  if (route === 'signup') {
    const e = badUser(b.username) || badPass(b.password, b.username); if (e) return send(res, 400, E(e)); const k = 's:' + ip; if (limited(k, 20, 60)) return send(res, 429, E('Too many new accounts from this connection. Please try again in an hour.'));
    if (db.byName(b.username)) return send(res, 409, E('That username is taken. Please try another.')); hit(k, 60); const code = newCode(), p = cleanProgress(b.progress) || cleanProgress({}); const u = db.create(b.username, await hash(b.password), sha(normCode(code)), JSON.stringify(p)); if (!u) return send(res, 409, E('That username is taken. Please try another.'));
    return send(res, 200, { ...pub(u), code }, { 'Set-Cookie': session(u) });
  }
  if (route === 'login' || route === 'recover') {
    const name = String(b.username || '').trim().slice(0, 40), ku = `${route}:u:${name.toLowerCase()}:${ip}`, ki = 'l:i:' + ip, kn = `${route}:n:${name.toLowerCase()}`; if (limited(ku, 8, 15) || limited(ki, 60, 15) || limited(kn, 50, 15)) return send(res, 429, SLOW);
    if (typeof b.password !== 'string' || b.password.length > 200) return send(res, 400, WRONG); const u = db.byName(name); hit(ku, 15); hit(ki, 15); hit(kn, 15); // counted first, so parallel guesses cannot slip past
    if (route === 'login') { const ok = await check(b.password, u ? u.pass : DUMMY); if (!u || !ok) return send(res, 401, WRONG); hits.delete(ku); return send(res, 200, pub(db.byId(u.id)), { 'Set-Cookie': session(u) }); }
    const given = sha(normCode(b.code || '')); if (!u || !crypto.timingSafeEqual(Buffer.from(given), Buffer.from(u.code))) return send(res, 401, E('That username and recovery code do not match.')); const e = badPass(b.password, u.name); if (e) return send(res, 400, E(e));
    const code = newCode(), ph = await hash(b.password); if (!db.recover(u.id, given, ph, sha(normCode(code)))) return send(res, 401, E('That recovery code has already been used.')); hits.delete(ku); return send(res, 200, { ...pub(db.byId(u.id)), code }, { 'Set-Cookie': session(u) });
  }
  if (route === 'logout') { if (tok) db.dropSession(sha(tok)); return send(res, 200, {}, { 'Set-Cookie': cookie('', 0) }); }
  if (!me) return send(res, 401, E('Please sign in again.'));
  if (route === 'progress') {
    if (b.user !== me.name) return send(res, 401, E('A different account is signed in now.')); const p = cleanProgress(b.progress); if (!p) return send(res, 400, E('That progress could not be read.'));
    const rev = db.saveProgress(me.id, b.force === true ? null : +b.rev, JSON.stringify(p)); if (rev) return send(res, 200, { rev }); const u = db.byId(me.id); return send(res, 409, { rev: u.rev, progress: JSON.parse(u.progress) });
  }
  if (['password', 'code', 'delete'].includes(route)) {
    const k = 'p:' + me.id; if (limited(k, 8, 15)) return send(res, 429, SLOW); hit(k, 15); if (typeof b.password !== 'string' || b.password.length > 200 || !await check(b.password, me.pass)) return send(res, 403, E('That is not your current password.')); hits.delete(k);
    if (route === 'password') { const e = badPass(b.next, me.name); if (e) return send(res, 400, E(e)); db.setPass(me.id, await hash(b.next)); db.dropAll(me.id); return send(res, 200, {}, { 'Set-Cookie': session(me) }); }
    if (route === 'code') { const code = newCode(); db.setCode(me.id, sha(normCode(code))); return send(res, 200, { code }); }
    db.remove(me.id); return send(res, 200, {}, { 'Set-Cookie': cookie('', 0) });
  }
  send(res, 404, E('Not found.'));
}
const MIME = { html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8', svg: 'image/svg+xml', webp: 'image/webp', woff2: 'font/woff2', png: 'image/png', txt: 'text/plain; charset=utf-8' };
function file(req, res, p) {
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, HEAD); return res.end(); } if (p === '/') p = '/index.html'; const f = path.join(PUB, p), ext = path.extname(f).slice(1); const no = () => { res.writeHead(404, { ...HEAD, 'Content-Type': 'text/plain; charset=utf-8' }); res.end('Page not found'); };
  if (!f.startsWith(PUB + path.sep) || p.includes('\0') || !MIME[ext] || p.includes('/.')) return no();
  fs.stat(f, (e, s) => { if (e || !s.isFile()) return no(); const tag = `"${s.size.toString(36)}-${Math.floor(s.mtimeMs).toString(36)}"`, h = { ...HEAD, 'Content-Type': MIME[ext], ETag: tag, 'Cache-Control': /webp|woff2|svg|png/.test(ext) ? 'public, max-age=604800' : 'no-cache' }; if (req.headers['if-none-match'] === tag) { res.writeHead(304, h); return res.end(); } res.writeHead(200, { ...h, 'Content-Length': s.size }); if (req.method === 'HEAD') return res.end(); fs.createReadStream(f).on('error', () => res.destroy()).pipe(res); });
}
const server = http.createServer(async (req, res) => {
  let p; try { p = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch (e) { res.writeHead(400); return res.end(); }
  if (!p.startsWith('/api/')) return file(req, res, p);
  try { await ready; await api(req, res, p.slice(5)); } catch (e) { const c = e.code; if (res.headersSent) return res.destroy(); if (c === 400 || c === 413) return send(res, c, E('That request could not be read.')); if (c === 503) return send(res, 503, E('The server is busy. Please try again in a moment.')); console.error(e); send(res, 500, E('Something went wrong. Please try again.')); }
});
server.requestTimeout = 20000; server.listen(PORT, () => console.log(`Chesstart is running on port ${PORT}${PROD ? '' : ' (test mode: set NODE_ENV=production when live)'}`));
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => { server.close(() => { db.close(); process.exit(0); }); server.closeIdleConnections(); setTimeout(() => process.exit(0), 3000).unref(); });
