// SiltLoop cleaning dispatch API. Vercel serverless function, no dependencies. Shared by every laptop.
//
//   GET  /api/dispatch?id=dustbox-1                      the Live page, every few seconds; newest order first
//   POST /api/dispatch  {"id":"dustbox-1","action":"raise","lat":..,"lon":..,"peak":..,"road":"..","how":"auto"|"hand"}
//        -> a free sweeper is sent to that spot; an open order within MERGE_M is reused (its peak goes up instead)
//   POST /api/dispatch  {"id":"dustbox-1","action":"state","order":7,"state":"sent"|"done"}
//   POST /api/dispatch  {"id":"dustbox-1","action":"clear"}                 removes every order, numbering restarts at #1
//   POST /api/dispatch  {"id":"dustbox-1","action":"worker-add","name":"..","phone":"91..","veh":"..","onDuty":true}
//   POST /api/dispatch  {"id":"dustbox-1","action":"worker-duty","worker":"W2","onDuty":false}
//   POST /api/dispatch  {"id":"dustbox-1","action":"worker-remove","worker":"W2"}
//
// Who gets an order: the first worker ticked "on duty" who has no open order (else the on-duty worker with
// the fewest open orders). With no workers added yet, the demo vehicles SW-01 / SW-02 are used, as before.
// If workers exist but nobody is on duty, the order waits unassigned and goes to the next worker ticked on duty.
//
// Rows the box uploads to /api/readings also raise orders here (autoRaise), so real dusty spots are
// dispatched even when no page is open. Storage: the same Upstash Redis as /api/readings.
// Every call needs a login (api/auth.js, the cookie set by login.html): admins reach every box, users only the boxes
// an admin gave them. The worker list (names and phone numbers) is no longer open to anyone with the link.

const A = require('../lib/auth.js');

const LINE = 150;          // road dust (ug/m3) that raises an order, same as the box's photo line
const MERGE_M = 300;       // an open order this close is the same stretch
const FLEET = ['SW-01', 'SW-02'];
const KEEP = 50;           // orders kept per box
const MAX_WORKERS = 20;

const REDIS_URL = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '';
const REDIS_TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '';
const mem = new Map();     // local fallback for `node server.js`; never used on Vercel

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
  async load(id) {
    if (REDIS_URL) { const [s] = await redis([['GET', 'dispatch:' + id]]); return s ? JSON.parse(s) : []; }
    return mem.get('dispatch:' + id) || [];
  },
  async save(id, orders) {
    if (REDIS_URL) return redis([['SET', 'dispatch:' + id, JSON.stringify(orders.slice(0, KEEP))]]);
    mem.set('dispatch:' + id, orders.slice(0, KEEP));
  },
  async clear(id) {                            // no orders, and numbering starts again at #1
    if (REDIS_URL) return redis([['DEL', 'dispatch:' + id, 'dispatch:seq:' + id]]);
    mem.delete('dispatch:' + id); mem.delete('dispatch:seq:' + id);
  },
  async loadWorkers(id) {
    if (REDIS_URL) { const [s] = await redis([['GET', 'fleet:' + id]]); return s ? JSON.parse(s) : []; }
    return mem.get('fleet:' + id) || [];
  },
  async saveWorkers(id, list) {
    if (REDIS_URL) return redis([['SET', 'fleet:' + id, JSON.stringify(list)]]);
    mem.set('fleet:' + id, list);
  },
  async drop(id) {                             // the box was removed on the admin page
    if (REDIS_URL) return redis([['DEL', 'dispatch:' + id, 'dispatch:seq:' + id, 'fleet:' + id]]);
    for (const k of ['dispatch:', 'dispatch:seq:', 'fleet:']) mem.delete(k + id);
  },
  async nextId(id) {
    if (REDIS_URL) { const [n] = await redis([['INCR', 'dispatch:seq:' + id]]); return n; }
    const k = 'dispatch:seq:' + id, n = (mem.get(k) || 0) + 1; mem.set(k, n); return n;
  },
};

