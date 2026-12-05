// Screen 5: Hardware kit.
// Tabs: the rig mounted on the vehicles (default), the planned wiring, parts & cost.
// Right: live rig panel fed by bus 'rig' events. Everything here is a plan (not built) and simulated data.

const NS = 'http://www.w3.org/2000/svg';

// ---------- nets: what each connection carries ----------
const NETS = {
  n12v:    { color: '#b71c1c', kind: 'power', label: '12 V battery', info: 'Into the LM2596 buck converter.' },
  n5v:     { color: '#e53935', kind: 'power', label: '+5 V rail', info: 'ESP32 VIN, both dust sensors, microSD, camera.' },
  n3v3:    { color: '#fb8c00', kind: 'power', label: '+3.3 V rail', info: 'DHT22 only.' },
  ngnd:    { color: '#263238', kind: 'power', label: 'GND', info: 'Common ground.' },
  wake_tx: { color: '#2e7d32', kind: 'uart', label: 'Wake TXD → GPIO16', info: 'UART2, 9600 baud. PM frames.', flow: 'in' },
  wake_rx: { color: '#9ccc65', kind: 'uart', label: 'GPIO17 → Wake RXD', info: 'UART2 TX. Mode commands.', flow: 'out' },
  wake_set:{ color: '#8d6e63', kind: 'ctrl', label: 'GPIO4 → Wake SET', info: 'Sleep when parked.', flow: 'out' },
  bg_tx:   { color: '#7b1fa2', kind: 'uart', label: 'Background TXD → GPIO32', info: 'UART1 remapped, 9600 baud.', flow: 'in' },
  bg_rx:   { color: '#ec407a', kind: 'uart', label: 'GPIO33 → Background RXD', info: 'UART1 TX.', flow: 'out' },
  bg_set:  { color: '#a1887f', kind: 'ctrl', label: 'GPIO13 → Background SET', info: 'Sleep control.', flow: 'out' },
  gps_tx:  { color: '#1565c0', kind: 'uart', label: 'NEO-6M TX → GPIO26', info: 'Software serial. NMEA position, speed.', flow: 'in' },
  gps_rx:  { color: '#42a5f5', kind: 'uart', label: 'GPIO27 → NEO-6M RX', info: 'GPS configuration.', flow: 'out' },
  i2c_sda: { color: '#00897b', kind: 'i2c', label: 'DATA GPIO21 ↔ DHT22', info: 'Humidity and temperature, one data wire.', flow: 'in' },
  i2c_scl: { color: '#26c6da', kind: 'i2c', label: 'GPIO22 spare', info: 'Free pin (was SHT31 SCL).', flow: 'out' },
  sd_cs:   { color: '#fdd835', kind: 'spi', label: 'CS GPIO5 → microSD', info: 'Offline log.', flow: 'out' },
  sd_sck:  { color: '#ff7043', kind: 'spi', label: 'SCK GPIO18 → microSD', info: 'SPI clock.', flow: 'out' },
  sd_mosi: { color: '#3949ab', kind: 'spi', label: 'MOSI GPIO23 → microSD', info: 'Data to card.', flow: 'out' },
  sd_miso: { color: '#c0ca33', kind: 'spi', label: 'MISO GPIO19 ← microSD', info: 'Data from card.', flow: 'in' },
  led:     { color: '#ef4444', kind: 'ctrl', label: 'GPIO2 LED', info: 'Blinks on upload.' },
  // Work Tracker
  w_cur:   { color: '#d81b60', kind: 'adc', label: 'ACS712 OUT → GPIO34', info: 'Brush motor current. Via divider: ADC max 3.3 V.', flow: 'in' },
  w_flow:  { color: '#00acc1', kind: 'pulse', label: 'Flow meter → GPIO35', info: 'Pump flow pulses, interrupt-counted.', flow: 'in' },
  wg_tx:   { color: '#1565c0', kind: 'uart', label: 'NEO-6M TX → GPIO26', info: 'Software serial. Position, km driven.', flow: 'in' },
  wg_rx:   { color: '#42a5f5', kind: 'uart', label: 'GPIO27 → NEO-6M RX', info: 'GPS configuration.', flow: 'out' },
};

// ---------- ESP32 DevKit V1 (30-pin) ----------
const ESP = { x: 330, y: 206, w: 370, h: 130 };
const TOP = ['VIN', 'GND', 'D13', 'D12', 'D14', 'D27', 'D26', 'D25', 'D33', 'D32', 'D35', 'D34', 'VN', 'VP', 'EN'];
const BOT = ['3V3', 'GND', 'D15', 'D2', 'D4', 'RX2', 'TX2', 'D5', 'D18', 'D19', 'D21', 'RX0', 'TX0', 'D22', 'D23'];
const px = i => 356 + 22 * i;
const TOP_NET = { VIN: 'n5v', GND: 'ngnd', D13: 'bg_set', D27: 'gps_rx', D26: 'gps_tx', D33: 'bg_rx', D32: 'bg_tx' };
const BOT_NET = { '3V3': 'n3v3', GND: 'ngnd', D2: 'led', D4: 'wake_set', RX2: 'wake_tx', TX2: 'wake_rx', D5: 'sd_cs', D18: 'sd_sck', D19: 'sd_miso', D21: 'i2c_sda', D22: 'i2c_scl', D23: 'sd_mosi' };
const GPIO_NAME = { VIN: 'VIN (5 V in)', GND: 'GND', D13: 'GPIO13', D12: 'GPIO12', D14: 'GPIO14', D27: 'GPIO27', D26: 'GPIO26', D25: 'GPIO25', D33: 'GPIO33', D32: 'GPIO32', D35: 'GPIO35 (input only)', D34: 'GPIO34 (input only)', VN: 'GPIO39 (VN)', VP: 'GPIO36 (VP)', EN: 'EN (reset)', '3V3': '3V3 (regulator out)', D15: 'GPIO15', D2: 'GPIO2', D4: 'GPIO4', RX2: 'GPIO16 (RX2)', TX2: 'GPIO17 (TX2)', D5: 'GPIO5', D18: 'GPIO18', D19: 'GPIO19', D21: 'GPIO21', RX0: 'GPIO3 (RX0, USB)', TX0: 'GPIO1 (TX0, USB)', D22: 'GPIO22', D23: 'GPIO23' };

const RAIL = { up: { v5: 164, v33: 176, gnd: 188 }, lo: { v5: 356, v33: 368, gnd: 380 } };

// ---------- wires: [net, x1, y1, lane|null, x2, y2] ; path = M x1 y1 V lane H x2 V y2 ----------
const WIRES = [
  ['n12v', 62, 50, null, 80, 50, 'h'],
  ['ngnd', 62, 74, null, 80, 74, 'h'],
  ['n5v', 172, 104, null, 172, RAIL.up.v5],
  ['ngnd', 192, 104, null, 192, RAIL.up.gnd],
  ['n5v', px(0), 218, null, px(0), RAIL.up.v5],
  ['ngnd', px(1), 218, null, px(1), RAIL.up.gnd],
  ['n3v3', px(0), 324, null, px(0), RAIL.lo.v33],
  ['ngnd', px(1), 324, null, px(1), RAIL.lo.gnd],
  ['n5v', 254, 104, null, 254, RAIL.up.v5],
  ['ngnd', 270, 104, null, 270, RAIL.up.gnd],
  ['bg_set', 286, 104, 142, px(2), 218],
  ['bg_rx', px(8), 218, 135, 302, 104],
  ['bg_tx', 318, 104, 128, px(9), 218],
  ['n3v3', 724, 104, null, 724, RAIL.up.v33],
  ['ngnd', 796, 104, null, 796, RAIL.up.gnd],
  ['gps_rx', px(5), 218, 114, 748, 104],
  ['gps_tx', 772, 104, 121, px(6), 218],
  ['n5v', 194, 456, null, 194, RAIL.lo.v5],
  ['ngnd', 210, 456, null, 210, RAIL.lo.gnd],
  ['wake_set', px(4), 324, 418, 226, 456],
  ['wake_rx', px(6), 324, 425, 242, 456],
  ['wake_tx', 258, 456, 432, px(5), 324],
  ['n3v3', 540, 456, null, 540, RAIL.lo.v33],
  ['ngnd', 556, 456, null, 556, RAIL.lo.gnd],
  ['i2c_sda', 588, 456, 447, px(10), 324],
  ['i2c_scl', px(13), 324, 440, 604, 456],
  ['ngnd', 706, 456, null, 706, RAIL.lo.gnd],
  ['n5v', 722, 456, null, 722, RAIL.lo.v5],
  ['sd_miso', 738, 456, 413, px(9), 324],
  ['sd_mosi', px(14), 324, 408, 754, 456],
  ['sd_sck', px(8), 324, 403, 770, 456],
  ['sd_cs', px(7), 324, 398, 786, 456],
  ['n5v', 866, 456, null, 866, RAIL.lo.v5],
  ['ngnd', 882, 456, null, 882, RAIL.lo.gnd],
  ['n5v', 24, RAIL.up.v5, null, 24, RAIL.lo.v5],
  ['n3v3', 32, RAIL.up.v33, null, 32, RAIL.lo.v33],
  ['ngnd', 40, RAIL.up.gnd, null, 40, RAIL.lo.gnd],
];

const COMPONENTS = [
  ['ESP32 DevKit V1', 1, 'Controller', 400, 700],
  ['PMS5003 dust sensor', 2, 'Wake + background', 1200, 2500],
  ['NEO-6M GPS', 1, 'Position, speed', 300, 600],
  ['DHT22', 1, 'Humidity, temp', 300, 700],
  ['microSD + 16 GB', 1, 'Offline log', 300, 600],
  ['LM2596 buck', 1, '12 V → 5 V', 100, 250],
  ['ESP32-CAM', 1, 'Heap dashcam', 500, 900],
  ['IP65 enclosure', 1, 'Weatherproof', 300, 800],
  ['Inlet, mounts, wiring', 1, 'Fitting', 500, 1000],
];

// Work Tracker: [part, qty, role, ₹ min, ₹ max, fit] fit: 'both' | 'sweeper' | 'tanker'
const WORK_COMPONENTS = [
  ['ESP32 DevKit V1', 1, 'Controller', 400, 700, 'both'],
  ['NEO-6M GPS', 1, 'Position, km', 300, 600, 'both'],
  ['ACS712 current sensor', 1, 'Brush on/off', 200, 400, 'sweeper'],
  ['Hall flow meter', 1, 'Pump flow', 600, 1500, 'tanker'],
  ['microSD + 8 GB', 1, 'Offline log', 250, 500, 'both'],
  ['LM2596 buck', 1, '12 V → 5 V', 100, 250, 'both'],
  ['IP65 box', 1, 'Weatherproof', 400, 800, 'both'],
  ['Wiring, connectors', 1, 'Fitting', 250, 500, 'both'],
];

// Work Tracker wiring. ESP32 pins in true DevKit order, so GPS and sensors drop straight onto their pins.
const W_TOP = ['VIN', 'GND', 'D13', 'D12', 'D14', 'D27', 'D26', 'D25', 'D33', 'D32', 'D35', 'D34', 'VN', 'VP', 'EN'];
const W_BOT = ['3V3', 'GND', 'D15', 'D2', 'D4', 'RX2', 'TX2', 'D5', 'D18', 'D19', 'D21', 'RX0', 'TX0', 'D22', 'D23'];
const W_TOP_NET = { VIN: 'n5v', GND: 'ngnd', D27: 'wg_rx', D26: 'wg_tx', D35: 'w_flow', D34: 'w_cur' };
const W_BOT_NET = { GND: 'ngnd', D5: 'sd_cs', D18: 'sd_sck', D19: 'sd_miso', D23: 'sd_mosi' };
const W_RAIL = { up: { v5: 134, gnd: 146 }, lo: { v5: 318, gnd: 330 } };
const W_ESP_Y = [176, 268];
const WORK_WIRES = [
  ['n12v', 54, 400, null, 70, 400, 'h'],
  ['ngnd', 54, 424, null, 70, 424, 'h'],
  ['n5v', 160, 380, null, 160, W_RAIL.lo.v5],
  ['ngnd', 180, 380, null, 180, W_RAIL.lo.gnd],
  ['n5v', 24, W_RAIL.up.v5, null, 24, W_RAIL.lo.v5],
  ['ngnd', 36, W_RAIL.up.gnd, null, 36, W_RAIL.lo.gnd],
  ['n5v', 356, 176, null, 356, W_RAIL.up.v5],
  ['ngnd', 378, 176, null, 378, W_RAIL.up.gnd],
  ['ngnd', 378, 268, null, 378, W_RAIL.lo.gnd],
  ['n5v', 444, 110, null, 444, W_RAIL.up.v5],
  ['ngnd', 510, 110, null, 510, W_RAIL.up.gnd],
  ['wg_rx', 466, 176, null, 466, 110],
  ['wg_tx', 488, 110, null, 488, 176],
  ['n5v', 556, 110, null, 556, W_RAIL.up.v5],
  ['w_flow', 576, 110, null, 576, 176],
  ['ngnd', 640, 110, null, 640, W_RAIL.up.gnd],
  ['n5v', 700, 110, null, 700, W_RAIL.up.v5],
  ['ngnd', 730, 110, null, 730, W_RAIL.up.gnd],
  ['w_cur', 760, 110, 160, 598, 176],
  ['sd_cs', 510, 268, 300, 716, 380],
  ['sd_sck', 532, 268, 292, 738, 380],
  ['sd_miso', 760, 380, 284, 554, 268],
  ['sd_mosi', 664, 268, 276, 782, 380],
  ['n5v', 804, 380, null, 804, W_RAIL.lo.v5],
  ['ngnd', 826, 380, null, 826, W_RAIL.lo.gnd],
];

