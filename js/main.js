import { bus } from './bus.js';
import { loadArea } from './area.js';
import { createSim } from './sim.js';
import { createFleet } from './fleet.js';
import { createTwin } from './twin3d.js';

const $ = id => document.getElementById(id);

const SCENES = [
  { id: 1, nav: 'Roads', side: 'today', view: 'twin', mode: 'before', cam: 'road', caption: 'Trucks drag mud out of sites. Every tyre throws it back into the air.' },
  { id: 2, nav: 'Dumps', side: 'today', view: 'twin', mode: 'before', cam: 'dumps', caption: 'Heaps sit for days. Many get burned at night.' },
  { id: 3, nav: 'Roads', side: 'after', view: 'twin', mode: 'compare', cam: 'road', caption: 'Dust Boxes on city vehicles map the dust. Sweepers go where it is.' },
  { id: 4, nav: 'Dumps', side: 'after', view: 'twin', mode: 'compare', cam: 'dumps', caption: 'Dashcams spot heaps. Crews clear them before they burn.' },
  { id: 5, nav: 'Hardware', view: 'hw' },
  { id: 6, nav: 'Dashboard', view: 'db' },
];

let A, sim, fleet, twin, hw = null, db = null;
let scene = SCENES[0], playing = true, speed = 20;

async function boot() {
  const [area, weather, airquality] = await Promise.all([
    loadArea('data/area.json'),
    fetch('data/weather.json').then(r => r.json()),
    fetch('data/airquality.json').then(r => r.json()),
  ]);
  A = area;
  sim = createSim(A, weather);
  fleet = createFleet(A, sim, { world: 'before' });
  const ctx = { A, sim, fleet, bus, data: { weather, airquality }, getWorld: () => (scene.view !== 'twin' || twin?.mode !== 'before' ? 'after' : 'before') };
  try { hw = (await import('./hardware.js')).mountHardware($('viewHw'), ctx); hw.hide(); } catch (e) { console.warn('hardware view unavailable', e); }
  try { db = (await import('./dashboard.js')).mountDashboard($('viewDb'), ctx); db.hide(); } catch (e) { console.warn('dashboard unavailable', e); }
  sim.runDays(10);
  sim.advance(8 * 60);
  twin = createTwin($('twinCanvas'), ctx);
  twin.onFollow(renderFollow);

  buildNav(); bindControls(); bindSplitter();
  const hs = /scene=(\d)/.exec(location.hash);
  setScene(hs ? +hs[1] : 1, true);
  $('loading').classList.add('done');
  last = performance.now();
  requestAnimationFrame(loop);
  window.siltloop = { A, sim, fleet, twin, bus };
}

// ---------- navigation ----------
function buildNav() {
  $('nav').innerHTML = SCENES.map(s => `<button data-scene="${s.id}">${s.side ? `<span class="dot" style="background:${s.side === 'today' ? 'var(--today)' : 'var(--accent)'}"></span>` : ''}${s.nav}${s.side === 'after' ? ' + SiltLoop' : ''}</button>`).join('');
  $('nav').addEventListener('click', e => { const b = e.target.closest('button'); if (b) setScene(+b.dataset.scene); });
}

function setScene(id, instant = false) {
  scene = SCENES.find(s => s.id === id) || SCENES[0];
  document.querySelectorAll('#nav button').forEach(b => b.classList.toggle('on', +b.dataset.scene === scene.id));
  $('viewTwin').classList.toggle('on', scene.view === 'twin');
  $('viewHw').classList.toggle('on', scene.view === 'hw');
  $('viewDb').classList.toggle('on', scene.view === 'db');
  if (scene.view === 'twin') {
    setMode(scene.mode);
    twin.resize();
    twin.flyTo(scene.cam, instant ? 1 : 1600);
    $('caption').textContent = scene.caption;
  } else {
    fleet.setWorld('after');
  }
  scene.view === 'hw' ? hw?.show() : hw?.hide();
  scene.view === 'db' ? db?.show() : db?.hide();
  history.replaceState(null, '', `#scene=${scene.id}`);
  render();
}

