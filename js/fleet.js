// Vehicles moving on the real road network. Visual speed is independent of the sim clock.
// Rig-equipped vehicles (city buses, garbage trucks) emit simulated sensor readings on the bus as 'rig' events
// in the SiltLoop world only.
import { bus } from './bus.js';
import { mulberry32 } from './area.js';

const gauss = rng => { let u = 0, v = 0; while (!u) u = rng(); while (!v) v = rng(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export function createFleet(A, sim, opts = {}) {
  const rng = mulberry32(42);
  const vehicles = [];
  let world = opts.world || 'before';
  let packet = 1000;

  const add = (v) => { v.s = v.s ?? 0; v.x = 0; v.z = 0; v.heading = 0; v.segId = -1; vehicles.push(v); place(v); return v; };

  // city buses with dust rigs
  A.busRoutes.forEach((r, i) => add({ id: `BUS-0${i + 1}`, type: 'bus', hasRig: true, hasCam: false, route: r, speed: 9 + i, s: r.length * (i / 3), loop: true, nextRead: i * 0.33 }));
  // garbage trucks with dust rigs and dashcams
  A.garbageRoutes.forEach((r, i) => add({ id: `GT-0${i + 1}`, type: 'garbage', hasRig: true, hasCam: true, route: r, speed: 7, s: r.length * 0.3 * i, loop: true, nextRead: 0.5 + i * 0.4, seen: new Map() }));

  // construction dumpers shuttling between each gate and the main road
  const mainNodes = [...new Set(A.segs.filter(s => s.routable && s.main).flatMap(s => [s.nodeA, s.nodeB]))];
  for (const st of A.sites) {
    const g = A.segs[st.gateSeg];
    const target = mainNodes
      .map(n => ({ n, d: dist(A.nodePos.get(n), g.mid) }))
      .filter(o => o.d > 250 && o.d < 700)
      .sort((a, b) => a.d - b.d)[Math.floor(rng() * 4)] || null;
    if (!target) continue;
    const go = A.shortestPath(g.nodeA, target.n), back = go ? [...go].reverse() : null;
    if (!go || go.length < 2) continue;
    const r = A.routeFromNodes([...go, ...back.slice(1)]);
    if (r.length < 50) continue;
    add({ id: `DMP-${st.id}`, type: 'dumper', hasRig: false, hasCam: false, route: r, speed: 6, s: rng() * r.length, loop: true, site: st.id });
  }

  // sweepers and a clearance truck, routed from the day's orders
  // sweepers carry the work-proof node (GPS + brush sensor); the tanker carries it with a pump flow meter
  const sweepers = [0, 1].map(i => add({ id: `SW-0${i + 1}`, type: 'sweeper', hasRig: false, hasProof: true, hasCam: false, route: null, speed: 3.2, s: 0, loop: true, targets: new Set(), kmVerified: 0 }));
  const clearance = add({ id: 'CT-01', type: 'clearance', hasRig: false, hasCam: false, route: null, speed: 7, s: 0, loop: true });
  // water tanker filled with treated STP water; sprays near construction gates and on main roads
  const sprayTargets = new Set(A.sites.flatMap(st => st.footprint.filter(f => f.w > 0.35).map(f => f.seg)));
  const tankRoute = (() => {
    const gates = A.sites.map(st => st.gateSeg);
    const r = gates.length > 1 ? routeThroughSafe(gates) : null;
    return r || A.busRoutes[0] || null;
  })();
  const tanker = add({ id: 'TK-01', type: 'tanker', hasRig: false, hasProof: true, hasCam: false, route: tankRoute, speed: 5, s: 0, loop: true, litres: 0 });

  // ordinary traffic
  const routableNodes = [...A.routable];
  const trafficCost = e => (A.segs[e.seg].main ? 1 : 2.2);
  const kinds = ['car', 'car', 'car', 'bike', 'bike', 'auto', 'truck'];
  const randomRoute = (from) => {
    for (let k = 0; k < 6; k++) {
      const a = from ?? routableNodes[Math.floor(rng() * routableNodes.length)];
      const b = routableNodes[Math.floor(rng() * routableNodes.length)];
      const p = A.shortestPath(a, b, trafficCost);
      if (p && p.length > 3) return A.routeFromNodes(p);
    }
    return null;
  };
  const nTraffic = opts.traffic ?? 70;
  for (let i = 0; i < nTraffic; i++) {
    const r = randomRoute();
    if (!r) continue;
    const type = kinds[Math.floor(rng() * kinds.length)];
    add({ id: `T${i}`, type, hasRig: false, hasCam: false, route: r, speed: type === 'bike' ? 11 : type === 'truck' ? 7 : 9 + rng() * 4, s: rng() * r.length, loop: false, color: Math.floor(rng() * 8) });
  }

  function place(v) {
    const r = v.route;
    if (!r || r.pts.length < 2) { v.hidden = true; return; }
    v.hidden = false;
    const s = Math.max(0, Math.min(v.s, r.length));
    let lo = 0, hi = r.cum.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (r.cum[m] <= s) lo = m; else hi = m; }
    const a = r.pts[lo], b = r.pts[hi];
    const d = r.cum[hi] - r.cum[lo] || 1;
    const t = (s - r.cum[lo]) / d;
    const heading = Math.atan2(b[1] - a[1], b[0] - a[0]);
    // keep to the left side of the road (India drives on the left)
    const seg = A.segs[r.segAt[lo]];
    const off = seg ? Math.min(seg.width * 0.25, 3) : 1.5;
    v.x = a[0] + (b[0] - a[0]) * t + Math.sin(heading) * off;
    v.z = a[1] + (b[1] - a[1]) * t - Math.cos(heading) * off;
    v.heading = heading;
    v.segId = r.segAt[lo];
  }

  function routeThroughSafe(segIds) { try { const r = routeThrough(segIds); return r && r.length > 50 ? r : null; } catch { return null; } }

  function routeThrough(segIds, startNode) {
    if (!segIds.length) return null;
    const left = segIds.map(id => A.segs[id]).filter(s => s.routable);
    let cur = startNode ?? left[0].nodeA;
    let nodes = [cur];
    while (left.length) {
      const p = A.nodePos.get(cur);
      left.sort((a, b) => dist(a.mid, p) - dist(b.mid, p));
      const s = left.shift();
      const sp = A.shortestPath(cur, s.nodeA);
      if (sp) nodes = nodes.concat(sp.slice(1));
      nodes.push(s.nodeB); cur = s.nodeB;
      if (nodes.length > 4000) break;
    }
    const r = A.routeFromNodes(nodes);
    return r.length > 10 ? r : null;
  }

  function planDay() {
    const w = sim.worlds[world];
    const swept = w.sweptToday || [];
    const half = Math.ceil(swept.length / 2);
    [swept.slice(0, half), swept.slice(half)].forEach((list, i) => {
      const sw = sweepers[i];
      sw.targets = new Set(list);
      // no orders (e.g. a rain day): patrol a main-road loop so the sweeper is still on the street
      sw.route = routeThrough(list) || A.busRoutes[(i + 1) % Math.max(1, A.busRoutes.length)] || null;
      sw.s = 0; place(sw);
    });
    const spots = (w.clearsToday && w.clearsToday.length ? w.clearsToday : w.dumps.filter(d => d.waste > 120).slice(0, 4).map(d => d.id));
    clearance.route = routeThrough(spots.map(id => A.dumps[id].seg));
    clearance.s = 0; place(clearance);
  }

  bus.on('orders', o => { if (o.world === world) planDay(); });
  bus.on('reset', () => planDay());

  function reading(v) {
    const w = sim.worlds.after;
    const P = sim.P, wx = sim.weatherOf(sim.day), hour = sim.hour;
    const seg = A.segs[v.segId];
    const silt = w.silt[v.segId] ?? 0;
    const wet = wx.rain > 2;
    const speedKmh = v.speed * 3.6;
    const bg = P.bgPM * (0.9 + 0.2 * Math.cos(((hour - 8) / 24) * 2 * Math.PI)) * (1 + 0.05 * gauss(rng));
    const delta = Math.max(0, 9 * Math.pow(silt, 0.91) * (speedKmh / 30) * (wet ? 0.1 : 1) * P.underRead * (1 + P.noise * 0.5 * gauss(rng)));
    const tempC = wx.tmin + (wx.tmax - wx.tmin) * Math.max(0, Math.sin(((hour - 6) / 18) * Math.PI));
    const rh = Math.max(15, Math.min(100, wx.rh + 12 * Math.cos(((hour - 5) / 24) * 2 * Math.PI)));
    const ll = A.toLatLon(v.x, v.z);
    const cam = [];
    if (v.hasCam) {
      for (const d of A.dumps) {
        const st = w.dumps[d.id];
        if (dist(d.p, [v.x, v.z]) > 28) continue;
        const last = v.seen.get(d.id) ?? -1e9;
        if (performance.now() - last < 20000) continue;
        v.seen.set(d.id, performance.now());
        if (st.waste > 30 && rng() < P.detect) cam.push({ dumpId: d.id, conf: +(0.8 + rng() * 0.18).toFixed(2), falseAlarm: false, burning: st.burning > 0 });
      }
      if (rng() < P.falseAlarm * 0.15) cam.push({ dumpId: null, conf: +(0.55 + rng() * 0.2).toFixed(2), falseAlarm: true });
    }
    return {
      id: v.id, type: v.type, hasCam: v.hasCam, t: sim.timeLabel(), day: sim.day, hour,
      x: +v.x.toFixed(1), z: +v.z.toFixed(1), lat: +ll.lat.toFixed(5), lon: +ll.lon.toFixed(5),
      speedKmh: +speedKmh.toFixed(0), heading: +((90 - v.heading * 180 / Math.PI + 360) % 360).toFixed(0),
      segId: v.segId, roadName: seg ? seg.name : '', roadClass: seg ? seg.cls : '',
      silt: +silt.toFixed(2), wake: +(bg + delta).toFixed(0), bg: +bg.toFixed(0), delta: +delta.toFixed(0),
      rh: +rh.toFixed(0), tempC: +tempC.toFixed(1), wet, packet: packet++, camDetections: cam,
    };
  }

  function update(dt) {
    for (const v of vehicles) {
      if (!v.route || v.hidden) continue;
      v.s += v.speed * dt;
      if (v.s >= v.route.length) {
        if (v.loop) v.s %= v.route.length;
        else {
          const end = v.route.nodes.at(-1);
          const r = randomRoute(end);
          if (r) { v.route = r; v.s = 0; } else v.s = 0;
        }
      }
      place(v);
      v.sweeping = v.type === 'sweeper' && v.targets.has(v.segId);
      if (v.sweeping) v.kmVerified += (v.speed * dt) / 1000;
      if (v.type === 'tanker') {
        const seg = A.segs[v.segId];
        v.pumpOn = sprayTargets.has(v.segId) || (seg && seg.main && sim.hour >= 6 && sim.hour < 10);
        if (v.pumpOn) v.litres += 3 * dt;
      }
      if (v.hasRig && world === 'after') {
        v.nextRead -= dt;
        if (v.nextRead <= 0) { v.nextRead += 1; bus.emit('rig', reading(v)); }
      }
    }
  }

  planDay();

  return {
    vehicles,
    update,
    rigs: () => vehicles.filter(v => v.hasRig),
    proofs: () => vehicles.filter(v => v.hasProof),
    setWorld(kind) { world = kind; planDay(); },
    get world() { return world; },
  };
}