const BODIES = [
  { id: 'pmc', name: 'PMC Roads', sub: 'sweep orders' },
  { id: 'contractor', name: 'Contractor', sub: 'km ordered' },
  { id: 'mpcb', name: 'MPCB', sub: 'gate notices' },
  { id: 'ward', name: 'Ward crew', sub: 'heap alerts' },
  { id: 'iccc', name: 'Smart City ICCC', sub: 'readings' },
];

// ---------- helpers ----------
const fmt = n => Math.round(n).toLocaleString('en-IN');
const hm = t => String(t || '').slice(-5);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const wirePath = ([, x1, y1, lane, x2, y2, mode]) => {
  if (mode === 'h' || lane == null) return [[x1, y1], [x2, y2]];
  return [[x1, y1], [x1, lane], [x2, lane], [x2, y2]];
};
const ptsToD = pts => pts.map((p, i) => `${i ? 'L' : 'M'}${p[0]} ${p[1]}`).join(' ');
const polyLen = pts => pts.reduce((s, p, i) => (i ? s + Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0), 0);
function pointOn(pts, t) {
  const L = polyLen(pts) * t;
  let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    if (acc + d >= L) { const k = d ? (L - acc) / d : 0; return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * k, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * k]; }
    acc += d;
  }
  return pts.at(-1);
}

// ---------- wiring diagram ----------
function pinPads(pins, y, side) {
  return pins.map(p => {
    const net = p.net || '';
    const ly = side === 'bottom' ? y - 8 : y + 9;
    const anchor = side === 'bottom' ? 'end' : 'start';
    return `<g class="hw-pin${net ? '' : ' dim'}" data-net="${net}" data-tip="${esc(p.tip || p.name)}">
      <rect x="${p.x - 3.5}" y="${y - 3.5}" width="7" height="7" rx="1" class="pad"/>
      <text x="${p.x + 2.5}" y="${ly}" transform="rotate(-90 ${p.x + 2.5} ${ly})" text-anchor="${anchor}" class="plabel">${p.name}</text>
    </g>`;
  }).join('');
}

function pmsBox(x, y, title, pinSide, pinNames) {
  const pinY = pinSide === 'bottom' ? y + 80 : y;
  const fanY = pinSide === 'bottom' ? y + 34 : y + 46;
  const textY = pinSide === 'bottom' ? y + 26 : y + 38;
  const pins = pinNames.map((p, i) => ({ x: x + 14 + 16 * i, ...p }));
  return `<g class="hw-mod">
    <rect x="${x}" y="${y}" width="140" height="80" rx="5" fill="url(#hwMetal)" stroke="#8a9096" stroke-width="1"/>
    <circle cx="${x + 30}" cy="${fanY}" r="19" fill="#9aa1a8" stroke="#6b7279"/>
    ${[15, 11, 7].map(r => `<circle cx="${x + 30}" cy="${fanY}" r="${r}" fill="none" stroke="#6b7279" stroke-width=".9"/>`).join('')}
    <circle cx="${x + 30}" cy="${fanY}" r="3" fill="#41474d"/>
    <text x="${x + 58}" y="${textY}" class="mtitle">PMS5003</text>
    <text x="${x + 58}" y="${textY + 14}" class="msub dark">${title}</text>
    <rect x="${x + 8}" y="${pinSide === 'bottom' ? y + 72 : y}" width="124" height="8" fill="#1d1f22" rx="1"/>
    ${pinPads(pins, pinY, pinSide)}
  </g>`;
}

function buildDiagram() {
  const espTop = TOP.map((n, i) => ({ x: px(i), name: n, net: TOP_NET[n], tip: GPIO_NAME[n] }));
  const espBot = BOT.map((n, i) => ({ x: px(i), name: n, net: BOT_NET[n], tip: GPIO_NAME[n] }));
  const holes = (y1, y2) => {
    let s = '';
    for (let x = 52; x < 990; x += 14) for (const y of [y1, y2]) s += `<rect x="${x - 1.3}" y="${y - 1.3}" width="2.6" height="2.6" fill="#b4bbc1"/>`;
    return s;
  };
  const railBand = (y0, r) => `
    <rect x="16" y="${y0}" width="978" height="38" rx="4" fill="#ffffff" stroke="#dde1e4"/>
    <line x1="20" x2="990" y1="${r.v5}" y2="${r.v5}" stroke="${NETS.n5v.color}" stroke-width="2" class="hw-rail" data-net="n5v"/>
    <line x1="20" x2="990" y1="${r.v33}" y2="${r.v33}" stroke="${NETS.n3v3.color}" stroke-width="2" class="hw-rail" data-net="n3v3"/>
    <line x1="20" x2="990" y1="${r.gnd}" y2="${r.gnd}" stroke="#1e88e5" stroke-width="2" class="hw-rail" data-net="ngnd"/>
    ${holes(r.v5 + 6, r.v33 + 6)}
    <text x="994" y="${r.v5 + 3}" class="railt" text-anchor="end" dx="-4" dy="-4">+5V</text>
    <text x="994" y="${r.v33 + 3}" class="railt" text-anchor="end" dx="-4" dy="-4">+3V3</text>
    <text x="994" y="${r.gnd + 3}" class="railt" text-anchor="end" dx="-4" dy="-4">GND</text>`;

  const wires = WIRES.map((w, i) => {
    const pts = wirePath(w);
    const net = NETS[w[0]];
    const end = pts.at(-1), start = pts[0];
    const railHit = Object.values(RAIL.up).concat(Object.values(RAIL.lo)).includes(end[1]) && w[3] == null && w[6] !== 'h';
    return `<g class="hw-wire" data-net="${w[0]}" data-i="${i}">
      <path d="${ptsToD(pts)}" class="casing"/>
      <path d="${ptsToD(pts)}" class="core" stroke="${net.color}"/>
      <path d="${ptsToD(pts)}" class="hit"/>
      ${railHit ? `<circle cx="${end[0]}" cy="${end[1]}" r="3.2" fill="${net.color}" stroke="#fff" stroke-width="1"/>` : ''}
      <circle cx="${start[0]}" cy="${start[1]}" r="2" fill="${net.color}"/>
    </g>`;
  }).join('');

  return `
  <svg class="hw-svg" viewBox="0 0 1000 548" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Planned SiltLoop Dust Box wiring">
    <defs>
      <pattern id="hwGrid" width="10" height="10" patternUnits="userSpaceOnUse"><path d="M10 0H0V10" fill="none" stroke="#eceef0" stroke-width=".6"/></pattern>
      <pattern id="hwGrid50" width="50" height="50" patternUnits="userSpaceOnUse"><rect width="50" height="50" fill="url(#hwGrid)"/><path d="M50 0H0V50" fill="none" stroke="#e1e4e7" stroke-width=".8"/></pattern>
      <linearGradient id="hwMetal" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#e4e7ea"/><stop offset=".55" stop-color="#cdd2d6"/><stop offset="1" stop-color="#b9bfc5"/></linearGradient>
      <linearGradient id="hwCan" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stop-color="#eceef0"/><stop offset="1" stop-color="#bfc4ca"/></linearGradient>
      <linearGradient id="hwBlue" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#2a6fc2"/><stop offset="1" stop-color="#1d58a0"/></linearGradient>
      <filter id="hwShadow" x="-10%" y="-10%" width="120%" height="130%"><feDropShadow dx="0" dy="2" stdDeviation="2.2" flood-opacity=".16"/></filter>
      <filter id="hwGlow"><feGaussianBlur stdDeviation="2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
    </defs>
    <rect x="0" y="0" width="1000" height="548" fill="#fbfbfa"/>
    <rect x="0" y="0" width="1000" height="548" fill="url(#hwGrid50)"/>

    ${railBand(156, RAIL.up)}
    ${railBand(348, RAIL.lo)}

    <g class="hw-mod" filter="url(#hwShadow)">
      <rect x="8" y="30" width="54" height="64" rx="5" fill="#2b2f33"/>
      <rect x="14" y="24" width="10" height="7" rx="1" fill="#c62828"/><rect x="46" y="24" width="10" height="7" rx="1" fill="#37474f"/>
      <text x="35" y="60" text-anchor="middle" class="mtitle light">12 V</text>
      <text x="35" y="74" text-anchor="middle" class="msub light">battery</text>
    </g>

    <g class="hw-mod" filter="url(#hwShadow)">
      <rect x="80" y="24" width="130" height="80" rx="5" fill="url(#hwBlue)" stroke="#164a87"/>
      <rect x="82" y="40" width="12" height="44" rx="2" fill="#2e7d32" stroke="#1b5e20"/>
      <circle cx="88" cy="50" r="3" fill="#cfd8dc"/><circle cx="88" cy="74" r="3" fill="#cfd8dc"/>
      <rect x="104" y="36" width="34" height="34" rx="3" fill="#212121"/><text x="121" y="57" text-anchor="middle" class="msub light">330</text>
      <rect x="146" y="34" width="14" height="22" rx="2" fill="#1565c0" stroke="#0d47a1"/><circle cx="153" cy="40" r="3" fill="#d4a017"/>
      <circle cx="176" cy="46" r="10" fill="#1c1c1c" stroke="#555"/><circle cx="176" cy="46" r="6" fill="none" stroke="#777"/>
      <rect x="146" y="64" width="24" height="12" rx="1" fill="#222"/>
      <text x="96" y="99" class="msub light">LM2596</text>
      ${pinPads([{ x: 172, name: 'OUT+', net: 'n5v', tip: 'LM2596 OUT+ (5 V)' }, { x: 192, name: 'OUT−', net: 'ngnd', tip: 'LM2596 OUT− (GND)' }], 104, 'bottom').replaceAll('class="plabel"', 'class="plabel light"')}
    </g>

    <g filter="url(#hwShadow)">${pmsBox(240, 24, 'BACKGROUND', 'bottom', [
      { name: 'VCC', net: 'n5v', tip: 'PMS5003 VCC (5 V)' }, { name: 'GND', net: 'ngnd', tip: 'PMS5003 GND' }, { name: 'SET', net: 'bg_set', tip: 'PMS5003 SET' },
      { name: 'RXD', net: 'bg_rx', tip: 'PMS5003 RXD' }, { name: 'TXD', net: 'bg_tx', tip: 'PMS5003 TXD' }, { name: 'RST', tip: 'RESET · unused' }, { name: 'NC' }, { name: 'NC' }])}</g>

    <g class="hw-mod" filter="url(#hwShadow)">
      <rect x="700" y="24" width="120" height="80" rx="5" fill="url(#hwBlue)" stroke="#164a87"/>
      <rect x="710" y="32" width="46" height="46" rx="3" fill="#d6c7a1" stroke="#a89a74"/>
      <rect x="722" y="44" width="22" height="22" rx="2" fill="#c0c4c8" stroke="#8d9297"/>
      <rect x="766" y="38" width="22" height="22" rx="1" fill="#212121"/>
      <circle cx="805" cy="44" r="5" fill="#ffd54f" stroke="#c49a00"/>
      <text x="764" y="82" class="mtitle light" style="font-size:9.5px">NEO-6M</text>
      ${pinPads([{ x: 724, name: 'VCC', net: 'n3v3', tip: 'NEO-6M VCC (3.3 V)' }, { x: 748, name: 'RX', net: 'gps_rx', tip: 'NEO-6M RX' }, { x: 772, name: 'TX', net: 'gps_tx', tip: 'NEO-6M TX' }, { x: 796, name: 'GND', net: 'ngnd', tip: 'NEO-6M GND' }], 104, 'bottom').replaceAll('class="plabel"', 'class="plabel light"')}
    </g>

    <g class="hw-note" data-tip="Field unit: A7670 LTE module on UART. Prototype uses Wi-Fi.">
      <rect x="846" y="40" width="130" height="44" rx="10" fill="#ffffff" stroke="#c9c4f5" stroke-dasharray="4 3"/>
      <text x="911" y="60" text-anchor="middle" class="mtitle" style="fill:#5b4ff5">LTE option</text>
      <text x="911" y="74" text-anchor="middle" class="msub">A7670 · not wired</text>
    </g>

    <g class="hw-mod" filter="url(#hwShadow)">
      <rect x="318" y="254" width="22" height="30" rx="2" fill="#c7ccd1" stroke="#8a9096"/>
      <rect x="${ESP.x}" y="${ESP.y}" width="${ESP.w}" height="${ESP.h}" rx="8" fill="#1e2125" stroke="#000"/>
      <rect x="${ESP.x + 6}" y="${ESP.y + 6}" width="${ESP.w - 12}" height="${ESP.h - 12}" rx="5" fill="none" stroke="#2f343a"/>
      <rect x="470" y="246" width="172" height="52" rx="2" fill="url(#hwCan)" stroke="#8f959b"/>
      <text x="556" y="270" text-anchor="middle" class="mtitle">ESP-WROOM-32</text>
      <text x="556" y="285" text-anchor="middle" class="msub">Wi-Fi + Bluetooth</text>
      <rect x="642" y="246" width="46" height="52" rx="2" fill="#24292e" stroke="#3a4148"/>
      <path d="M648 252h34v6h-28v6h28v6h-28v6h28v6h-28v6h28" fill="none" stroke="#c9a23a" stroke-width="1.6"/>
      <rect x="380" y="258" width="22" height="22" rx="2" fill="#111"/>
      <rect x="412" y="282" width="16" height="10" rx="1" fill="#111"/>
      <rect x="344" y="236" width="14" height="12" rx="2" fill="#cfd4d8"/><circle cx="351" cy="242" r="3.6" fill="#2c2c2c"/><text x="362" y="245" class="plabel light">EN</text>
      <rect x="344" y="296" width="14" height="12" rx="2" fill="#cfd4d8"/><circle cx="351" cy="302" r="3.6" fill="#2c2c2c"/><text x="362" y="305" class="plabel light">BOOT</text>
      <g class="hw-pin" data-net="led" data-tip="GPIO2 onboard LED"><rect x="446" y="268" width="8" height="5" rx="1" class="hw-led" fill="#ef4444"/></g>
      <rect x="${ESP.x + 18}" y="212" width="${15 * 22 + 4}" height="12" rx="2" fill="#0d0f11"/>
      <rect x="${ESP.x + 18}" y="318" width="${15 * 22 + 4}" height="12" rx="2" fill="#0d0f11"/>
      ${espTop.map(p => `<g class="hw-pin${p.net ? '' : ' dim'}" data-net="${p.net || ''}" data-tip="${esc(p.tip)}"><rect x="${p.x - 4}" y="214" width="8" height="8" rx="1" class="pad"/><text x="${p.x + 2.6}" y="228" transform="rotate(90 ${p.x + 2.6} 228)" class="plabel light espl">${p.name}</text></g>`).join('')}
      ${espBot.map(p => `<g class="hw-pin${p.net ? '' : ' dim'}" data-net="${p.net || ''}" data-tip="${esc(p.tip)}"><rect x="${p.x - 4}" y="320" width="8" height="8" rx="1" class="pad"/><text x="${p.x - 2.6}" y="314" transform="rotate(-90 ${p.x - 2.6} 314)" class="plabel light espl">${p.name}</text></g>`).join('')}
    </g>
    <text x="190" y="272" text-anchor="middle" class="mtitle big">ESP32 DevKit V1</text>

    <g class="hw-note hw-wifi">
      <path d="M712 262a26 26 0 0 1 0 22" fill="none" stroke="#5b4ff5" stroke-width="2" class="arc a1"/>
      <path d="M720 255a36 36 0 0 1 0 36" fill="none" stroke="#5b4ff5" stroke-width="2" class="arc a2"/>
      <path d="M728 248a46 46 0 0 1 0 50" fill="none" stroke="#5b4ff5" stroke-width="2" class="arc a3"/>
      <text x="744" y="268" class="mtitle">Wi-Fi → 4G router</text>
      <text x="744" y="283" class="msub">MQTT · microSD offline</text>
    </g>

    <g filter="url(#hwShadow)">${pmsBox(180, 456, 'WAKE', 'top', [
      { name: 'VCC', net: 'n5v', tip: 'PMS5003 VCC (5 V)' }, { name: 'GND', net: 'ngnd', tip: 'PMS5003 GND' }, { name: 'SET', net: 'wake_set', tip: 'PMS5003 SET' },
      { name: 'RXD', net: 'wake_rx', tip: 'PMS5003 RXD' }, { name: 'TXD', net: 'wake_tx', tip: 'PMS5003 TXD' }, { name: 'RST', tip: 'RESET · unused' }, { name: 'NC' }, { name: 'NC' }])}</g>

    <g class="hw-mod" filter="url(#hwShadow)">
      <rect x="528" y="456" width="92" height="70" rx="5" fill="#5b2c83" stroke="#3e1d5b"/>
      <circle cx="536" cy="518" r="3" fill="#fbfcfc" stroke="#cfa8ff"/><circle cx="612" cy="518" r="3" fill="#fbfcfc" stroke="#cfa8ff"/>
      <rect x="566" y="492" width="16" height="16" rx="1" fill="#eceff1" stroke="#9e9e9e"/>
      <rect x="570" y="496" width="8" height="8" fill="#9e9e9e"/>
      <text x="574" y="520" text-anchor="middle" class="mtitle light" style="font-size:8.5px">DHT22</text>
      ${pinPads([{ x: 540, name: 'VIN', net: 'n3v3', tip: 'DHT22 VIN (3.3 V)' }, { x: 556, name: 'GND', net: 'ngnd', tip: 'DHT22 GND' }, { x: 588, name: 'SDA', net: 'i2c_sda', tip: 'DHT22 SDA' }, { x: 604, name: 'SCL', net: 'i2c_scl', tip: 'DHT22 SCL' }], 456, 'top').replaceAll('class="plabel"', 'class="plabel light"')}
    </g>

    <g class="hw-mod" filter="url(#hwShadow)">
      <rect x="690" y="456" width="112" height="80" rx="5" fill="#263238" stroke="#11181c"/>
      <rect x="712" y="494" width="68" height="34" rx="2" fill="#cfd4d8" stroke="#8a9096"/>
      <rect x="720" y="500" width="52" height="22" rx="1" fill="#37474f"/>
      <text x="746" y="514" text-anchor="middle" class="plabel light">microSD</text>
      ${pinPads([{ x: 706, name: 'GND', net: 'ngnd', tip: 'SD GND' }, { x: 722, name: 'VCC', net: 'n5v', tip: 'SD VCC (5 V)' }, { x: 738, name: 'MISO', net: 'sd_miso', tip: 'SD MISO' }, { x: 754, name: 'MOSI', net: 'sd_mosi', tip: 'SD MOSI' }, { x: 770, name: 'SCK', net: 'sd_sck', tip: 'SD SCK' }, { x: 786, name: 'CS', net: 'sd_cs', tip: 'SD CS' }], 456, 'top').replaceAll('class="plabel"', 'class="plabel light"')}
    </g>

    <g class="hw-mod" filter="url(#hwShadow)">
      <rect x="850" y="456" width="140" height="80" rx="5" fill="#1b1f23" stroke="#000"/>
      <circle cx="918" cy="508" r="16" fill="#0d0d0d" stroke="#455a64" stroke-width="2"/>
      <circle cx="918" cy="508" r="9" fill="#1a1550" stroke="#7c72ff" stroke-width="1.5"/>
      <circle cx="914" cy="504" r="2.5" fill="#c7c2ff" opacity=".8"/>
      <rect x="944" y="496" width="38" height="22" rx="2" fill="url(#hwCan)"/>
      <text x="858" y="530" class="plabel light">ESP32-CAM</text>
      <g class="cam-pulse"><circle cx="918" cy="508" r="22" fill="none" stroke="#7c72ff" stroke-width="2" opacity="0"/></g>
      ${pinPads(['5V', 'GND', 'IO12', 'IO13', 'IO15', 'IO14', 'IO2', 'IO4'].map((n, i) => ({ x: 866 + 16 * i, name: n, net: i === 0 ? 'n5v' : i === 1 ? 'ngnd' : '', tip: i < 2 ? `ESP32-CAM ${n}` : `${n} · unused` })), 456, 'top').replaceAll('class="plabel"', 'class="plabel light"')}
    </g>

    <g class="hw-wires">${wires}</g>
    <g class="hw-dots"></g>
  </svg>`;
}

