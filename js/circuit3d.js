// Dust Box 3D circuit: a true-to-wiring breadboard model. Units are millimetres.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const canvas = document.getElementById('c3');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene(); scene.background = new THREE.Color(0xf3f1ec);
const camera = new THREE.PerspectiveCamera(38, 1, 1, 2000);
const controls = new OrbitControls(camera, canvas); controls.enableDamping = true; controls.target.set(0, 5, 0);
scene.add(new THREE.HemisphereLight(0xffffff, 0xcfd8d3, 0.9));
const sun = new THREE.DirectionalLight(0xffffff, 1.4); sun.position.set(120, 220, 160); sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -220, right: 220, top: 160, bottom: -160, near: 10, far: 700 }); scene.add(sun);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), new THREE.ShadowMaterial({ opacity: 0.16 })); ground.rotation.x = -Math.PI / 2; ground.position.y = -8.6; ground.receiveShadow = true; scene.add(ground);
const desk = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), new THREE.MeshStandardMaterial({ color: 0xece8df, roughness: 1 })); desk.rotation.x = -Math.PI / 2; desk.position.y = -8.7; scene.add(desk);

// ---------- breadboard geometry: 63 columns, rows a-e / f-j, two rails each side ----------
const PITCH = 2.54, COLS = 63, BB = { L: 165, W: 55, T: 8.5 };
const colX = c => -((COLS - 1) / 2) * PITCH + (c - 1) * PITCH;
const ROWZ = { a: -13.97, b: -11.43, c: -8.89, d: -6.35, e: -3.81, f: 3.81, g: 6.35, h: 8.89, i: 11.43, j: 13.97 };
const RAILZ = { 'top+': 19.05, 'top-': 21.59, 'bot+': -19.05, 'bot-': -21.59 };
const hole = (c, r) => new THREE.Vector3(colX(c), 0, ROWZ[r]);
const rail = (name, c) => new THREE.Vector3(colX(c), 0, RAILZ[name]);

function breadboardTexture() {
  const px = 10, cv = document.createElement('canvas'); cv.width = BB.L * px; cv.height = BB.W * px; const g = cv.getContext('2d');
  g.fillStyle = '#f7f6f1'; g.fillRect(0, 0, cv.width, cv.height);
  const X = x => (x + BB.L / 2) * px, Z = z => (z + BB.W / 2) * px;
  g.fillStyle = '#e4e2da'; g.fillRect(0, Z(-2.2), cv.width, 4.4 * px);           // centre channel
  g.strokeStyle = '#d33'; g.lineWidth = 1.6 * px; [RAILZ['top+'], RAILZ['bot+']].forEach(z => { g.beginPath(); g.moveTo(X(colX(2)), Z(z + 1.7)); g.lineTo(X(colX(62)), Z(z + 1.7)); g.stroke(); });
  g.strokeStyle = '#2a62c8'; [RAILZ['top-'], RAILZ['bot-']].forEach(z => { g.beginPath(); g.moveTo(X(colX(2)), Z(z - 1.7)); g.lineTo(X(colX(62)), Z(z - 1.7)); g.stroke(); });
  g.fillStyle = '#4a4a46';
  for (let c = 1; c <= COLS; c++) {
    for (const r of Object.keys(ROWZ)) { g.beginPath(); g.arc(X(colX(c)), Z(ROWZ[r]), 0.55 * px, 0, 7); g.fill(); }
    if (c >= 2 && c <= 62 && (c - 2) % 6 !== 5) for (const k of Object.keys(RAILZ)) { g.beginPath(); g.arc(X(colX(c)), Z(RAILZ[k]), 0.55 * px, 0, 7); g.fill(); }
  }
  g.fillStyle = '#8c8c86'; g.font = `${1.9 * px}px Arial`; g.textAlign = 'center';
  for (let c = 1; c <= COLS; c += 5) { g.fillText(c, X(colX(c)), Z(-16.5)); g.fillText(c, X(colX(c)), Z(17.2)); }
  g.textAlign = 'left'; for (const r of Object.keys(ROWZ)) { g.fillText(r, X(-81), Z(ROWZ[r]) + 0.7 * px); g.fillText(r, X(79), Z(ROWZ[r]) + 0.7 * px); }
  const t = new THREE.CanvasTexture(cv); t.anisotropy = 8; return t;
}
const board = new THREE.Mesh(new THREE.BoxGeometry(BB.L, BB.T, BB.W), [1, 1, 1, 1, 1, 1].map(() => new THREE.MeshStandardMaterial({ color: 0xf1efe9, roughness: 0.9 })));
board.material[2] = new THREE.MeshStandardMaterial({ map: breadboardTexture(), roughness: 0.85 });
board.position.y = -BB.T / 2; board.castShadow = board.receiveShadow = true; scene.add(board);

