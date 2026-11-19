// 3D digital twin of Wakad, Pune.
// Real: roads, buildings, parks, schools/hospitals (OpenStreetMap). Simulated: dust, garbage, vehicles, sensors.
// Modes: 'before' (today), 'after' (SiltLoop), 'compare' (split screen, today left / SiltLoop right).
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { mulberry32 } from './area.js';

const ROAD_Y = { trunk: 0.2, primary: 0.19, secondary: 0.18, tertiary: 0.17, unclassified: 0.16, residential: 0.16, living_street: 0.15, service: 0.15 };
const HUB = new THREE.Vector3(0, 210, -40);

export function createTwin(container, ctx) {
  const { A, sim, fleet, bus } = ctx;
  const rng = mulberry32(5);
  let mode = 'before', layer = 'real', split = 0.5;

  // ---------- renderer / scene / camera ----------
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setClearColor(0x000000, 0);
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const fog = new THREE.FogExp2(0xe8e0d4, 0.0005);
  scene.fog = fog;

  const camera = new THREE.PerspectiveCamera(38, 1, 1, 8000);
  camera.position.set(520, 520, 760);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true; controls.dampingFactor = 0.08;
  controls.maxPolarAngle = 1.4; controls.minDistance = 12; controls.maxDistance = 2400;
  // map-style navigation: left-drag moves across the city, right-drag rotates, wheel zooms toward the cursor
  controls.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE };
  controls.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_ROTATE };
  controls.screenSpacePanning = false;
  controls.zoomToCursor = true;
  controls.panSpeed = 1.2;
  renderer.domElement.addEventListener('contextmenu', e => e.preventDefault());

  const hemi = new THREE.HemisphereLight(0xf3f0ea, 0x9a8f7c, 1.0);
  const sun = new THREE.DirectionalLight(0xfff0dc, 2.6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -260, right: 260, top: 260, bottom: -260, near: 10, far: 2600 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.4;
  scene.add(hemi, sun, sun.target);

  // ---------- textures ----------
  const tex = (w, h, draw, rep = true) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  };
  const groundTex = tex(256, 256, (g, w, h) => {
    g.fillStyle = '#dcdad3'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 3000; i++) { const v = 200 + Math.floor(rng() * 35); g.fillStyle = `rgba(${v},${v - 3},${v - 12},${0.25 + rng() * 0.25})`; g.fillRect(rng() * w, rng() * h, 1 + rng() * 3, 1 + rng() * 3); }
  });
  groundTex.repeat.set(70, 70);
  const CELLS = 8, lit = []; for (let i = 0; i < CELLS * CELLS; i++) lit.push(rng() < 0.45);
  const wallTex = tex(256, 256, (g, w, h) => {
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
    const cw = w / CELLS, ch = h / CELLS;
    for (let i = 0; i < CELLS; i++) for (let j = 0; j < CELLS; j++) {
      g.fillStyle = 'rgba(0,0,0,.07)'; g.fillRect(i * cw, j * ch + ch * 0.88, cw, ch * 0.12);
      g.fillStyle = (i * 7 + j * 3) % 6 === 0 ? '#a9b8c2' : '#8c9ba6'; g.fillRect(i * cw + cw * 0.18, j * ch + ch * 0.28, cw * 0.64, ch * 0.44);
      g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(i * cw + cw * 0.18, j * ch + ch * 0.28, cw * 0.64, ch * 0.06);
      g.fillStyle = 'rgba(0,0,0,.10)'; g.fillRect(i * cw + cw * 0.14, j * ch + ch * 0.72, cw * 0.72, ch * 0.05);
    }
  });
  const litTex = tex(256, 256, (g, w, h) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
    const cw = w / CELLS, ch = h / CELLS;
    for (let i = 0; i < CELLS; i++) for (let j = 0; j < CELLS; j++) if (lit[i * CELLS + j]) { g.fillStyle = rng() < 0.75 ? '#ffd79a' : '#dff0ff'; g.fillRect(i * cw + cw * 0.18, j * ch + ch * 0.28, cw * 0.64, ch * 0.44); }
  });
  for (const t of [wallTex, litTex]) t.repeat.set(1 / (3.6 * CELLS), 1 / (3.1 * CELLS));
  const dot = tex(64, 64, (g, w) => { const gr = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.45, 'rgba(255,255,255,.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, w); }, false);
  const trashTex = tex(512, 512, (g, w, h) => {
    g.fillStyle = '#5a5248'; g.fillRect(0, 0, w, h);
    const cols = ['#3e3832', '#6d655a', '#7b7366', '#2a2622', '#e7e5df', '#d9d6cf', '#3b6fd6', '#2d58b8', '#e07aa0', '#5aa65a', '#e7c64a', '#c0392b', '#9aa3ab', '#1d1b19', '#f2f0ea'];
    for (let i = 0; i < 5200; i++) {
      g.fillStyle = cols[Math.floor(rng() * cols.length)];
      g.globalAlpha = 0.55 + rng() * 0.45;
      const s = 2 + rng() * (rng() < 0.08 ? 16 : 7);
      g.save(); g.translate(rng() * w, rng() * h); g.rotate(rng() * 3); g.fillRect(-s / 2, -s / 3, s, s * (0.3 + rng() * 0.7)); g.restore();
    }
    g.globalAlpha = 1;
  });

  // ---------- ground, parks ----------
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(7000, 7000), new THREE.MeshStandardMaterial({ map: groundTex, roughness: 1, color: 0xebe9e3 }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
  const parkMat = new THREE.MeshStandardMaterial({ color: 0x8fae68, roughness: 1 });
  for (const p of A.raw.parks) { const g = shapeGeom(p.pts); if (!g) continue; const m = new THREE.Mesh(g, parkMat); m.position.y = 0.06; m.receiveShadow = true; scene.add(m); }

  // ---------- footpaths (static) ----------
  {
    const pos = [];
    for (const s of A.segs) {
      const extra = s.main ? 5 : s.cls === 'residential' || s.cls === 'unclassified' ? 2.4 : 1.2;
      ribbon(s.pts, s.width + extra, 0.1, pos);
      for (const p of [s.pts[0], s.pts.at(-1)]) disc(p, (s.width + extra) / 2, 0.095, pos);
    }
    scene.add(meshFrom(pos, new THREE.MeshStandardMaterial({ color: 0xd3d2cd, roughness: 0.95 }), true));
  }

  // ---------- roads: one mesh, two colour sets (today / SiltLoop) ----------
  const roadPos = [], triSeg = [], segRange = [];
  for (const s of A.segs) {
    const start = roadPos.length / 3, y = ROAD_Y[s.cls] ?? 0.16;
    ribbon(s.pts, s.width, y, roadPos);
    for (const p of [s.pts[0], s.pts.at(-1)]) disc(p, s.width / 2, y - 0.004, roadPos);
    const count = roadPos.length / 3 - start;
    segRange.push([start, count]);
    for (let k = 0; k < count / 3; k++) triSeg.push(s.id);
  }
  const roadGeom = new THREE.BufferGeometry();
  roadGeom.setAttribute('position', new THREE.Float32BufferAttribute(roadPos, 3));
  roadGeom.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(roadPos.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  const colAttr = { before: new THREE.BufferAttribute(new Float32Array(roadPos.length), 3), after: new THREE.BufferAttribute(new Float32Array(roadPos.length), 3) };
  roadGeom.setAttribute('color', colAttr.before);
  const roads = new THREE.Mesh(roadGeom, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }));
  roads.receiveShadow = true; scene.add(roads);

  // lane markings and zebra crossings
  {
    const pos = [];
    for (const s of A.segs) {
      if (!['trunk', 'primary', 'secondary', 'tertiary'].includes(s.cls)) continue;
      const y = (ROAD_Y[s.cls] ?? 0.17) + 0.03;
      let acc = 0;
      for (let i = 1; i < s.pts.length; i++) {
        const a = s.pts[i - 1], b = s.pts[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
        for (let d = (9 - (acc % 9)) % 9; d + 3.5 < L; d += 9) { const t0 = d / L, t1 = (d + 3.5) / L; ribbon([lerp2(a, b, t0), lerp2(a, b, t1)], 0.25, y, pos); }
        acc += L;
      }
    }
    const deg = new Map();
    for (const s of A.segs) if (s.main) for (const n of [s.nodeA, s.nodeB]) deg.set(n, (deg.get(n) || 0) + 1);
    for (const s of A.segs) {
      if (!s.main || s.len < 20) continue;
      for (const [n, pts] of [[s.nodeA, s.pts], [s.nodeB, [...s.pts].reverse()]]) {
        if ((deg.get(n) || 0) < 3) continue;
        const a = pts[0], b = pts[1]; const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        const ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L, nx = -uz, nz = ux;
        const cx = a[0] + ux * (s.width / 2 + 4), cz = a[1] + uz * (s.width / 2 + 4), y = (ROAD_Y[s.cls] ?? 0.17) + 0.035;
        for (let k = -s.width / 2 + 0.6; k < s.width / 2 - 0.4; k += 1.1) ribbon([[cx + nx * k - ux * 1.6, cz + nz * k - uz * 1.6], [cx + nx * k + ux * 1.6, cz + nz * k + uz * 1.6]], 0.55, y, pos);
      }
    }
    scene.add(meshFrom(pos, new THREE.MeshBasicMaterial({ color: 0xf4f1e8, transparent: true, opacity: 0.85 }), false));
  }

  // ---------- buildings ----------
  const roofSpots = [];
  let wallMat;
  {
    const caps = { pos: [], col: [] }, sides = { pos: [], uv: [], col: [] };
    const palette = [0xf1ebdd, 0xf4f1ea, 0xeadcc6, 0xf0d6bd, 0xefe2b4, 0xdfe2e3, 0xd3e0e8, 0xe9e4da, 0xe2cdb6, 0xf3e8d6, 0xd8dccf];
    const c = new THREE.Color();
    A.raw.buildings.forEach((b, i) => {
      const r = mulberry32(i * 2654435761);
      const area = Math.abs(polyArea(b.pts)); if (area < 12) return;
      let h = b.h || (b.levels ? b.levels * 3.1 : null);
      if (!h) h = area > 900 ? 26 + r() * 22 : area > 300 ? 11 + r() * 12 : 4.5 + r() * 6;
      const pts = cleanPoly(b.pts);
      let g; try { g = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(p => new THREE.Vector2(p[0], -p[1]))), { depth: h, bevelEnabled: false }); } catch { return; }
      g.rotateX(-Math.PI / 2);
      c.setHex(palette[Math.floor(r() * palette.length)]);
      const Pp = g.getAttribute('position').array, U = g.getAttribute('uv').array;
      for (const grp of g.groups) {
        const t = grp.materialIndex === 0 ? caps : sides;
        for (let v = grp.start; v < grp.start + grp.count; v++) {
          t.pos.push(Pp[v * 3], Pp[v * 3 + 1], Pp[v * 3 + 2]);
          if (t === sides) t.uv.push(U[v * 2], U[v * 2 + 1]);
          const k = t === caps ? 0.82 : 1; t.col.push(c.r * k, c.g * k, c.b * k);
        }
      }
      g.dispose();
      if (area > 60) {
        const cen = centroid(pts);
        const nT = area > 600 ? 3 : area > 200 ? 2 : 1;
        for (let k = 0; k < nT; k++) roofSpots.push({ x: cen[0] + (r() - 0.5) * Math.min(8, Math.sqrt(area) * 0.4), z: cen[1] + (r() - 0.5) * Math.min(8, Math.sqrt(area) * 0.4), y: h, kind: 'tank' });
        if (h > 12) roofSpots.push({ x: cen[0] + (r() - 0.5) * 4, z: cen[1] + (r() - 0.5) * 4, y: h, kind: 'stair', color: c.getHex() });
      }
    });
    scene.add(meshFrom2(caps, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 })));
    wallMat = new THREE.MeshStandardMaterial({ vertexColors: true, map: wallTex, roughness: 0.78, emissive: 0xffffff, emissiveMap: litTex, emissiveIntensity: 0 });
    scene.add(meshFrom2(sides, wallMat));
  }
  // rooftop water tanks (black Sintex-style) and stair rooms
  {
    const tanks = roofSpots.filter(s => s.kind === 'tank'), stairs = roofSpots.filter(s => s.kind === 'stair');
    const tankMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.75, 0.75, 1.5, 12), new THREE.MeshStandardMaterial({ color: 0x1f2124, roughness: 0.6 }), tanks.length);
    const stairMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(3, 2.8, 3.4), new THREE.MeshStandardMaterial({ color: 0xe9e3d6, roughness: 0.9 }), stairs.length);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s1 = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3(), col = new THREE.Color();
    tanks.forEach((t, i) => tankMesh.setMatrixAt(i, m.compose(p.set(t.x, t.y + 0.75, t.z), q, s1)));
    stairs.forEach((t, i) => { stairMesh.setMatrixAt(i, m.compose(p.set(t.x, t.y + 1.4, t.z), q, s1)); stairMesh.setColorAt(i, col.setHex(t.color)); });
    tankMesh.castShadow = stairMesh.castShadow = true;
    scene.add(tankMesh, stairMesh);
  }

  // ---------- trees, streetlights, parked cars ----------
  let streetHeads;
  {
    const spots = [];
    for (const p of A.raw.parks) { const bb = bbox(p.pts); for (let k = 0; k < 160; k++) { const q = [bb[0] + rng() * (bb[2] - bb[0]), bb[1] + rng() * (bb[3] - bb[1])]; if (pointInPoly(q, p.pts)) spots.push(q); } }
    for (const s of A.segs) {
      if (rng() < (s.main ? 0.25 : 0.7)) continue;
      const nx = -Math.sin(s.dir), nz = Math.cos(s.dir), side = rng() < 0.5 ? 1 : -1;
      spots.push([s.mid[0] + nx * (s.width / 2 + 3.2) * side, s.mid[1] + nz * (s.width / 2 + 3.2) * side]);
    }
    const crown = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: true }), spots.length);
    const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.22, 0.32, 1, 6), new THREE.MeshStandardMaterial({ color: 0x7a5c40 }), spots.length);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), p = new THREE.Vector3(), col = new THREE.Color();
    spots.forEach((s, i) => {
      const r = 2 + rng() * 2.6, hh = 2.4 + rng() * 2;
      crown.setMatrixAt(i, m.compose(p.set(s[0], hh + r * 0.7, s[1]), q, sc.set(r, r * 0.88, r)));
      crown.setColorAt(i, col.setHSL(0.24 + rng() * 0.07, 0.42, 0.36 + rng() * 0.1));
      trunk.setMatrixAt(i, m.compose(p.set(s[0], hh / 2, s[1]), q, sc.set(1, hh, 1)));
    });
    crown.castShadow = trunk.castShadow = true; scene.add(crown, trunk);

    const lights = [];
    for (const s of A.segs) {
      if (!s.main) continue;
      for (let d = 10; d < s.len; d += 34) {
        const pa = pointAt(s.pts, d), nx = -Math.sin(pa.dir), nz = Math.cos(pa.dir);
        lights.push({ x: pa.p[0] + nx * (s.width / 2 + 1.2), z: pa.p[1] + nz * (s.width / 2 + 1.2), nx, nz });
      }
    }
    const pole = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.1, 0.14, 8, 6), new THREE.MeshStandardMaterial({ color: 0x8a8f94, metalness: 0.5, roughness: 0.5 }), lights.length);
    const head = new THREE.InstancedMesh(new THREE.BoxGeometry(1.6, 0.18, 0.45), new THREE.MeshStandardMaterial({ color: 0x6b7075, emissive: 0xffd9a0, emissiveIntensity: 0 }), lights.length);
    lights.forEach((l, i) => {
      pole.setMatrixAt(i, m.compose(p.set(l.x, 4, l.z), q, sc.set(1, 1, 1)));
      const qq = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -Math.atan2(-l.nz, -l.nx));
      head.setMatrixAt(i, m.compose(p.set(l.x - l.nx * 0.8, 8, l.z - l.nz * 0.8), qq, sc.set(1, 1, 1)));
    });
    scene.add(pole, head);
    streetHeads = head;

    const parked = [];
    for (const s of A.segs) {
      if (s.main || s.cls === 'living_street') continue;
      for (let d = 6; d < s.len - 4; d += 9) {
        for (const side of [1, -1]) {
          if (rng() > 0.2) continue;
          const pa = pointAt(s.pts, d), nx = -Math.sin(pa.dir), nz = Math.cos(pa.dir);
          parked.push({ x: pa.p[0] + nx * (s.width / 2 + 0.6) * side, z: pa.p[1] + nz * (s.width / 2 + 0.6) * side, rot: pa.dir });
        }
      }
    }
    const body = new THREE.InstancedMesh(new THREE.BoxGeometry(4.1, 1.05, 1.75), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.45, metalness: 0.25 }), parked.length);
    const cab = new THREE.InstancedMesh(new THREE.BoxGeometry(2.1, 0.7, 1.6), new THREE.MeshStandardMaterial({ color: 0x2b3640, roughness: 0.2, metalness: 0.5 }), parked.length);
    const carCols = [0xf4f4f2, 0xc9ccd0, 0x9ba1a8, 0x2e3338, 0x8b1e1e, 0x23407a, 0xf0f0ee, 0xb7b9bc, 0x6c4a2e];
    parked.forEach((c, i) => {
      const qq = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -c.rot);
      body.setMatrixAt(i, m.compose(p.set(c.x, 0.75, c.z), qq, sc.set(1, 1, 1)));
      body.setColorAt(i, col.setHex(carCols[Math.floor(rng() * carCols.length)]));
      cab.setMatrixAt(i, m.compose(p.set(c.x, 1.6, c.z), qq, sc.set(1, 1, 1)));
    });
    body.castShadow = true; scene.add(body, cab);
  }

  // ---------- vehicle / prop helpers ----------
  const M = {}; const mat = (hex, o = {}) => (M[hex + JSON.stringify(o)] ||= new THREE.MeshStandardMaterial({ color: hex, roughness: 0.5, metalness: 0.15, ...o }));
  function boxM(w, h, d, hex, x = 0, y = 0, z = 0, o) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), typeof hex === 'number' ? mat(hex, o) : hex); m.position.set(x, y, z); m.castShadow = true; return m; }

  // ---------- construction sites ----------
  const gateObjs = [];
  {
    const dirt = new THREE.MeshStandardMaterial({ color: 0xb08a5e, roughness: 1 });
    const fence = new THREE.MeshStandardMaterial({ color: 0x2f6db5, roughness: 0.7 });
    const net = new THREE.MeshStandardMaterial({ color: 0x3f8f4a, transparent: true, opacity: 0.55, roughness: 1, side: THREE.DoubleSide });
    const steel = new THREE.MeshStandardMaterial({ color: 0xf2b705, roughness: 0.55, metalness: 0.2 });
    const conc = new THREE.MeshStandardMaterial({ color: 0xc5c1b7, roughness: 0.95 });
    for (const st of A.sites) {
      const g = shapeGeom(st.poly); if (g) { const m = new THREE.Mesh(g, dirt); m.position.y = 0.08; m.receiveShadow = true; scene.add(m); }
      const pts = cleanPoly(st.poly);
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i], b = pts[(i + 1) % pts.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const f = new THREE.Mesh(new THREE.BoxGeometry(L, 2.6, 0.12), fence); f.position.set((a[0] + b[0]) / 2, 1.3, (a[1] + b[1]) / 2); f.rotation.y = -Math.atan2(b[1] - a[1], b[0] - a[0]); f.castShadow = true; scene.add(f);
      }
      const c = st.center, floors = 5 + Math.floor(rng() * 6);
      const tower = new THREE.Group(); tower.position.set(c[0] - 6, 0, c[1]);
      for (let k = 0; k < floors; k++) { const s = new THREE.Mesh(new THREE.BoxGeometry(22, 0.35, 16), conc); s.position.y = 3.1 * (k + 1); s.castShadow = s.receiveShadow = true; tower.add(s); }
      for (const [dx, dz] of [[-10.5, -7.5], [10.5, -7.5], [-10.5, 7.5], [10.5, 7.5], [0, -7.5], [0, 7.5], [-5, 0], [5, 0]]) { const col = new THREE.Mesh(new THREE.BoxGeometry(0.6, 3.1 * floors, 0.6), conc); col.position.set(dx, 1.55 * floors, dz); col.castShadow = true; tower.add(col); }
      const netM = new THREE.Mesh(new THREE.BoxGeometry(22.6, 3.1 * floors * 0.55, 16.6), net); netM.position.y = 3.1 * floors * 0.3; tower.add(netM);
      scene.add(tower);
      const mastH = 3.1 * floors + 18;
      const mast = new THREE.Mesh(new THREE.BoxGeometry(1.3, mastH, 1.3), steel); mast.position.set(c[0] + 14, mastH / 2, c[1] - 6); mast.castShadow = true; scene.add(mast);
      const jibG = new THREE.BoxGeometry(36, 0.8, 0.8); jibG.translate(10, 0, 0);
      const jib = new THREE.Mesh(jibG, steel); jib.position.set(c[0] + 14, mastH, c[1] - 6); jib.rotation.y = rng() * Math.PI * 2; jib.castShadow = true; scene.add(jib);
      for (let k = 0; k < 3; k++) { const pile = new THREE.Mesh(new THREE.ConeGeometry(4 + rng() * 3, 2.6 + rng() * 2, 10), dirt); pile.position.set(c[0] + 8 + rng() * 10, 1.4, c[1] + 4 + rng() * 6); pile.castShadow = true; scene.add(pile); }
      const ex = new THREE.Group();
      ex.add(boxM(3.2, 1.0, 2.4, 0x2d2d2d, 0, 0.5, 0), boxM(2.6, 1.4, 2.2, 0xf2b705, 0, 1.7, 0), boxM(1.0, 1.0, 1.0, 0x33414d, 0.7, 2.6, 0.6));
      const arm = boxM(4.2, 0.4, 0.4, 0xf2b705, 2.6, 2.6, -0.4); arm.rotation.z = -0.5; ex.add(arm);
      ex.position.set(c[0] + 2, 0, c[1] + 9); ex.rotation.y = rng() * 6; scene.add(ex);
      const gp = A.segs[st.gateSeg].mid;
      const ring = new THREE.Mesh(new THREE.RingGeometry(7, 8.6, 48), new THREE.MeshBasicMaterial({ color: 0xe5484d, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }));
      ring.rotation.x = -Math.PI / 2; ring.position.set(gp[0], 0.45, gp[1]); scene.add(ring);
      const toGate = Math.atan2(gp[1] - c[1], gp[0] - c[0]);
      const pad = new THREE.Group();
      pad.add(boxM(10, 0.25, 6, 0x6aa9d8, 0, 0.15, 0), boxM(10, 1.8, 0.2, 0x9aa3ab, 0, 0.9, 3), boxM(10, 1.8, 0.2, 0x9aa3ab, 0, 0.9, -3));
      pad.position.set(c[0] + Math.cos(toGate) * 30, 0, c[1] + Math.sin(toGate) * 30); pad.rotation.y = -toGate; pad.visible = false; scene.add(pad);
      gateObjs.push({ st, ring, pad });
    }
  }

  // ---------- garbage mounds ----------
  const heapObjs = A.dumps.map(d => {
    const grp = new THREE.Group(), r = mulberry32(d.id * 977 + 3);
    const geo = new THREE.SphereGeometry(1, 28, 12, 0, Math.PI * 2, 0, Math.PI / 2);
    const pa = geo.getAttribute('position');
    for (let v = 0; v < pa.count; v++) {
      const x = pa.getX(v), y = pa.getY(v), z = pa.getZ(v);
      const n = 1 + 0.22 * Math.sin(x * 4.1 + d.id) * Math.cos(z * 3.7 + d.id * 0.7) + 0.12 * Math.sin(x * 9 + z * 7 + d.id) + (r() - 0.5) * 0.1;
      pa.setXYZ(v, x * n * (1 + 0.25 * Math.sin(d.id)), Math.max(0, y * n * 0.55), z * n);
    }
    geo.computeVertexNormals();
    const mound = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: trashTex, roughness: 0.95 })); mound.castShadow = mound.receiveShadow = true; grp.add(mound);
    const bagCols = [0x1a1a1a, 0x2a2a2a, 0xf1f1ee, 0x2f62c8, 0x45924a, 0xd3d0c8];
    for (let k = 0; k < 14; k++) {
      const a = r() * Math.PI * 2, rr = 1 + r() * 0.6;
      const b = new THREE.Mesh(new THREE.IcosahedronGeometry(0.14 + r() * 0.16, 0), mat(bagCols[Math.floor(r() * bagCols.length)], { roughness: 0.6, flatShading: true }));
      b.position.set(Math.cos(a) * rr, 0.08, Math.sin(a) * rr); b.castShadow = true; grp.add(b);
    }
    const stain = new THREE.Mesh(new THREE.CircleGeometry(1.7, 24), new THREE.MeshStandardMaterial({ color: 0x4a4036, roughness: 1, transparent: true, opacity: 0.7, depthWrite: false }));
    stain.rotation.x = -Math.PI / 2; stain.position.y = 0.03; grp.add(stain);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: dot, color: 0xff7a1a, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); glow.position.y = 0.8; glow.visible = false; grp.add(glow);
    grp.position.set(d.p[0], 0.1, d.p[1]);
    grp.userData = { dump: d, glow, mound };
    scene.add(grp);
    return grp;
  });

  // ---------- vehicles with SiltLoop hardware ----------
  const wheelGeo = new THREE.CylinderGeometry(0.48, 0.48, 0.36, 14); wheelGeo.rotateX(Math.PI / 2);
  const wheels = (g, xs, W, r = 0.48) => { for (const x of xs) for (const z of [-W / 2, W / 2]) { const w = new THREE.Mesh(wheelGeo, mat(0x161616, { roughness: 0.9 })); w.scale.setScalar(r / 0.48); w.position.set(x, r, z); g.add(w); } };
  const glass = mat(0x23303b, { metalness: 0.6, roughness: 0.15 });
  const rigMat = mat(0x3a4148, { roughness: 0.5, metalness: 0.4 });
  const violet = new THREE.MeshStandardMaterial({ color: 0x5b4ff5, emissive: 0x5b4ff5, emissiveIntensity: 1.4 });
  const carCols = [0xf4f4f2, 0xc9ccd0, 0x2e3338, 0x8b1e1e, 0x23407a, 0x9ba1a8, 0x6c4a2e, 0xb7b9bc];

  function rigHardware(g, L, W, roofY) {
    const hw = new THREE.Group(); hw.name = 'rig';
    const rearX = -L / 2 + 1.6;
    hw.add(boxM(0.8, 0.55, 0.32, rigMat, rearX - 1.0, 0.95, W / 2 + 0.18));
    hw.add(boxM(0.8, 0.08, 0.34, 0xf28c28, rearX - 1.0, 1.24, W / 2 + 0.18));
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.7, 8), rigMat); tube.position.set(rearX - 0.55, 0.62, W / 2 + 0.18); tube.rotation.z = 0.9; hw.add(tube);
    hw.add(boxM(0.12, 0.12, 0.04, violet, rearX - 0.75, 1.05, W / 2 + 0.35));
    hw.add(boxM(2.4, 0.42, 1.3, 0xf7f7f5, L / 2 - 2.6, roofY + 0.25, 0, { roughness: 0.35 }));
    hw.add(boxM(0.25, 0.3, 1.0, glass, L / 2 - 1.35, roofY + 0.25, 0));
    const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.9, 6), rigMat); ant.position.set(L / 2 - 3.4, roofY + 0.85, 0.3); hw.add(ant);
    hw.add(boxM(0.18, 0.06, 0.18, violet, L / 2 - 3.0, roofY + 0.5, -0.3));
    const ring = new THREE.Mesh(new THREE.RingGeometry(L * 0.62, L * 0.62 + 0.9, 48), new THREE.MeshBasicMaterial({ color: 0x5b4ff5, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.3; hw.add(ring);
    g.add(hw);
    g.userData.rigParts = { wake: new THREE.Vector3(rearX - 1.0, 1.0, W / 2 + 0.2), pod: new THREE.Vector3(L / 2 - 2.6, roofY + 0.5, 0) };
    g.userData.ring = ring;
  }
  function camHardware(g, x, y) {
    const hw = g.getObjectByName('rig');
    hw.add(boxM(0.5, 0.35, 0.45, rigMat, x, y, 0), boxM(0.06, 0.2, 0.3, glass, x + 0.27, y, 0));
    const cone = new THREE.Mesh(new THREE.ConeGeometry(6, 18, 24, 1, true), new THREE.MeshBasicMaterial({ color: 0x5b4ff5, transparent: true, opacity: 0.1, depthWrite: false, side: THREE.DoubleSide }));
    cone.rotation.z = Math.PI / 2; cone.position.set(x + 9.5, y - 1.3, 0); hw.add(cone);
    g.userData.rigParts.cam = new THREE.Vector3(x, y + 0.3, 0);
  }

  // work-proof node: small box with antenna on the roof, a sensor on the brush motor or pump line
  function proofNode(g, x, y, kind, workPos) {
    const pn = new THREE.Group(); pn.name = 'proof';
    pn.add(boxM(0.9, 0.42, 0.62, rigMat, x, y, 0), boxM(0.9, 0.07, 0.64, 0xf28c28, x, y + 0.24, 0), boxM(0.16, 0.08, 0.16, violet, x + 0.3, y + 0.3, 0.18));
    const an = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.9, 6), rigMat); an.position.set(x - 0.35, y + 0.65, 0); pn.add(an);
    const sensor = boxM(0.28, 0.28, 0.28, violet, workPos.x, workPos.y + 0.2, workPos.z); pn.add(sensor);
    const ring = new THREE.Mesh(new THREE.RingGeometry(4.6, 5.3, 40), new THREE.MeshBasicMaterial({ color: 0x5b4ff5, transparent: true, opacity: 0.4, side: THREE.DoubleSide, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.3; pn.add(ring);
    g.add(pn);
    g.userData.rigParts = { proof: new THREE.Vector3(x, y + 0.5, 0), work: workPos.clone() };
    g.userData.ring = ring; g.userData.proofKind = kind;
  }
  // tiny water-spray fan behind the tanker (sprites, no simulation)
  function particlesLite() {
    const grp = new THREE.Group();
    for (let k = 0; k < 10; k++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: dot, color: 0x9fd0ff, transparent: true, opacity: 0.55, depthWrite: false }));
      s.position.set(-3.9 - Math.random() * 1.6, 0.4 + Math.random() * 0.5, (k / 9 - 0.5) * 2.6); s.scale.set(0.9, 0.9, 1);
      grp.add(s);
    }
    grp.visible = false;
    return grp;
  }

  function vehicleMesh(v) {
    const g = new THREE.Group();
    switch (v.type) {
      case 'bus':
        g.add(boxM(11.4, 1.3, 2.5, 0xd2522a, 0, 1.1, 0), boxM(11.4, 1.3, 2.5, 0xf3eee4, 0, 2.4, 0), boxM(11.42, 0.85, 2.52, glass, 0.3, 2.35, 0), boxM(11.4, 0.2, 2.45, 0xe6e1d6, 0, 3.15, 0), boxM(0.06, 1.6, 2.2, glass, 5.71, 2.0, 0));
        wheels(g, [-3.6, 3.8], 2.4, 0.52);
        if (v.hasRig) rigHardware(g, 11.4, 2.5, 3.2);
        break;
      case 'garbage':
        g.add(boxM(2.3, 2.3, 2.4, 0x1f7a3d, 2.55, 1.55, 0), boxM(1.0, 0.9, 2.42, glass, 3.3, 2.05, 0), boxM(4.8, 2.7, 2.4, 0xe8e6e0, -1.2, 1.85, 0), boxM(0.3, 2.7, 2.42, 0x1f7a3d, -3.7, 1.85, 0), boxM(4.8, 0.5, 2.42, 0x1f7a3d, -1.2, 0.7, 0));
        wheels(g, [-2.4, -1.3, 2.6], 2.35);
        if (v.hasRig) { rigHardware(g, 7.2, 2.4, 3.2); camHardware(g, 2.9, 2.95); }
        break;
      case 'dumper': g.add(boxM(2.3, 2.3, 2.4, 0xe0a20c, 2.6, 1.6, 0), boxM(1.0, 0.9, 2.42, glass, 3.3, 2.1, 0), boxM(4.8, 1.7, 2.5, 0x9a6b2f, -1.0, 1.65, 0), boxM(4.4, 0.6, 2.2, 0x8b6b4a, -1.0, 2.7, 0)); wheels(g, [-2.4, -1.2, 2.6], 2.4); break;
      case 'sweeper': {
        // compact road sweeper: white hopper body, blue skirt, cab at the front, yellow side brush
        g.add(boxM(3.4, 2.0, 2.3, 0xf6f6f3, -0.7, 1.55, 0), boxM(1.6, 1.9, 2.3, 0xf6f6f3, 1.8, 1.5, 0), boxM(0.9, 0.9, 2.32, glass, 2.15, 1.95, 0), boxM(5.0, 0.45, 2.34, 0x2f6fde, 0, 0.75, 0), boxM(0.3, 0.3, 0.6, 0xf2b705, 1.6, 2.6, 0));
        const br = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 0.18, 16), mat(0xf2b705)); br.position.set(2.3, 0.15, 1.2); g.add(br); g.userData.brush = br;
        wheels(g, [-1.6, 1.6], 2.3, 0.45);
        proofNode(g, 1.4, 2.65, 'brush', new THREE.Vector3(2.3, 0.4, 1.2));
        break;
      }
      case 'tanker': {
        // water tanker: white cab, blue cylindrical tank, rear spray bar
        g.add(boxM(1.9, 2.3, 2.4, 0xf4f4f1, 3.0, 1.55, 0), boxM(0.9, 0.9, 2.42, glass, 3.55, 2.05, 0), boxM(6.4, 0.3, 1.6, 0x2b2f33, -0.6, 0.85, 0));
        const tank = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.15, 5.6, 20), mat(0x2f78c8, { roughness: 0.35, metalness: 0.2 }));
        tank.rotation.z = Math.PI / 2; tank.position.set(-0.7, 2.15, 0); tank.castShadow = true; g.add(tank);
        g.add(boxM(1.0, 0.25, 0.7, 0x1f5fa8, -0.7, 3.35, 0), boxM(0.15, 0.15, 2.6, 0x555b61, -3.8, 0.75, 0));
        wheels(g, [-2.6, -1.4, 3.0], 2.35);
        const spray = particlesLite(); g.add(spray); g.userData.spray = spray;
        proofNode(g, 3.0, 2.85, 'pump', new THREE.Vector3(-3.6, 1.0, 0));
        break;
      }
      case 'clearance': g.add(boxM(2.2, 2.2, 2.3, 0x3d4b8f, 2.2, 1.5, 0), boxM(4.2, 1.6, 2.3, 0x56609e, -1.0, 1.2, 0)); wheels(g, [-2, 2.2], 2.3); break;
      case 'truck': g.add(boxM(2.2, 2.3, 2.4, 0x2f6fde, 2.6, 1.6, 0), boxM(5, 2.6, 2.4, 0xb9bec4, -1.1, 1.8, 0)); wheels(g, [-2.4, 2.6], 2.4); break;
      case 'bike': g.add(boxM(1.8, 0.6, 0.45, 0x1c1f24, 0, 0.7, 0), boxM(0.45, 0.85, 0.45, carCols[v.color ?? 0], -0.1, 1.35, 0), boxM(0.3, 0.3, 0.3, 0x222222, -0.1, 1.95, 0)); break;
      case 'auto': g.add(boxM(2.6, 1.15, 1.4, 0x2a8a3e, 0, 0.95, 0), boxM(2.0, 0.55, 1.42, 0xf2c230, -0.2, 1.8, 0), boxM(0.5, 0.6, 1.3, glass, 0.95, 1.45, 0)); break;
      default: g.add(boxM(4.2, 1.05, 1.8, carCols[v.color ?? 0], 0, 0.8, 0, { roughness: 0.35, metalness: 0.35 }), boxM(2.2, 0.7, 1.7, glass, -0.2, 1.62, 0)); wheels(g, [-1.35, 1.35], 1.8, 0.36);
    }
    g.userData.v = v;
    scene.add(g);
    return g;
  }
  const vMeshes = fleet.vehicles.map(vehicleMesh);
  const rigMeshes = vMeshes.filter(m => m.userData.v.hasRig);
  const proofMeshes = vMeshes.filter(m => m.userData.v.hasProof);
  const followables = [...rigMeshes, ...proofMeshes];
  const linkMeshes = followables;

  // ---------- platform hub and data links ----------
  const hub = new THREE.Group();
  const hubCore = new THREE.Mesh(new THREE.SphereGeometry(5, 24, 16), new THREE.MeshStandardMaterial({ color: 0x5b4ff5, emissive: 0x5b4ff5, emissiveIntensity: 0.9, roughness: 0.3 }));
  const hubHalo = new THREE.Sprite(new THREE.SpriteMaterial({ map: dot, color: 0x8a80ff, transparent: true, depthWrite: false, opacity: 0.7 })); hubHalo.scale.set(40, 40, 1);
  hub.add(hubCore, hubHalo); hub.position.copy(HUB); scene.add(hub);
  const links = linkMeshes.map(() => {
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(32 * 3), 3));
    const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0x5b4ff5, transparent: true, opacity: 0.35, depthWrite: false }));
    line.frustumCulled = false; scene.add(line);
    const pulses = [0, 0.33, 0.66].map(off => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: dot, color: 0x7b70ff, transparent: true, depthWrite: false })); s.scale.set(4, 4, 1); scene.add(s); return { s, off }; });
    return { line, pulses, curve: new THREE.QuadraticBezierCurve3(new THREE.Vector3(), new THREE.Vector3(), HUB.clone()) };
  });

  // ---------- particles: separate dust and smoke for each world ----------
  const P = { before: { dust: particles(8000, 0xb8a27e), smoke: particles(2500, 0x3d3a36) }, after: { dust: particles(8000, 0xb8a27e), smoke: particles(2500, 0x3d3a36) } };
  for (const k of ['before', 'after']) scene.add(P[k].dust.points, P[k].smoke.points);

  // ---------- labels ----------
  const labelLayer = document.createElement('div'); labelLayer.className = 'twin-labels'; container.appendChild(labelLayer);
  const labels = [];
  const addLabel = (html, cls, pos, opts = {}) => { const el = document.createElement('div'); el.className = `twin-label ${cls}`; el.innerHTML = html; labelLayer.appendChild(el); const L = { el, pos, ...opts }; labels.push(L); return L; };
  for (const g of gateObjs) addLabel('', 'site', () => [g.st.center[0], 26, g.st.center[1]], { far: true, gate: g, name: g.st.source === 'OpenStreetMap' ? 'Construction site' : `Site ${String.fromCharCode(65 + g.st.id)}` });
  for (const p of A.pois.filter(p => /school|college|hospital/.test(p.kind)).slice(0, 16)) addLabel(p.kind === 'hospital' ? 'H' : 'S', `poi poi-${p.kind === 'hospital' ? 'h' : 's'}`, () => [p.x, 5, p.z]);
  rigMeshes.forEach(m => addLabel(m.userData.v.id, 'rig', () => [m.position.x, 9, m.position.z], { world: 'after', hideWhenFollow: true }));
  proofMeshes.forEach(m => addLabel(`${m.userData.v.id} · work-proof`, 'rig', () => [m.position.x, 7.5, m.position.z], { world: 'after', hideWhenFollow: true }));
  addLabel('SiltLoop platform', 'hub', () => [HUB.x, HUB.y + 12, HUB.z], { world: 'after', far: true });
  heapObjs.forEach(h => { h.userData.label = addLabel('', 'heap', () => [h.position.x, 5, h.position.z], { heap: h }); });
  const call = {
    wake: addLabel('', 'callout', () => partPos('wake'), { follow: true }),
    pod: addLabel('', 'callout', () => partPos('pod'), { follow: true }),
    cam: addLabel('', 'callout', () => partPos('cam'), { follow: true }),
    proof: addLabel('', 'callout', () => partPos('proof'), { follow: true }),
    work: addLabel('', 'callout', () => partPos('work'), { follow: true }),
  };
  const lastReading = new Map();
  bus.on('rig', r => lastReading.set(r.id, r));

  // ---------- picking ----------
  const tip = document.createElement('div'); tip.className = 'twin-tip'; container.appendChild(tip);
  const ray = new THREE.Raycaster(), mouse = new THREE.Vector2(); let lastPick = 0;
  renderer.domElement.addEventListener('pointermove', ev => {
    const now = performance.now(); if (now - lastPick < 60) return; lastPick = now;
    const r = renderer.domElement.getBoundingClientRect(), sx = ev.clientX - r.left;
    mouse.set((sx / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(mouse, camera);
    const wk = worldAt(sx / r.width), w = sim.worlds[wk];
    let html = '';
    const hh = ray.intersectObjects(heapObjs.filter(h => h.visible), true)[0];
    if (hh) {
      let o = hh.object; while (o && !o.userData.dump) o = o.parent;
      const d = o.userData.dump, st = w.dumps[d.id];
      html = `<b>Garbage spot ${d.id + 1}</b><div>${Math.round(st.waste)} kg · ${st.age} days</div>${st.burning ? '<div class="bad">Burning</div>' : ''}<div class="muted">${wk === 'after' ? 'With SiltLoop' : 'Today'} · simulated</div>`;
    } else {
      const hit = ray.intersectObject(roads)[0];
      if (hit) {
        const s = A.segs[triSeg[hit.faceIndex]];
        html = `<b>${s.name}</b><div>Silt ${w.silt[s.id].toFixed(1)} g/m² · PM10 ${Math.round(sim.pmOf(wk, s.id))}</div><div class="muted">${wk === 'after' ? 'With SiltLoop' : 'Today'} · simulated</div>`;
      }
    }
    if (html) { tip.innerHTML = html; tip.style.display = 'block'; tip.style.left = `${sx + 14}px`; tip.style.top = `${ev.clientY - r.top + 14}px`; } else tip.style.display = 'none';
  });
  renderer.domElement.addEventListener('pointerleave', () => { tip.style.display = 'none'; });
  renderer.domElement.addEventListener('click', ev => {
    if (mode === 'before') return;
    const r = renderer.domElement.getBoundingClientRect();
    mouse.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(mouse, camera);
    const hit = ray.intersectObjects(followables, true)[0];
    if (hit) { let o = hit.object; while (o && !o.userData.v) o = o.parent; if (o) api.follow(o.userData.v.id); }
  });

  // ---------- colours ----------
  const asphalt = new THREE.Color(0x4c5055), lane = new THREE.Color(0x5b5e62), dirt = new THREE.Color(0xb7955f), tmp = new THREE.Color(), tmp2 = new THREE.Color();
  const ramp = [[50, 0x2fb45a], [80, 0x9bd146], [100, 0xf2c94c], [140, 0xf2994a], [200, 0xe5484d], [300, 0x8e1b1e]];
  const heat = v => { let a = ramp[0], b = ramp.at(-1); for (let i = 1; i < ramp.length; i++) if (v <= ramp[i][0]) { a = ramp[i - 1]; b = ramp[i]; break; } return tmp.setHex(a[1]).lerp(tmp2.setHex(b[1]), Math.max(0, Math.min(1, (v - a[0]) / (b[0] - a[0] || 1)))); };
  function recolor(k) {
    const w = sim.worlds[k], arr = colAttr[k].array, wet = sim.weatherOf(sim.day).rain > 2;
    for (const s of A.segs) {
      if (layer === 'heat') heat(sim.pmOf(k, s.id));
      else { tmp.copy(s.main ? asphalt : lane).lerp(dirt, Math.min(0.92, Math.max(0, (w.silt[s.id] - 1.5) / 8))); if (wet) tmp.multiplyScalar(0.7); }
      const [st, cnt] = segRange[s.id];
      for (let q = st; q < st + cnt; q++) { arr[q * 3] = tmp.r; arr[q * 3 + 1] = tmp.g; arr[q * 3 + 2] = tmp.b; }
    }
    colAttr[k].needsUpdate = true;
  }

  // ---------- per-world application (each half of the split view) ----------
  let t = 0;
  const haze = { before: 0.0006, after: 0.0004 }, pmNow = { before: 100, after: 80 };
  function applyWorld(k) {
    const w = sim.worlds[k], after = k === 'after';
    roadGeom.setAttribute('color', colAttr[k]);
    for (const h of heapObjs) {
      const st = w.dumps[h.userData.dump.id];
      const R = st.waste < 15 ? 0 : 1.6 + Math.sqrt(st.waste) / 6;
      h.visible = R > 0;
      h.scale.set(Math.max(0.001, R), Math.max(0.001, R * (0.7 + Math.min(0.5, st.waste / 900))), Math.max(0.001, R));
      h.userData.glow.visible = st.burning > 0;
      h.userData.mound.material.color.setHex(st.burning > 0 ? 0x8a7a6a : 0xffffff);
    }
    for (const g of gateObjs) {
      const gs = w.gates[g.st.id];
      g.pad.visible = gs.washing;
      const st = gateState(gs);
      g.ring.material.color.setHex(st === 'verified' ? 0x1f9d55 : st === 'fixing' ? 0x5b4ff5 : 0xe5484d);
      g.ring.material.opacity = after ? (st === 'verified' ? 0.55 : st === 'fixing' ? 0.5 : st === 'flagged' ? 0.45 + 0.35 * Math.sin(t * 5) : 0) : 0;
    }
    for (const m of rigMeshes) { const hw = m.getObjectByName('rig'); if (hw) hw.visible = after; }
    for (const m of proofMeshes) { const pn = m.getObjectByName('proof'); if (pn) pn.visible = after; }
    for (const m of vMeshes) { const pn = m.getObjectByName('proof'); if (pn) pn.visible = after; }
    for (const l of links) { l.line.visible = after; for (const p of l.pulses) p.s.visible = after; }
    hub.visible = after;
    for (const kk of ['before', 'after']) { P[kk].dust.points.visible = kk === k; P[kk].smoke.points.visible = kk === k; }
    fog.density = haze[k];
    fog.color.setHex(k === 'before' ? 0xe4d9c6 : 0xe7e4de);
  }
  const worldAt = fx => (mode === 'compare' ? (fx < split ? 'before' : 'after') : mode);
  const gateState = gs => (gs.status === 'verified' ? 'verified' : gs.washing ? 'fixing' : gs.status === 'flagged' || gs.flaggedDay >= 0 ? 'flagged' : 'watch');

  // ---------- follow a rig ----------
  let followId = null, onFollow = null, fly = null;
  const followMesh = () => (followId ? followables.find(m => m.userData.v.id === followId) : null);
  function partPos(part) {
    const m = followMesh(); if (!m || !m.userData.rigParts || !m.userData.rigParts[part]) return null;
    const p = m.userData.rigParts[part].clone(); m.localToWorld(p); return [p.x, p.y, p.z];
  }
  controls.addEventListener('start', () => { if (followId) { followId = null; onFollow && onFollow(null); } fly = null; });

  // ---------- frame ----------
  let colorTimer = 0;
  const v3 = new THREE.Vector3();
  const typeMult = { bus: 2.4, garbage: 2.2, dumper: 3.6, truck: 2.6, sweeper: 0.5, clearance: 1.6, car: 1, auto: 0.8, bike: 0.5 };
  function emitDust(k, dt, wet) {
    const w = sim.worlds[k], D = P[k].dust;
    for (const m of vMeshes) {
      const v = m.userData.v; if (v.hidden) continue;
      const silt = w.silt[v.segId] ?? 0;
      let n = Math.min(30, 0.35 * silt * (typeMult[v.type] ?? 1) * (v.speed / 9)) * (wet ? 0.06 : 1) * dt;
      const cx = Math.cos(v.heading), cz = Math.sin(v.heading);
      while (n > 0) {
        if (rng() < n) { const back = -2.8 - rng() * 2, side = (rng() - 0.5) * 2.2; D.emit(v.x + cx * back - cz * side, 0.5 + rng() * 0.5, v.z + cz * back + cx * side, -cx * 0.9 + (rng() - 0.5) * 0.8 + 0.4, 0.45 + rng() * 0.7, -cz * 0.9 + (rng() - 0.5) * 0.8 + 0.15, 3 + rng() * 3.5, 1.3, 7 + rng() * 6, 0.3 + Math.min(0.3, silt / 90)); }
        n -= 1;
      }
    }
    if (!wet) for (let i = 0; i < 16; i++) {
      const s = A.segs[Math.floor(rng() * A.segs.length)], silt = w.silt[s.id];
      if (silt > 5 && rng() < silt / 60 * (s.main ? 1.4 : 0.8)) { const p = s.pts[Math.floor(rng() * s.pts.length)]; D.emit(p[0] + (rng() - 0.5) * s.width, 1 + rng() * 2, p[1] + (rng() - 0.5) * s.width, 0.6, 0.15, 0.25, 7 + rng() * 5, 6, 18, 0.1 + Math.min(0.14, silt / 250)); }
    }
    for (const h of heapObjs) {
      const st = w.dumps[h.userData.dump.id];
      if (st.burning > 0 && rng() < dt * 40) { const d = h.userData.dump; P[k].smoke.emit(d.p[0] + (rng() - 0.5) * 3, 2.5, d.p[1] + (rng() - 0.5) * 3, 0.8 + (rng() - 0.5), 2.4 + rng() * 1.5, 0.4 + (rng() - 0.5), 8 + rng() * 5, 3, 20 + rng() * 12, 0.5); }
    }
  }

  function update(dt) {
    t += dt;
    const wx = sim.weatherOf(sim.day), wet = wx.rain > 2;
    const hour = sim.hour + sim.minute / 60;
    const dayF = Math.max(0, Math.sin(((hour - 5.6) / 12.8) * Math.PI));
    const light = 0.42 + 0.58 * Math.min(1, dayF * 2);
    const ang = ((hour - 6) / 12) * Math.PI;
    sun.position.set(controls.target.x + Math.cos(ang) * 700, Math.max(160, Math.sin(ang) * 900), controls.target.z + 420);
    sun.target.position.copy(controls.target);
    sun.intensity = 2.7 * light; hemi.intensity = 0.55 + 0.55 * light;
    wallMat.emissiveIntensity = 0.9 * (1 - light) / 0.58;
    streetHeads.material.emissiveIntensity = 2 * (1 - Math.min(1, dayF * 2.5));
    const dusk = 1 - light;
    container.style.background = `linear-gradient(180deg, ${mix('#cdd9e2', '#5d6880', dusk)} 0%, ${mix('#ece4d8', '#c8a98c', dusk)} 58%, ${mix('#e3dccd', '#9c8b78', dusk)} 100%)`;

    for (const m of vMeshes) {
      const v = m.userData.v; m.visible = !v.hidden; if (v.hidden) continue;
      m.position.set(v.x, 0, v.z); m.rotation.y = -v.heading;
      if (m.userData.ring) { const k = 1 + 0.12 * Math.sin(t * 4 + v.s); m.userData.ring.scale.set(k, k, k); }
      if (m.userData.brush) m.userData.brush.rotation.y += dt * (v.sweeping ? 14 : 0.5);
      if (m.userData.spray) { m.userData.spray.visible = !!v.pumpOn; if (v.pumpOn) for (const s of m.userData.spray.children) { s.material.opacity = 0.35 + 0.3 * Math.random(); s.position.x = -3.9 - Math.random() * 1.6; } }
    }
    linkMeshes.forEach((m, i) => {
      const L = links[i];
      L.curve.v0.set(m.position.x, 4, m.position.z); L.curve.v1.set((m.position.x + HUB.x) / 2, HUB.y * 0.95, (m.position.z + HUB.z) / 2); L.curve.v2.copy(HUB);
      const arr = L.line.geometry.attributes.position.array;
      for (let k = 0; k < 32; k++) { L.curve.getPoint(k / 31, v3); arr[k * 3] = v3.x; arr[k * 3 + 1] = v3.y; arr[k * 3 + 2] = v3.z; }
      L.line.geometry.attributes.position.needsUpdate = true;
      for (const p of L.pulses) L.curve.getPoint((t * 0.35 + p.off + i * 0.13) % 1, p.s.position);
    });
    hubHalo.material.opacity = 0.5 + 0.25 * Math.sin(t * 2);

    for (const k of (mode === 'compare' ? ['before', 'after'] : [mode])) emitDust(k, dt, wet);
    for (const k of ['before', 'after']) { P[k].dust.update(dt); P[k].smoke.update(dt); }
    for (const h of heapObjs) h.userData.glow.material.opacity = 0.6 + 0.4 * Math.sin(t * 13 + h.userData.dump.id);

    colorTimer -= dt;
    if (colorTimer <= 0) {
      colorTimer = 0.5;
      for (const k of ['before', 'after']) {
        recolor(k);
        pmNow[k] = sim.summary(k).pmRoadside;
        haze[k] = 0.0002 + Math.max(0, pmNow[k] - 45) * 0.0000062 + (wet ? 0.0002 : 0);
      }
    }

    const fm = followMesh();
    if (fm) {
      const v = fm.userData.v;
      const desired = new THREE.Vector3(v.x - Math.cos(v.heading) * 15 - Math.sin(v.heading) * 11, 15, v.z - Math.sin(v.heading) * 15 + Math.cos(v.heading) * 13);
      camera.position.lerp(desired, Math.min(1, dt * 2.5));
      controls.target.lerp(new THREE.Vector3(v.x, 1.8, v.z), Math.min(1, dt * 4));
    } else if (fly) {
      fly.t += dt * 1000;
      const k = Math.min(1, fly.t / fly.ms), e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      camera.position.lerpVectors(fly.fromPos, fly.toPos, e); controls.target.lerpVectors(fly.fromTgt, fly.toTgt, e);
      if (k >= 1) fly = null;
    }
    // keep the view over the mapped area
    const [hx, hz] = A.meta.halfSize;
    controls.target.x = Math.max(-hx * 1.1, Math.min(hx * 1.1, controls.target.x));
    controls.target.z = Math.max(-hz * 1.1, Math.min(hz * 1.1, controls.target.z));
    controls.target.y = Math.max(0, Math.min(5, controls.target.y));
    controls.update();

    const W = container.clientWidth, H = container.clientHeight;
    if (mode === 'compare') {
      const sx = Math.round(W * split);
      renderer.setScissorTest(true);
      renderer.setScissor(0, 0, sx, H); applyWorld('before'); renderer.render(scene, camera);
      renderer.setScissor(sx, 0, W - sx, H); applyWorld('after'); renderer.render(scene, camera);
      renderer.setScissorTest(false);
    } else { applyWorld(mode); renderer.render(scene, camera); }

    const camDist = camera.position.distanceTo(controls.target);
    for (const L of labels) {
      const p = L.pos(); if (!p) { L.el.style.display = 'none'; continue; }
      v3.set(p[0], p[1], p[2]).project(camera);
      const fx = v3.x * 0.5 + 0.5, wk = worldAt(fx);
      let vis = v3.z < 1 && Math.abs(v3.x) < 1.05 && Math.abs(v3.y) < 1.05;
      if (L.world && wk !== L.world) vis = false;
      if (L.follow) vis = vis && !!followId;
      if (L.hideWhenFollow && followId) vis = false;
      if (!L.far && camDist > 1300) vis = false;
      if (L.gate) {
        const st = gateState(sim.worlds[wk].gates[L.gate.st.id]);
        const txt = wk === 'after' && st !== 'watch' ? `<b>${L.name}</b> · ${{ verified: 'Verified clean', fixing: 'Washing wheels', flagged: 'Flagged' }[st]}` : L.name;
        if (L.el.innerHTML !== txt) L.el.innerHTML = txt;
        L.el.className = `twin-label site ${wk === 'after' ? st : ''}`;
      }
      if (L.heap) {
        const st = sim.worlds[wk].dumps[L.heap.userData.dump.id];
        const flag = wk === 'after' && st.alertDay === sim.day;
        const txt = st.waste < 15 ? '' : st.burning > 0 ? 'Burning' : flag ? 'Dashcam alert' : '';
        if (L.el.textContent !== txt) L.el.textContent = txt;
        L.el.className = `twin-label heap ${st.burning > 0 ? 'burn' : 'flag'}`;
        vis = vis && !!txt;
      }
      L.el.style.display = vis ? 'block' : 'none';
      if (vis) L.el.style.transform = `translate(-50%,-100%) translate(${fx * W}px, ${(-v3.y * 0.5 + 0.5) * H}px)`;
    }
    if (followId) {
      const r = lastReading.get(followId);
      call.wake.el.innerHTML = `<b>Dust rig · rear tyre</b><span>${r ? `Wake ${r.wake} · BG ${r.bg} µg/m³` : 'warming up'}</span>`;
      call.pod.el.innerHTML = `<b>Roof pod · GPS + 4G</b><span>${r ? `${r.speedKmh} km/h · #${r.packet}` : '—'}</span>`;
      const cam = r && r.camDetections && r.camDetections.find(c => !c.falseAlarm);
      call.cam.el.innerHTML = `<b>Dashcam</b><span>${cam ? `Heap · ${cam.conf}` : 'scanning'}</span>`;
      const fv = followMesh()?.userData.v;
      if (fv && fv.hasProof) {
        if (fv.type === 'tanker') {
          call.proof.el.innerHTML = `<b>Work-proof node</b><span>${Math.round(fv.litres).toLocaleString('en-IN')} L logged · GPS</span>`;
          call.work.el.innerHTML = `<b>Pump flow meter</b><span>${fv.pumpOn ? 'Pump ON · spraying' : 'Pump OFF · driving'}</span>`;
        } else {
          call.proof.el.innerHTML = `<b>Work-proof node</b><span>Brush ${fv.sweeping ? 'ON' : 'OFF'} · ${fv.kmVerified.toFixed(1)} km verified</span>`;
          call.work.el.innerHTML = `<b>Brush sensor</b><span>${fv.sweeping ? 'Sweeping' : 'Idle'}</span>`;
        }
      }
    }
  }

  // ---------- camera presets ----------
  const site = A.sites.filter(s => A.segs[s.gateSeg].main).sort((a, b) => Math.hypot(...a.gate) - Math.hypot(...b.gate))[0] || A.sites[0];
  const dumpT = [...A.dumps].sort((a, b) => Math.hypot(...a.p) - Math.hypot(...b.p)).slice(0, 6).sort((a, b) => b.rate - a.rate)[0];
  const presets = {
    overview: { target: [0, 0, 0], offset: [520, 560, 760] },
    road: { target: [site.gate[0], 0, site.gate[1]], offset: [120, 150, 170] },
    dumps: { target: [dumpT.p[0] + 25, 0, dumpT.p[1]], offset: [70, 95, 120] },
    city: { target: [0, 0, 0], offset: [-420, 460, 560] },
  };
  function flyTo(name, ms = 1600) {
    followId = null;
    const p = presets[name] || presets.overview, to = new THREE.Vector3(...p.target);
    fly = { t: 0, ms, fromPos: camera.position.clone(), fromTgt: controls.target.clone(), toTgt: to, toPos: to.clone().add(new THREE.Vector3(...p.offset)) };
  }

  function resize() {
    const w = container.clientWidth, h = container.clientHeight; if (!w || !h) return;
    renderer.setSize(w, h, false); renderer.domElement.style.width = '100%'; renderer.domElement.style.height = '100%';
    camera.aspect = w / h; camera.updateProjectionMatrix();
    const px = h / (2 * Math.tan((camera.fov * Math.PI) / 360));
    for (const k of ['before', 'after']) { P[k].dust.setScale(px); P[k].smoke.setScale(px); }
  }
  new ResizeObserver(resize).observe(container);
  resize(); recolor('before'); recolor('after');

  const api = {
    update,
    setMode(m) { mode = m; if (m === 'before' && followId) api.follow(null); },
    get mode() { return mode; },
    setSplit(f) { split = Math.max(0.05, Math.min(0.95, f)); },
    get split() { return split; },
    setLayer(l) { layer = l; recolor('before'); recolor('after'); },
    get layer() { return layer; },
    flyTo,
    follow(id) {
      followId = id; fly = null;
      const m = followMesh();
      if (m) {
        // jump close to the vehicle so the hardware is visible at once; the chase camera then eases in
        const v = m.userData.v;
        camera.position.set(v.x - Math.cos(v.heading) * 15 - Math.sin(v.heading) * 11, 15, v.z - Math.sin(v.heading) * 15 + Math.cos(v.heading) * 13);
        controls.target.set(v.x, 1.8, v.z);
      }
      onFollow && onFollow(id);
    },
    onFollow(fn) { onFollow = fn; },
    get following() { return followId; },
    rigIds: rigMeshes.map(m => m.userData.v.id),
    proofIds: proofMeshes.map(m => m.userData.v.id),
    resize,
  };
  return api;

  // ================= helpers =================
  function particles(N, hex) {
    const pos = new Float32Array(N * 3), vel = new Float32Array(N * 3), life = new Float32Array(N), max = new Float32Array(N).fill(1);
    const size = new Float32Array(N), s0 = new Float32Array(N), s1 = new Float32Array(N), alpha = new Float32Array(N), a0 = new Float32Array(N);
    for (let i = 0; i < N; i++) pos[i * 3 + 1] = -999;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('size', new THREE.BufferAttribute(size, 1)); g.setAttribute('alpha', new THREE.BufferAttribute(alpha, 1));
    const m = new THREE.ShaderMaterial({
      uniforms: { uPx: { value: 500 }, uColor: { value: new THREE.Color(hex) }, uMap: { value: dot } },
      vertexShader: `attribute float size; attribute float alpha; varying float vA; uniform float uPx;
        void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0); gl_PointSize = min(600.0, size * uPx / -mv.z); gl_Position = projectionMatrix * mv; vA = alpha; }`,
      fragmentShader: `uniform vec3 uColor; uniform sampler2D uMap; varying float vA;
        void main(){
          vec4 t = texture2D(uMap, gl_PointCoord);
          gl_FragColor = vec4(uColor, t.a * vA);
          #include <colorspace_fragment>
        }`,
      transparent: true, depthWrite: false,
    });
    const points = new THREE.Points(g, m); points.frustumCulled = false;
    let head = 0;
    return {
      points,
      setScale(px) { m.uniforms.uPx.value = px; },
      emit(x, y, z, vx, vy, vz, l, sa, sb, al) { const i = head; head = (head + 1) % N; pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z; vel[i * 3] = vx; vel[i * 3 + 1] = vy; vel[i * 3 + 2] = vz; life[i] = 0; max[i] = l; s0[i] = sa; s1[i] = sb; a0[i] = al; },
      update(dt) {
        for (let i = 0; i < N; i++) {
          if (pos[i * 3 + 1] < -900) continue;
          life[i] += dt; const k = life[i] / max[i];
          if (k >= 1) { pos[i * 3 + 1] = -999; alpha[i] = 0; continue; }
          pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt; vel[i * 3 + 1] *= 0.985;
          size[i] = s0[i] + (s1[i] - s0[i]) * Math.sqrt(k); alpha[i] = a0[i] * (k < 0.15 ? k / 0.15 : 1 - (k - 0.15) / 0.85);
        }
        g.attributes.position.needsUpdate = g.attributes.size.needsUpdate = g.attributes.alpha.needsUpdate = true;
      },
    };
  }
  function meshFrom(pos, material, receive) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(pos.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    const m = new THREE.Mesh(g, material); m.receiveShadow = !!receive; return m;
  }
  function meshFrom2(d, material) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(d.pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(d.col, 3));
    if (d.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(d.uv, 2));
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, material); m.castShadow = m.receiveShadow = true; return m;
  }
}

