// SiltLoop Dust Box readings API. Vercel serverless function, no dependencies.
//
//   POST /api/readings                      the ESP32 on the bus, every 30 s
//        header X-Device-Key: <key from the firmware>
//        body   {"id":"dustbox-1","now":<box uptime s>,"rows":[{secs,lat,lon,fix,wake,back,delta,pm25,rh,temp,wet,gpsRate,inView}, ...]}
//   POST /api/readings  (logged in, no device key)  the Dust Box page relays rows it reads over USB:
//        body   {"id":"dustbox-1","now":..,"rows":[..]}; each row may carry "added":{dust,rh,t} when values were
//        added by hand on the page. Such rows are stored with src "usb".
//   POST /api/readings  (logged in) {"id":"dustbox-1","feed":"demo","now":..,"rows":[..]}   the demo feed (key C on the Dust Box
//        page): readings made by the page, kept apart from the box's own rows in demo:<id> (1800 rows, gone 1 h after the last),
//        each stored with sim:true so the control room labels them "Simulated". {"feed":"demo","clear":true,"rows":[]} empties it (key D).
//   GET  /api/readings?id=dustbox-1&n=180   needs a login that may see this box; newest row last. &feed=demo reads the demo feed.
//
// Device keys: dustbox-1 uses the key whose hash is in lib/auth.js (DEVICE_KEY in the Vercel environment wins).
// A box added on the admin page gets its own key; only its hash is stored, with the box in Redis (boxes:list).
//
// Storage: Upstash Redis over its REST API. In Vercel open the project -> Storage -> Upstash for Redis ->
// connect it to this project. Vercel then sets KV_REST_API_URL and KV_REST_API_TOKEN (older setups:
// UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN). Run locally with `node server.js`, rows stay in memory.

const A = require('../lib/auth.js');
const { autoRaise } = require('./dispatch.js');

const KEEP = 8640;              // rows kept per box: 24 h at one row every 10 s
const MAX_POST_ROWS = 60;       // the firmware sends at most 30 per request
const MAX_GET_ROWS = 2000;
const DEMO_KEEP = 1800, DEMO_TTL_S = 3600;   // demo feed: one row every 2 s, an hour at most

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

const keyOf = (id, feed) => (feed === 'demo' ? 'demo:' : 'dustbox:') + id;
const store = {
  ready: () => Boolean(REDIS_URL && REDIS_TOKEN) || !process.env.VERCEL,
  async push(id, rows, feed) {                  // rows oldest first; the list keeps the newest at the head
    const key = keyOf(id, feed), keep = feed === 'demo' ? DEMO_KEEP : KEEP;
    if (REDIS_URL) return redis([['LPUSH', key, ...rows.map(r => JSON.stringify(r))], ['LTRIM', key, '0', String(keep - 1)], ...(feed === 'demo' ? [['EXPIRE', key, String(DEMO_TTL_S)]] : [])]);
    const list = mem.get(key) || []; list.push(...rows); if (list.length > keep) list.splice(0, list.length - keep); mem.set(key, list);
  },
  async latest(id, n, feed) {                   // newest n rows, returned oldest first
    const key = keyOf(id, feed);
    if (REDIS_URL) { const [res] = await redis([['LRANGE', key, '0', String(n - 1)]]); return (res || []).map(s => JSON.parse(s)).reverse(); }
    return (mem.get(key) || []).slice(-n);
  },
  async count(id, feed) {
    if (REDIS_URL) { const [n] = await redis([['LLEN', keyOf(id, feed)]]); return n || 0; }
    return (mem.get(keyOf(id, feed)) || []).length;
  },
  async drop(id, feed) {
    const keys = feed === 'demo' ? [keyOf(id, 'demo')] : [keyOf(id), keyOf(id, 'demo')];
    if (REDIS_URL) return redis([['DEL', ...keys]]);
    keys.forEach(k => mem.delete(k));
  },
};

const num = (v, lo, hi) => { const x = Number(v); return v === null || v === '' || !Number.isFinite(x) ? null : Math.min(hi, Math.max(lo, x)); };

