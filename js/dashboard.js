// SiltLoop operations dashboard (screen 6). Light theme.
// Today (before) vs SiltLoop (after) on the real Wakad roads. Today/SiltLoop numbers are SIMULATED;
// roads (OpenStreetMap), weather (Open-Meteo) and the CAMS air-quality model are REAL inputs.

const C_TODAY = '#e8833a';
const C_LOOP = '#5b4ff5';
const C_RAIN = 'rgba(120,140,165,0.28)';
const GRID = '#eeebe6';
const MUTED = '#74777c';

const AQ_URL = 'https://air-quality-api.open-meteo.com/v1/air-quality?latitude=18.599&longitude=73.760&hourly=pm10,pm2_5&past_days=92&forecast_days=1&timezone=Asia%2FKolkata';

const SOURCES = [
  { fact: 'Road dust 35% of Pune PM10', src: 'ARAI/TERI, base year 2021', url: 'https://www.teriin.org/sites/default/files/2023-12/Emission_Inventory_of_Pune.pdf', status: 'Published' },
  { fact: 'Pune PM10 81 → 101 µg/m³', src: 'Punekar News, 16 Oct 2026', url: 'https://www.punekarnews.in/punes-clean-air-spending-where-did-rs-275-crore-go-as-pollution-rose/', status: 'Press' },
  { fact: '₹7,094 cr on road dust', src: 'Hindustan Times, 3 Feb 2026', url: 'https://www.hindustantimes.com/india-news/urban-local-bodies-used-over-7-000-crore-to-fight-road-dust-lok-sabha-told-101770098516591.html', status: 'Press' },
  { fact: 'PMC sweeping ₹1,339/km', src: 'Bridge Chronicle, 8 Feb 2025', url: 'https://www.thebridgechronicle.com/news/mechanized-cleaning-in-pune-pmc-allocates-12962-crore-for-road-sweeping', status: 'Press' },
  { fact: 'Wheel washers 75%+', src: 'US EPA (summary)', url: '', status: 'Unverified' },
  { fact: 'Dust emission equation', src: 'US EPA AP-42 §13.2.1', url: 'https://www.epa.gov/sites/production/files/2020-10/documents/13.2.1_paved_roads.pdf', status: 'Published' },
  { fact: 'Roads, schools, hospitals', src: 'OpenStreetMap', url: 'https://www.openstreetmap.org', status: 'Real' },
  { fact: 'Rain and temperature', src: 'Open-Meteo archive', url: 'https://open-meteo.com', status: 'Real' },
  { fact: 'PMC stop-work notices: 220 in two months', src: 'Press, Feb 2026', url: '', status: 'Press' },
  { fact: 'Treated sewage water left unused in Pune: about 400 MLD', src: 'Press', url: '', status: 'Unverified' },
];

// construction-gate status (SiltLoop world)
const GATE = {
  verified: { label: 'Verified clean', c: '#1f9d55', bg: '#e3f5ea' },
  fixing: { label: 'Fixing', c: '#5b4ff5', bg: '#eeedff' },
  flagged: { label: 'Flagged', c: '#e5484d', bg: '#fdecec' },
  watch: { label: 'Watch', c: '#8a8e93', bg: '#f1efeb' },
};
const gateState = g => (g.status === 'verified' ? 'verified' : g.washing ? 'fixing' : g.status === 'flagged' ? 'flagged' : 'watch');

const PARAMS = [
  { key: 'kmBudget', label: 'Sweeping km/day', min: 2, max: 15, step: 1, fmt: v => `${v} km` },
  { key: 'sweepEff', label: 'Silt removed per sweep', min: 0.15, max: 0.8, step: 0.05, fmt: v => `${Math.round(v * 100)}%` },
  { key: 'underRead', label: 'Sensor reads true dust', min: 0.3, max: 1, step: 0.05, fmt: v => `${Math.round(v * 100)}%` },
  { key: 'noise', label: 'Sensor error', min: 0, max: 0.8, step: 0.05, fmt: v => `±${Math.round(v * 100)}%` },
  { key: 'trackOutMult', label: 'Construction track-out', min: 0.25, max: 2.5, step: 0.25, fmt: v => `×${v}` },
  { key: 'detect', label: 'Dashcam detection', min: 0.5, max: 1, step: 0.02, fmt: v => `${Math.round(v * 100)}%` },
  { key: 'falseAlarm', label: 'Dashcam false alarms', min: 0, max: 0.3, step: 0.02, fmt: v => `${Math.round(v * 100)}%` },
  { key: 'nightShare', label: 'Burning at night', min: 0.2, max: 0.95, step: 0.05, fmt: v => `${Math.round(v * 100)}%` },
];

const KPIS = [
  { key: 'pmRoadside', label: 'Roadside PM10', unit: 'µg/m³', d: 0, lower: true, tip: 'Modelled index on main roads' },
  { key: 'emisKg', label: 'Road dust', unit: 'kg/day', d: 0, lower: true, tip: 'PM10 thrown up by traffic, AP-42' },
  { key: 'heaps', label: 'Heaps on street', unit: 'spots', d: 1, lower: true, tip: 'Spots with more than 50 kg of waste' },
  { key: 'kmProven', label: 'Proven cleaner', unit: 'km/day', d: 1, lower: false, tip: 'Swept roads the next pass confirmed' },
];