// ---------- helpers ----------
const parts = []; // { group, name, pins: [[pin, where]] }
const mat = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: o.r ?? 0.6, metalness: o.m ?? 0.05 });
function box(w, h, d, c, x, y, z, o = {}) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(c, o)); m.position.set(x, y + h / 2, z); m.castShadow = m.receiveShadow = true; return m; }
function cyl(r, h, c, x, y, z, o = {}) { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 24), mat(c, o)); m.position.set(x, y + h / 2, z); m.castShadow = true; return m; }
function label(text, x, y, z, scale = 1) {
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 96; const g = cv.getContext('2d');
  g.fillStyle = 'rgba(19,66,56,.92)'; g.beginPath(); g.roundRect(0, 0, 512, 96, 28); g.fill();
  g.fillStyle = '#fff'; g.font = '600 40px Inter, Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 256, 50);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), depthTest: false })); sp.scale.set(32 * scale, 6 * scale, 1); sp.position.set(x, y, z); return sp;
}
function headerPins(g, c0, n, r, y0 = 0) { for (let i = 0; i < n; i++) g.add(cyl(0.3, y0 + 1, 0xd4af37, colX(c0 + i), -0.5, ROWZ[r], { m: 0.8, r: 0.3 })); }
// ---------- wires ----------
const wires = [];
function addWire(a, b, color, radius = 0.55, lift = null) {
  const d = a.distanceTo(b); const h = lift ?? (6 + d * 0.09);
  const pts = [a, a.clone().add(new THREE.Vector3(0, h * 0.8, 0)), a.clone().lerp(b, 0.5).add(new THREE.Vector3(0, h, 0)), b.clone().add(new THREE.Vector3(0, h * 0.8, 0)), b];
  const curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.6);
  const m = new THREE.Mesh(new THREE.TubeGeometry(curve, 40, radius, 10, false), new THREE.MeshStandardMaterial({ color, roughness: 0.55 })); m.castShadow = true;
  scene.add(m); wires.push(m); return m;
}
function register(group, name, pins, where) { group.userData.part = { name, pins, where }; parts.push(group); scene.add(group); }