function cleanRow(r, boxNow, serverNow, src) {          // src: 'box' (device key), 'usb' or 'demo' (a signed-in page)
  if (!r || typeof r !== 'object') return null;
  const secs = num(r.secs, 0, 1e9);
  if (secs === null) return null;
  const ago = boxNow !== null && boxNow >= secs ? boxNow - secs : 0;
  const row = {
    ts: Math.round(serverNow - ago * 1000),   // wall-clock time of the reading, from the box's uptime
    secs,
    lat: num(r.lat, -90, 90), lon: num(r.lon, -180, 180), fix: r.fix === 1 || r.fix === true,
    wake: num(r.wake, -1, 100000), back: num(r.back, -1, 100000), delta: num(r.delta, 0, 100000), pm25: num(r.pm25, -1, 100000),
    rh: num(r.rh, -1, 100), temp: num(r.temp, -60, 100), wet: r.wet === 1 || r.wet === true,
    gpsRate: num(r.gpsRate, 0, 1e7), inView: num(r.inView, 0, 99),
  };
  if (src !== 'box') {
    row.src = src; if (src === 'demo') row.sim = true;
    const a = r.added && typeof r.added === 'object' ? { dust: num(r.added.dust, 0, 400) || 0, rh: num(r.added.rh, -45, 45) || 0, t: num(r.added.t, -10, 10) || 0 } : null;
    if (a && (a.dust || a.rh || a.t)) row.added = a;    // the stored values stay the box's own; "added" is what the page put on top
  }
  return row;
}

function send(res, code, obj) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  A.send(res, code, obj);
}

async function handler(req, res) {
  if (req.method === 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Origin', '*'); res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Device-Key'); res.statusCode = 204; return res.end();
  }
  if (!store.ready()) return send(res, 503, { ok: false, error: 'no database yet: in Vercel open Storage, create "Upstash for Redis" and connect it to this project, then redeploy' });
  const url = new URL(req.url, 'http://x');
  try {
    if (req.method === 'GET') {
      const id = url.searchParams.get('id') || 'dustbox-1';
      if (!/^[a-z0-9-]{1,32}$/.test(id)) return send(res, 400, { ok: false, error: 'bad id' });
      const me = await A.whoAmI(req);
      if (!me) return send(res, 401, { ok: false, error: 'log in first' });
      if (!A.canSee(me, id)) return send(res, 403, { ok: false, error: 'this box is not on your account' });
      const n = Math.min(MAX_GET_ROWS, Math.max(1, parseInt(url.searchParams.get('n'), 10) || 180)), feed = url.searchParams.get('feed') === 'demo' ? 'demo' : null;
      return send(res, 200, { ok: true, id, feed: feed || 'box', serverTime: Date.now(), rows: await store.latest(id, n, feed) });
    }
    if (req.method === 'POST') {
      const body = await A.readJson(req, 200000);
      if (!body || !Array.isArray(body.rows)) return send(res, 400, { ok: false, error: 'body must be JSON with a rows array' });
      const id = typeof body.id === 'string' && /^[a-z0-9-]{1,32}$/.test(body.id) ? body.id : null;
      if (!id) return send(res, 400, { ok: false, error: 'bad id' });
      const given = req.headers['x-device-key'], feed = body.feed === 'demo' ? 'demo' : null;
      let src = 'box';
      if (given) {                                     // the box itself
        if (feed) return send(res, 400, { ok: false, error: 'the box sends real rows only' });
        const box = (await A.loadBoxes()).find(b => b.id === id);
        const ok = box && box.keyHash ? A.boxKeyOK(box, given) : A.deviceKeyOK(given);
        if (!ok) return send(res, 401, { ok: false, error: 'wrong device key' });
      } else {                                         // a logged-in page relaying USB rows
        const me = await A.whoAmI(req);
        if (!me || !A.sameOrigin(req)) return send(res, 401, { ok: false, error: 'wrong device key' });
        if (!A.canSee(me, id)) return send(res, 403, { ok: false, error: 'this box is not on your account' });
        src = feed || 'usb';
        if (feed && body.clear) { await store.drop(id, 'demo'); return send(res, 200, { ok: true, cleared: true }); }
      }
      if (body.rows.length > MAX_POST_ROWS) return send(res, 413, { ok: false, error: 'too many rows in one request' });
      const now = Date.now(), boxNow = num(body.now, 0, 1e9);
      const rows = body.rows.map(r => cleanRow(r, boxNow, now, src)).filter(Boolean);
      if (rows.length) await store.push(id, rows, feed);
      if (src === 'box') try { await autoRaise(id, rows); } catch {}   // dusty dry spots -> cleaning orders; the USB page raises its own
      return send(res, 200, { ok: true, stored: rows.length });
    }
    res.setHeader('Allow', 'GET, POST, OPTIONS');
    return send(res, 405, { ok: false, error: 'use GET or POST' });
  } catch (e) {
    return send(res, 502, { ok: false, error: String(e.message || e) });
  }
}

module.exports = handler;
module.exports.store = store;
