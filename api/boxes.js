// SiltLoop Dust Box list. Vercel serverless function, no dependencies. Needs a login (api/auth.js).
//
//   GET  /api/boxes      the boxes you may see (admin: all), each with its newest row, rows stored and cleaning orders,
//                        and demo: {last, rows} when a Dust Box page runs its demo feed (simulated) for the box
//   POST /api/boxes {"action":"add","name":"Box 2","place":"Main Gate Road","lat":19.12,"lon":72.91}     (admin)
//        -> {box, key}: the new box's id and device key. The key is shown this once; only its hash is kept.
//   POST /api/boxes {"action":"remove","id":"dustbox-2"}     (admin) the box, its rows, orders and workers go
//
// dustbox-1 is built in (the one box that exists today) and cannot be removed. The admin page shows
// SLOTS tiles: registered boxes, then empty slots for hardware that is not built yet.

const A = require('../lib/auth.js');
const readings = require('./readings.js');
const dispatch = require('./dispatch.js');

const num = (v, lo, hi) => { const x = Number(v); return v === null || v === '' || v === undefined || !Number.isFinite(x) ? null : Math.min(hi, Math.max(lo, x)); };

module.exports = async function handler(req, res) {
  if (!A.kv.ready()) return A.send(res, 503, { ok: false, error: 'no database yet' });
  try {
    const users = await A.loadUsers(), me = await A.whoAmI(req, users);
    if (!me) return A.send(res, 401, { ok: false, error: 'log in first' });
    const boxes = await A.loadBoxes();
    if (req.method === 'GET') {
      const mine = boxes.filter(b => A.canSee(me, b.id));
      const out = await Promise.all(mine.map(async b => {
        const [last, rows, orders, dLast, dRows] = await Promise.all([readings.store.latest(b.id, 1), readings.store.count(b.id), dispatch.store.load(b.id),
          readings.store.latest(b.id, 1, 'demo'), readings.store.count(b.id, 'demo')]);
        const x = { ...A.boxPub(b), last: last[last.length - 1] || null, rows, demo: dRows ? { last: dLast[dLast.length - 1] || null, rows: dRows } : null, orders: { open: orders.filter(o => o.state !== 'done').length, done: orders.filter(o => o.state === 'done').length } };
        if (me.role === 'admin') x.users = Object.values(users).filter(u => u.role !== 'admin' && (u.boxes || []).includes(b.id)).map(u => u.u);
        return x;
      }));
      return A.send(res, 200, { ok: true, serverTime: Date.now(), slots: A.SLOTS, boxes: out });
    }
    if (req.method !== 'POST') { res.setHeader('Allow', 'GET, POST'); return A.send(res, 405, { ok: false, error: 'use GET or POST' }); }
    if (!A.sameOrigin(req)) return A.send(res, 403, { ok: false, error: 'request from another site refused' });
    if (me.role !== 'admin') return A.send(res, 403, { ok: false, error: 'admins only' });
    const b = await A.readJson(req);
    if (!b || typeof b !== 'object') return A.send(res, 400, { ok: false, error: 'body must be JSON' });

    if (b.action === 'add') {
      if (boxes.length >= A.MAX_BOXES) return A.send(res, 400, { ok: false, error: 'at most ' + A.MAX_BOXES + ' boxes' });
      const n = boxes.reduce((m, x) => Math.max(m, Number((x.id.match(/^dustbox-(\d+)$/) || [])[1]) || 0), 0) + 1;
      const lat = num(b.lat, -90, 90), lon = num(b.lon, -180, 180);
      if ((lat === null) !== (lon === null)) return A.send(res, 400, { ok: false, error: 'give both latitude and longitude, or neither' });
      const { key, keyHash } = A.newBoxKey();
      const box = { id: 'dustbox-' + n, name: A.clean(b.name, 30) || 'Box ' + n, place: A.clean(b.place, 60), lat, lon, keyHash, t: Date.now() };
      boxes.push(box); await A.saveBoxes(boxes);
      return A.send(res, 200, { ok: true, box: A.boxPub(box), key });
    }
    if (b.action === 'remove') {
      const box = boxes.find(x => x.id === b.id);
      if (!box) return A.send(res, 404, { ok: false, error: 'no such box' });
      if (box.builtIn) return A.send(res, 400, { ok: false, error: box.name + ' is the box that exists today: it stays' });
      await A.saveBoxes(boxes.filter(x => x !== box));
      await Promise.all([readings.store.drop(box.id), dispatch.store.drop(box.id)]);
      let changed = false;
      for (const u of Object.values(users)) if ((u.boxes || []).includes(box.id)) { u.boxes = u.boxes.filter(id => id !== box.id); changed = true; }
      if (changed) await A.saveUsers(users);
      return A.send(res, 200, { ok: true });
    }
    return A.send(res, 400, { ok: false, error: 'action must be add or remove' });
  } catch (e) {
    return A.send(res, 502, { ok: false, error: String(e.message || e) });
  }
};