// ---------- Work Tracker wiring ----------
function wiresMarkup(list, railYs) {
  return list.map((w, i) => {
    const pts = wirePath(w);
    const net = NETS[w[0]];
    const end = pts.at(-1), start = pts[0];
    const railHit = railYs.includes(end[1]) && w[3] == null && w[6] !== 'h';
    return `<g class="hw-wire" data-net="${w[0]}" data-i="${i}">
      <path d="${ptsToD(pts)}" class="casing"/>
      <path d="${ptsToD(pts)}" class="core" stroke="${net.color}"/>
      <path d="${ptsToD(pts)}" class="hit"/>
      ${railHit ? `<circle cx="${end[0]}" cy="${end[1]}" r="3.2" fill="${net.color}" stroke="#fff" stroke-width="1"/>` : ''}
      <circle cx="${start[0]}" cy="${start[1]}" r="2" fill="${net.color}"/>
    </g>`;
  }).join('');
}

function buildWorkDiagram() {
  const L = s => s.replaceAll('class="plabel"', 'class="plabel light"');
  const top = W_TOP.map((n, i) => ({ x: px(i), name: n, net: W_TOP_NET[n], tip: GPIO_NAME[n] }));
  const bot = W_BOT.map((n, i) => ({ x: px(i), name: n, net: W_BOT_NET[n], tip: GPIO_NAME[n] }));
  const holes = (y1, y2) => { let s = ''; for (let x = 52; x < 990; x += 14) for (const y of [y1, y2]) s += `<rect x="${x - 1.3}" y="${y - 1.3}" width="2.6" height="2.6" fill="#b4bbc1"/>`; return s; };
  const band = (y0, r) => `
    <rect x="16" y="${y0}" width="978" height="28" rx="4" fill="#ffffff" stroke="#dde1e4"/>
    <line x1="20" x2="990" y1="${r.v5}" y2="${r.v5}" stroke="${NETS.n5v.color}" stroke-width="2" class="hw-rail" data-net="n5v"/>
    <line x1="20" x2="990" y1="${r.gnd}" y2="${r.gnd}" stroke="#1e88e5" stroke-width="2" class="hw-rail" data-net="ngnd"/>
    ${holes(r.v5 + 6, r.gnd + 6)}
    <text x="994" y="${r.v5 + 3}" class="railt" text-anchor="end" dx="-4" dy="-4">+5V</text>
    <text x="994" y="${r.gnd + 3}" class="railt" text-anchor="end" dx="-4" dy="-4">GND</text>`;
  const railYs = [W_RAIL.up.v5, W_RAIL.up.gnd, W_RAIL.lo.v5, W_RAIL.lo.gnd];
  return `
  <svg class="hw-svg hw-svg-work" viewBox="0 0 1000 466" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Work Tracker wiring (planned, not built)">
    <defs>
      <pattern id="wGrid" width="10" height="10" patternUnits="userSpaceOnUse"><path d="M10 0H0V10" fill="none" stroke="#eceef0" stroke-width=".6"/></pattern>
      <pattern id="wGrid50" width="50" height="50" patternUnits="userSpaceOnUse"><rect width="50" height="50" fill="url(#wGrid)"/><path d="M50 0H0V50" fill="none" stroke="#e1e4e7" stroke-width=".8"/></pattern>
      <linearGradient id="wCan" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stop-color="#eceef0"/><stop offset="1" stop-color="#bfc4ca"/></linearGradient>
      <linearGradient id="wBlue" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#2a6fc2"/><stop offset="1" stop-color="#1d58a0"/></linearGradient>
      <filter id="wShadow" x="-10%" y="-10%" width="120%" height="130%"><feDropShadow dx="0" dy="2" stdDeviation="2.2" flood-opacity=".16"/></filter>
      <filter id="wGlow"><feGaussianBlur stdDeviation="2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
    </defs>
    <rect x="0" y="0" width="1000" height="466" fill="#fbfbfa"/>
    <rect x="0" y="0" width="1000" height="466" fill="url(#wGrid50)"/>

    <text x="22" y="52" class="mtitle big">Work Tracker</text>
    <text x="22" y="68" class="msub">Sweepers and water tankers</text>
    <g class="hw-note" data-tip="Hydraulic brush heads: a vibration sensor on the brush arm replaces the current clamp.">
      <rect x="230" y="40" width="168" height="44" rx="10" fill="#ffffff" stroke="#c9c4f5" stroke-dasharray="4 3"/>
      <text x="314" y="60" text-anchor="middle" class="mtitle" style="fill:#5b4ff5">Hydraulic brush?</text>
      <text x="314" y="74" text-anchor="middle" class="msub">Vibration sensor instead</text>
    </g>

    ${band(126, W_RAIL.up)}
    ${band(310, W_RAIL.lo)}

    <g class="hw-mod" filter="url(#wShadow)">
      <rect x="424" y="30" width="110" height="80" rx="5" fill="url(#wBlue)" stroke="#164a87"/>
      <rect x="432" y="38" width="40" height="40" rx="3" fill="#d6c7a1" stroke="#a89a74"/>
      <rect x="442" y="48" width="20" height="20" rx="2" fill="#c0c4c8" stroke="#8d9297"/>
      <rect x="482" y="42" width="20" height="20" rx="1" fill="#212121"/>
      <circle cx="518" cy="48" r="5" fill="#ffd54f" stroke="#c49a00"/>
      <text x="480" y="84" class="mtitle light" style="font-size:9.5px">NEO-6M</text>
      ${L(pinPads([{ x: 444, name: 'VCC', net: 'n5v', tip: 'NEO-6M VCC (3.3–5 V module)' }, { x: 466, name: 'RX', net: 'wg_rx', tip: 'NEO-6M RX' }, { x: 488, name: 'TX', net: 'wg_tx', tip: 'NEO-6M TX' }, { x: 510, name: 'GND', net: 'ngnd', tip: 'NEO-6M GND' }], 110, 'bottom'))}
    </g>

    <g class="hw-mod" filter="url(#wShadow)">
      <rect x="532" y="56" width="16" height="22" rx="2" fill="#c9a23a" stroke="#8d6e1d"/>
      <rect x="656" y="56" width="16" height="22" rx="2" fill="#c9a23a" stroke="#8d6e1d"/>
      <rect x="546" y="30" width="112" height="80" rx="6" fill="#1f2328" stroke="#000"/>
      <circle cx="582" cy="62" r="17" fill="#2c3238" stroke="#4b545c" stroke-width="1.5"/>
      <g class="flow-rotor"><path d="M582 49v26M569 62h26M573 53l18 18M591 53l-18 18" stroke="#00acc1" stroke-width="2" stroke-linecap="round"/><animateTransform attributeName="transform" type="rotate" from="0 582 62" to="360 582 62" dur="2.4s" repeatCount="indefinite"/></g>
      <text x="606" y="56" class="mtitle light" style="font-size:9.5px">Flow</text>
      <text x="606" y="68" class="msub light">pump line</text>
      ${L(pinPads([{ x: 556, name: 'VCC', net: 'n5v', tip: 'Flow meter VCC (5 V)' }, { x: 576, name: 'SIG', net: 'w_flow', tip: 'Flow meter pulse out' }, { x: 640, name: 'GND', net: 'ngnd', tip: 'Flow meter GND' }], 110, 'bottom'))}
    </g>

    <g class="hw-mod" filter="url(#wShadow)">
      <rect x="680" y="30" width="120" height="80" rx="5" fill="#b71c1c" stroke="#7f1212"/>
      <g class="hw-note" data-tip="IP+ / IP−: in series with the brush motor line (DC).">
        <rect x="800" y="44" width="14" height="40" rx="2" fill="#2e7d32" stroke="#1b5e20"/>
        <circle cx="807" cy="54" r="3" fill="#cfd8dc"/><circle cx="807" cy="74" r="3" fill="#cfd8dc"/>
      </g>
      <rect x="722" y="44" width="30" height="22" rx="2" fill="#212121"/>
      <text x="737" y="58" text-anchor="middle" class="msub light">712</text>
      <text x="692" y="84" class="mtitle light" style="font-size:9.5px">ACS712</text>
      ${L(pinPads([{ x: 700, name: 'VCC', net: 'n5v', tip: 'ACS712 VCC (5 V)' }, { x: 730, name: 'GND', net: 'ngnd', tip: 'ACS712 GND' }, { x: 760, name: 'OUT', net: 'w_cur', tip: 'ACS712 analog out' }], 110, 'bottom'))}
    </g>

    <g class="hw-note" data-tip="Field unit: A7670 LTE module on UART. Prototype uses Wi-Fi.">
      <rect x="842" y="40" width="136" height="44" rx="10" fill="#ffffff" stroke="#c9c4f5" stroke-dasharray="4 3"/>
      <text x="910" y="60" text-anchor="middle" class="mtitle" style="fill:#5b4ff5">LTE option</text>
      <text x="910" y="74" text-anchor="middle" class="msub">A7670 · not wired</text>
    </g>

    <g class="hw-mod" filter="url(#wShadow)">
      <rect x="318" y="208" width="22" height="28" rx="2" fill="#c7ccd1" stroke="#8a9096"/>
      <rect x="330" y="172" width="370" height="100" rx="8" fill="#1e2125" stroke="#000"/>
      <rect x="470" y="204" width="172" height="36" rx="2" fill="url(#wCan)" stroke="#8f959b"/>
      <text x="556" y="226" text-anchor="middle" class="mtitle">ESP-WROOM-32</text>
      <rect x="642" y="204" width="46" height="36" rx="2" fill="#24292e" stroke="#3a4148"/>
      <path d="M648 210h34v6h-28v6h28v6h-28v6h28" fill="none" stroke="#c9a23a" stroke-width="1.6"/>
      <rect x="380" y="212" width="22" height="22" rx="2" fill="#111"/>
      <rect x="${330 + 18}" y="170" width="${15 * 22 + 4}" height="12" rx="2" fill="#0d0f11"/>
      <rect x="${330 + 18}" y="262" width="${15 * 22 + 4}" height="12" rx="2" fill="#0d0f11"/>
      ${top.map(p => `<g class="hw-pin${p.net ? '' : ' dim'}" data-net="${p.net || ''}" data-tip="${esc(p.tip)}"><rect x="${p.x - 4}" y="172" width="8" height="8" rx="1" class="pad"/><text x="${p.x + 2.6}" y="186" transform="rotate(90 ${p.x + 2.6} 186)" class="plabel light espl">${p.name}</text></g>`).join('')}
      ${bot.map(p => `<g class="hw-pin${p.net ? '' : ' dim'}" data-net="${p.net || ''}" data-tip="${esc(p.tip)}"><rect x="${p.x - 4}" y="264" width="8" height="8" rx="1" class="pad"/><text x="${p.x - 2.6}" y="258" transform="rotate(-90 ${p.x - 2.6} 258)" class="plabel light espl">${p.name}</text></g>`).join('')}
    </g>
    <text x="190" y="226" text-anchor="middle" class="mtitle big">ESP32 DevKit V1</text>

    <g class="hw-note hw-wifi">
      <path d="M712 210a26 26 0 0 1 0 22" fill="none" stroke="#5b4ff5" stroke-width="2" class="arc a1"/>
      <path d="M720 203a36 36 0 0 1 0 36" fill="none" stroke="#5b4ff5" stroke-width="2" class="arc a2"/>
      <path d="M728 196a46 46 0 0 1 0 50" fill="none" stroke="#5b4ff5" stroke-width="2" class="arc a3"/>
      <text x="744" y="216" class="mtitle">Wi-Fi → 4G router</text>
      <text x="744" y="231" class="msub">MQTT · microSD offline</text>
    </g>

    <g class="hw-mod" filter="url(#wShadow)">
      <rect x="8" y="384" width="46" height="56" rx="5" fill="#2b2f33"/>
      <rect x="13" y="378" width="9" height="7" rx="1" fill="#c62828"/><rect x="40" y="378" width="9" height="7" rx="1" fill="#37474f"/>
      <text x="31" y="410" text-anchor="middle" class="mtitle light">12 V</text>
      <text x="31" y="423" text-anchor="middle" class="msub light">vehicle</text>
    </g>
    <g class="hw-mod" filter="url(#wShadow)">
      <rect x="70" y="380" width="130" height="70" rx="5" fill="url(#wBlue)" stroke="#164a87"/>
      <rect x="92" y="398" width="30" height="30" rx="3" fill="#212121"/><text x="107" y="417" text-anchor="middle" class="msub light">330</text>
      <circle cx="146" cy="412" r="9" fill="#1c1c1c" stroke="#555"/>
      <text x="80" y="443" class="msub light">LM2596</text>
      ${L(pinPads([{ x: 160, name: 'OUT+', net: 'n5v', tip: 'LM2596 OUT+ (5 V)' }, { x: 180, name: 'OUT−', net: 'ngnd', tip: 'LM2596 OUT− (GND)' }], 380, 'top'))}
    </g>

    <g class="hw-mod" filter="url(#wShadow)">
      <rect x="700" y="380" width="140" height="70" rx="5" fill="#263238" stroke="#11181c"/>
      <rect x="740" y="410" width="64" height="30" rx="2" fill="#cfd4d8" stroke="#8a9096"/>
      <rect x="747" y="415" width="50" height="20" rx="1" fill="#37474f"/>
      <text x="772" y="428" text-anchor="middle" class="plabel light">microSD</text>
      ${L(pinPads([{ x: 716, name: 'CS', net: 'sd_cs', tip: 'SD CS' }, { x: 738, name: 'SCK', net: 'sd_sck', tip: 'SD SCK' }, { x: 760, name: 'MISO', net: 'sd_miso', tip: 'SD MISO' }, { x: 782, name: 'MOSI', net: 'sd_mosi', tip: 'SD MOSI' }, { x: 804, name: 'VCC', net: 'n5v', tip: 'SD VCC (5 V)' }, { x: 826, name: 'GND', net: 'ngnd', tip: 'SD GND' }], 380, 'top'))}
    </g>

    <g class="hw-wires">${wiresMarkup(WORK_WIRES, railYs)}</g>
    <g class="hw-dots"></g>
  </svg>`;
}