function setMode(m) {
  twin.setMode(m);
  fleet.setWorld(m === 'before' ? 'before' : 'after');
  document.querySelectorAll('#modeSeg button').forEach(b => b.classList.toggle('on', b.dataset.mode === m));
  $('splitter').classList.toggle('on', m === 'compare');
  $('followSeg').style.display = m === 'before' ? 'none' : '';
  renderFollow(twin.following);
  render();
}

function renderFollow(id) {
  const ids = twin.rigIds, pids = twin.proofIds || [];
  const opts = [[ids[0], 'Bus'], [ids.find(x => x.startsWith('GT')) || ids[0], 'Garbage truck'], [pids.find(x => x.startsWith('SW')), 'Sweeper'], [pids.find(x => x.startsWith('TK')), 'Water tanker']].filter(o => o[0]);
  $('followSeg').innerHTML = id
    ? `<button class="on" data-follow="">${id} ✕</button>`
    : `<select class="followsel" aria-label="Follow a vehicle"><option value="">Follow…</option>${opts.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select>`;
  const sel = $('followSeg').querySelector('select');
  if (sel) sel.onchange = () => { if (sel.value) twin.follow(sel.value); };
  const cap = !id ? scene.caption
    : id.startsWith('SW') ? `${id}: Work Tracker on the roof, sensor on the brush motor. Logs km actually swept.`
    : id.startsWith('TK') ? `${id}: fills with treated STP water. Flow meter on the pump proves the spraying happened.`
    : `${id}: Dust Box behind the rear tyre, roof pod with GPS and 4G${id.startsWith('GT') ? ', dashcam on the cab' : ''}.`;
  if (scene.view === 'twin') $('caption').textContent = cap;
}

function bindControls() {
  $('btnPlay').onclick = () => { playing = !playing; $('btnPlay').textContent = playing ? '❚❚' : '▶'; };
  $('speed').onchange = e => { speed = +e.target.value; };
  $('btnFF').onclick = () => { sim.runDays(7); render(); };
  $('btnReset').onclick = () => { twin.follow(null); twin.flyTo(scene.cam); };
  $('modeSeg').addEventListener('click', e => { const b = e.target.closest('button'); if (b) setMode(b.dataset.mode); });
  $('layerSeg').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    twin.setLayer(b.dataset.layer);
    document.querySelectorAll('#layerSeg button').forEach(x => x.classList.toggle('on', x === b));
    render();
  });
  document.querySelector('#layerSeg button[data-layer="real"]').classList.add('on');
  $('followSeg').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; twin.follow(b.dataset.follow || null); if (!b.dataset.follow) twin.flyTo(scene.cam); });
  window.addEventListener('keydown', e => {
    if (e.target.matches('input, select, textarea')) return;
    if (e.code === 'Space') { e.preventDefault(); $('btnPlay').click(); }
    if (e.key === 'ArrowRight') setScene(Math.min(6, scene.id + 1));
    if (e.key === 'ArrowLeft') setScene(Math.max(1, scene.id - 1));
    if (/^[1-6]$/.test(e.key)) setScene(+e.key);
  });
}

function bindSplitter() {
  // drag anywhere on the line or the round handle; track the pointer on the whole window while dragging
  const sp = $('splitter');
  let drag = false;
  const move = e => {
    if (!drag) return;
    const r = $('viewTwin').getBoundingClientRect();
    twin.setSplit((e.clientX - r.left) / r.width);
    sp.style.left = `${twin.split * 100}%`;
    e.preventDefault();
  };
  const stop = () => { drag = false; document.body.classList.remove('splitting'); };
  for (const el of sp.querySelectorAll('.hit, .knob, .bar')) {
    el.addEventListener('pointerdown', e => { drag = true; document.body.classList.add('splitting'); move(e); e.preventDefault(); e.stopPropagation(); });
  }
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', stop);
  window.addEventListener('pointercancel', stop);
}