const TABS = [
  { id: 'dust', label: 'Road dust' },
  { id: 'pm', label: 'PM10' },
  { id: 'garbage', label: 'Garbage' },
  { id: 'sweep', label: 'Sweeping' },
];

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmt = (v, d = 0) => (v == null || !Number.isFinite(v) ? '–' : v.toLocaleString('en-IN', { maximumFractionDigits: d, minimumFractionDigits: d }));

export function mountDashboard(container, ctx) {
  const { A, sim, bus, data } = ctx;
  const Chart = window.Chart;
  let visible = false, timer = null, mapWorld = ctx.getWorld ? ctx.getWorld() : 'after', tab = 'dust';
  const lastOrders = { before: null, after: null };
  const counts = { sweepOrders: 0, gateNotices: 0, alerts: 0, falseFiltered: 0, clearances: 0 };
  let aqSource = 'snapshot', aqData = data.airquality;

  const root = document.createElement('div');
  root.className = 'db-root';
  root.innerHTML = `
    <header class="db-head">
      <div class="db-title">
        <h1>Operations</h1>
        <span class="db-sub">Wakad · ${fmt(A.meta.totalKm, 0)} km of roads · <span class="db-days"></span></span>
      </div>
      <div class="db-actions">
        <span class="db-key"><i style="background:${C_TODAY}"></i>Today</span>
        <span class="db-key"><i style="background:${C_LOOP}"></i>SiltLoop</span>
        <button class="db-pill db-src-btn">Sources</button>
        <button class="db-pill db-dark db-open-assume">Assumptions</button>
      </div>
    </header>

    <section class="db-kpis">
      ${KPIS.map(k => `
        <div class="db-card db-kpi" title="${esc(k.tip)}">
          <div class="db-kpi-h"><span>${esc(k.label)}</span><span class="db-tag">Simulated</span></div>
          <div class="db-kpi-v"><b data-k="${k.key}-a">–</b><small>${esc(k.unit)}</small><span class="db-delta" data-k="${k.key}-d"></span></div>
          <div class="db-kpi-b">Today <span data-k="${k.key}-b">–</span></div>
          <canvas class="db-spark" data-s="${k.key}"></canvas>
        </div>`).join('')}
    </section>

    <section class="db-row2">
      <div class="db-card db-chartcard">
        <div class="db-card-h">
          <h2>Today vs SiltLoop</h2>
          <div class="db-tabs">${TABS.map(t => `<button data-t="${t.id}">${t.label}</button>`).join('')}</div>
        </div>
        <div class="db-cv"><canvas data-c="main"></canvas></div>
        <div class="db-foot"><span class="db-tag">Simulated</span><span class="db-tabnote"></span></div>
      </div>

      <div class="db-card db-mapcard">
        <div class="db-card-h">
          <h2>Dust map</h2>
          <div class="db-seg"><button data-w="before">Today</button><button data-w="after">SiltLoop</button></div>
        </div>
        <div class="db-mapwrap"><canvas class="db-map"></canvas><div class="db-tip" hidden></div></div>
        <div class="db-maplegend">
          <span class="db-ramp"></span><span>low</span><span class="db-grow"></span><span>high</span>
          <span class="db-lg db-glg"><i class="db-dot" style="background:#1f9d55"></i><i class="db-dot" style="background:#5b4ff5"></i><i class="db-dot" style="background:#e5484d"></i>Gate</span><span class="db-lg"><i class="db-dot" style="background:#5c5248"></i>Heap</span>
        </div>
      </div>

      <div class="db-card db-bodies">
        <div class="db-card-h"><h2>City bodies</h2><span class="db-tag">Simulated</span></div>
        <div class="db-blist"></div>
      </div>
    </section>

    <section class="db-row3">
      <div class="db-card db-insight">
        <div class="db-ins-h"><span class="db-spk">✦</span>Insight</div>
        <div class="db-ins-t"></div>
        <div class="db-ins-bar"></div>
      </div>

      <div class="db-card db-orders">
        <div class="db-card-h"><h2>Work orders</h2><span class="db-tag db-tag-soft">Tomorrow 06:00</span></div>
        <div class="db-olist"></div>
        <div class="db-ostats"></div>
      </div>

      <div class="db-card db-gates">
        <div class="db-card-h"><h2>Construction gates</h2><span class="db-gcount"></span></div>
        <div class="db-glist"></div>
        <div class="db-gfoot"><span class="db-tag db-tag-soft">Builder proof for inspectors</span><span class="db-gtoday">Today: not measured</span></div>
      </div>

      <div class="db-card db-aq">
        <div class="db-card-h"><h2>Wakad air</h2><span class="db-aqsrc"></span></div>
        <div class="db-aqsub">Copernicus CAMS model · daily mean</div>
        <div class="db-cv"><canvas data-c="aq"></canvas></div>
      </div>
    </section>

    <footer class="db-note">Simulated on real roads and real weather.</footer>

    <div class="db-pop db-sources" hidden>
      <div class="db-pop-h"><b>Sources</b><button class="db-x" aria-label="Close">×</button></div>
      ${SOURCES.map(f => `<div class="db-srow"><span>${esc(f.fact)}</span>${f.url ? `<a href="${esc(f.url)}" target="_blank" rel="noopener">${esc(f.src)}</a>` : `<span class="db-muted">${esc(f.src)}</span>`}<span class="db-st db-st-${f.status.toLowerCase()}">${esc(f.status)}</span></div>`).join('')}
    </div>

    <aside class="db-drawer" aria-hidden="true">
      <div class="db-pop-h"><b>Assumptions</b><button class="db-x" aria-label="Close">×</button></div>
      <div class="db-params">${PARAMS.map(p => `
        <label class="db-param"><span>${esc(p.label)}</span><output data-o="${p.key}"></output>
          <input type="range" min="${p.min}" max="${p.max}" step="${p.step}" data-p="${p.key}"></label>`).join('')}
      </div>
      <label class="db-param db-row-in"><span>Weather</span>
        <select data-p="startDate"><option value="2025-11-01">Dry winter</option><option value="2026-07-01">Monsoon</option></select></label>
      <label class="db-check"><input type="checkbox" data-p="gateControl"><span>Gate wheel-washing</span></label>
      <div class="db-fixed"><span>Wash water</span><b>Treated STP water</b><span class="db-st db-st-unverified">Assumption</span></div>
      <div class="db-drawer-btns">
        <button class="db-pill db-dark db-run">Re-run 30 days</button>
        <button class="db-pill db-csv">Download CSV</button>
      </div>
      <div class="db-runmsg"></div>
    </aside>
  `;
  container.appendChild(root);
  const $ = s => root.querySelector(s);

  // ---------------- KPIs ----------------
  function spark(canvas, values) {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    const g = canvas.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    const raw = values.filter(x => Number.isFinite(x));
    const v = raw.map((_, i) => { const s = raw.slice(Math.max(0, i - 2), i + 3); return s.reduce((p, q) => p + q, 0) / s.length; }); // 5-day smoothing
    if (v.length < 2) return;
    const lo = Math.min(...v), hi = Math.max(...v), span = hi - lo || 1;
    const pts = v.map((x, i) => [i / (v.length - 1) * w, h - 4 - (x - lo) / span * (h - 10)]);
    const grad = g.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, 'rgba(91,79,245,0.22)'); grad.addColorStop(1, 'rgba(91,79,245,0)');
    g.beginPath(); g.moveTo(0, h);
    pts.forEach(([x, y]) => g.lineTo(x, y));
    g.lineTo(w, h); g.closePath(); g.fillStyle = grad; g.fill();
    g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.strokeStyle = 'rgba(91,79,245,0.55)'; g.lineWidth = 1.5; g.stroke();
  }
  function renderKpis() {
    const c = sim.compare();
    for (const k of KPIS) {
      const v = c[k.key] || { before: null, after: null };
      $(`[data-k="${k.key}-a"]`).textContent = fmt(v.after, k.d);
      $(`[data-k="${k.key}-b"]`).textContent = k.key === 'kmProven' ? 'not measured' : `${fmt(v.before, k.d)} ${k.unit}`;
      const el = $(`[data-k="${k.key}-d"]`);
      if (v.before && v.after != null && Number.isFinite(v.before)) {
        const pct = (v.after - v.before) / v.before * 100;
        const good = k.lower ? pct < 0 : pct > 0;
        el.textContent = `${pct < 0 ? '▼' : '▲'} ${fmt(Math.abs(pct), 0)}%`;
        el.className = `db-delta ${Math.abs(pct) < 1 ? 'flat' : good ? 'good' : 'bad'}`;
      } else if (!k.lower && v.after > 0) {
        el.textContent = 'new'; el.className = 'db-delta good';
      } else { el.textContent = ''; el.className = 'db-delta'; }
      spark($(`canvas[data-s="${k.key}"]`), sim.history.after.map(r => r[k.key]));
    }
    const H = sim.history.after;
    $('.db-days').textContent = H.length ? `${H.length} days simulated` : 'not run yet';
  }

  // ---------------- insight ----------------
  function renderInsight() {
    const c = sim.compare();
    const b = c.emisKg?.before, a = c.emisKg?.after;
    const t = $('.db-ins-t'), bar = $('.db-ins-bar');
    if (!b || a == null) { t.innerHTML = 'Run the simulation to see the effect.'; bar.innerHTML = ''; return; }
    const pct = Math.max(0, Math.round((1 - a / b) * 100));
    t.innerHTML = `SiltLoop cuts road dust by <span class="db-hl">${pct}%</span> with the same sweeping km.`;
    const filled = Math.round(pct / 10);
    bar.innerHTML = Array.from({ length: 10 }, (_, i) => `<i class="${i < filled ? 'on' : ''}"></i>`).join('');
  }

  // ---------------- map ----------------
  const canvas = $('.db-map'), tip = $('.db-tip');
  const [hx, hz] = A.meta.halfSize;
  let view = null, zoom = 1, panX = 0, panY = 0, drag = null;
  const RAMP = [[55, [133, 201, 155]], [80, [240, 207, 98]], [110, [240, 156, 84]], [150, [229, 72, 77]], [220, [160, 40, 60]]];
  const pmColor = v => {
    if (v <= RAMP[0][0]) return `rgb(${RAMP[0][1].join(',')})`;
    for (let i = 1; i < RAMP.length; i++) {
      if (v <= RAMP[i][0]) {
        const [v0, c0] = RAMP[i - 1], [v1, c1] = RAMP[i];
        const u = (v - v0) / (v1 - v0);
        return `rgb(${c0.map((c, j) => Math.round(c + (c1[j] - c) * u)).join(',')})`;
      }
    }
    return `rgb(${RAMP.at(-1)[1].join(',')})`;
  };
  function layoutMap() {
    const wrap = canvas.parentElement;
    const w = wrap.clientWidth, h = wrap.clientHeight;
    if (!w || !h) return false;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
    const base = Math.min(w / (2 * hx), h / (2 * hz)) * 1.02;
    view = { base, scale: base * zoom, ox: w / 2 + panX, oy: h / 2 + panY, w, h, dpr };
    return true;
  }
  const sx = x => view.ox + x * view.scale, sy = z => view.oy + z * view.scale;
  const path = (g, pts) => { g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(sx(p[0]), sy(p[1])) : g.moveTo(sx(p[0]), sy(p[1])))); };

  function drawMap() {
    if (!view && !layoutMap()) return;
    const g = canvas.getContext('2d');
    g.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
    g.fillStyle = '#f4f1ec'; g.fillRect(0, 0, view.w, view.h);
    g.fillStyle = '#e6e1d8';
    for (const b of A.raw.buildings) { path(g, b.pts); g.fill(); }
    g.fillStyle = 'rgba(232,131,58,0.16)';
    for (const st of A.sites) { path(g, st.poly); g.closePath(); g.fill(); }
    const w = sim.worlds[mapWorld];
    const swept = new Set(lastOrders[mapWorld]?.sweep || []);
    g.lineCap = 'round'; g.lineJoin = 'round';
    for (const s of A.segs) { g.strokeStyle = '#ffffff'; g.lineWidth = Math.max(2.4, s.width * view.scale) + 1.6; path(g, s.pts); g.stroke(); }
    for (const s of A.segs) {
      if (!swept.has(s.id)) continue;
      g.strokeStyle = 'rgba(91,79,245,0.35)'; g.lineWidth = Math.max(2.4, s.width * view.scale) + 5; path(g, s.pts); g.stroke();
    }
    for (const s of A.segs) { g.strokeStyle = pmColor(sim.pmOf(mapWorld, s.id)); g.lineWidth = Math.max(1.4, s.width * view.scale * 0.85); path(g, s.pts); g.stroke(); }
    for (const p of A.pois) {
      const x = sx(p.x), y = sy(p.z);
      g.fillStyle = '#fff'; g.beginPath(); g.arc(x, y, 4.5, 0, Math.PI * 2); g.fill();
      g.fillStyle = p.kind === 'hospital' || p.kind === 'clinic' ? '#e5484d' : '#2f6fde';
      g.beginPath(); g.arc(x, y, 2.6, 0, Math.PI * 2); g.fill();
    }
    for (const d of w.dumps) {
      const spot = A.dumps[d.id];
      const x = sx(spot.p[0]), y = sy(spot.p[1]);
      const r = 1.8 + Math.sqrt(Math.max(0, d.waste)) / 7;
      g.fillStyle = d.waste > 50 ? 'rgba(92,82,72,0.85)' : 'rgba(92,82,72,0.3)';
      g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
      if (d.burning > 0) { g.strokeStyle = '#e5484d'; g.lineWidth = 2; g.beginPath(); g.arc(x, y, r + 3.5, 0, Math.PI * 2); g.stroke(); }
    }
    for (const st of A.sites) {
      const gt = w.gates[st.id];
      const x = sx(st.gate[0]), y = sy(st.gate[1]);
      const gs = gateState(gt);
      g.fillStyle = mapWorld === 'after' ? GATE[gs].c : '#8a8e93'; g.strokeStyle = '#fff'; g.lineWidth = 2;
      g.beginPath(); g.arc(x, y, 5.5, 0, Math.PI * 2); g.fill(); g.stroke();
      if (mapWorld === 'after' && gs === 'verified') { g.lineWidth = 1.6; g.beginPath(); g.moveTo(x - 2.4, y); g.lineTo(x - 0.6, y + 2); g.lineTo(x + 2.6, y - 2); g.stroke(); }
    }
  }
  function distToSeg(px, py, s) {
    let best = Infinity;
    for (let i = 1; i < s.pts.length; i++) {
      const ax = sx(s.pts[i - 1][0]), ay = sy(s.pts[i - 1][1]), bx = sx(s.pts[i][0]), by = sy(s.pts[i][1]);
      const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
      const t = L ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / L)) : 0;
      best = Math.min(best, Math.hypot(px - (ax + dx * t), py - (ay + dy * t)));
    }
    return best;
  }
  // pan (drag), zoom (wheel, around the cursor), reset (double-click)
  function applyView() {
    if (!view) return;
    const lim = (v, m) => Math.max(-m, Math.min(m, v));
    panX = lim(panX, view.w * zoom * 0.6); panY = lim(panY, view.h * zoom * 0.6);
    view.scale = view.base * zoom; view.ox = view.w / 2 + panX; view.oy = view.h / 2 + panY;
    drawMap();
  }
  canvas.addEventListener('wheel', e => {
    if (!view) return;
    e.preventDefault();
    const r = canvas.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top;
    const wx = (px - view.ox) / view.scale, wz = (py - view.oy) / view.scale;
    zoom = Math.max(1, Math.min(10, zoom * (e.deltaY < 0 ? 1.25 : 0.8)));
    const ns = view.base * zoom;
    panX = px - view.w / 2 - wx * ns; panY = py - view.h / 2 - wz * ns;
    applyView();
  }, { passive: false });
  canvas.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY, px: panX, py: panY }; canvas.setPointerCapture(e.pointerId); canvas.style.cursor = 'grabbing'; tip.hidden = true; });
  canvas.addEventListener('pointerup', () => { drag = null; canvas.style.cursor = 'grab'; });
  canvas.addEventListener('pointermove', e => { if (!drag) return; panX = drag.px + e.clientX - drag.x; panY = drag.py + e.clientY - drag.y; applyView(); });
  canvas.addEventListener('dblclick', () => { zoom = 1; panX = 0; panY = 0; applyView(); });
  canvas.style.cursor = 'grab';
  canvas.addEventListener('mousemove', e => {
    if (!view || drag) return;
    const r = canvas.getBoundingClientRect();
    const px = e.clientX - r.left, py = e.clientY - r.top;
    let best = null, bd = 7;
    for (const s of A.segs) {
      if (Math.abs(sx(s.mid[0]) - px) > 60 || Math.abs(sy(s.mid[1]) - py) > 60) continue;
      const d = distToSeg(px, py, s);
      if (d < bd) { bd = d; best = s; }
    }
    if (!best) { tip.hidden = true; return; }
    const w = sim.worlds[mapWorld];
    tip.innerHTML = `<b>${esc(best.name)}</b><span>PM10 ${fmt(sim.pmOf(mapWorld, best.id))} · silt ${fmt(w.silt[best.id], 1)} g/m²</span>`;
    tip.hidden = false;
    const tw = tip.offsetWidth, th = tip.offsetHeight;
    tip.style.left = Math.min(view.w - tw - 6, px + 12) + 'px';
    tip.style.top = Math.max(6, Math.min(view.h - th - 6, py + 12)) + 'px';
  });
  canvas.addEventListener('mouseleave', () => { tip.hidden = true; });
  root.querySelectorAll('.db-seg button').forEach(b => b.addEventListener('click', () => { mapWorld = b.dataset.w; syncSeg(); drawMap(); }));
  function syncSeg() { root.querySelectorAll('.db-seg button').forEach(b => b.classList.toggle('on', b.dataset.w === mapWorld)); }
  syncSeg();

  // ---------------- city bodies and work orders ----------------
  function renderBodies() {
    const h = sim.history.after;
    const proven = h.reduce((s, r) => s + r.kmProven, 0);
    const readings = h.length ? h.reduce((s, r) => s + r.readings, 0) / h.length : 0;
    const rows = [
      { n: 'PMC Roads', r: 'sweep orders', v: fmt(counts.sweepOrders), c: C_LOOP, i: 'R' },
      { n: 'Contractor', r: 'paid, brush off: caught', v: `${fmt(sim.summary('after').kmCaughtTotal, 1)} km`, c: '#1f9d55', i: 'C' },
      { n: 'MPCB', r: 'gate notices', v: fmt(counts.gateNotices), c: C_TODAY, i: 'M' },
      { n: 'Ward crews', r: 'clearances', v: fmt(counts.clearances), c: '#5c5248', i: 'W' },
      { n: 'Smart City ICCC', r: 'readings/day', v: fmt(readings), c: '#2f6fde', i: 'S' },
    ];
    $('.db-blist').innerHTML = rows.map(x => `
      <div class="db-brow"><span class="db-av" style="background:${x.c}">${x.i}</span>
        <div><div class="db-bn">${x.n}</div><div class="db-br">${x.r}</div></div><b>${x.v}</b></div>`).join('');
  }
  function renderOrders() {
    const o = lastOrders.after;
    const box = $('.db-olist'), st = $('.db-ostats');
    if (!o) { box.innerHTML = '<div class="db-empty">No orders yet</div>'; st.innerHTML = ''; return; }
    const byRoad = new Map();
    for (const id of o.sweep) { const s = A.segs[id]; byRoad.set(s.name, (byRoad.get(s.name) || 0) + s.len / 1000); }
    const roads = [...byRoad].sort((a, b) => b[1] - a[1]).slice(0, 5);
    const max = roads[0]?.[1] || 1;
    box.innerHTML = roads.length
      ? roads.map(([name, km]) => `<div class="db-oi"><span class="db-on">${esc(name)}</span><span class="db-obar"><i style="width:${Math.round(km / max * 100)}%"></i></span><b>${fmt(km, 1)} km</b></div>`).join('')
      : '<div class="db-empty">Rain today · no sweeping</div>';
    const flagged = A.sites.filter(s => sim.worlds.after.gates[s.id].flaggedDay >= 0).length;
    st.innerHTML = `
      <div><b>${flagged}</b><span>Gate notices</span></div>
      <div><b>${o.alerts.length}</b><span>Dump alerts</span></div>
      <div><b>${o.falseAlerts}</b><span>False, filtered</span></div>`;
  }

  function renderGates() {
    const w = sim.worlds.after;
    $('.db-glist').innerHTML = A.sites.map(st => {
      const G = GATE[gateState(w.gates[st.id])];
      const name = st.source === 'OpenStreetMap' ? 'OSM site' : (/^Site\s+\w+/.exec(st.name)?.[0] || st.name);
      return `<div class="db-gi"><div class="db-gn"><b>${esc(name)}</b><span>${esc(A.segs[st.gateSeg].name)}</span></div><span class="db-gpill" style="color:${G.c};background:${G.bg}">${G.label}</span></div>`;
    }).join('');
    $('.db-gcount').innerHTML = `<span class="db-tag db-tag-green">${w.gates.filter(g => g.status === 'verified').length} of ${A.sites.length} verified</span>`;
  }

  // ---------------- charts ----------------
  if (Chart) { Chart.defaults.font.family = 'Inter, "Segoe UI", system-ui, sans-serif'; Chart.defaults.color = MUTED; }
  const violetFill = (alpha = 0.26) => c => {
    const { chart } = c; const { ctx: g, chartArea } = chart;
    if (!chartArea) return 'rgba(91,79,245,0.1)';
    const grad = g.createLinearGradient(0, chartArea.top, 0, chartArea.bottom);
    grad.addColorStop(0, `rgba(91,79,245,${alpha})`); grad.addColorStop(1, 'rgba(91,79,245,0)');
    return grad;
  };
  const tooltip = { backgroundColor: '#ffffff', titleColor: '#16181b', bodyColor: '#3b3e43', borderColor: '#e9e5df', borderWidth: 1, padding: 10, cornerRadius: 10, boxPadding: 4, usePointStyle: true };
  const opts = (extraScales = {}) => ({
    responsive: true, maintainAspectRatio: false, animation: false,
    interaction: { mode: 'index', intersect: false },
    plugins: { legend: { display: false }, tooltip },
    scales: {
      x: { ticks: { color: MUTED, maxRotation: 0, autoSkip: true, maxTicksLimit: 8, font: { size: 11 } }, grid: { display: false }, border: { display: false } },
      y: { ticks: { color: MUTED, font: { size: 11 }, maxTicksLimit: 5 }, grid: { color: GRID }, border: { display: false }, beginAtZero: true },
      ...extraScales,
    },
  });
  const loopLine = (label, data) => ({ type: 'line', label, data, borderColor: C_LOOP, backgroundColor: violetFill(), fill: true, borderWidth: 2.5, pointRadius: 0, pointHoverRadius: 5, pointHoverBackgroundColor: C_LOOP, pointHoverBorderColor: '#fff', pointHoverBorderWidth: 2, tension: 0.4 });
  const todayLine = (label, data) => ({ type: 'line', label, data, borderColor: C_TODAY, backgroundColor: C_TODAY, fill: false, borderWidth: 2, pointRadius: 0, pointHoverRadius: 4, tension: 0.4 });
  const rightAxis = { y2: { position: 'right', ticks: { color: MUTED, font: { size: 11 }, maxTicksLimit: 4 }, grid: { display: false }, border: { display: false }, beginAtZero: true } };
  let main = null, aqChart = null;

  function mainConfig() {
    const B = sim.history.before, Af = sim.history.after;
    const labels = Af.map(r => r.date.slice(5));
    if (tab === 'dust') return { labels, note: 'kg PM10 per day · bars: real rain, mm', datasets: [
      { type: 'bar', label: 'Rain, mm', data: Af.map(r => r.rainMm), backgroundColor: C_RAIN, borderRadius: 4, yAxisID: 'y2', barPercentage: 0.7 },
      todayLine('Today', B.map(r => r.emisKg)), loopLine('SiltLoop', Af.map(r => r.emisKg)) ], scales: rightAxis };
    if (tab === 'pm') return { labels, note: 'Roadside PM10 index, µg/m³', datasets: [
      todayLine('Today', B.map(r => r.pmRoadside)), loopLine('SiltLoop', Af.map(r => r.pmRoadside)) ], scales: {} };
    if (tab === 'garbage') return { labels, note: 'Heaps on street · bars: burning events', datasets: [
      { type: 'bar', label: 'Burns, today', data: B.map(r => r.burns), backgroundColor: 'rgba(232,131,58,0.35)', borderRadius: 4, yAxisID: 'y2' },
      { type: 'bar', label: 'Burns, SiltLoop', data: Af.map(r => r.burns), backgroundColor: 'rgba(91,79,245,0.35)', borderRadius: 4, yAxisID: 'y2' },
      todayLine('Heaps, today', B.map(r => r.heaps)), loopLine('Heaps, SiltLoop', Af.map(r => r.heaps)) ], scales: rightAxis };
    const skipB = B.reduce((s, r) => s + (r.kmSkipped || 0), 0), caughtA = Af.reduce((s, r) => s + (r.kmCaught || 0), 0);
    return { labels, note: `Paid, not swept: today ${fmt(skipB, 0)} km undetected · SiltLoop ${fmt(caughtA, 1)} km caught`, datasets: [
      { type: 'bar', label: 'Today, swept', data: B.map(r => r.kmSwept), backgroundColor: 'rgba(232,131,58,0.45)', borderRadius: 5 },
      { type: 'bar', label: 'SiltLoop, swept', data: Af.map(r => r.kmSwept), backgroundColor: 'rgba(91,79,245,0.22)', borderRadius: 5 },
      { type: 'bar', label: 'SiltLoop, proven', data: Af.map(r => r.kmProven), backgroundColor: C_LOOP, borderRadius: 5 },
      { type: 'line', label: 'Today, paid not swept (undetected)', data: B.map(r => r.kmSkipped || 0), borderColor: C_TODAY, borderDash: [4, 4], borderWidth: 1.8, pointRadius: 0, tension: 0.3 },
      { type: 'line', label: 'SiltLoop, paid not swept (caught)', data: Af.map(r => r.kmCaught || 0), borderColor: '#e5484d', borderWidth: 1.8, pointRadius: 0, tension: 0.3 } ], scales: {} };
  }
  function renderMain(rebuild = false) {
    if (!Chart) return;
    const cfg = mainConfig();
    $('.db-tabnote').textContent = cfg.note;
    root.querySelectorAll('.db-tabs button').forEach(b => b.classList.toggle('on', b.dataset.t === tab));
    if (rebuild && main) { main.destroy(); main = null; }
    if (!main) {
      main = new Chart($('canvas[data-c="main"]'), { data: { labels: cfg.labels, datasets: cfg.datasets }, options: opts(cfg.scales) });
    } else {
      main.data.labels = cfg.labels;
      cfg.datasets.forEach((d, i) => { if (main.data.datasets[i]) main.data.datasets[i].data = d.data; });
      main.update('none');
    }
  }
  root.querySelectorAll('.db-tabs button').forEach(b => b.addEventListener('click', () => { tab = b.dataset.t; renderMain(true); }));

  function renderAq() {
    if (!Chart || !aqData?.hourly) return;
    const H = aqData.hourly, days = new Map();
    H.time.forEach((t, i) => {
      const d = t.slice(0, 10);
      const cur = days.get(d) || { p10: 0, n10: 0, p25: 0, n25: 0 };
      if (H.pm10[i] != null) { cur.p10 += H.pm10[i]; cur.n10++; }
      if (H.pm2_5[i] != null) { cur.p25 += H.pm2_5[i]; cur.n25++; }
      days.set(d, cur);
    });
    const rows = [...days].filter(([, v]) => v.n10 >= 6);
    const labels = rows.map(([d]) => d.slice(5));
    const p10 = rows.map(([, v]) => v.p10 / v.n10), p25 = rows.map(([, v]) => (v.n25 ? v.p25 / v.n25 : null));
    if (!aqChart) {
      aqChart = new Chart($('canvas[data-c="aq"]'), {
        type: 'line',
        data: { labels, datasets: [
          { label: 'PM10', data: p10, borderColor: C_LOOP, backgroundColor: violetFill(0.18), fill: true, borderWidth: 2, pointRadius: 0, tension: 0.4 },
          { label: 'PM2.5', data: p25, borderColor: '#a7a1f7', borderDash: [4, 4], borderWidth: 1.6, pointRadius: 0, tension: 0.4, fill: false },
        ] },
        options: opts(),
      });
    } else {
      aqChart.data.labels = labels; aqChart.data.datasets[0].data = p10; aqChart.data.datasets[1].data = p25; aqChart.update('none');
    }
    $('.db-aqsrc').innerHTML = `<span class="db-tag ${aqSource === 'live' ? 'db-tag-live' : 'db-tag-snap'}">${aqSource === 'live' ? '● Live data' : 'Snapshot'}</span>`;
  }
  async function fetchAq() {
    try {
      const ctl = new AbortController();
      const t = setTimeout(() => ctl.abort(), 5000);
      const r = await fetch(AQ_URL, { signal: ctl.signal });
      clearTimeout(t);
      if (!r.ok) throw new Error(r.status);
      const j = await r.json();
      if (j?.hourly?.pm10?.length) { aqData = j; aqSource = 'live'; renderAq(); }
    } catch { /* keep the saved snapshot */ }
  }

  // ---------------- sources popover and assumptions drawer ----------------
  const pop = $('.db-sources'), drawer = $('.db-drawer');
  $('.db-src-btn').addEventListener('click', e => { e.stopPropagation(); pop.hidden = !pop.hidden; });
  pop.querySelector('.db-x').addEventListener('click', () => { pop.hidden = true; });
  root.addEventListener('click', e => { if (!pop.hidden && !pop.contains(e.target) && !e.target.closest('.db-src-btn')) pop.hidden = true; });
  const setDrawer = open => { drawer.classList.toggle('open', open); drawer.setAttribute('aria-hidden', String(!open)); };
  $('.db-open-assume').addEventListener('click', () => setDrawer(!drawer.classList.contains('open')));
  drawer.querySelector('.db-x').addEventListener('click', () => setDrawer(false));

  function syncControls() {
    for (const p of PARAMS) {
      $(`input[data-p="${p.key}"]`).value = sim.P[p.key];
      $(`output[data-o="${p.key}"]`).textContent = p.fmt(Number(sim.P[p.key]));
    }
    $('select[data-p="startDate"]').value = sim.P.startDate;
    $('input[data-p="gateControl"]').checked = !!sim.P.gateControl;
  }
  for (const p of PARAMS) $(`input[data-p="${p.key}"]`).addEventListener('input', e => { $(`output[data-o="${p.key}"]`).textContent = p.fmt(Number(e.target.value)); });
  $('.db-run').addEventListener('click', () => {
    const params = {};
    for (const p of PARAMS) params[p.key] = Number($(`input[data-p="${p.key}"]`).value);
    params.startDate = $('select[data-p="startDate"]').value;
    params.gateControl = $('input[data-p="gateControl"]').checked;
    const msg = $('.db-runmsg');
    msg.textContent = 'Running…';
    setTimeout(() => {
      const t0 = performance.now();
      sim.reset(params);
      sim.runDays(30);
      msg.textContent = `Done in ${fmt(performance.now() - t0)} ms`;
      refreshNow();
    }, 20);
  });
  $('.db-csv').addEventListener('click', () => {
    const keys = [...new Set([...sim.history.before, ...sim.history.after].flatMap(r => Object.keys(r)))];
    const rows = [['world', ...keys].join(',')];
    for (const world of ['before', 'after']) for (const r of sim.history[world]) rows.push([world === 'before' ? 'today' : 'siltloop', ...keys.map(k => (r[k] == null ? '' : typeof r[k] === 'number' ? +r[k].toFixed(4) : String(r[k]).replace(/,/g, ' ')))].join(','));
    const params = Object.entries(sim.P).map(([k, v]) => `# ${k}=${v}`).join('\n');
    const blob = new Blob([`# SiltLoop simulated results (not measurements). Roads: OpenStreetMap; weather: Open-Meteo.\n${params}\n${rows.join('\n')}\n`], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `siltloop_simulation_${sim.P.startDate}.csv`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  });

  // ---------------- refresh plumbing ----------------
  function refreshNow() {
    timer = null;
    renderKpis(); renderMain(); renderBodies(); renderOrders(); renderInsight(); renderGates(); drawMap();
  }
  function schedule() {
    if (!visible || timer) return;
    timer = setTimeout(refreshNow, 250);
  }
  bus.on('orders', o => {
    lastOrders[o.world] = o;
    if (o.world === 'after') {
      if (o.sweep.length) counts.sweepOrders++;
      counts.gateNotices += o.gateFlags.length;
      counts.alerts += o.alerts.length;
      counts.falseFiltered += o.falseAlerts;
      counts.clearances += o.clears.length;
    }
  });
  bus.on('day', schedule);
  bus.on('reset', () => {
    lastOrders.before = lastOrders.after = null;
    for (const k of Object.keys(counts)) counts[k] = 0;
    if (main) { main.destroy(); main = null; }
    schedule();
  });
  let lastHourDraw = 0;
  bus.on('hour', () => {
    if (!visible) return;
    const now = performance.now();
    if (now - lastHourDraw > 1000) { lastHourDraw = now; drawMap(); }
  });
  const ro = new ResizeObserver(() => { if (visible) { view = null; drawMap(); renderKpis(); } });
  ro.observe(canvas.parentElement);

  for (const r of sim.history.after) { counts.clearances += r.clears; counts.alerts += r.alerts; counts.falseFiltered += r.falseAlerts; if (r.kmSwept > 0) counts.sweepOrders++; }
  counts.gateNotices = sim.worlds.after.gates.filter(g => g.flaggedDay >= 0).length;
  syncControls();

  return {
    show() {
      visible = true;
      root.hidden = false;
      if (ctx.getWorld) { mapWorld = ctx.getWorld(); syncSeg(); }
      syncControls();
      view = null;
      requestAnimationFrame(() => { refreshNow(); renderAq(); });
      fetchAq();
    },
    hide() {
      visible = false;
      root.hidden = true;
      pop.hidden = true;
      if (timer) { clearTimeout(timer); timer = null; }
    },
  };
}
