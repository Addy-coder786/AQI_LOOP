// Builds the twin's road network from real OpenStreetMap data (data/area.json):
// 50 m road stretches, a routing graph, construction gates, dump spots and fleet routes.

export const CLASS = {
  trunk:         { w: 18, traffic: 60000, base: 0.12, main: true,  label: 'Highway' },
  primary:       { w: 13, traffic: 40000, base: 0.15, main: true,  label: 'Main road' },
  secondary:     { w: 10, traffic: 20000, base: 0.18, main: true,  label: 'Secondary road' },
  tertiary:      { w: 8,  traffic: 10000, base: 0.22, main: true,  label: 'Connector road' },
  unclassified:  { w: 6,  traffic: 2000,  base: 0.30, main: false, label: 'Local road' },
  residential:   { w: 6,  traffic: 2500,  base: 0.30, main: false, label: 'Residential lane' },
  living_street: { w: 4.5, traffic: 600,  base: 0.30, main: false, label: 'Lane' },
  service:       { w: 4.5, traffic: 800,  base: 0.35, main: false, label: 'Service lane' },
};

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export async function loadArea(url = 'data/area.json') {
  const raw = await (await fetch(url)).json();
  return buildArea(raw);
}

export function buildArea(raw) {
  const [hx, hz] = raw.halfSize;
  const inside = (p, m = 1.04) => Math.abs(p[0]) <= hx * m && Math.abs(p[1]) <= hz * m;
  const segs = [];
  const nodePos = new Map();

  raw.roads.forEach((r, ri) => {
    const P = r.pts, refs = r.refs, J = r.junctions;
    const cls = CLASS[r.cls] ? r.cls : 'residential';
    let start = 0, acc = 0;
    for (let i = 1; i < P.length; i++) {
      acc += dist(P[i - 1], P[i]);
      const isJ = J[i] != null;
      if (i === P.length - 1 || acc >= 50 || isJ) {
        const pts = P.slice(start, i + 1);
        const len = pts.reduce((s, p, k) => (k ? s + dist(pts[k - 1], p) : 0), 0);
        if (len > 0.5) {
          const mid = pointAt(pts, len / 2);
          if (inside(mid.p)) {
            const id = segs.length;
            segs.push({
              id, road: ri, cls, name: r.name || CLASS[cls].label, osmId: r.id,
              nodeA: refs[start], nodeB: refs[i], pts, len, mid: mid.p, dir: mid.dir,
              width: CLASS[cls].w, traffic: CLASS[cls].traffic, base: CLASS[cls].base, main: CLASS[cls].main,
              exposure: 1, near: [],
            });
            nodePos.set(refs[start], pts[0]);
            nodePos.set(refs[i], pts.at(-1));
          }
        }
        start = i; acc = 0;
      }
    }
  });

  // routing graph over segment endpoints
  const adj = new Map();
  const addEdge = (a, b, s) => {
    if (!adj.has(a)) adj.set(a, []);
    adj.get(a).push({ to: b, seg: s.id, len: s.len });
  };
  for (const s of segs) { addEdge(s.nodeA, s.nodeB, s); addEdge(s.nodeB, s.nodeA, s); }

  // keep the largest connected component for routing
  const comp = new Map();
  let best = null, bestSize = 0, cid = 0;
  for (const n of adj.keys()) {
    if (comp.has(n)) continue;
    const stack = [n]; comp.set(n, cid); let size = 0;
    while (stack.length) {
      const u = stack.pop(); size++;
      for (const e of adj.get(u)) if (!comp.has(e.to)) { comp.set(e.to, cid); stack.push(e.to); }
    }
    if (size > bestSize) { bestSize = size; best = cid; }
    cid++;
  }
  const routable = new Set([...comp].filter(([, c]) => c === best).map(([n]) => n));
  for (const s of segs) s.routable = routable.has(s.nodeA);

  // spatial grid of building centroids, for placing sites and spots in open ground
  const bGrid = new Map();
  const cell = 40, key = (x, z) => `${Math.floor(x / cell)},${Math.floor(z / cell)}`;
  for (const b of raw.buildings) {
    const c = centroid(b.pts);
    const k = key(c[0], c[1]);
    if (!bGrid.has(k)) bGrid.set(k, []);
    bGrid.get(k).push(c);
  }
  const nearBuilding = (p, r) => {
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      const list = bGrid.get(`${Math.floor(p[0] / cell) + dx},${Math.floor(p[1] / cell) + dz}`);
      if (list && list.some(c => dist(c, p) < r)) return true;
    }
    return false;
  };
  const segGrid = new Map();
  for (const s of segs) {
    const k = key(s.mid[0], s.mid[1]);
    if (!segGrid.has(k)) segGrid.set(k, []);
    segGrid.get(k).push(s);
  }
  const nearRoad = (p, r) => {
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      const list = segGrid.get(`${Math.floor(p[0] / cell) + dx},${Math.floor(p[1] / cell) + dz}`);
      if (list && list.some(s => dist(s.mid, p) < r)) return true;
    }
    return false;
  };

  const rng = mulberry32(20261119);

  // exposure: schools, colleges and hospitals within 150 m raise a stretch's priority
  for (const s of segs) {
    for (const p of raw.pois) {
      if (dist(s.mid, [p.x, p.z]) < 150) { s.exposure += 0.5; s.near.push(p.name); }
    }
  }

  // construction sites: those mapped in OSM, plus demo placeholders on open plots
  const sites = [];
  for (const st of raw.sites) {
    const c = centroid(st.pts);
    let bestSeg = null, bd = Infinity;
    for (const s of segs) { if (!s.routable) continue; const d = dist(s.mid, c); if (d < bd) { bd = d; bestSeg = s; } }
    if (bestSeg) sites.push({ id: sites.length, name: st.name || 'Construction site (OSM)', source: 'OpenStreetMap', poly: st.pts, gateSeg: bestSeg.id, gate: bestSeg.mid, rate: 3 + rng() * 2 });
  }
  const cand = segs.filter(s => s.routable && ['secondary', 'tertiary', 'residential', 'unclassified'].includes(s.cls) && s.len > 25);
  shuffle(cand, rng);
  for (const s of cand) {
    if (sites.length >= 8) break;
    const nx = -Math.sin(s.dir), nz = Math.cos(s.dir);
    for (const side of [1, -1]) {
      const c = [s.mid[0] + nx * 48 * side, s.mid[1] + nz * 48 * side];
      if (!inside(c, 0.9) || nearBuilding(c, 34) || nearRoad(c, 26)) continue;
      if (sites.some(o => dist(o.gate, s.mid) < 260)) continue;
      const ux = Math.cos(s.dir), uz = Math.sin(s.dir);
      const L = 36, W = 26; // half sizes
      const poly = [[-L, -W], [L, -W], [L, W], [-L, W]].map(([a, b]) => [c[0] + ux * a + nx * b * side, c[1] + uz * a + nz * b * side]);
      sites.push({ id: sites.length, name: `Site ${String.fromCharCode(65 + sites.length)} (${s.name})`, source: 'Demo placeholder', poly, center: c, gateSeg: s.id, gate: s.mid, rate: 2.5 + rng() * 3 });
      break;
    }
  }
  for (const st of sites) if (!st.center) st.center = centroid(st.poly);

  // track-out footprint: dirt carried from each gate along the road network, fading over ~120 m
  for (const st of sites) {
    const g = segs[st.gateSeg];
    const d = dijkstra(adj, [g.nodeA, g.nodeB], 450, () => 1);
    const foot = new Map();
    foot.set(g.id, 1);
    for (const s of segs) {
      const da = d.get(s.nodeA), db = d.get(s.nodeB);
      const dm = Math.min(da ?? Infinity, db ?? Infinity);
      if (dm < 450 && s.id !== g.id) foot.set(s.id, Math.max(foot.get(s.id) || 0, Math.exp(-(dm + s.len / 2) / 120)));
    }
    st.footprint = [...foot].filter(([, w]) => w > 0.03).map(([seg, w]) => ({ seg, w }));
  }

  // chronic dumping spots beside residential and service lanes
  const dumps = [];
  const dc = segs.filter(s => s.routable && ['residential', 'service', 'living_street', 'unclassified', 'tertiary'].includes(s.cls) && s.len > 15);
  shuffle(dc, rng);
  for (const s of dc) {
    if (dumps.length >= 22) break;
    const nx = -Math.sin(s.dir), nz = Math.cos(s.dir), side = rng() < 0.5 ? 1 : -1;
    const p = [s.mid[0] + nx * (s.width / 2 + 3) * side, s.mid[1] + nz * (s.width / 2 + 3) * side];
    if (!inside(p, 0.95)) continue;
    if (dumps.some(o => dist(o.p, p) < 120) || sites.some(o => dist(o.center, p) < 80)) continue;
    let exposure = 1;
    for (const q of raw.pois) if (dist(p, [q.x, q.z]) < 150) exposure += 0.5;
    dumps.push({ id: dumps.length, seg: s.id, p, name: `${s.name} spot ${dumps.length + 1}`, rate: 25 + rng() * 110, exposure });
  }

  // fleet routes: city buses on main roads, garbage trucks touring dump spots
  const mainCost = e => (segs[e.seg].main ? 1 : 3.5);
  const nodesMain = [...new Set(segs.filter(s => s.routable && s.main).flatMap(s => [s.nodeA, s.nodeB]))];
  const corner = (sx, sz) => nodesMain.reduce((b, n) => {
    const p = nodePos.get(n); const v = p[0] * sx + p[1] * sz;
    return !b || v > b.v ? { n, v } : b;
  }, null).n;
  const busPairs = [[corner(-1, -1), corner(1, 1)], [corner(1, -1), corner(-1, 1)], [corner(-1, 0), corner(1, 0)]];
  const busRoutes = busPairs.map(([a, b]) => {
    const go = shortestPath(adj, a, b, mainCost), back = shortestPath(adj, b, a, mainCost);
    return go && back ? routeFromNodes([...go, ...back.slice(1)], adj, segs) : null;
  }).filter(Boolean);

  const start = corner(0, -1);
  const groups = [dumps.filter(d => d.p[0] < 0), dumps.filter(d => d.p[0] >= 0)];
  const garbageRoutes = groups.map(group => {
    const order = [];
    let curPos = nodePos.get(start);
    const left = [...group];
    while (left.length) {
      left.sort((a, b) => dist(a.p, curPos) - dist(b.p, curPos));
      const d = left.shift(); order.push(d); curPos = d.p;
    }
    const stops = [start, ...order.map(d => segs[d.seg].nodeA), start];
    let nodes = [start];
    for (let i = 1; i < stops.length; i++) {
      const sp = shortestPath(adj, stops[i - 1], stops[i], () => 1);
      if (sp) nodes = nodes.concat(sp.slice(1));
    }
    return routeFromNodes(nodes, adj, segs);
  }).filter(r => r && r.pts.length > 2);

  // how many fleet passes per day each stretch gets (buses loop ~6x, garbage trucks ~1.5x)
  const coverPasses = new Float32Array(segs.length);
  for (const r of busRoutes) for (const s of new Set(r.segAt)) coverPasses[s] += 6;
  for (const r of garbageRoutes) for (const s of new Set(r.segAt)) coverPasses[s] += 1.5;
  const camPasses = new Float32Array(dumps.length);
  for (const d of dumps) for (const r of garbageRoutes) if (r.segAt.includes(d.seg)) camPasses[d.id] += 1.5;
  for (const d of dumps) for (const r of busRoutes) if (r.segAt.includes(d.seg)) camPasses[d.id] += 0.5;

  // fixed sweeping beats (today's practice): main roads first, then lanes, in a fixed geographic order
  const beatOrder = segs.filter(s => s.routable).sort((a, b) => (b.main - a.main) || (Math.floor(a.mid[0] / 200) - Math.floor(b.mid[0] / 200)) || (a.mid[1] - b.mid[1])).map(s => s.id);

  const totalKm = segs.reduce((s, x) => s + x.len, 0) / 1000;

  return {
    meta: { source: raw.source, extracted: raw.extracted, area: raw.area, center: raw.center, bbox: raw.bbox, halfSize: raw.halfSize, totalKm },
    raw, segs, adj, nodePos, routable, sites, dumps, pois: raw.pois,
    busRoutes, garbageRoutes, coverPasses, camPasses, beatOrder,
    toLatLon: (x, z) => ({
      lat: raw.center.lat - z / 111320,
      lon: raw.center.lon + x / (111320 * Math.cos(raw.center.lat * Math.PI / 180)),
    }),
    shortestPath: (a, b, cost) => shortestPath(adj, a, b, cost || (() => 1)),
    routeFromNodes: nodes => routeFromNodes(nodes, adj, segs),
    nearestNode: p => {
      let best = null, bd = Infinity;
      for (const n of routable) { const q = nodePos.get(n); const d = dist(p, q); if (d < bd) { bd = d; best = n; } }
      return best;
    },
  };
}