// ---------- ESP32 DevKit V1 (30-pin) across the channel: pins in rows b and j, columns 3-17 ----------
{
  const g = new THREE.Group(); const x0 = colX(10), z0 = (ROWZ.b + ROWZ.j) / 2;
  const pcb = box(54, 1.6, 28.5, 0x1b1b1f, x0, 9.4, z0); g.add(pcb);
  g.add(box(18, 3.2, 25.4, 0xd9dde2, x0 - 15, 11, z0, { m: 0.7, r: 0.35 }));           // WROOM-32 can
  g.add(box(6, 0.4, 20, 0x2c2f33, x0 - 25, 11, z0));                                       // antenna area
  g.add(box(7.5, 2.8, 5.6, 0xb8bcc2, x0 + 24, 11, z0, { m: 0.8, r: 0.3 }));              // micro-USB
  g.add(box(4, 1, 4, 0x3a3a3a, x0 + 8, 11, z0 + 6)); g.add(box(4, 1, 4, 0x3a3a3a, x0 + 8, 11, z0 - 6)); // buttons
  g.add(box(2, 0.6, 1.2, 0xff3b30, x0 + 2, 11, z0 + 8)); const bl = box(2, 0.6, 1.2, 0x3b82f6, x0 + 6, 11, z0 + 8); bl.material.emissive = new THREE.Color(0x1d4ed8); bl.material.emissiveIntensity = 0; g.add(bl); window.__c3led = bl;
  headerPins(g, 3, 15, 'b', 9.4); headerPins(g, 3, 15, 'j', 9.4);
  g.add(label('U1 ESP32 DevKit V1', x0, 24, z0));
  register(g, 'U1 · ESP32 DevKit V1 (30-pin)', [['3V3', 'DHT22 VCC'], ['GND', 'rails'], ['D4', 'PMS SET'], ['D16', 'PMS TX'], ['D17', 'PMS RX'], ['D5/18/19/23', 'microSD CS/SCK/MISO/MOSI'], ['D21', 'DHT22 DATA'], ['D26/D27', 'GPS TX/RX'], ['VIN', '5 V rail'], ['D2', 'blue LED (on board)']], 'columns 3-17, straddling the channel, USB at the right');
}
const ESP_J = { '3V3': 3, GND_j: 4, D15: 5, D2: 6, D4: 7, D16: 8, D17: 9, D5: 10, D18: 11, D19: 12, D21: 13, RX0: 14, TX0: 15, D22: 16, D23: 17 };
const ESP_B = { VIN: 3, GND_b: 4, D13: 5, D12: 6, D14: 7, D27: 8, D26: 9, D25: 10, D33: 11, D32: 12, D35: 13, D34: 14, VN: 15, VP: 16, EN: 17 };