// ---------- floating cards ----------
const f = (v, d = 0) => (v == null || !Number.isFinite(v) ? '–' : v.toLocaleString('en-IN', { maximumFractionDigits: d, minimumFractionDigits: d }));
function delta(b, a, lowerIsBetter = true) {
  if (b == null || a == null || !b) return '';
  const d = ((a - b) / b) * 100;
  const cls = Math.abs(d) < 0.5 ? 'flat' : (d < 0) === lowerIsBetter ? 'good' : 'bad';
  return `<span class="delta ${cls}">${d > 0 ? '+' : ''}${d.toFixed(0)}%</span>`;
}
function category(pm) {
  const b = [[50, 'Good', '#bfe8c9'], [100, 'Satisfactory', '#dcef9c'], [250, 'Moderate', '#f6e08a'], [350, 'Poor', '#f9c08a'], [430, 'Very poor', '#f6a3a3'], [1e9, 'Severe', '#e88']].find(x => pm <= x[0]);
  return `<span class="tag cat" style="background:${b[2]}">${b[1]}</span>`;
}
const row = (k, v) => `<div class="row"><span class="k">${k}</span><span class="v">${v}</span></div>`;
const cmpRow = (k, b, a, d = 0, lower = true) => row(k, `<s>${f(b, d)}</s>→ ${f(a, d)} ${delta(b, a, lower)}`);