const num = (v, lo, hi) => { const x = Number(v); return v === null || v === '' || !Number.isFinite(x) ? null : Math.min(hi, Math.max(lo, x)); };
const distM = (a, b) => Math.hypot((a.lat - b.lat) * 111320, (a.lon - b.lon) * 111320 * Math.cos(a.lat * Math.PI / 180));

// the worker for a new order: first on-duty worker with no open order, else the on-duty one with the fewest
function pickWorker(workers, orders) {
  const on = workers.filter(w => w.onDuty); if (!on.length) return null;
  const load = w => orders.filter(o => o.state !== 'done' && o.wid === w.id).length;
  return on.find(w => !load(w)) || on.reduce((a, b) => (load(b) < load(a) ? b : a));
}
const assignTo = (o, w) => { o.wid = w.id; o.veh = w.veh; o.who = w.name; o.phone = w.phone || null; };

// one spot -> merged into an open order nearby, or a new order for a free worker
async function raise(id, spot) {
  const orders = await store.load(id);
  const near = orders.find(o => o.state !== 'done' && distM(o, spot) < MERGE_M);
  if (near) {
    if (spot.peak > near.peak) { near.peak = spot.peak; await store.save(id, orders); }
    return { orders, order: near, merged: true };
  }
  const workers = await store.loadWorkers(id);
  const n = await store.nextId(id);
  const order = { id: n, veh: null, lat: spot.lat, lon: spot.lon, road: spot.road || null, peak: spot.peak, how: spot.how, state: 'new', t: Date.now() };
  if (workers.length) { const w = pickWorker(workers, orders); if (w) assignTo(order, w); }
  else { const busy = new Set(orders.filter(o => o.state !== 'done').map(o => o.veh)); order.veh = FLEET.find(v => !busy.has(v)) || FLEET[(n - 1) % FLEET.length]; }
  orders.unshift(order);
  await store.save(id, orders);
  return { orders, order, merged: false };
}

// a worker just came on duty: open orders that nobody has get a worker now
async function assignWaiting(id, workers) {
  const orders = await store.load(id); let changed = false;
  for (const o of [...orders].reverse()) {                // oldest first
    if (o.state === 'done' || o.veh) continue;
    const w = pickWorker(workers, orders); if (!w) break;
    assignTo(o, w); changed = true;
  }
  if (changed) await store.save(id, orders);
  return orders;
}

const clean = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f<>"'`]/g, '').trim().slice(0, max) : '');

// called by /api/readings with the rows the box just uploaded
async function autoRaise(id, rows) {
  if (!store.ready()) return;
  for (const r of rows) {
    if (!r.fix || r.wet || r.wake === null || r.wake < 0 || r.delta === null || r.delta < LINE || r.lat === null || r.lon === null) continue;
    await raise(id, { lat: r.lat, lon: r.lon, peak: Math.round(r.delta), road: null, how: 'auto' });
  }
}

async function readJson(req) {
  try { if (req.body !== undefined) return typeof req.body === 'string' ? JSON.parse(req.body) : req.body; } catch { return null; }
  const chunks = []; let size = 0;
  for await (const c of req) { size += c.length; if (size > 20000) return null; chunks.push(c); }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { return null; }
}

function send(res, code, obj) {
  res.statusCode = code;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(obj));
}