// ---------- the rig on the vehicles ----------
const wheel =(cx, cy, r = 21) => `
  <g class="wheel"><circle cx="${cx}" cy="${cy}" r="${r + 5}" fill="#dedad3"/>
  <circle cx="${cx}" cy="${cy}" r="${r}" fill="#25282d"/><circle cx="${cx}" cy="${cy}" r="${r - 7}" fill="#3a3e44"/>
  <circle cx="${cx}" cy="${cy}" r="${r - 11}" fill="#c9ccd1"/><circle cx="${cx}" cy="${cy}" r="3" fill="#6b6f75"/></g>`;

// Dust Box enclosure behind a rear wheel: box + intake tube aimed at the tyre
const rig = (x, y, tyreX, id) => `
  <g class="rig" data-part="${id}">
    <path d="M${x + 14} ${y - 6}V${y}" stroke="#4a4e55" stroke-width="2"/>
    <rect x="${x}" y="${y}" width="30" height="22" rx="5" fill="#2b2e33"/>
    <rect x="${x + 4}" y="${y + 4}" width="22" height="3" rx="1.5" fill="#5b4ff5"/>
    <circle cx="${x + 24}" cy="${y + 15}" r="2.2" fill="#9b93ff" class="rig-led"/>
    <path d="M${x + 30} ${y + 15}Q${tyreX - 14} ${y + 15} ${tyreX - 8} ${y + 24}" fill="none" stroke="#2b2e33" stroke-width="5" stroke-linecap="round"/>
    <path class="dust-in" d="M${tyreX - 2} ${y + 30}Q${tyreX - 12} ${y + 26} ${tyreX - 8} ${y + 24}" fill="none" stroke="#c4a77d" stroke-width="2" stroke-dasharray="2 4"/>
  </g>`;

