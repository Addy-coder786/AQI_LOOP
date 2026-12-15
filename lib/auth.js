// SiltLoop accounts, login sessions and the list of Dust Boxes. No dependencies.
// Used by api/auth.js, api/boxes.js, api/readings.js and api/dispatch.js. No secrets in this file.
//
// Redis keys (the same Upstash database as the readings):
//   auth:users          {username: {u, name, role: "admin"|"user", boxes: [ids], salt, hash, v, t}}   passwords as scrypt hashes
//   auth:sess:<sha256>  {u, v}   one login, kept 7 days. The browser holds the token in an HttpOnly cookie;
//                                only its SHA-256 is stored, so a copy of the database cannot be used to log in
//   auth:fail:<ip>:<u>  wrong passwords for one username from one address in the last 15 minutes (10 allowed;
//                       per username, so one person's typos on a shared Wi-Fi do not lock everyone else out)
//   boxes:list          [{id, name, place, lat, lon, keyHash, t}]   every registered box; dustbox-1 is built in
//
// Who can do what: the first admin is created on login.html. While SETUP_KEY is not set in the Vercel environment,
// any text in the setup key field works; once SETUP_KEY is set, that key is needed. After the first admin exists
// the setup form is closed for good and only an admin makes accounts.
// Admins see every box; users see only the boxes an admin gave them.

const crypto = require('crypto');

const REDIS_URL = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '';
const REDIS_TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '';
const mem = new Map();          // local fallback for `node server.js`; never used on Vercel

async function redis(cmds) {
  const r = await fetch(REDIS_URL.replace(/\/$/, '') + '/pipeline', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + REDIS_TOKEN, 'Content-Type': 'application/json' },
    body: JSON.stringify(cmds),
  });
  if (!r.ok) throw new Error('database HTTP ' + r.status);
  const out = await r.json();
  for (const o of out) if (o.error) throw new Error('database: ' + o.error);
  return out.map(o => o.result);
}

const memGet = k => { const v = mem.get(k); if (v && v.exp && v.exp < Date.now()) { mem.delete(k); return undefined; } return v; };
const kv = {
  ready: () => Boolean(REDIS_URL && REDIS_TOKEN) || !process.env.VERCEL,
  async get(key) {
    if (REDIS_URL) { const [s] = await redis([['GET', key]]); return s ? JSON.parse(s) : null; }
    const v = memGet(key); return v ? JSON.parse(v.s) : null;
  },
  async set(key, val, ttl) {
    const s = JSON.stringify(val);
    if (REDIS_URL) return redis([ttl ? ['SET', key, s, 'EX', String(ttl)] : ['SET', key, s]]);
    mem.set(key, { s, exp: ttl ? Date.now() + ttl * 1000 : 0 });
  },
  async del(...keys) {
    if (REDIS_URL) return redis([['DEL', ...keys]]);
    keys.forEach(k => mem.delete(k));
  },
  async incr(key, ttl) {          // counter that disappears ttl seconds after its first count
    if (REDIS_URL) { const [n] = await redis([['INCR', key]]); if (n === 1) await redis([['EXPIRE', key, String(ttl)]]); return n; }
    const v = memGet(key), n = (v ? Number(v.s) : 0) + 1; mem.set(key, { s: String(n), exp: v ? v.exp : Date.now() + ttl * 1000 }); return n;
  },
  async count(key) {
    if (REDIS_URL) { const [s] = await redis([['GET', key]]); return Number(s) || 0; }
    const v = memGet(key); return v ? Number(v.s) : 0;
  },
};

// ---------- the setup key for the first admin (none set yet: anything works) ----------
function setupKeyOK(given) {
  if (!process.env.SETUP_KEY) return true;
  return typeof given === 'string' && given !== '' && crypto.timingSafeEqual(sha256(given), sha256(process.env.SETUP_KEY));
}
const setupKeySet = () => Boolean(process.env.SETUP_KEY);