async function handler(req, res) {
  if (!store.ready()) return send(res, 503, { ok: false, error: 'no database yet' });
  const url = new URL(req.url, 'http://x');
  try {
    const me = await A.whoAmI(req);
    if (!me) return send(res, 401, { ok: false, error: 'log in first' });
    if (req.method === 'GET') {
      const id = url.searchParams.get('id') || 'dustbox-1';
      if (!/^[a-z0-9-]{1,32}$/.test(id)) return send(res, 400, { ok: false, error: 'bad id' });
      if (!A.canSee(me, id)) return send(res, 403, { ok: false, error: 'this box is not on your account' });
      const [orders, workers] = await Promise.all([store.load(id), store.loadWorkers(id)]);
      return send(res, 200, { ok: true, id, serverTime: Date.now(), orders, workers });
    }
    if (req.method === 'POST') {
      if (!A.sameOrigin(req)) return send(res, 403, { ok: false, error: 'request from another site refused' });
      const b = await readJson(req);
      if (!b || typeof b !== 'object') return send(res, 400, { ok: false, error: 'body must be JSON' });
      const id = typeof b.id === 'string' && /^[a-z0-9-]{1,32}$/.test(b.id) ? b.id : null;
      if (!id) return send(res, 400, { ok: false, error: 'bad id' });
      if (!A.canSee(me, id)) return send(res, 403, { ok: false, error: 'this box is not on your account' });
      if (b.action === 'raise') {
        const lat = num(b.lat, -90, 90), lon = num(b.lon, -180, 180), peak = num(b.peak, 0, 100000);
        if (lat === null || lon === null || peak === null) return send(res, 400, { ok: false, error: 'lat, lon and peak are needed' });
        const road = typeof b.road === 'string' ? b.road.replace(/[\u0000-\u001f<>]/g, '').slice(0, 80) || null : null;
        const out = await raise(id, { lat, lon, peak: Math.round(peak), road, how: b.how === 'hand' ? 'hand' : 'auto' });
        return send(res, 200, { ok: true, serverTime: Date.now(), ...out });
      }
      if (b.action === 'state') {
        const orders = await store.load(id), o = orders.find(x => x.id === Number(b.order));
        if (!o) return send(res, 404, { ok: false, error: 'no such order' });
        if (b.state !== 'sent' && b.state !== 'done') return send(res, 400, { ok: false, error: 'state must be sent or done' });
        if (!(o.state === 'done' && b.state === 'sent')) { o.state = b.state; o[b.state === 'done' ? 'doneAt' : 'sentAt'] = Date.now(); }
        await store.save(id, orders);
        return send(res, 200, { ok: true, serverTime: Date.now(), orders, order: o });
      }
      if (b.action === 'worker-add') {
        const workers = await store.loadWorkers(id);
        if (workers.length >= MAX_WORKERS) return send(res, 400, { ok: false, error: 'at most ' + MAX_WORKERS + ' workers' });
        const name = clean(b.name, 40); if (!name) return send(res, 400, { ok: false, error: 'a name is needed' });
        let phone = String(b.phone || '').replace(/\D/g, '');
        if (phone.length === 10) phone = '91' + phone;     // Indian mobile without the country code
        if (phone && (phone.length < 8 || phone.length > 15)) return send(res, 400, { ok: false, error: 'phone: 10 digits, or the country code and number' });
        const next = workers.reduce((m, w) => Math.max(m, Number(String(w.id).slice(1)) || 0), 0) + 1;
        const w = { id: 'W' + next, name, phone: phone || null, veh: clean(b.veh, 16) || 'SW-' + String(next).padStart(2, '0'), onDuty: b.onDuty !== false, t: Date.now() };
        workers.push(w); await store.saveWorkers(id, workers);
        const orders = w.onDuty ? await assignWaiting(id, workers) : await store.load(id);
        return send(res, 200, { ok: true, serverTime: Date.now(), workers, orders, worker: w });
      }
      if (b.action === 'worker-duty' || b.action === 'worker-remove') {
        let workers = await store.loadWorkers(id); const w = workers.find(x => x.id === b.worker);
        if (!w) return send(res, 404, { ok: false, error: 'no such worker' });
        if (b.action === 'worker-remove') workers = workers.filter(x => x !== w); else w.onDuty = Boolean(b.onDuty);
        await store.saveWorkers(id, workers);
        const orders = b.action === 'worker-duty' && w.onDuty ? await assignWaiting(id, workers) : await store.load(id);
        return send(res, 200, { ok: true, serverTime: Date.now(), workers, orders });
      }
      if (b.action === 'clear') { await store.clear(id); return send(res, 200, { ok: true, serverTime: Date.now(), orders: [] }); }
      return send(res, 400, { ok: false, error: 'action must be raise, state, clear, worker-add, worker-duty or worker-remove' });
    }
    res.setHeader('Allow', 'GET, POST, OPTIONS');
    return send(res, 405, { ok: false, error: 'use GET or POST' });
  } catch (e) {
    return send(res, 502, { ok: false, error: String(e.message || e) });
  }
}

module.exports = handler;
module.exports.autoRaise = autoRaise;
module.exports.store = store;