function mix(a, b, t) {
  const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
  const c = [16, 8, 0].map(s => Math.round(((pa >> s) & 255) * (1 - t) + ((pb >> s) & 255) * t));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}
function lerp2(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; }
function pointAt(pts, s) {
  let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    if (acc + d >= s || i === pts.length - 1) { const t = d ? Math.min(1, (s - acc) / d) : 0; return { p: lerp2(pts[i - 1], pts[i], t), dir: Math.atan2(pts[i][1] - pts[i - 1][1], pts[i][0] - pts[i - 1][0]) }; }
    acc += d;
  }
  return { p: pts[0], dir: 0 };
}
// counter-clockwise from above so faces point up (+Y)
function ribbon(pts, width, y, out) {
  const n = pts.length; if (n < 2) return;
  const L = [], R = [];
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
    let dx = b[0] - a[0], dz = b[1] - a[1]; const len = Math.hypot(dx, dz) || 1; dx /= len; dz /= len;
    const h = width / 2; L.push([pts[i][0] - dz * h, pts[i][1] + dx * h]); R.push([pts[i][0] + dz * h, pts[i][1] - dx * h]);
  }
  for (let i = 0; i < n - 1; i++) {
    out.push(L[i][0], y, L[i][1], L[i + 1][0], y, L[i + 1][1], R[i][0], y, R[i][1]);
    out.push(R[i][0], y, R[i][1], L[i + 1][0], y, L[i + 1][1], R[i + 1][0], y, R[i + 1][1]);
  }
}
function disc(p, r, y, out, seg = 12) {
  for (let k = 0; k < seg; k++) {
    const a0 = (k / seg) * Math.PI * 2, a1 = ((k + 1) / seg) * Math.PI * 2;
    out.push(p[0], y, p[1], p[0] + Math.cos(a1) * r, y, p[1] + Math.sin(a1) * r, p[0] + Math.cos(a0) * r, y, p[1] + Math.sin(a0) * r);
  }
}
function cleanPoly(pts) { const o = pts.slice(); if (o.length > 2 && o[0][0] === o.at(-1)[0] && o[0][1] === o.at(-1)[1]) o.pop(); return o; }
function centroid(pts) { let x = 0, z = 0; for (const p of pts) { x += p[0]; z += p[1]; } return [x / pts.length, z / pts.length]; }
function shapeGeom(pts) { const p = cleanPoly(pts); if (p.length < 3) return null; const g = new THREE.ShapeGeometry(new THREE.Shape(p.map(q => new THREE.Vector2(q[0], -q[1])))); g.rotateX(-Math.PI / 2); return g; }
function polyArea(pts) { let a = 0; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) a += (pts[j][0] + pts[i][0]) * (pts[j][1] - pts[i][1]); return a / 2; }
function bbox(pts) { let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const p of pts) { a = Math.min(a, p[0]); b = Math.min(b, p[1]); c = Math.max(c, p[0]); d = Math.max(d, p[1]); } return [a, b, c, d]; }
function pointInPoly(p, poly) { let ins = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const xi = poly[i][0], zi = poly[i][1], xj = poly[j][0], zj = poly[j][1]; if ((zi > p[1]) !== (zj > p[1]) && p[0] < ((xj - xi) * (p[1] - zi)) / (zj - zi) + xi) ins = !ins; } return ins; }