function buildVehicles() {
  const chipX = i => 20 + i * 196;
  const bodies = BODIES.map((b, i) => `
    <g class="vb" data-body="${b.id}">
      <rect x="${chipX(i)}" y="18" width="176" height="56" rx="16"/>
      <text x="${chipX(i) + 16}" y="42" class="vb-n">${b.name}</text>
      <text x="${chipX(i) + 16}" y="60" class="vb-s">${b.sub}</text>
      <text x="${chipX(i) + 160}" y="52" text-anchor="end" class="vb-c" data-count="${b.id}">0</text>
    </g>`).join('');
  const bodyLinks = BODIES.map((b, i) => {
    const bx = chipX(i) + 88;
    return `<path id="vl-b${i}" class="vlink" d="M500 150C500 112 ${bx} 116 ${bx} 74"/>`;
  }).join('');

  return `
  <svg class="veh-svg" viewBox="0 0 1000 500" preserveAspectRatio="xMidYMid meet" role="img" aria-label="SiltLoop Dust Box mounted on a city bus and a garbage truck">
    <defs>
      <linearGradient id="vGlass" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#3a4f6e"/><stop offset="1" stop-color="#22324a"/></linearGradient>
      <linearGradient id="vCone" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stop-color="#5b4ff5" stop-opacity=".28"/><stop offset="1" stop-color="#5b4ff5" stop-opacity=".04"/></linearGradient>
      <clipPath id="vBusClip"><rect x="30" y="296" width="420" height="106" rx="14"/></clipPath>
    </defs>

    ${bodyLinks}
    <path id="vl-bus" class="vlink up" d="M372 262V214H470V196"/>
    <path id="vl-truck" class="vlink up" d="M792 270V214H530V196"/>
    ${bodies}

    <g class="vplat">
      <rect x="400" y="150" width="200" height="46" rx="23"/>
      <path d="M432 180h22a7 7 0 0 0 0-14a10 10 0 0 0-19-2a6.5 6.5 0 0 0-3 16z" fill="none" stroke="#fff" stroke-width="2" stroke-linejoin="round"/>
      <text x="466" y="178" class="vp-t">SiltLoop platform</text>
    </g>

    <!-- road -->
    <rect x="0" y="426" width="1000" height="24" fill="#ebe7e0"/>
    <line x1="0" x2="1000" y1="438" y2="438" stroke="#fff" stroke-width="2.5" stroke-dasharray="22 16"/>

    <!-- city bus -->
    <ellipse cx="240" cy="428" rx="214" ry="5" fill="rgba(0,0,0,.10)"/>
    <g class="bus">
      <rect x="30" y="296" width="420" height="106" rx="14" fill="#ffffff" stroke="#23262b" stroke-width="1.5"/>
      <g clip-path="url(#vBusClip)">
        <rect x="30" y="372" width="420" height="30" fill="#e8833a"/>
        <rect x="30" y="365" width="420" height="3" fill="#e8833a"/>
      </g>
      <rect x="48" y="312" width="116" height="42" rx="6" fill="url(#vGlass)"/>
      <rect x="208" y="312" width="132" height="42" rx="6" fill="url(#vGlass)"/>
      ${[86, 125, 252, 296].map(x => `<rect x="${x}" y="312" width="3" height="42" fill="#fff"/>`).join('')}
      <rect x="170" y="312" width="32" height="80" rx="4" fill="url(#vGlass)"/><rect x="185" y="312" width="2" height="80" fill="#fff"/>
      <rect x="348" y="312" width="32" height="80" rx="4" fill="url(#vGlass)"/><rect x="363" y="312" width="2" height="80" fill="#fff"/>
      <path d="M388 312h46a8 8 0 0 1 8 8v40h-54z" fill="url(#vGlass)"/>
      <rect x="392" y="301" width="44" height="7" rx="2" fill="#16181b"/><rect x="396" y="303" width="26" height="3" rx="1" fill="#f2b33d"/>
      <rect x="440" y="380" width="10" height="8" rx="2" fill="#f6d36b"/>
      ${wheel(120, 404)}${wheel(370, 404)}
      <!-- roof pod: background sensor + GPS/4G -->
      <g class="pod" data-part="bus-pod">
        <rect x="326" y="281" width="92" height="15" rx="7.5" fill="#f1efeb" stroke="#23262b" stroke-width="1.3"/>
        <rect x="332" y="287" width="58" height="3" rx="1.5" fill="#5b4ff5"/>
        ${[400, 405, 410].map(x => `<rect x="${x}" y="285" width="2" height="8" rx="1" fill="#6b6f75"/>`).join('')}
        <path d="M372 281V262" stroke="#23262b" stroke-width="1.6"/><circle cx="372" cy="261" r="3" fill="#5b4ff5"/>
        <ellipse cx="350" cy="281" rx="8" ry="4" fill="#d9d6d0" stroke="#23262b" stroke-width="1"/>
      </g>
      ${rig(56, 382, 100, 'bus-rig')}
    </g>

    <!-- garbage compactor truck -->
    <ellipse cx="690" cy="428" rx="180" ry="5" fill="rgba(0,0,0,.10)"/>
    <g class="truck">
      <rect x="520" y="390" width="336" height="9" rx="2" fill="#3a3d42"/>
      <path d="M500 316L522 300H530V392H500z" fill="#17633d" stroke="#23262b" stroke-width="1.3"/>
      <path d="M530 300Q530 288 542 288H756V392H530z" fill="#1f7a4d" stroke="#23262b" stroke-width="1.5"/>
      <rect x="560" y="302" width="176" height="56" rx="9" fill="#f4f5f2"/>
      <rect x="560" y="366" width="176" height="4" rx="2" fill="#f4f5f2" opacity=".75"/>
      <path d="M582 330h20m-10-10v20" stroke="#1f7a4d" stroke-width="3" stroke-linecap="round"/>
      <rect x="616" y="324" width="96" height="5" rx="2.5" fill="#cfd3cc"/><rect x="616" y="334" width="66" height="5" rx="2.5" fill="#cfd3cc"/>
      <path d="M764 300H832Q842 300 848 310L862 340V398H764z" fill="#f7f6f3" stroke="#23262b" stroke-width="1.5"/>
      <path d="M780 309H830Q836 309 840 316L851 340H780z" fill="url(#vGlass)"/>
      <rect x="770" y="348" width="2" height="44" fill="#d6d3cd"/>
      <rect x="849" y="378" width="14" height="20" rx="3" fill="#3a3d42"/>
      <rect x="852" y="352" width="9" height="6" rx="2" fill="#f6d36b"/>
      ${wheel(610, 404)}${wheel(820, 404)}
      <g class="pod" data-part="truck-pod">
        <rect x="770" y="287" width="58" height="13" rx="6.5" fill="#f1efeb" stroke="#23262b" stroke-width="1.3"/>
        <rect x="776" y="292" width="34" height="3" rx="1.5" fill="#5b4ff5"/>
        <path d="M792 287V270" stroke="#23262b" stroke-width="1.6"/><circle cx="792" cy="269" r="3" fill="#5b4ff5"/>
      </g>
      <g class="cam" data-part="truck-cam">
        <path class="cone" d="M847 292L1000 372V426H902z" fill="url(#vCone)" stroke="#5b4ff5" stroke-opacity=".35" stroke-dasharray="4 4"/>
        <rect x="832" y="284" width="20" height="14" rx="4" fill="#2b2e33"/>
        <circle cx="847" cy="291" r="4" fill="#1a1550" stroke="#9b93ff" stroke-width="1.5"/>
      </g>
      ${rig(536, 382, 590, 'truck-rig')}
    </g>
    <!-- heap ahead of the truck -->
    <g class="heap">
      <path d="M930 428Q938 404 956 402Q970 396 980 410Q992 414 996 428z" fill="#5a5148"/>
      <circle cx="948" cy="414" r="3" fill="#e5e7eb"/><circle cx="962" cy="408" r="2.5" fill="#3b82f6"/><circle cx="975" cy="418" r="3" fill="#e5e7eb"/>
      <circle cx="956" cy="420" r="2" fill="#d97706"/><circle cx="986" cy="422" r="2" fill="#65a30d"/><circle cx="968" cy="420" r="2" fill="#2b2b2b"/>
      <rect class="heap-box" x="924" y="392" width="76" height="40" rx="6" fill="none" stroke="#5b4ff5" stroke-width="1.5" stroke-dasharray="5 3"/>
    </g>

    <!-- callouts -->
    ${callout('c-bus-wake', 'Wake sensor', 20, 454, [71, 404], 'M71 454V404')}
    ${callout('c-bus-pod', 'Roof pod', 176, 216, [334, 281], 'M316 236H334V281')}
    ${callout('c-truck-wake', 'Wake sensor', 486, 454, [551, 404], 'M551 454V404')}
    ${callout('c-truck-cam', 'Dashcam', 856, 216, [842, 284], 'M870 256V270H842V284')}

    <g class="vpackets"></g>
  </svg>`;
}

// Work Tracker on a road sweeper and a water tanker
function buildWorkVehicles() {
  const chipX = i => 20 + i * 196;
  const bodies = BODIES.map((b, i) => {
    const focus = b.id === 'contractor';
    return `<g class="vb${focus ? ' focus' : ' mute'}" data-body="${b.id}">
      <rect x="${chipX(i)}" y="18" width="176" height="56" rx="16"/>
      <text x="${chipX(i) + 16}" y="42" class="vb-n">${b.name}</text>
      <text x="${chipX(i) + 16}" y="60" class="vb-s">${focus ? 'km caught' : b.sub}</text>
      <text x="${chipX(i) + 160}" y="52" text-anchor="end" class="vb-c" data-count="${focus ? 'caught' : b.id}">0</text>
    </g>`;
  }).join('');
  const bx = chipX(1) + 88;
  return `
  <svg class="veh-svg veh-svg-work" viewBox="0 0 1000 500" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Work Tracker on a road sweeper and a water tanker">
    <defs>
      <linearGradient id="wGlass" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#3a4f6e"/><stop offset="1" stop-color="#22324a"/></linearGradient>
      <linearGradient id="wTank" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#5b9ad8"/><stop offset=".55" stop-color="#3d7cc9"/><stop offset="1" stop-color="#2f66a8"/></linearGradient>
    </defs>

    <path id="wl-c" class="vlink" d="M500 150C500 112 ${bx} 116 ${bx} 74"/>
    <path id="wl-sw" class="vlink up" d="M273 298V214H470V196"/>
    <path id="wl-tk" class="vlink up" d="M880 300V214H530V196"/>
    ${bodies}

    <g class="vplat">
      <rect x="400" y="150" width="200" height="46" rx="23"/>
      <path d="M432 180h22a7 7 0 0 0 0-14a10 10 0 0 0-19-2a6.5 6.5 0 0 0-3 16z" fill="none" stroke="#fff" stroke-width="2" stroke-linejoin="round"/>
      <text x="466" y="178" class="vp-t">SiltLoop platform</text>
    </g>

    <rect x="0" y="426" width="1000" height="24" fill="#ebe7e0"/>
    <line x1="0" x2="1000" y1="438" y2="438" stroke="#fff" stroke-width="2.5" stroke-dasharray="22 16"/>

    <!-- compact road sweeper -->
    <ellipse cx="230" cy="428" rx="170" ry="5" fill="rgba(0,0,0,.10)"/>
    <g class="sweeper">
      <path d="M72 330Q72 314 88 314H286V400H72z" fill="#f7f6f3" stroke="#23262b" stroke-width="1.5"/>
      <rect x="72" y="376" width="214" height="24" fill="#2f6fde"/>
      <path d="M72 330Q72 314 88 314H286V400H72z" fill="none" stroke="#23262b" stroke-width="1.5"/>
      ${[98, 116, 134, 152].map(x => `<rect x="${x}" y="326" width="10" height="40" rx="3" fill="#e4e1db"/>`).join('')}
      <rect x="176" y="326" width="96" height="40" rx="7" fill="#eceae5"/>
      <path d="M190 346h68" stroke="#c9c6bf" stroke-width="3" stroke-linecap="round"/>
      <path d="M286 300H344Q356 300 362 312L380 352V400H286z" fill="#f7f6f3" stroke="#23262b" stroke-width="1.5"/>
      <path d="M298 310H342Q348 310 352 318L366 350H298z" fill="url(#wGlass)"/>
      <rect x="286" y="376" width="94" height="24" fill="#2f6fde"/>
      <rect x="370" y="380" width="12" height="8" rx="2" fill="#f6d36b"/>
      <rect x="222" y="294" width="14" height="8" rx="3" fill="#f2b33d"/>
      ${wheel(132, 404, 19)}${wheel(330, 404, 19)}
      <!-- side brush -->
      <g class="brush" transform="translate(394 420)">
        <ellipse rx="34" ry="7" fill="#f2b33d" opacity=".35"/>
        <g transform="scale(1 .2)"><g class="brush-spin">${Array.from({ length: 14 }, (_, i) => { const a = (i / 14) * Math.PI * 2; return `<line x1="0" y1="0" x2="${(Math.cos(a) * 32).toFixed(1)}" y2="${(Math.sin(a) * 32).toFixed(1)}" stroke="#c9861b" stroke-width="2.4"/>`; }).join('')}<animateTransform attributeName="transform" type="rotate" from="0" to="360" dur="0.9s" repeatCount="indefinite"/></g></g>
        <rect x="-5" y="-26" width="10" height="20" rx="3" fill="#3a3d42"/>
      </g>
      <path d="M380 372H394V394" fill="none" stroke="#3a3d42" stroke-width="3"/>
      <!-- Work Tracker: roof box + GPS, current clamp on the brush motor line -->
      <g class="wnode" data-part="sw-node">
        <rect x="250" y="298" width="46" height="16" rx="5" fill="#2b2e33"/>
        <rect x="254" y="302" width="26" height="3" rx="1.5" fill="#5b4ff5"/>
        <circle cx="289" cy="306" r="2.4" fill="#9b93ff" class="rig-led"/>
        <ellipse cx="262" cy="297" rx="7" ry="3" fill="#d9d6d0" stroke="#23262b" stroke-width="1"/>
        <path class="wnode-wire" d="M292 314V364H394V396" fill="none" stroke="#5b4ff5" stroke-width="1.6" stroke-dasharray="3 3"/>
        <rect x="386" y="386" width="16" height="10" rx="3" fill="#d81b60" stroke="#fff" stroke-width="1"/>
      </g>
    </g>

    <!-- water tanker -->
    <ellipse cx="740" cy="428" rx="220" ry="5" fill="rgba(0,0,0,.10)"/>
    <g class="tanker">
      <rect x="548" y="388" width="310" height="10" rx="2" fill="#3a3d42"/>
      <rect x="560" y="316" width="290" height="72" rx="34" fill="url(#wTank)" stroke="#23262b" stroke-width="1.5"/>
      <rect x="586" y="326" width="238" height="3" rx="1.5" fill="#fff" opacity=".35"/>
      <text x="705" y="358" text-anchor="middle" class="tk-t">Fills at STP · treated water</text>
      <rect x="690" y="306" width="30" height="12" rx="3" fill="#2f66a8" stroke="#23262b" stroke-width="1"/>
      <path d="M858 304H912Q922 304 928 314L944 344V398H858z" fill="#f7f6f3" stroke="#23262b" stroke-width="1.5"/>
      <path d="M872 312H912Q918 312 922 320L934 344H872z" fill="url(#wGlass)"/>
      <rect x="936" y="380" width="12" height="18" rx="3" fill="#3a3d42"/>
      <rect x="938" y="356" width="8" height="6" rx="2" fill="#f6d36b"/>
      ${wheel(620, 404, 19)}${wheel(668, 404, 19)}${wheel(900, 404, 19)}
      <!-- pump, flow meter, spray bar -->
      <path d="M560 372H536V404" fill="none" stroke="#3a3d42" stroke-width="4"/>
      <rect x="520" y="404" width="34" height="6" rx="2" fill="#3a3d42"/>
      <g class="spray">${[524, 532, 540, 548].map((x, i) => `<path d="M${x} 410L${x - 10 - i * 2} 426" stroke="#6aa9d8" stroke-width="2" stroke-dasharray="2 4" stroke-linecap="round"/>`).join('')}</g>
      <g class="wnode" data-part="tk-meter">
        <circle cx="575" cy="372" r="9" fill="#fff" stroke="#00acc1" stroke-width="2.4"/>
        <path d="M575 372l4-4" stroke="#23262b" stroke-width="1.4" stroke-linecap="round"/>
      </g>
      <g class="wnode" data-part="tk-node">
        <rect x="864" y="290" width="40" height="14" rx="5" fill="#2b2e33"/>
        <rect x="868" y="294" width="22" height="3" rx="1.5" fill="#5b4ff5"/>
        <circle cx="898" cy="297" r="2.2" fill="#9b93ff" class="rig-led"/>
        <path class="wnode-wire" d="M866 304V310H575V363" fill="none" stroke="#5b4ff5" stroke-width="1.4" stroke-dasharray="3 3" opacity=".8"/>
      </g>
    </g>

    ${callout('c-sw-node', 'Work Tracker', 40, 222, [252, 305], 'M180 242H252V298')}
    ${callout('c-sw-brush', 'Brush sensor', 238, 454, [394, 396], 'M378 454V410H394V396')}
    ${callout('c-tk-meter', 'Pump flow meter', 454, 454, [575, 381], 'M575 454V381')}
    ${callout('c-tk-node', 'Work Tracker', 700, 236, [866, 297], 'M840 256H852V297H864')}

    <g class="vpackets"></g>
  </svg>`;
}