export function pointAt(pts, s) {
  let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    const d = dist(pts[i - 1], pts[i]);
    if (acc + d >= s || i === pts.length - 1) {
      const t = d ? Math.min(1, (s - acc) / d) : 0;
      return { p: [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t], dir: Math.atan2(pts[i][1] - pts[i - 1][1], pts[i][0] - pts[i - 1][0]) };
    }
    acc += d;
  }
  return { p: pts[0], dir: 0 };
}

function centroid(pts) {
  let x = 0, z = 0;
  for (const p of pts) { x += p[0]; z += p[1]; }
  return [x / pts.length, z / pts.length];
}

function shuffle(a, rng) {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

class Heap {
  constructor() { this.a = []; }
  push(k, v) { const a = this.a; a.push([k, v]); let i = a.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (a[p][0] <= a[i][0]) break; [a[p], a[i]] = [a[i], a[p]]; i = p; } }
  pop() {
    const a = this.a; const top = a[0]; const last = a.pop();
    if (a.length) { a[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < a.length && a[l][0] < a[m][0]) m = l; if (r < a.length && a[r][0] < a[m][0]) m = r; if (m === i) break; [a[m], a[i]] = [a[i], a[m]]; i = m; } }
    return top;
  }
  get size() { return this.a.length; }
}