// ---------- PMS5003 breakout adapter (8 pins, row j, columns 22-29) and the sensor itself behind the board ----------
{
  const g = new THREE.Group(); const x0 = colX(25.5);
  g.add(box(22, 1.6, 14, 0x1d6b3a, x0, 2, ROWZ.j + 5)); headerPins(g, 22, 8, 'j', 2);
  const con = box(16, 3, 4, 0xf2f2f2, x0, 3.6, ROWZ.j + 10); g.add(con);
  // the sensor: metal box 50 x 38 x 21 sitting behind the board
  const sx = colX(12), sz = 60; const body = box(50, 21, 38, 0xe3e6ea, sx, 0, sz, { m: 0.45, r: 0.4 }); body.position.y = -8.7 + 10.5; g.add(body);
  const fan = cyl(9, 0.6, 0x2a2a2a, sx - 14, 12.2 - 8.7, sz); g.add(fan); g.add(box(10, 0.6, 3, 0x2a2a2a, sx + 14, 12.2 - 8.7, sz - 12));
  g.add(box(8, 3, 2, 0xf2f2f2, sx + 21, -8.7 + 12, sz - 17));
  // 8-wire cable from the sensor connector to the breakout
  const cols = ['#d8232a', '#111', '#1f5fd0', '#1f8a3a', '#b58b00', '#999', '#999', '#999'];
  for (let i = 0; i < 8; i++) addWire(new THREE.Vector3(sx + 17 + i * 0.9, 4.5, sz - 18), new THREE.Vector3(colX(22 + i), 5.5, ROWZ.j + 10), cols[i], 0.35, 14);
  g.add(label('J1 PMS5003 dust sensor', sx, 24, sz)); g.add(label('breakout', x0, 10, ROWZ.j + 5, 0.55));
  register(g, 'J1 · PMS5003 wake sensor + breakout adapter', [['VCC', '5 V rail'], ['GND', 'GND rail'], ['SET', 'D4'], ['RX', 'D17'], ['TX', 'D16'], ['RESET/NC', 'open']], 'breakout columns 22-29 row j; sensor behind the board, intake facing the tyre');
}
// ---------- DHT22 module (3 pins row j, columns 33-35) ----------
{
  const g = new THREE.Group(); const x0 = colX(34);
  g.add(box(14, 1.6, 16, 0x1d4ed8, x0, 2, ROWZ.j + 6)); headerPins(g, 33, 3, 'j', 2);
  g.add(box(15, 8, 6, 0xf4f4f4, x0, 3.6, ROWZ.j + 11)); for (let i = 0; i < 4; i++) g.add(box(2, 6, 0.4, 0xd6d6d6, x0 - 5 + i * 3.3, 4.5, ROWZ.j + 8));
  g.add(label('U4 DHT22', x0, 18, ROWZ.j + 8, 0.7));
  register(g, 'U4 · DHT22 temperature + humidity', [['VCC', '3V3 (orange)'], ['DATA', 'D21 (violet)'], ['GND', 'GND rail']], 'columns 33-35 row j');
}
// ---------- NEO-6M GPS (4 pins row b, columns 36-39) with ceramic antenna ----------
{
  const g = new THREE.Group(); const x0 = colX(37.5);
  g.add(box(26, 1.6, 36, 0x1d4ed8, x0 + 5, 2, ROWZ.b - 14)); headerPins(g, 36, 4, 'b', 2);
  g.add(box(10, 2, 10, 0xc9ccd1, x0 + 5, 3.6, ROWZ.b - 10, { m: 0.6 })); g.add(box(25, 6, 25, 0xe9dfc4, x0 + 5, 3.6, ROWZ.b - 24));
  g.add(label('U3 NEO-6M GPS', x0 + 5, 20, ROWZ.b - 20, 0.8));
  register(g, 'U3 · NEO-6M GPS', [['VCC', '5 V rail'], ['GND', 'GND rail'], ['TX', 'D26 (gold)'], ['RX', 'D27 (green)']], 'columns 36-39 row b, antenna hanging over the bottom rails');
}
// ---------- microSD module (6 pins row j, columns 44-49) ----------
{
  const g = new THREE.Group(); const x0 = colX(46.5);
  g.add(box(24, 1.6, 42, 0x1d4ed8, x0, 2, ROWZ.j + 18)); headerPins(g, 44, 6, 'j', 2);
  g.add(box(16, 3, 18, 0xb8bcc2, x0, 3.6, ROWZ.j + 24, { m: 0.7 })); g.add(box(5, 1.5, 3, 0x222, x0 - 7, 3.6, ROWZ.j + 10));
  g.add(label('U5 microSD (to buy)', x0, 20, ROWZ.j + 22, 0.8));
  register(g, 'U5 · microSD module (5 V type) — still to buy', [['GND', 'GND rail'], ['VCC', '5 V rail'], ['MISO', 'D19'], ['MOSI', 'D23'], ['SCK', 'D18'], ['CS', 'D5']], 'columns 44-49 row j. Firmware HAVE_SD 0 until fitted');
}
// ---------- capacitors C1 470 µF (cols 55-56) and C3 100 µF (cols 59-60), row f ----------
function capacitor(c, labelText, h, r) {
  const g = new THREE.Group(); const x0 = colX(c + 0.5);
  g.add(cyl(r, h, 0x1c1c1c, x0, 2.5, ROWZ.f)); g.add(box(2 * r * 0.4, h * 0.9, 0.2, 0xd0d0d0, x0 - r * 0.6, 3, ROWZ.f + r));
  g.add(cyl(0.3, 2.5, 0xb0b0b0, colX(c), 0, ROWZ.f, { m: 0.8 })); g.add(cyl(0.3, 2.5, 0xb0b0b0, colX(c + 1), 0, ROWZ.f, { m: 0.8 }));
  g.add(label(labelText, x0, h + 8, ROWZ.f, 0.6)); return g;
}
register(capacitor(55, 'C1 470 µF', 14, 4.5), 'C1 · 470 µF 16 V (to buy)', [['+', '5 V rail (col 55)'], ['−', 'GND rail (col 56)']], 'bulk capacitor at the 5 V entry');
register(capacitor(59, 'C3 100 µF', 10, 3.2), 'C3 · 100 µF 10 V (to buy)', [['+', '5 V rail (col 59)'], ['−', 'GND rail (col 60)']], 'fan-surge capacitor near the PMS5003 VCC');