// ---------- the device key of dustbox-1 ----------
// SHA-256 of DEVICE_KEY in dustbox.ino. Only the hash lives here. DEVICE_KEY in the Vercel environment wins when set.
const KEY_SHA256 = '693f4fbbfb070e7c7f65f13e5347ecd96aab2ef5fcfbd6ac545d7c67aae09b0b';
const sha256 = s => crypto.createHash('sha256').update(String(s)).digest();
function deviceKeyOK(given) {
  if (typeof given !== 'string' || !given) return false;
  const want = process.env.DEVICE_KEY ? sha256(process.env.DEVICE_KEY) : Buffer.from(KEY_SHA256, 'hex');
  return crypto.timingSafeEqual(sha256(given), want);
}

// ---------- open demo sign-in ----------
// true: any username and password get in. The Admin tab signs in as an admin, the User tab as a user who sees every box.
// Stored accounts are kept but not needed. Set to false (or OPEN_LOGIN=off in the Vercel environment) to require real
// accounts and passwords; open sign-ins then end at once.
const OPEN_LOGIN = process.env.OPEN_LOGIN ? process.env.OPEN_LOGIN !== 'off' : true;

// ---------- accounts ----------
const SESSION_S = 7 * 24 * 3600, COOKIE = 'sl_session', MAX_FAILS = 10, FAIL_WINDOW_S = 900, MAX_USERS = 50;
const clean = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f<>"'`\\]/g, '').trim().slice(0, max) : '');
const normUser = v => { const u = String(v || '').trim().toLowerCase(); return /^[a-z0-9][a-z0-9._-]{2,23}$/.test(u) ? u : null; };
const passProblem = p => typeof p !== 'string' || p.length < 8 ? 'password: at least 8 characters' : p.length > 128 ? 'password: at most 128 characters' : null;

function hashPass(pass) {
  const salt = crypto.randomBytes(16).toString('hex');
  return { salt, hash: crypto.scryptSync(pass, salt, 32).toString('hex') };
}
const DUMMY = hashPass('not-a-real-password');
function passOK(rec, pass) {     // same work whether or not the account exists
  const r = rec || DUMMY, got = crypto.scryptSync(String(pass || ''), r.salt, 32);
  return crypto.timingSafeEqual(got, Buffer.from(r.hash, 'hex')) && Boolean(rec);
}

async function loadUsers() { return (await kv.get('auth:users')) || {}; }
const saveUsers = users => kv.set('auth:users', users);
const hasAdmin = users => Object.values(users).some(x => x.role === 'admin');
const pub = x => ({ u: x.u, name: x.name, role: x.role, boxes: x.role === 'admin' ? null : x.boxes || [], t: x.t || null });
function makeUser({ u, name, role, boxes, pass }) {
  return { u, name, role: role === 'admin' ? 'admin' : 'user', boxes: role === 'admin' ? [] : boxes || [], ...hashPass(pass), v: 1, t: Date.now() };
}
const canSee = (me, id) => Boolean(me && (me.role === 'admin' || (me.boxes || []).includes(id)));