function dijkstra(adj, sources, maxDist, costFn) {
  const d = new Map(); const h = new Heap();
  for (const s of sources) { d.set(s, 0); h.push(0, s); }
  while (h.size) {
    const [du, u] = h.pop();
    if (du > (d.get(u) ?? Infinity) || du > maxDist) continue;
    for (const e of adj.get(u) || []) {
      const nd = du + e.len * costFn(e);
      if (nd < (d.get(e.to) ?? Infinity)) { d.set(e.to, nd); h.push(nd, e.to); }
    }
  }
  return d;
}

function shortestPath(adj, a, b, costFn) {
  if (a === b) return [a];
  const d = new Map([[a, 0]]), prev = new Map(), h = new Heap();
  h.push(0, a);
  while (h.size) {
    const [du, u] = h.pop();
    if (u === b) break;
    if (du > (d.get(u) ?? Infinity)) continue;
    for (const e of adj.get(u) || []) {
      const nd = du + e.len * costFn(e);
      if (nd < (d.get(e.to) ?? Infinity)) { d.set(e.to, nd); prev.set(e.to, u); h.push(nd, e.to); }
    }
  }
  if (!prev.has(b)) return null;
  const path = [b];
  while (path[0] !== a) path.unshift(prev.get(path[0]));
  return path;
}

// turn a node path into a drivable polyline with cumulative distance and the stretch id of each piece
function routeFromNodes(nodes, adj, segs) {
  const pts = [], segAt = [];
  for (let i = 1; i < nodes.length; i++) {
    const e = (adj.get(nodes[i - 1]) || []).filter(x => x.to === nodes[i]).sort((x, y) => x.len - y.len)[0];
    if (!e) continue;
    const s = segs[e.seg];
    const p = s.nodeA === nodes[i - 1] ? s.pts : [...s.pts].reverse();
    const startK = pts.length ? 1 : 0;
    for (let k = startK; k < p.length; k++) { pts.push(p[k]); if (pts.length > 1) segAt.push(s.id); }
  }
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + dist(pts[i - 1], pts[i]));
  while (segAt.length < pts.length - 1) segAt.push(segAt.at(-1));
  return { pts, cum, segAt, length: cum.at(-1) || 0, nodes };
}