// ---------- ESP32-CAM on its base board, off the right end ----------
{
  const g = new THREE.Group(); const x0 = 130, z0 = 0;
  g.add(box(27, 1.6, 48, 0x1b1b1f, x0, -8.6, z0)); g.add(box(7.5, 2.8, 5.6, 0xb8bcc2, x0, -7, z0 + 23, { m: 0.8 }));
  g.add(box(27, 1.6, 40, 0x1b1b1f, x0, 1, z0 - 2)); g.add(box(16, 3, 16, 0xd9dde2, x0, 2.6, z0 - 12, { m: 0.7, r: 0.35 }));
  g.add(cyl(4, 5, 0x222, x0, 2.6, z0 + 6)); g.add(cyl(2.2, 1, 0x4466aa, x0, 7.6, z0 + 6, { m: 0.4, r: 0.2 })); const fl = box(3, 0.6, 3, 0xffffff, x0 + 9, 2.6, z0 + 6); fl.material.emissive = new THREE.Color(0xffffff); fl.material.emissiveIntensity = 0; g.add(fl); window.__c3flash = fl;
  g.add(box(10, 2, 12, 0xb8bcc2, x0, 2.6, z0 + 16, { m: 0.6 }));
  g.add(label('U6 ESP32-CAM + base', x0, 22, z0));
  register(g, 'U6 · ESP32-CAM (OV2640) on ESP32-CAM-MB base', [['5V', '5 V rail (red)'], ['GND', 'GND rail (black)'], ['IO13', 'D25 photo trigger (magenta)'], ['USB', 'base micro-USB: programming only']], 'off the board; Wi-Fi stream, powered from the rails');
}
// ---------- power bank, off the left end ----------
{
  const g = new THREE.Group(); const x0 = -135, z0 = -5;
  g.add(box(28, 14, 70, 0x2b2b2b, x0, -8.6, z0, { r: 0.5 })); g.add(box(8, 3, 4, 0xb8bcc2, x0, 5.4, z0 + 35, { m: 0.8 }));
  g.add(label('Power bank 5 V 2 A', x0, 20, z0));
  register(g, 'Power bank · 5 V 2 A (USB-A, cable cut)', [['red', 'top + rail, column 1'], ['black', 'top − rail, column 1']], 'the ONLY supply while on the bench. Never together with the ESP32 USB. Not the 14500 battery holder.');
}

