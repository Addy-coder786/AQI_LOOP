// SiltLoop Dust Box readings API. Vercel serverless function, no dependencies.
//
//   POST /api/readings                      the ESP32 on the bus, every 30 s
//        header X-Device-Key: <key from the firmware>
//        body   {"id":"dustbox-1","now":<box uptime s>,"rows":[{secs,lat,lon,fix,wake,back,delta,pm25,rh,temp,wet,gpsRate,inView}, ...]}
//   GET  /api/readings?id=dustbox-1&n=180   the Live page; newest row last
//
// Storage: Upstash Redis over its REST API. In Vercel open the project -> Storage -> Upstash for Redis ->
// connect it to this project. Vercel then sets KV_REST_API_URL and KV_REST_API_TOKEN (older setups:
// UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN). Run locally with `node server.js`, rows stay in memory.

const crypto = require('crypto');
const { autoRaise } = require('./dispatch.js');

// SHA-256 of the device key in dustbox.ino. Only the hash lives here, so this file can be public.
// To change the key: set DEVICE_KEY in the Vercel project's environment variables (it then wins) and in the firmware.
const KEY_SHA256 = '693f4fbbfb070e7c7f65f13e5347ecd96aab2ef5fcfbd6ac545d7c67aae09b0b';
const KEEP = 8640;              // rows kept per box: 24 h at one row every 10 s
const MAX_POST_ROWS = 60;       // the firmware sends at most 30 per request
const MAX_GET_ROWS = 2000;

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

const store = {
  ready: () => Boolean(REDIS_URL && REDIS_TOKEN) || !process.env.VERCEL,
  async push(id, rows) {                       // rows oldest first; the list keeps the newest at the head
    const key = 'dustbox:' + id;
    if (REDIS_URL) return redis([['LPUSH', key, ...rows.map(r => JSON.stringify(r))], ['LTRIM', key, '0', String(KEEP - 1)]]);
    const list = mem.get(key) || []; list.push(...rows); if (list.length > KEEP) list.splice(0, list.length - KEEP); mem.set(key, list);
  },
  async latest(id, n) {                         // newest n rows, returned oldest first
    const key = 'dustbox:' + id;
    if (REDIS_URL) { const [res] = await redis([['LRANGE', key, '0', String(n - 1)]]); return (res || []).map(s => JSON.parse(s)).reverse(); }
    return (mem.get(key) || []).slice(-n);
  },
};

function keyOK(given) {
  if (typeof given !== 'string' || !given) return false;
  const want = process.env.DEVICE_KEY ? crypto.createHash('sha256').update(process.env.DEVICE_KEY).digest() : Buffer.from(KEY_SHA256, 'hex');
  return crypto.timingSafeEqual(crypto.createHash('sha256').update(given).digest(), want);
}

const num = (v, lo, hi) => { const x = Number(v); return v === null || v === '' || !Number.isFinite(x) ? null : Math.min(hi, Math.max(lo, x)); };

function cleanRow(r, boxNow, serverNow) {
  if (!r || typeof r !== 'object') return null;
  const secs = num(r.secs, 0, 1e9);
  if (secs === null) return null;
  const ago = boxNow !== null && boxNow >= secs ? boxNow - secs : 0;
  return {
    ts: Math.round(serverNow - ago * 1000),   // wall-clock time of the reading, from the box's uptime
    secs,
    lat: num(r.lat, -90, 90), lon: num(r.lon, -180, 180), fix: r.fix === 1 || r.fix === true,
    wake: num(r.wake, -1, 100000), back: num(r.back, -1, 100000), delta: num(r.delta, 0, 100000), pm25: num(r.pm25, -1, 100000),
    rh: num(r.rh, -1, 100), temp: num(r.temp, -60, 100), wet: r.wet === 1 || r.wet === true,
    gpsRate: num(r.gpsRate, 0, 1e7), inView: num(r.inView, 0, 99),
  };
}

async function readJson(req) {
  try { if (req.body !== undefined) return typeof req.body === 'string' ? JSON.parse(req.body) : req.body; } catch { return null; }
  const chunks = []; let size = 0;
  for await (const c of req) { size += c.length; if (size > 200000) return null; chunks.push(c); }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { return null; }
}

function send(res, code, obj) {
  res.statusCode = code;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.end(JSON.stringify(obj));
}

module.exports = async function handler(req, res) {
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
      const n = Math.min(MAX_GET_ROWS, Math.max(1, parseInt(url.searchParams.get('n'), 10) || 180));
      return send(res, 200, { ok: true, id, serverTime: Date.now(), rows: await store.latest(id, n) });
    }
    if (req.method === 'POST') {
      if (!keyOK(req.headers['x-device-key'])) return send(res, 401, { ok: false, error: 'wrong device key' });
      const body = await readJson(req);
      if (!body || !Array.isArray(body.rows)) return send(res, 400, { ok: false, error: 'body must be JSON with a rows array' });
      const id = typeof body.id === 'string' && /^[a-z0-9-]{1,32}$/.test(body.id) ? body.id : null;
      if (!id) return send(res, 400, { ok: false, error: 'bad id' });
      if (body.rows.length > MAX_POST_ROWS) return send(res, 413, { ok: false, error: 'too many rows in one request' });
      const now = Date.now(), boxNow = num(body.now, 0, 1e9);
      const rows = body.rows.map(r => cleanRow(r, boxNow, now)).filter(Boolean);
      if (rows.length) await store.push(id, rows);
      try { await autoRaise(id, rows); } catch {}   // dusty dry spots -> cleaning orders; never fails the upload
      return send(res, 200, { ok: true, stored: rows.length });
    }
    res.setHeader('Allow', 'GET, POST, OPTIONS');
    return send(res, 405, { ok: false, error: 'use GET or POST' });
  } catch (e) {
    return send(res, 502, { ok: false, error: String(e.message || e) });
  }
};