function callout(id, name, x, y, part, leader) {
  const w = 140, h = 40;
  return `<g class="vc" id="${id}">
    <path d="${leader}" class="vc-l"/>
    <circle cx="${part[0]}" cy="${part[1]}" r="3.5" class="vc-d"/>
    <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="12"/>
    <text x="${x + 12}" y="${y + 16}" class="vc-n">${name}</text>
    <text x="${x + 12}" y="${y + 32}" class="vc-v">–</text>
  </g>`;
}

// ---------- mount ----------
export function mountHardware(container, ctx) {
  const { bus } = ctx;
  const A = ctx.A || {};
  const dumpName = id => (A.dumps && A.dumps[id] ? A.dumps[id].name : `spot ${id + 1}`);
  const totalMin = COMPONENTS.reduce((s, c) => s + c[1] * c[3], 0);
  const totalMax = COMPONENTS.reduce((s, c) => s + c[1] * c[4], 0);
  // one node carries either the brush sensor (sweeper) or the flow meter (tanker)
  const wCommon = WORK_COMPONENTS.filter(c => c[5] === 'both');
  const wSensor = WORK_COMPONENTS.filter(c => c[5] !== 'both');
  const wMin = wCommon.reduce((s, c) => s + c[3], 0) + Math.min(...wSensor.map(c => c[3]));
  const wMax = wCommon.reduce((s, c) => s + c[4], 0) + Math.max(...wSensor.map(c => c[4]));
  const fitTag = f => (f === 'both' ? '' : ` <span class="fit">${f === 'sweeper' ? 'Sweeper' : 'Tanker'}</span>`);

  container.innerHTML = `
  <div class="hw-root">
    <section class="hw-card hw-main">
      <header class="hw-head">
        <div class="hw-title"><h2>Hardware kit</h2><span class="hw-pill plan">Parts bought · wiring next</span></div>
        <div class="hw-tabs" role="tablist">
          <button class="on" data-tab="vehicle" role="tab">On the vehicle</button>
          <button data-tab="wiring" role="tab">Wiring</button>
          <button data-tab="c3d" role="tab">3D circuit</button>
          <button data-tab="live" role="tab">Live readings</button>
          <button data-tab="schem" role="tab">Schematic</button>
          <button data-tab="pins" role="tab">Pin diagram</button>
          <button data-tab="parts" role="tab">Parts &amp; cost</button>
        </div>
      </header>
      <div class="hw-body">
        <div class="hw-pane hw-veh" data-pane="vehicle">
          <div class="veh-wrap">
            <div class="hw-seg veh-seg"><button class="on" data-veh="rig">Dust Box</button><button data-veh="work">Work Tracker</button></div>
            <div class="veh-view" data-vv="rig">${buildVehicles()}</div>
            <div class="veh-view" data-vv="work" hidden>${buildWorkVehicles()}</div>
            <div class="veh-before">Dust Boxes run in the SiltLoop view</div>
          </div>
          <div class="ba">
            <div class="ba-card today">
              <div class="ba-h"><b>Today</b><span>Fixed routes · unverified km</span></div>
              <div class="ba-n"><div><b data-ba="b-pm">–</b><span>PM10 index</span></div><div><b data-ba="b-em">–</b><span>Road dust kg/day</span></div><div><b data-ba="b-km">–</b><span>Proven km/day</span></div></div>
              <div class="ba-f"><span>Paid, not swept</span><b data-ba="b-skip">–</b><i>undetected</i></div>
            </div>
            <div class="ba-card after">
              <div class="ba-h"><b>With SiltLoop</b><span>Dust map every pass · verified km</span></div>
              <div class="ba-n"><div><b data-ba="a-pm">–</b><em data-d="pm"></em><span>PM10 index</span></div><div><b data-ba="a-em">–</b><em data-d="em"></em><span>Road dust kg/day</span></div><div><b data-ba="a-km">–</b><em data-d="km"></em><span>Proven km/day</span></div></div>
              <div class="ba-f"><span>Caught by Work Tracker</span><b data-ba="a-caught">–</b><i class="ok">flagged</i></div>
            </div>
          </div>
        </div>
        <div class="hw-pane hw-board" data-pane="wiring" hidden>
          <div class="wire-bar"><div class="hw-seg"><button class="on" data-wv="rig">Dust Box</button><button data-wv="work">Work Tracker</button></div><span class="hw-pill plan wv-pill" hidden>Planned · not built</span></div>
          <div class="wv" data-wv-pane="rig">${buildDiagram()}
            <div class="hw-legend">
              <span><i style="background:#e53935"></i>5 V</span><span><i style="background:#fb8c00"></i>3.3 V</span><span><i style="background:#263238"></i>GND</span>
              <span><i style="background:#2e7d32"></i>Wake</span><span><i style="background:#7b1fa2"></i>Background</span><span><i style="background:#1565c0"></i>GPS</span>
              <span><i style="background:#00897b"></i>I2C</span><span><i style="background:#fdd835"></i>SPI</span>
            </div>
          </div>
          <div class="wv" data-wv-pane="work" hidden>${buildWorkDiagram()}
            <div class="hw-legend">
              <span><i style="background:#e53935"></i>5 V</span><span><i style="background:#263238"></i>GND</span><span><i style="background:#1565c0"></i>GPS</span>
              <span><i style="background:#d81b60"></i>Brush current</span><span><i style="background:#00acc1"></i>Pump flow</span><span><i style="background:#fdd835"></i>SPI</span>
            </div>
          </div>
        </div>
        <div class="hw-pane hw-doc" data-pane="c3d" hidden>
          <div class="hw-doc-bar"><span>Live 3D breadboard with the firmware logic running: sliders, serial monitor and the ESP32-CAM photo trigger.</span><a class="hw-pill plan" href="circuit3d.html" target="_blank" rel="noopener" style="text-decoration:none;background:#134238;color:#fff">Open full screen ↗</a></div>
          <iframe class="hw-frame" data-src="circuit3d.html" title="Dust Box 3D circuit" loading="lazy"></iframe>
        </div>
        <div class="hw-pane hw-doc" data-pane="live" hidden>
          <div class="hw-doc-bar"><span>Real readings from the box. By USB: Chrome/Edge, Connect, pick the ESP32 port. By Wi-Fi: join DustBox-BITFLARE (dustbox123) and open http://192.168.4.1 on any phone.</span><a class="hw-pill plan" href="live.html" target="_blank" rel="noopener" style="text-decoration:none;background:#134238;color:#fff">Open full screen ↗</a></div>
          <iframe class="hw-frame hw-frame-live" data-src="live.html" allow="serial" title="Dust Box live readings" loading="lazy"></iframe>
        </div>
        <div class="hw-pane hw-doc" data-pane="schem" hidden>
          <div class="hw-doc-bar"><span>Net-label schematic. Labels with the same name are connected. Dashed parts are still to buy.</span><label>Zoom <input type="range" class="hw-zoom" min="0.6" max="2.5" step="0.1" value="1"></label><a class="hw-pill plan" href="assets/hw/schematic.svg" target="_blank" rel="noopener" style="text-decoration:none">Open SVG ↗</a></div>
          <div class="hw-scroll"><img class="hw-img" src="assets/hw/schematic.svg" alt="Dust Box schematic" style="width:100%"></div>
        </div>
        <div class="hw-pane hw-doc" data-pane="pins" hidden>
          <div class="hw-doc-bar"><span>Breadboard pin diagram from the hardware guide, with the pin table.</span><label>Zoom <input type="range" class="hw-zoom" min="0.6" max="2.5" step="0.1" value="1"></label></div>
          <div class="hw-pins-grid">
            <div class="hw-scroll"><img class="hw-img" src="assets/hw/pin-diagram.png" alt="Dust Box pin diagram" style="width:100%"></div>
            <div class="hw-scroll"><table class="hw-pintable"><thead><tr><th>ESP32 pin</th><th>Goes to</th><th>Note</th></tr></thead><tbody><tr><td>GPIO16 · D16</td><td>PMS5003 wake TX</td><td>UART2 RX, 9600</td></tr><tr><td>GPIO17 · D17</td><td>PMS5003 wake RX</td><td>UART2 TX</td></tr><tr><td>GPIO4 · D4</td><td>PMS5003 wake SET</td><td>HIGH = awake</td></tr><tr><td>GPIO32 · D32</td><td>PMS5003 background TX</td><td>UART1 RX (second sensor, later)</td></tr><tr><td>GPIO33 · D33</td><td>PMS5003 background RX</td><td>UART1 TX</td></tr><tr><td>GPIO13 · D13</td><td>PMS5003 background SET</td><td></td></tr><tr><td>GPIO26 · D26</td><td>NEO-6M TX</td><td>software serial 9600</td></tr><tr><td>GPIO27 · D27</td><td>NEO-6M RX</td><td></td></tr><tr><td>GPIO21 · D21</td><td>DHT22 DATA</td><td>module has its own pull-up</td></tr><tr><td>GPIO5 · D5</td><td>microSD CS</td><td>SPI</td></tr><tr><td>GPIO18 · D18</td><td>microSD SCK</td><td>SPI</td></tr><tr><td>GPIO23 · D23</td><td>microSD MOSI</td><td>SPI</td></tr><tr><td>GPIO19 · D19</td><td>microSD MISO</td><td>SPI</td></tr><tr><td>GPIO25 · D25</td><td>ESP32-CAM IO13</td><td>200 ms pulse = take a photo</td></tr><tr><td>GPIO2 · D2</td><td>blue status LED</td><td>on the board</td></tr><tr><td>VIN</td><td>5 V rail</td><td>power bank or LM2596</td></tr><tr><td>3V3</td><td>DHT22 VCC only</td><td>the only 3.3 V load</td></tr><tr><td>GND ×2</td><td>GND rails</td><td>one star point</td></tr></tbody></table></div>
          </div>
        </div>
        <div class="hw-pane hw-parts" data-pane="parts" hidden>
          <div class="parts-total"><div><span>Dust Box</span><b>₹${fmt(totalMin)}–${fmt(totalMax)}</b></div><div class="wp"><span>Work Tracker</span><b>₹${fmt(wMin)}–${fmt(wMax)}</b></div></div>
          <div class="parts-grid">
            <div>
              <h3 class="parts-h">Dust Box</h3>
              <table>
                <thead><tr><th>Part</th><th>Qty</th><th>Role</th><th class="r">₹ each</th></tr></thead>
                <tbody>${COMPONENTS.map(c => `<tr><td>${c[0]}</td><td>${c[1]}</td><td>${c[2]}</td><td class="r">${fmt(c[3])}–${fmt(c[4])}</td></tr>`).join('')}</tbody>
              </table>
            </div>
            <div>
              <h3 class="parts-h">Work Tracker</h3>
              <table>
                <thead><tr><th>Part</th><th>Role</th><th class="r">₹ each</th></tr></thead>
                <tbody>${WORK_COMPONENTS.map(c => `<tr><td>${c[0]}${fitTag(c[5])}</td><td>${c[2]}</td><td class="r">${fmt(c[3])}–${fmt(c[4])}</td></tr>`).join('')}</tbody>
              </table>
            </div>
          </div>
          <div class="hw-note-line" title="Prices from memory of typical Indian online listings; not checked. Work Tracker total assumes one sensor: current clamp on sweepers or flow meter on tankers.">Approximate prices · not checked</div>
        </div>
      </div>
      <div class="hw-tip" hidden></div>
    </section>

    <section class="hw-card hw-live">
      <header class="hw-head">
        <div class="hw-title"><h2>Live Dust Box</h2><span class="hw-pill sim">Simulated</span></div>
        <select class="hw-select" aria-label="Dust Box to follow"><option value="">Waiting…</option></select>
      </header>
      <div class="hw-before" hidden>Switch to SiltLoop to stream</div>
      <div class="hw-vals">
        <div class="v main"><b data-v="wake">–</b><span>Wake</span></div>
        <div class="v"><b data-v="bg">–</b><span>Background</span></div>
        <div class="v delta"><b data-v="delta">–</b><span>Road dust</span></div>
      </div>
      <div class="hw-unit">µg/m³ PM10</div>
      <div class="hw-spark"><canvas></canvas></div>
      <div class="hw-meta">
        <div><span>Speed</span><b data-v="speed">–</b></div>
        <div><span>RH · Temp</span><b data-v="rh">–</b></div>
        <div><span>Packet</span><b data-v="packet">–</b></div>
      </div>
      <div class="hw-gps"><b data-v="gps">–</b><span data-v="road"></span></div>
      <div class="hw-serial-wrap">
        <div class="hw-serial-head"><span>Serial · 115200</span><i class="hw-led-dot"></i></div>
        <div class="hw-serial" role="log" aria-live="off"></div>
      </div>
    </section>
  </div>`;

  const root = container.querySelector('.hw-root');
  const svg = root.querySelector('.hw-svg');
  const vsvg = root.querySelector('.veh-svg');
  const tip = root.querySelector('.hw-tip');
  const dotsG = svg.querySelector('.hw-dots');
  const select = root.querySelector('.hw-select');
  const serial = root.querySelector('.hw-serial');
  const beforeNote = root.querySelector('.hw-before');
  const canvas = root.querySelector('.hw-spark canvas');
  const vpk = vsvg.querySelector('.vpackets');
  const wsvg = root.querySelector('.hw-svg-work');
  const wvs = root.querySelector('.veh-svg-work');
  const wvpk = wvs.querySelector('.vpackets');
  const ledEl = svg.querySelector('.hw-led');
  const serialLed = root.querySelector('.hw-led-dot');
  let tab = 'vehicle', vehView = 'rig', wireView = 'rig';

  // tabs
  root.querySelectorAll('.hw-tabs button').forEach(b => b.addEventListener('click', () => {
    tab = b.dataset.tab;
    root.querySelectorAll('.hw-tabs button').forEach(x => x.classList.toggle('on', x === b));
    root.querySelectorAll('[data-pane]').forEach(p => { p.hidden = p.dataset.pane !== tab; });
    if (tab === 'c3d' || tab === 'live') { const f = root.querySelector(`[data-pane="${tab}"] .hw-frame`); if (f && !f.src) f.src = f.dataset.src; }
  }));
  root.querySelectorAll('.hw-zoom').forEach(z => z.addEventListener('input', () => { const img = z.closest('.hw-pane').querySelector('.hw-img'); img.style.width = (z.value * 100) + '%'; }));
  root.querySelectorAll('[data-veh]').forEach(b => b.addEventListener('click', () => {
    vehView = b.dataset.veh;
    root.querySelectorAll('[data-veh]').forEach(x => x.classList.toggle('on', x === b));
    root.querySelectorAll('[data-vv]').forEach(p => { p.hidden = p.dataset.vv !== vehView; });
  }));
  root.querySelectorAll('[data-wv]').forEach(b => b.addEventListener('click', () => {
    wireView = b.dataset.wv;
    root.querySelectorAll('[data-wv]').forEach(x => x.classList.toggle('on', x === b));
    root.querySelectorAll('[data-wv-pane]').forEach(p => { p.hidden = p.dataset.wvPane !== wireView; });
    root.querySelector('.wv-pill').hidden = wireView !== 'work';
    tip.hidden = true;
  }));

  // ---------- net highlight + tooltip (both wiring diagrams) ----------
  const showTip = (evt, html) => {
    const r = root.getBoundingClientRect();
    tip.innerHTML = html; tip.hidden = false;
    tip.style.left = `${Math.min(evt.clientX - r.left + 14, r.width - 260)}px`;
    tip.style.top = `${evt.clientY - r.top + 14}px`;
  };
  function attachHover(el) {
    const highlight = net => {
      el.classList.toggle('hw-dim', !!net);
      el.querySelectorAll('[data-net]').forEach(e => e.classList.toggle('hl', !!net && e.dataset.net === net));
    };
    el.addEventListener('mousemove', evt => {
      const note = evt.target.closest('.hw-note[data-tip]');
      if (note) { highlight(null); showTip(evt, `<div class="tp-info">${esc(note.dataset.tip)}</div>`); return; }
      const dim = evt.target.closest('.hw-pin.dim');
      if (dim) { highlight(null); showTip(evt, `<div class="tp-pin">${esc(dim.dataset.tip || '')}</div><div class="tp-info">Unused</div>`); return; }
      const t = evt.target.closest('[data-net]');
      if (!t || !t.dataset.net) { highlight(null); tip.hidden = true; return; }
      const net = NETS[t.dataset.net];
      highlight(t.dataset.net);
      const pin = t.dataset.tip ? `<div class="tp-pin">${esc(t.dataset.tip)}</div>` : '';
      showTip(evt, `${pin}<div class="tp-net"><i style="background:${net.color}"></i>${esc(net.label)}<em>${net.kind.toUpperCase()}</em></div><div class="tp-info">${esc(net.info)}</div>`);
    });
    el.addEventListener('mouseleave', () => { highlight(null); tip.hidden = true; });
  }
  attachHover(svg); attachHover(wsvg);

  // ---------- signal dots on wires ----------
  const dots = [];
  const mkDiag = (el, wires, espYs, glow) => {
    const netWires = {};
    wires.forEach((w, i) => { (netWires[w[0]] ||= []).push(i); });
    return { dotsG: el.querySelector('.hw-dots'), wires, pts: wires.map(wirePath), espYs, netWires, glow };
  };
  const DIAG = { rig: mkDiag(svg, WIRES, [218, 324], 'hwGlow'), work: mkDiag(wsvg, WORK_WIRES, W_ESP_Y, 'wGlow') };
  function spawn(net, speed = 1, which = 'rig') {
    if (tab !== 'wiring' || wireView !== which) return;
    const D = DIAG[which];
    for (const i of D.netWires[net] || []) {
      let pts = D.pts[i];
      const w = D.wires[i];
      const endsAtEsp = D.espYs.includes(w[5]);
      const flow = NETS[net].flow;
      if ((flow === 'in' && !endsAtEsp) || (flow === 'out' && endsAtEsp)) pts = [...pts].reverse();
      const c = document.createElementNS(NS, 'circle');
      c.setAttribute('r', '3.2'); c.setAttribute('fill', '#fff'); c.setAttribute('stroke', NETS[net].color); c.setAttribute('stroke-width', '2');
      c.setAttribute('filter', `url(#${D.glow})`);
      D.dotsG.appendChild(c);
      dots.push({ c, pts, t: 0, v: (0.55 + Math.random() * 0.25) * speed / Math.max(60, polyLen(pts)) * 160 });
    }
  }

  // ---------- packets on the vehicle diagram (vehicle → platform → bodies) ----------
  const vpackets = [];
  const vpath = id => vsvg.querySelector(`#${id}`);
  function vpacket(pathEls, color, label, dur, onDone, layer = vpk) {
    const g = document.createElementNS(NS, 'g');
    const c = document.createElementNS(NS, 'circle');
    c.setAttribute('r', label ? '5' : '4'); c.setAttribute('fill', color); c.setAttribute('stroke', '#fff'); c.setAttribute('stroke-width', '1.5');
    g.appendChild(c);
    if (label) {
      const t = document.createElementNS(NS, 'text');
      t.setAttribute('class', 'vp-pkt'); t.setAttribute('y', '-10'); t.setAttribute('text-anchor', 'middle'); t.textContent = label;
      g.appendChild(t);
    }
    layer.appendChild(g);
    const segs = pathEls.map(p => ({ p, L: p.getTotalLength() }));
    vpackets.push({ g, segs, total: segs.reduce((s, x) => s + x.L, 0), t: 0, dur, onDone, label: !!label });
  }

  // ---------- live state ----------
  const rigs = new Map();
  let follow = null;
  let readings = 0;
  const counts = { pmc: 0, contractor: 0, mpcb: 0, ward: 0, iccc: 0, caught: 0 };
  const work = { swKm: 0, lastCaught: 0, brushOff: 0, pumpOff: 0, swT: 0, tkT: 0, pulseT: 0 };
  const setVal = (k, v) => { const e = root.querySelector(`[data-v="${k}"]`); if (e) e.textContent = v; };
  const setCall = (id, v, hot = false) => {
    const g = root.querySelector(`#${id}`);
    if (!g) return;
    g.querySelector('.vc-v').textContent = v;
    g.classList.toggle('hot', hot);
  };
  let camHold = 0;

  function log(line, cls = '') {
    const d = document.createElement('div');
    if (cls) d.className = cls;
    d.textContent = line;
    serial.appendChild(d);
    while (serial.childElementCount > 200) serial.firstElementChild.remove();
    serial.scrollTop = serial.scrollHeight;
  }

  function onRig(r) {
    if (!rigs.has(r.id)) {
      rigs.set(r.id, { hist: [] });
      const o = document.createElement('option');
      o.value = r.id; o.textContent = `${r.id} · ${r.type === 'garbage' ? 'garbage truck' : 'bus'}`;
      if (!follow) { select.innerHTML = ''; follow = r.id; }
      select.appendChild(o);
      select.value = follow;
    }
    const st = rigs.get(r.id);
    st.last = r;
    st.hist.push([r.wake, r.bg]);
    if (st.hist.length > 60) st.hist.shift();
    readings++;
    counts.iccc++;
    if (!visible) return;

    // vehicle diagram: callouts + uplink pulse per vehicle type
    if (r.type === 'garbage') {
      setCall('c-truck-wake', `${Math.round(r.wake)} µg/m³`, r.delta > 60);
      if (tab === 'vehicle') vpacket([vpath('vl-truck')], '#5b4ff5', null, 1.1);
    } else {
      setCall('c-bus-wake', `${Math.round(r.wake)} µg/m³`, r.delta > 60);
      setCall('c-bus-pod', `BG ${Math.round(r.bg)} · ${Math.round(r.speedKmh)} km/h`);
      if (tab === 'vehicle') vpacket([vpath('vl-bus')], '#5b4ff5', null, 1.1);
    }

    for (const c of r.camDetections || []) {
      if (c.falseAlarm) log(`${hm(r.t)} ${r.id} cam false alarm · filtered`, 'cam warn');
      else {
        log(`${hm(r.t)} ${r.id} cam heap · ${dumpName(c.dumpId)} ${c.conf.toFixed(2)}`, 'cam');
        setCall('c-truck-cam', `Heap ${c.conf.toFixed(2)}`, true);
        vsvg.querySelector('.heap').classList.add('spot');
        camHold = 3;
      }
      const pulse = svg.querySelector('.cam-pulse circle');
      pulse.classList.remove('go'); void pulse.getBBox(); pulse.classList.add('go');
    }
    if (r.id !== follow) return;

    ['wake_tx', 'bg_tx', 'gps_tx', 'i2c_sda', 'i2c_scl'].forEach(n => spawn(n, 1.6));
    ['sd_mosi', 'sd_sck', 'sd_cs'].forEach(n => spawn(n, 1.8));
    if (Math.random() < 0.2) ['wake_rx', 'bg_rx'].forEach(n => spawn(n, 1.4));
    ledEl.classList.remove('blink'); void ledEl.getBBox(); ledEl.classList.add('blink');
    serialLed.classList.remove('blink'); void serialLed.offsetWidth; serialLed.classList.add('blink');

    setVal('wake', Math.round(r.wake));
    setVal('bg', Math.round(r.bg));
    setVal('delta', Math.round(r.delta));
    setVal('speed', `${Math.round(r.speedKmh)} km/h`);
    setVal('rh', `${Math.round(r.rh)}% · ${r.tempC.toFixed(0)}°`);
    setVal('packet', `#${r.packet}`);
    setVal('gps', `${r.lat.toFixed(5)}, ${r.lon.toFixed(5)}`);
    setVal('road', r.roadName || '');
    root.querySelector('.v.delta').classList.toggle('hot', r.delta > 60);

    log(`${hm(r.t)} ${r.id} W${Math.round(r.wake)} B${Math.round(r.bg)} Δ${Math.round(r.delta)} ${Math.round(r.speedKmh)}km/h #${r.packet}`);
    if (r.wet) log(`${hm(r.t)} ${r.id} wet road · flagged`, 'warn');
    drawSpark();
  }

  function onOrders(o) {
    if (o.world !== 'after') return;
    const km = A.segs ? o.sweep.reduce((s, id) => s + (A.segs[id] ? A.segs[id].len / 1000 : 0), 0) : o.sweep.length * 0.05;
    const items = [
      ['pmc', o.sweep.length + o.clears.length, `${o.sweep.length} orders`],
      ['contractor', km, `${km.toFixed(1)} km`],
      ['mpcb', o.gateFlags.length, `${o.gateFlags.length} notice${o.gateFlags.length === 1 ? '' : 's'}`],
      ['ward', o.alerts.length, `${o.alerts.length} alerts`],
      ['iccc', 0, 'report'],
    ];
    const caught = o.kmCaught || 0;
    counts.caught += caught;
    work.swKm = km; work.lastCaught = caught;
    const live = visible && tab === 'vehicle' && !(ctx.getWorld && ctx.getWorld() === 'before');
    items.forEach(([id, n, label], i) => {
      counts[id] += n;
      if (!live || vehView !== 'rig') return;
      if (id === 'mpcb' && !n) return;
      setTimeout(() => vpacket([vpath('vl-b' + i)], '#16181b', label, 1.6, () => flashBody(id)), i * 220);
    });
    if (live && vehView === 'work') vpacket([wvs.querySelector('#wl-c')], caught > 0 ? '#e5484d' : '#16181b', `${caught.toFixed(1)} km caught`, 1.6, () => flashBody('contractor'), wvpk);
    if (caught > 0) work.brushOff = 4;
    updateCounts();
    if (visible) {
      log(`23:59 server ${o.sweep.length} sweep · ${o.gateFlags.length} gate · ${o.alerts.length} alerts`, 'srv');
      if (caught > 0) log(`23:59 Work Tracker ${caught.toFixed(1)} km brush OFF · flagged`, 'warn');
      if (o.gates && o.gates.length) {
        const n = s => o.gates.filter(g => g.status === s).length;
        log(`23:59 gates ${n('verified')} clean · ${n('flagged')} flagged`, 'srv');
      }
    }
  }
  function updateCounts() {
    for (const [id, n] of Object.entries(counts)) {
      root.querySelectorAll(`[data-count="${id}"]`).forEach(e => { e.textContent = id === 'contractor' || id === 'caught' ? n.toFixed(1) : fmt(n); });
    }
  }
  function flashBody(id) {
    root.querySelectorAll(`[data-body="${id}"]`).forEach(b => { b.classList.remove('flash'); void b.getBBox(); b.classList.add('flash'); });
  }

  // before / after numbers
  function updateBA() {
    const sim = ctx.sim;
    if (!sim || !sim.compare) return;
    let c;
    try { c = sim.compare(); } catch { return; }
    if (!c || !c.days) return;
    const set = (k, v) => { const e = root.querySelector(`[data-ba="${k}"]`); if (e) e.textContent = v; };
    const d = (k, b, a, lowerBetter = true) => {
      const e = root.querySelector(`[data-d="${k}"]`); if (!e) return;
      if (b == null || a == null || !b) { e.textContent = 'new'; e.className = 'good'; return; }
      const p = ((a - b) / b) * 100;
      e.textContent = `${p > 0 ? '↑' : '↓'} ${Math.abs(p).toFixed(0)}%`;
      e.className = (lowerBetter ? p < 0 : p > 0) ? 'good' : 'bad';
    };
    set('b-pm', fmt(c.pmRoadside.before)); set('a-pm', fmt(c.pmRoadside.after)); d('pm', c.pmRoadside.before, c.pmRoadside.after);
    set('b-em', fmt(c.emisKg.before)); set('a-em', fmt(c.emisKg.after)); d('em', c.emisKg.before, c.emisKg.after);
    set('b-km', '—'); set('a-km', (c.kmProven.after ?? 0).toFixed(1)); d('km', 0, c.kmProven.after, false);
    if (sim.summary) {
      try {
        const b = sim.summary('before'), a = sim.summary('after');
        if (b && b.kmSkippedTotal != null) set('b-skip', `${b.kmSkippedTotal.toFixed(1)} km`);
        if (a && a.kmCaughtTotal != null) set('a-caught', `${a.kmCaughtTotal.toFixed(1)} km`);
      } catch { /* summary not ready */ }
    }
  }

  // Work Tracker: callout states on the sweeper / tanker view
  function workTick(dt, after) {
    const hour = ctx.sim && Number.isFinite(ctx.sim.hour) ? ctx.sim.hour : 12;
    const onShift = hour >= 5 && hour < 11;
    if (!after) {
      setCall('c-sw-node', 'Not fitted'); setCall('c-sw-brush', '–'); setCall('c-tk-meter', '–'); setCall('c-tk-node', 'Not fitted');
      return;
    }
    if (work.brushOff > 0) work.brushOff -= dt;
    const off = work.brushOff > 0;
    const verified = Math.max(0, work.swKm - work.lastCaught) * Math.min(1, Math.max(0, (hour - 5) / 6));
    setCall('c-sw-node', off ? 'Brush OFF · flagged' : `Brush ON · ${verified.toFixed(1)} km`, off);
    setCall('c-sw-brush', off ? 'No current' : onShift ? 'Current clamp' : 'Idle');
    wvs.querySelector('.sweeper').classList.toggle('off', off || !onShift);
    work.tkT -= dt;
    if (work.tkT <= 0) { work.tkT = 6 + Math.random() * 6; work.pumpOff = Math.random() < 0.25 ? 2.5 : 0; }
    if (work.pumpOff > 0) work.pumpOff -= dt;
    const pumpOn = work.pumpOff <= 0;
    setCall('c-tk-meter', pumpOn ? 'Pump ON · spraying' : 'Pump off');
    setCall('c-tk-node', pumpOn ? 'Flow logged' : 'Waiting');
    wvs.querySelector('.tanker').classList.toggle('off', !pumpOn);
    work.pulseT -= dt;
    if (work.pulseT <= 0 && visible && tab === 'vehicle' && vehView === 'work') {
      work.pulseT = 1.4;
      vpacket([wvs.querySelector('#wl-sw')], off ? '#e5484d' : '#5b4ff5', null, 1.1, null, wvpk);
      setTimeout(() => vpacket([wvs.querySelector('#wl-tk')], '#5b4ff5', null, 1.1, null, wvpk), 600);
    }
  }

  select.addEventListener('change', () => { follow = select.value; serial.innerHTML = ''; log(`-- ${follow} --`, 'srv'); drawSpark(); });

  function drawSpark() {
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    if (canvas.width !== Math.round(w * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
    const g = canvas.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    const st = rigs.get(follow);
    g.strokeStyle = '#efece7'; g.lineWidth = 1;
    for (let i = 1; i < 4; i++) { g.beginPath(); g.moveTo(0, Math.round((h * i) / 4) + 0.5); g.lineTo(w, Math.round((h * i) / 4) + 0.5); g.stroke(); }
    if (!st || st.hist.length < 2) return;
    const max = Math.max(60, ...st.hist.flat()) * 1.1;
    const path = k => { g.beginPath(); st.hist.forEach((v, i) => { const x = (i / 59) * w, y = h - (v[k] / max) * h; i ? g.lineTo(x, y) : g.moveTo(x, y); }); };
    path(0); g.lineTo(((st.hist.length - 1) / 59) * w, h); g.lineTo(0, h); g.closePath();
    const grad = g.createLinearGradient(0, 0, 0, h); grad.addColorStop(0, 'rgba(91,79,245,.22)'); grad.addColorStop(1, 'rgba(91,79,245,0)');
    g.fillStyle = grad; g.fill();
    path(0); g.strokeStyle = '#5b4ff5'; g.lineWidth = 2; g.stroke();
    path(1); g.strokeStyle = '#b8bbbf'; g.lineWidth = 1.5; g.setLineDash([4, 3]); g.stroke(); g.setLineDash([]);
  }

  // ---------- animation loop ----------
  let visible = false, raf = 0, last = 0, idleT = 0, baT = 0, workDotT = 0;
  function frame(ts) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (ts - (last || ts)) / 1000); last = ts;
    const world = ctx.getWorld ? ctx.getWorld() : 'after';
    beforeNote.hidden = world !== 'before';
    root.classList.toggle('is-before', world === 'before');
    idleT += dt;
    if (idleT > (world === 'before' ? 0.9 : 2.2)) {
      idleT = 0;
      const idle = ['wake_tx', 'bg_tx', 'gps_tx', 'i2c_sda'];
      spawn(idle[Math.floor(Math.random() * idle.length)], 0.6);
    }
    workDotT -= dt;
    if (workDotT <= 0) {
      workDotT = world === 'before' ? 1.6 : 0.8;
      ['wg_tx', 'w_cur', 'w_flow'].forEach(n => spawn(n, 1.2, 'work'));
      if (Math.random() < 0.4) ['sd_mosi', 'sd_sck', 'sd_cs'].forEach(n => spawn(n, 1.5, 'work'));
    }
    workTick(dt, world !== 'before');
    baT -= dt; if (baT <= 0) { baT = 1; updateBA(); updateCounts(); }
    if (camHold > 0) { camHold -= dt; if (camHold <= 0) { setCall('c-truck-cam', 'Scanning'); vsvg.querySelector('.heap').classList.remove('spot'); } }
    for (let i = dots.length - 1; i >= 0; i--) {
      const d = dots[i];
      d.t += d.v * dt;
      if (d.t >= 1) { d.c.remove(); dots.splice(i, 1); continue; }
      const p = pointOn(d.pts, d.t);
      d.c.setAttribute('cx', p[0]); d.c.setAttribute('cy', p[1]);
      d.c.setAttribute('opacity', d.t > 0.85 ? (1 - d.t) / 0.15 : 1);
    }
    for (let i = vpackets.length - 1; i >= 0; i--) {
      const p = vpackets[i];
      p.t += dt / p.dur;
      if (p.t >= 1) { p.g.remove(); vpackets.splice(i, 1); p.onDone && p.onDone(); continue; }
      let s = p.t * p.total, q = null;
      for (const sg of p.segs) { if (s <= sg.L) { q = sg.p.getPointAtLength(s); break; } s -= sg.L; }
      if (!q) { const sg = p.segs.at(-1); q = sg.p.getPointAtLength(sg.L); }
      p.g.setAttribute('transform', `translate(${q.x} ${q.y})`);
      if (p.label) p.g.lastChild.setAttribute('opacity', p.t > 0.35 ? Math.min(1, (p.t - 0.35) * 5) : 0);
    }
  }

  const offRig = bus.on('rig', onRig);
  const offOrders = bus.on('orders', onOrders);
  const offReset = bus.on('reset', () => {
    for (const k of Object.keys(counts)) counts[k] = 0;
    updateCounts();
    log('-- reset --', 'srv');
  });
  const onResize = () => visible && drawSpark();
  window.addEventListener('resize', onResize);

  setCall('c-truck-cam', 'Scanning');
  log('SiltLoop Dust Box firmware (sim) · ESP32', 'srv');
  log('UART2 wake ok · UART1 bg ok · GPS ok', 'srv');
  log('DHT22 ok · microSD mounted', 'srv');
  log('Wi-Fi → 4G router connected', 'srv');

  return {
    show() {
      if (visible) return;
      visible = true; last = 0;
      raf = requestAnimationFrame(frame);
      requestAnimationFrame(drawSpark);
      updateCounts(); updateBA();
    },
    hide() {
      visible = false;
      cancelAnimationFrame(raf);
      tip.hidden = true;
    },
    destroy() { offRig(); offOrders(); offReset(); window.removeEventListener('resize', onResize); cancelAnimationFrame(raf); container.innerHTML = ''; },
  };
}