const C = { v5: 0xd8232a, gnd: 0x151515, v33: 0xf28c28, tx: 0xd4a800, rx: 0x1f8a3a, set: 0x1f5fd0, data: 0x8e44ad, spi: 0x7a7a7a, spi2: 0x18a0c8 };
const W = [ // [from, to, colour, description]
  [hole(ESP_B.VIN, 'a'), rail('bot+', 3), C.v5, 'VIN ← 5 V rail'],
  [hole(ESP_B.GND_b, 'a'), rail('bot-', 4), C.gnd, 'GND → GND rail'],
  [hole(ESP_J.GND_j, 'i'), rail('top-', 4), C.gnd, 'GND → GND rail (top)'],
  [hole(ESP_J['3V3'], 'i'), hole(33, 'i'), C.v33, '3V3 → DHT22 VCC'],
  [hole(ESP_J.D21, 'h'), hole(34, 'i'), C.data, 'D21 ↔ DHT22 DATA'],
  [hole(35, 'i'), rail('top-', 35), C.gnd, 'DHT22 GND'],
  [hole(ESP_J.D4, 'i'), hole(24, 'i'), C.set, 'D4 → PMS SET'],
  [hole(ESP_J.D16, 'h'), hole(26, 'h'), C.tx, 'D16 ← PMS TX'],
  [hole(ESP_J.D17, 'g'), hole(25, 'g'), C.rx, 'D17 → PMS RX'],
  [hole(22, 'f'), rail('top+', 22), C.v5, 'PMS VCC ← 5 V'],
  [hole(23, 'f'), rail('top-', 23), C.gnd, 'PMS GND'],
  [hole(ESP_B.D26, 'a'), hole(38, 'a'), C.tx, 'D26 ← GPS TX'],
  [hole(ESP_B.D27, 'a'), hole(39, 'a'), C.rx, 'D27 → GPS RX'],
  [hole(36, 'a'), rail('bot+', 36), C.v5, 'GPS VCC ← 5 V'],
  [hole(37, 'a'), rail('bot-', 37), C.gnd, 'GPS GND'],
  [hole(ESP_J.D19, 'f'), hole(46, 'h'), C.spi2, 'D19 ← SD MISO'],
  [hole(ESP_J.D23, 'i'), hole(47, 'i'), C.spi, 'D23 → SD MOSI'],
  [hole(ESP_J.D18, 'g'), hole(48, 'g'), C.spi, 'D18 → SD SCK'],
  [hole(ESP_J.D5, 'f'), hole(49, 'f'), C.spi2, 'D5 → SD CS'],
  [hole(44, 'f'), rail('top-', 44), C.gnd, 'SD GND'],
  [hole(45, 'g'), rail('top+', 45), C.v5, 'SD VCC ← 5 V'],
  [hole(55, 'g'), rail('top+', 55), C.v5, 'C1 + → 5 V'], [hole(56, 'g'), rail('top-', 56), C.gnd, 'C1 − → GND'],
  [hole(59, 'g'), rail('top+', 59), C.v5, 'C3 + → 5 V'], [hole(60, 'g'), rail('top-', 60), C.gnd, 'C3 − → GND'],
  [rail('top+', 61), rail('bot+', 61), C.v5, 'rail bridge 5 V'], [rail('top-', 62), rail('bot-', 62), C.gnd, 'rail bridge GND'],
  [new THREE.Vector3(-131, 5.5, 30), rail('top+', 2), C.v5, 'power bank + → 5 V rail'],
  [new THREE.Vector3(-131, 5.5, 32), rail('top-', 2), C.gnd, 'power bank − → GND rail'],
  [new THREE.Vector3(118, 2, -14), rail('bot+', 58), C.v5, 'CAM 5V ← 5 V rail'],
  [new THREE.Vector3(118, 2, -11), rail('bot-', 57), C.gnd, 'CAM GND'],
  [hole(ESP_B.D25, 'a'), new THREE.Vector3(118, 2, -5), 0xd0218f, 'D25 -> CAM IO13 photo trigger'],
];
W.forEach(([a, b, c, d]) => { const m = addWire(a, b, c); m.userData.wire = d; });

// ---------- UI: legend, parts, hover ----------
document.getElementById('legend').innerHTML = [['5 V', C.v5], ['GND', C.gnd], ['3.3 V', C.v33], ['TX (sensor → ESP32)', C.tx], ['RX (ESP32 → sensor)', C.rx], ['SET', C.set], ['DHT22 data', C.data], ['SPI (microSD)', C.spi], ['Photo trigger', 0xd0218f]].map(([t, c]) => `<div><i style="background:#${c.toString(16).padStart(6, '0')}"></i>${t}</div>`).join('');
document.getElementById('parts').innerHTML = '<b>Parts</b>' + ['<span class="ok">ESP32 DevKit V1, 30-pin</span>', '<span class="ok">PMS5003 dust sensor ×1 (+ breakout)</span>', '<span class="ok">DHT22 module</span>', '<span class="ok">NEO-6M GPS</span>', '<span class="ok">ESP32-CAM + base board</span>', '<span class="ok">Breadboard, jumpers</span>', '<span class="todo">microSD module + card</span>', '<span class="todo">470 µF + 100 µF capacitors</span>', '<span class="todo">Power bank 5 V 2 A</span>'].join('<br>');
const info = document.getElementById('info'); const ray = new THREE.Raycaster(); const mouse = new THREE.Vector2(-9, -9);
canvas.addEventListener('pointermove', e => { mouse.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); });
let hovered = null;
function pick() {
  ray.setFromCamera(mouse, camera);
  const hit = ray.intersectObjects([...parts, ...wires], true)[0];
  let o = hit?.object; while (o && !o.userData.part && !o.userData.wire) o = o.parent;
  if (o === hovered) return; hovered = o;
  if (!o) { info.innerHTML = '<span class="hint">Hover a board or wire…</span>'; return; }
  if (o.userData.wire) { info.innerHTML = `<h2>Wire</h2><div>${o.userData.wire}</div>`; return; }
  const p = o.userData.part; info.innerHTML = `<h2>${p.name}</h2><table>${p.pins.map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join('')}</table><div class="hint" style="margin-top:4px">${p.where}</div>`;
}