function render() {
  if (!sim || !twin || scene.view !== 'twin') return;
  const m = twin.mode, view = m === 'before' ? 'before' : 'after';
  const S = sim.summary(view), Sb = sim.summary('before'), Sa = sim.summary('after'), C = sim.compare();
  const sideTag = m === 'before' ? '<span class="tag today">Today</span>' : m === 'after' ? '<span class="tag after">SiltLoop</span>' : '<span class="tag sim">Compare</span>';
  let L = '', R = '';
  if (scene.id === 1 || scene.id === 3) {
    const pm = S.pmRoadside;
    L = `<div class="card hero"><h3>Roadside PM10 ${sideTag}</h3><div class="num" style="margin-top:14px">${f(pm)}<small>µg/m³</small></div><div class="lbl">${category(pm)}${m !== 'before' ? `vs today ${f(Sb.pmRoadside)} ${delta(Sb.pmRoadside, pm)}` : ''}</div></div>`;
    L += m === 'before'
      ? `<div class="card sun"><h3>On the road <span class="tag sim">Simulated</span></h3><div class="stats"><div><b>${f(S.avgSilt, 1)}</b><span>g/m² silt</span></div><div><b>${f(S.emisTodayKg)}</b><span>kg dust today</span></div><div><b>${S.gatesLeaking}/${A.sites.length}</b><span>gates leaking</span></div></div></div>`
      : `<div class="card sun"><h3>SiltLoop at work <span class="tag sim">Simulated</span></h3><div class="stats"><div><b>${twin.rigIds.length}</b><span>Dust Boxes</span></div><div><b>${f(sim.worlds.after.day.readings)}</b><span>readings today</span></div><div><b>${Sa.gatesVerified}/${A.sites.length}</b><span>gates verified</span></div></div></div>`;
    R = m === 'before'
      ? `<div class="card"><h3>Today's practice</h3><div class="rows">${row('Sweeping', `${sim.P.kmBudget} km/day, fixed`)}${row('Paid, not swept', `${f(Sb.kmSkippedTotal)} km <span class="tag today">unseen</span>`)}${row('Proven clean', '0 km')}${row('Pune PM10', '81 → 101 <span class="tag press">Press</span>')}</div></div>`
      : `<div class="card"><h3>Today → SiltLoop <span class="tag sim">${C.days} days</span></h3><div class="rows">${cmpRow('Road dust, kg/d', C.emisKg.before, C.emisKg.after)}${cmpRow('Near schools, kg/d', C.exposureKg.before, C.exposureKg.after)}${row('Proven clean, km/d', `<s>0</s>→ ${f(C.kmProven.after, 1)}`)}${row('Gates verified clean', `<s>–</s>→ ${Sa.gatesVerified}/${A.sites.length}`)}${row('Unswept km caught', `<s>0</s>→ ${f(Sa.kmCaughtTotal, 1)}`)}</div></div>`;
  } else {
    const w = sim.worlds.after;
    L = m === 'before'
      ? `<div class="card hero"><h3>Heaps on street ${sideTag}</h3><div class="num" style="margin-top:14px">${S.heaps}<small>of ${A.dumps.length}</small></div><div class="lbl">spots over 50 kg</div></div>`
      : `<div class="card hero"><h3>Days a heap stays ${sideTag}</h3><div class="num" style="margin-top:14px">${f(Sa.avgHeapDays, 1)}<small>days</small></div><div class="lbl">vs today ${f(Sb.avgHeapDays, 1)} ${delta(Sb.avgHeapDays, Sa.avgHeapDays)}</div></div>`;
    L += m === 'before'
      ? `<div class="card sun"><h3>Garbage <span class="tag sim">Simulated</span></h3><div class="stats"><div><b>${f(S.wasteKg / 1000, 1)}</b><span>tonnes out</span></div><div><b>${S.burningNow}</b><span>burning now</span></div><div><b>${f(S.avgHeapDays, 0)}</b><span>days to clear</span></div></div></div>`
      : `<div class="card sun"><h3>Burn Watch <span class="tag sim">Simulated</span></h3><div class="stats"><div><b>${w.dumps.filter(d => d.alertDay === sim.day).length}</b><span>alerts today</span></div><div><b>${f(w.day.falseAlerts)}</b><span>false, filtered</span></div><div><b>${f(w.day.clears)}</b><span>cleared today</span></div></div></div>`;
    R = m === 'before'
      ? `<div class="card"><h3>Today's practice</h3><div class="rows">${row('Clearance', 'Weekly + complaints')}${row('Burns so far', f(sim.history.before.reduce((s, r) => s + r.burns, 0)))}${row('Waste burned', `${f(Sb.kgBurnedTotal / 1000, 1)} t`)}${row('Pune fire calls', '735 <span class="tag press">2025</span>')}</div></div>`
      : `<div class="card"><h3>Today → SiltLoop <span class="tag sim">${C.days} days</span></h3><div class="rows">${cmpRow('Heaps on street', C.heaps.before, C.heaps.after, 1)}${cmpRow('Burned, kg/d', C.kgBurned.before, C.kgBurned.after)}${cmpRow('Burns/day', C.burns.before, C.burns.after, 1)}${row('Night burning', '<span class="tag today">Still a gap</span>')}</div></div>`;
  }
  $('leftCol').innerHTML = L;
  $('rightCol').innerHTML = R;
  const heat = twin.layer === 'heat';
  $('legend').innerHTML = (heat ? '<span><i style="background:linear-gradient(90deg,#2fb45a,#f2c94c,#e5484d);width:26px;border-radius:5px"></i>PM10 low → high</span>' : '<span><i style="background:#b7955f"></i>Dusty road</span><span><i style="background:#4c5055"></i>Clean road</span>')
    + (m !== 'before' ? '<span><i style="background:#5b4ff5"></i>Dust Box on vehicle</span><span><i style="background:#1f9d55"></i>Gate verified</span><span><i style="background:#e5484d"></i>Gate flagged</span>' : '<span><i style="background:#f2b705"></i>Construction</span>')
    + '<span><i style="background:#5a5248"></i>Garbage heap</span>';
}

// ---------- loop ----------
let last = 0, uiTimer = 0;
function loop(now) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  if (playing) { sim.advance(speed * dt); fleet.update(dt); }
  if (scene.view === 'twin') {
    twin.update(playing ? dt : 0.0001);
    const sp = $('splitter'); if (sp.classList.contains('on')) sp.style.left = `${twin.split * 100}%`;
  }
  uiTimer -= dt;
  if (uiTimer <= 0) {
    uiTimer = 0.5;
    const wx = sim.weatherOf(sim.day);
    $('clockDate').textContent = `Day ${sim.day + 1} · ${String(sim.hour).padStart(2, '0')}:${String(Math.floor(sim.minute)).padStart(2, '0')}`;
    $('clockWx').textContent = `${wx.rain > 2 ? `Rain ${wx.rain.toFixed(0)} mm` : 'Dry'} · ${Math.round(wx.tmax)}°C · ${sim.dateOf(sim.day)}`;
    render();
  }
  requestAnimationFrame(loop);
}

boot().catch(e => {
  console.error(e);
  $('loading').innerHTML = `<div style="color:#e5484d;font-weight:600">Could not start: ${e.message}</div><div>Run start.bat and open http://localhost:5173</div>`;
});