// ---------- sessions (cookie) ----------
function cookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie || '').split(';')) { const i = part.indexOf('='); if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 1).trim(); }
  return out;
}
const secure = req => Boolean(process.env.VERCEL) || req.headers['x-forwarded-proto'] === 'https';
const sessKey = token => 'auth:sess:' + sha256(token).toString('hex');
async function newSession(req, res, sess) {
  const token = crypto.randomBytes(32).toString('base64url');
  await kv.set(sessKey(token), sess, SESSION_S);
  res.setHeader('Set-Cookie', `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_S}${secure(req) ? '; Secure' : ''}`);
}
const startSession = (req, res, rec) => newSession(req, res, { u: rec.u, v: rec.v });
const openPub = s => ({ u: s.u, name: s.name, role: s.role, boxes: s.role === 'admin' ? null : s.boxes || [], open: true });
async function startOpenSession(req, res, s) { await newSession(req, res, { open: true, ...s }); return openPub(s); }
async function endSession(req, res) {
  const token = cookies(req)[COOKIE];
  if (token && /^[A-Za-z0-9_-]{20,100}$/.test(token)) await kv.del(sessKey(token));
  res.setHeader('Set-Cookie', `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure(req) ? '; Secure' : ''}`);
}
// the logged-in account for this request, or null. A removed account or a changed password ends its old logins.
async function whoAmI(req, users) {
  const token = cookies(req)[COOKIE];
  if (!token || !/^[A-Za-z0-9_-]{20,100}$/.test(token)) return null;
  const s = await kv.get(sessKey(token)); if (!s) return null;
  if (s.open) return OPEN_LOGIN ? openPub(s) : null;
  const rec = (users || await loadUsers())[s.u];
  return rec && rec.v === s.v ? pub(rec) : null;
}

// ---------- wrong-password limit, per address and username ----------
const clientIp = req => String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown').split(',')[0].trim().slice(0, 64);
const failKey = (req, who) => 'auth:fail:' + clientIp(req) + ':' + String(who || '-').toLowerCase().replace(/[^a-z0-9._-]/g, '').slice(0, 24);
const tooManyFails = async (req, who) => (await kv.count(failKey(req, who))) >= MAX_FAILS;
const addFail = (req, who) => kv.incr(failKey(req, who), FAIL_WINDOW_S);

// a browser sends Origin with every POST; it must be this site (the cookie is SameSite=Lax as well)
function sameOrigin(req) {
  const o = req.headers.origin; if (!o) return true;
  try { return new URL(o).host === (req.headers['x-forwarded-host'] || req.headers.host); } catch { return false; }
}

// ---------- the Dust Boxes ----------
const SLOTS = 6;                // tiles on the admin page: registered boxes first, the rest show as empty slots
const MAX_BOXES = 30;
const BOX1 = { id: 'dustbox-1', name: 'Box 1', place: 'Convocation Hall, IIT Bombay', lat: 19.13195, lon: 72.91430, builtIn: true, t: 0 };
async function loadBoxes() { return (await kv.get('boxes:list')) || [{ ...BOX1 }]; }
const saveBoxes = list => kv.set('boxes:list', list);
const boxPub = b => ({ id: b.id, name: b.name, place: b.place || '', lat: b.lat ?? null, lon: b.lon ?? null, builtIn: Boolean(b.builtIn), t: b.t || null });
function boxKeyOK(box, given) {
  if (!box || !box.keyHash || typeof given !== 'string' || !given) return false;
  return crypto.timingSafeEqual(sha256(given), Buffer.from(box.keyHash, 'hex'));
}
function newBoxKey() { const key = crypto.randomBytes(18).toString('base64url'); return { key, keyHash: sha256(key).toString('hex') }; }

// ---------- HTTP helpers ----------
async function readJson(req, limit = 20000) {
  try { if (req.body !== undefined) return typeof req.body === 'string' ? JSON.parse(req.body) : req.body; } catch { return null; }
  const chunks = []; let size = 0;
  for await (const c of req) { size += c.length; if (size > limit) return null; chunks.push(c); }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { return null; }
}
function send(res, code, obj) {
  res.statusCode = code;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(obj));
}

module.exports = {
  kv, deviceKeyOK, setupKeyOK, setupKeySet, clean, normUser, passProblem, hashPass, passOK, loadUsers, saveUsers, hasAdmin, pub, makeUser, canSee,
  OPEN_LOGIN, startSession, startOpenSession, endSession, whoAmI, tooManyFails, addFail, clientIp, sameOrigin,
  SLOTS, MAX_BOXES, MAX_USERS, loadBoxes, saveBoxes, boxPub, boxKeyOK, newBoxKey, readJson, send,
};