// ---------- views ----------
const VIEWS = { iso: [[170, 165, 235], [0, 5, 10]], top: [[0, 300, 1], [0, 0, 0]], esp: [[-20, 60, 70], [colX(10), 6, 0]], pms: [[20, 70, 140], [colX(18), 5, 40]], cam: [[170, 60, 70], [130, 2, 0]] };
function setView(v) { const [p, t] = VIEWS[v]; camera.position.set(...p); controls.target.set(...t); controls.update(); }
document.querySelectorAll('.views button').forEach(b => b.onclick = () => setView(b.dataset.v));
setView('iso');
function resize() { const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();
renderer.setAnimationLoop(() => { controls.update(); pick(); renderer.render(scene, camera); });

// ======================= BENCH SIMULATOR: the firmware logic in JavaScript, driving the 3D LEDs =======================
const $ = id => document.getElementById(id);
const S = { run: true, speed: 1, t: 0, lastRec: -10, lastBlink: 0, blinkGap: 1000, ledOn: false, lon: 73.7652, lat: 18.5979, shots: 0, rows: [], camUntil: 0 };
const PERIOD = 10, WET_RH = 85, PHOTO_DELTA = 150;
const ctl = { wake: $('sWake'), back: $('sBack'), rh: $('sRh'), fix: $('sFix'), spd: $('sSpd') };
const out = { wake: $('vWake'), back: $('vBack'), rh: $('vRh'), spd: $('vSpd') };
const mon = $('mon'); const camCv = $('camCv'); const cg = camCv.getContext('2d');
function log(line) { const d = document.createElement('div'); d.textContent = line; if (line.startsWith('#')) d.className = 'note'; mon.appendChild(d); while (mon.childElementCount > 60) mon.firstChild.remove(); mon.scrollTop = mon.scrollHeight; }
function record() {
  const wake = +ctl.wake.value, back = +ctl.back.value, rh = +ctl.rh.value, fix = ctl.fix.checked;
  const delta = Math.max(0, wake - back), wet = rh >= WET_RH;
  const lat = fix ? S.lat : 0, lon = fix ? S.lon : 0;
  const line = `${Math.round(S.t)},${lat.toFixed(5)},${lon.toFixed(5)},${fix ? 1 : 0},${wake},${back},${delta},${Math.round(wake / 3)},${rh.toFixed(1)},31.0,${wet ? 1 : 0}`;
  log(line); S.rows.push(line);
  S.blinkGap = wet ? 0 : Math.min(1000, Math.max(200, 1000 - delta * 4));
  $('kDelta').textContent = delta; $('kState').textContent = wet ? 'WET · scoring paused' : delta >= PHOTO_DELTA ? 'DUSTY · photo' : delta > 60 ? 'dusty' : 'clean';
  $('kState').className = wet ? 'k wet' : delta >= PHOTO_DELTA ? 'k hot' : 'k';
  if (!wet && delta >= PHOTO_DELTA) { log('# photo trigger -> ESP32-CAM'); takePhoto(delta, lat, lon, fix); }
}
function takePhoto(delta, lat, lon, fix) {
  S.shots++; S.camUntil = S.t + 0.3; if (window.__c3flash) window.__c3flash.material.emissiveIntensity = 3;
  const w = camCv.width, h = camCv.height;
  const sky = cg.createLinearGradient(0, 0, 0, h * 0.5); sky.addColorStop(0, '#9fc3e6'); sky.addColorStop(1, '#e8e2d4'); cg.fillStyle = sky; cg.fillRect(0, 0, w, h);
  cg.fillStyle = '#4b5a3a'; cg.fillRect(0, h * 0.42, w, h * 0.1);
  cg.fillStyle = '#6c6a66'; cg.beginPath(); cg.moveTo(0, h); cg.lineTo(w, h); cg.lineTo(w * 0.62, h * 0.5); cg.lineTo(w * 0.38, h * 0.5); cg.fill();
  cg.fillStyle = '#b9a884'; cg.beginPath(); cg.moveTo(0, h); cg.lineTo(w * 0.38, h * 0.5); cg.lineTo(w * 0.3, h * 0.5); cg.lineTo(0, h * 0.7); cg.fill();
  cg.strokeStyle = '#eee'; cg.setLineDash([12, 14]); cg.lineWidth = 2; cg.beginPath(); cg.moveTo(w / 2, h); cg.lineTo(w / 2, h * 0.5); cg.stroke(); cg.setLineDash([]);
  const haze = Math.min(0.75, delta / 400); cg.fillStyle = `rgba(200,180,140,${haze})`; cg.fillRect(0, h * 0.35, w, h * 0.65);
  for (let i = 0; i < delta / 2; i++) { cg.fillStyle = `rgba(230,215,180,${0.3 + Math.random() * 0.4})`; cg.beginPath(); cg.arc(Math.random() * w, h * 0.45 + Math.random() * h * 0.55, 1 + Math.random() * 3, 0, 7); cg.fill(); }
  cg.fillStyle = 'rgba(0,0,0,.55)'; cg.fillRect(0, h - 22, w, 22); cg.fillStyle = '#fff'; cg.font = '11px Consolas, monospace';
  cg.fillText(`#${S.shots}  t+${Math.round(S.t)}s  ${fix ? lat.toFixed(5) + ', ' + lon.toFixed(5) : 'no GPS fix'}  delta ${delta} ug/m3`, 6, h - 7);
  cg.fillStyle = '#ff3b30'; cg.beginPath(); cg.arc(w - 12, 12, 5, 0, 7); cg.fill();
  $('camMeta').textContent = `${S.shots} photo${S.shots > 1 ? 's' : ''} · last at t+${Math.round(S.t)} s · saved on the camera's microSD as IMG_${String(S.shots).padStart(4, '0')}.jpg (simulated frame)`;
}
let last = performance.now();
function simTick() {
  const now = performance.now(); const dt = Math.min(0.1, (now - last) / 1000) * (S.run ? S.speed : 0); last = now; S.t += dt;
  if (S.run) S.lon += (+ctl.spd.value / 3600) / 105 * dt;
  if (S.t - S.lastRec >= PERIOD) { S.lastRec = S.t; record(); }
  if (S.blinkGap === 0) S.ledOn = true; else if (S.t - S.lastBlink >= S.blinkGap / 1000) { S.lastBlink = S.t; S.ledOn = !S.ledOn; }
  if (window.__c3led) window.__c3led.material.emissiveIntensity = S.ledOn ? 2.5 : 0;
  if (window.__c3flash && S.t > S.camUntil) window.__c3flash.material.emissiveIntensity = 0;
  $('led').className = 'led' + (S.ledOn ? ' on' : ''); $('simT').textContent = `t+${Math.round(S.t)} s`;
  requestAnimationFrame(simTick);
}
for (const k of ['wake', 'back', 'rh', 'spd']) { const f = () => out[k].textContent = ctl[k].value; ctl[k].addEventListener('input', f); f(); }
$('bRun').onclick = () => { S.run = !S.run; $('bRun').textContent = S.run ? 'Pause' : 'Run'; };
$('bSpeed').onclick = () => { S.speed = S.speed === 1 ? 10 : 1; $('bSpeed').textContent = `x${S.speed}`; };
$('bCsv').onclick = () => { const b = new Blob(['secs,lat,lon,fix,pm10_wake,pm10_back,delta,pm25_wake,rh,temp,wet\n' + S.rows.join('\n') + '\n'], { type: 'text/csv' }); const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'dustlog.csv'; a.click(); };
document.querySelectorAll('[data-preset]').forEach(b => b.onclick = () => { const [w, bk, rh] = b.dataset.preset.split(',').map(Number); ctl.wake.value = w; ctl.back.value = bk; ctl.rh.value = rh; for (const k of ['wake', 'back', 'rh']) out[k].textContent = ctl[k].value; S.lastRec = S.t - PERIOD; });
log('# SiltLoop Dust Box v0.1 starting'); log('# warming up the dust sensors for 3 s (fan needs to settle)'); log('# microSD OK');
simTick();
