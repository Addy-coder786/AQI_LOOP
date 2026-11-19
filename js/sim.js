// SiltLoop simulation engine.
// Runs two worlds side by side on the same real roads and real weather:
//   'before' = today's practice (fixed sweeping beats, complaint-driven garbage clearance, no sensing)
//   'after'  = SiltLoop (fleet sensing, targeted sweeping, gate flags, Burn Watch)
// Everything in here is SIMULATED. Inputs marked REAL come from OpenStreetMap / Open-Meteo.
import { bus } from './bus.js';
import { mulberry32 } from './area.js';

export const DEFAULT_PARAMS = {
  startDate: '2025-11-01',   // REAL weather is replayed from this date (Open-Meteo archive)
  kmBudget: 6,               // ASSUMPTION: km of mechanical sweeping per day in this area, same in both worlds
  sweepEff: 0.35,            // ASSUMPTION: share of silt removed per sweep (certified sweepers reach 80% in a test; real roads lower)
  skipBefore: 0.15,          // ASSUMPTION: share of paid km not actually swept when nobody checks (PCMC 2024 case shows it happens)
  skipAfter: 0.03,           // ASSUMPTION: same, when the next pass verifies the road
  buildMult: 1,              // ASSUMPTION: multiplier on daily silt build-up
  trackOutMult: 1,           // ASSUMPTION: multiplier on construction track-out
  washEff: 0.75,             // PUBLISHED (unverified): wheel washers remove 75%+ of tyre sediment (US EPA)
  gateControl: true,         // scenario C: flagged gates adopt wheel-washing
  underRead: 0.6,            // ASSUMPTION: low-cost sensors under-read coarse dust (direction from CSTEP 2025)
  noise: 0.3,                // ASSUMPTION: random error on each virtual reading
  detect: 0.88,              // UNVERIFIED: San José fleet-camera detection rate for trash and debris
  falseAlarm: 0.10,          // UNVERIFIED: Ahmedabad tender false-positive limit
  nightShare: 0.7,           // ASSUMPTION based on Pune reports that burning is mostly late night / early morning
  burnMult: 1,               // ASSUMPTION: multiplier on burning chance
  crewPerDay: 5,             // ASSUMPTION: garbage-clearance crew trips per day in this area
  bgPM: 55,                  // ASSUMPTION: PM10 from everything except local road dust, µg/m³
  targetPM: 101,             // PRESS-REPORTED: Pune annual PM10 2025-26, used only to scale the roadside index
  fleetWeight: 1.5,          // ASSUMPTION: fleet-average vehicle weight in tonnes (AP-42 W)
};

// hourly share of daily traffic (sums to 1)
const TRAFFIC = [0.012, 0.008, 0.006, 0.006, 0.01, 0.02, 0.035, 0.06, 0.075, 0.07, 0.06, 0.055, 0.052, 0.05, 0.05, 0.055, 0.062, 0.072, 0.078, 0.07, 0.055, 0.04, 0.03, 0.019];

const gauss = rng => { let u = 0, v = 0; while (!u) u = rng(); while (!v) v = rng(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };

export function createSim(A, weather, params = {}) {
  const sim = { A, weather, P: { ...DEFAULT_PARAMS, ...params }, day: 0, minute: 0, history: { before: [], after: [] } };
  const n = A.segs.length;

  // ---------- weather (REAL) ----------
  const wIndex = new Map(weather.daily.time.map((t, i) => [t, i]));
  sim.dateOf = day => {
    const d = new Date(sim.P.startDate + 'T00:00:00Z'); // UTC, so the date string never shifts with the machine's timezone
    d.setUTCDate(d.getUTCDate() + day);
    return d.toISOString().slice(0, 10);
  };
  const wCache = new Map();
  sim.weatherOf = day => {
    const key = sim.P.startDate + '|' + day;
    if (!wCache.has(key)) wCache.set(key, weatherLookup(day));
    return wCache.get(key);
  };
  const weatherLookup = day => {
    const i = wIndex.get(sim.dateOf(day));
    const D = weather.daily;
    if (i == null) return { rain: 0, tmax: 30, tmin: 18, rh: 55, wind: 10, real: false };
    return { rain: D.precipitation_sum[i] ?? 0, tmax: D.temperature_2m_max[i], tmin: D.temperature_2m_min[i], rh: D.relative_humidity_2m_mean[i], wind: D.wind_speed_10m_max[i], real: true };
  };

  // ---------- emission physics (US EPA AP-42 13.2.1) ----------
  const Wpow = () => Math.pow(sim.P.fleetWeight, 1.02);
  const efactor = silt => 0.62 * Math.pow(Math.max(silt, 0.01), 0.91) * Wpow(); // g PM10 per vehicle-km
  sim.efactor = efactor;

  // shared starting silt so both worlds begin identical
  const initSilt = new Float32Array(n);
  {
    const r = mulberry32(7);
    for (let i = 0; i < n; i++) {
      const s = A.segs[i];
      const median = s.main ? 5 : 9;
      initSilt[i] = Math.min(70, median * Math.exp(0.7 * gauss(r)));
    }
    for (const st of A.sites) for (const f of st.footprint) initSilt[f.seg] = Math.min(80, initSilt[f.seg] + 18 * f.w);
  }

  // roadside index scale: calibrated so the 'before' main-road average on a dry day equals targetPM
  let alpha = 1;
  function calibrate() {
    let sum = 0, cnt = 0;
    for (let i = 0; i < n; i++) {
      const s = A.segs[i];
      if (!s.main) continue;
      sum += efactor(initSilt[i]) * s.traffic; cnt++;
    }
    alpha = (sim.P.targetPM - sim.P.bgPM) / (sum / cnt);
  }

  function makeWorld(kind, seed, from = null) {
    return {
      kind, rng: mulberry32(seed), quiet: false,
      silt: Float32Array.from(from ? from.silt : initSilt),
      est: new Float32Array(n).fill(NaN), estDay: new Int16Array(n).fill(-1),
      preClean: new Float32Array(n).fill(NaN), sweptDay: new Int16Array(n).fill(-99), verified: new Uint8Array(n),
      emis: new Float32Array(n),
      beatPtr: from ? from.beatPtr : 0,
      sweptToday: [], clearsToday: [], alertsToday: [], gateFlagsToday: [], falseAlertsToday: 0,
      gates: A.sites.map(st => ({ id: st.id, flaggedDay: -1, washing: false, hot: 0, cleanStreak: 0, status: 'unknown' })),
      dumps: A.dumps.map((d, i) => ({ id: d.id, waste: from ? from.dumps[i].waste : 80 + (i * 37) % 220, age: from ? from.dumps[i].age : 3 + (i * 5) % 9, burning: 0, burns: 0, complaintDay: -1, alertDay: -1, clears: [], lastClear: -99, repeat: 0 })),
      day: emptyDay(),
      totals: { burns: 0, kgBurned: 0, kmSwept: 0, kmProven: 0, kmCaught: 0 },
      heapAges: [],
    };
  }
  function emptyDay() {
    return { emis: 0, kmSwept: 0, kmSkipped: 0, kmCaught: 0, kmProven: 0, burns: 0, kgBurned: 0, clears: 0, alerts: 0, falseAlerts: 0, readings: 0, dirtiestCleaned: 0, rainSkip: false };
  }

  function reset(params = {}) {
    Object.assign(sim.P, params);
    sim.day = 0; sim.minute = 0; sim.hour = 0;
    // warm-up: 21 days of today's practice on the real weather before the start date
    const spin = makeWorld('before', 99); spin.quiet = true;
    for (let d = -21; d < 0; d++) { for (let h = 0; h < 24; h++) stepHour(spin, d, h); spin.emis.fill(0); spin.day = emptyDay(); }
    initSilt.set(spin.silt);
    // scale the roadside index so today's practice averages targetPM over the first 30 simulated days (dry-day basis)
    const probe = makeWorld('before', 101, spin); probe.quiet = true;
    let X = 0, days = 0;
    for (let d = 0; d < 30; d++) {
      for (let h = 0; h < 24; h++) stepHour(probe, d, h);
      let s = 0, c = 0;
      for (let i = 0; i < n; i++) if (A.segs[i].main) { s += efactor(probe.silt[i]) * A.segs[i].traffic; c++; }
      X += s / c; days++;
      probe.emis.fill(0); probe.day = emptyDay();
    }
    alpha = (sim.P.targetPM - sim.P.bgPM) / (X / days);
    sim.worlds = { before: makeWorld('before', 101, spin), after: makeWorld('after', 101, spin) };
    sim.history = { before: [], after: [] };
    bus.emit('reset', {});
  }
  sim.reset = reset;

  // ---------- one simulated hour in one world ----------
  function stepHour(w, day, hour) {
    const P = sim.P, rng = w.rng, wx = sim.weatherOf(day);
    const wet = wx.rain > 2;
    const after = w.kind === 'after';

    // build-up from traffic, shoulders and litter
    // ASSUMPTION: about 4% of silt per day is carried off by traffic and wind
    for (let i = 0; i < n; i++) w.silt[i] = w.silt[i] * (1 - 0.04 / 24) + (A.segs[i].base * P.buildMult) / 24;
    // construction track-out during working hours 08:00-20:00
    if (hour >= 8 && hour < 20) {
      for (const st of A.sites) {
        const g = w.gates[st.id];
        const rate = st.rate * P.trackOutMult * (g.washing ? 1 - P.washEff : 1) / 12;
        for (const f of st.footprint) w.silt[f.seg] += rate * f.w;
      }
    }
    // rain wash-off (REAL rainfall)
    if (hour === 14 && wet) {
      const keep = wx.rain > 15 ? 0.25 : wx.rain > 5 ? 0.45 : 0.65;
      for (let i = 0; i < n; i++) w.silt[i] *= keep;
    }
    for (let i = 0; i < n; i++) if (w.silt[i] > 80) w.silt[i] = 80;

    // early-morning sweeping
    if (hour === 6) sweep(w, day, wx);

    // SiltLoop fleet sensing, 07:00-22:00
    if (after && hour >= 7 && hour <= 21) {
      for (let i = 0; i < n; i++) {
        const passes = A.coverPasses[i];
        if (!passes || rng() > passes / 15) continue;
        const humidBias = wx.rh > 80 ? 1.2 : 1;
        const reading = Math.max(0.05, w.silt[i] * P.underRead * humidBias * (1 + P.noise * gauss(rng)));
        if (w.sweptDay[i] === day && !w.verified[i] && Number.isFinite(w.preClean[i])) {
          w.verified[i] = 1;
          if (reading < 0.7 * w.preClean[i]) { w.day.kmProven += A.segs[i].len / 1000; }
        }
        w.est[i] = Number.isFinite(w.est[i]) && w.estDay[i] === day ? (w.est[i] + reading) / 2 : reading;
        w.estDay[i] = day;
        w.day.readings++;
      }
    }

    // dumps: waste arrives, may be burned (mostly at night), cleared by crews
    const night = hour >= 21 || hour < 6;
    for (const d of w.dumps) {
      const spot = A.dumps[d.id];
      d.waste += spot.rate / 24;
      if (d.burning > 0) {
        const burnt = d.waste * 0.08;
        d.waste -= burnt; d.burning--; w.day.kgBurned += burnt; w.totals.kgBurned += burnt;
      } else if (d.waste > 40) {
        const pDay = Math.min(0.35, (0.01 + 0.012 * d.age + d.waste / 6000) * P.burnMult);
        const pH = pDay * (night ? P.nightShare / 9 : (1 - P.nightShare) / 15);
        if (rng() < pH) {
          d.burning = 3 + Math.floor(rng() * 4); d.burns++; w.day.burns++; w.totals.burns++;
          if (!w.quiet) bus.emit('burn', { world: w.kind, dumpId: d.id, day, hour });
        }
      }
      // Burn Watch: garbage trucks and buses with dashcams pass 07:00-13:00
      if (after && hour >= 7 && hour <= 13 && A.camPasses[d.id] > 0 && rng() < A.camPasses[d.id] / 7) {
        if (d.waste > 30 && d.alertDay !== day && rng() < P.detect) { d.alertDay = day; w.alertsToday.push(d.id); w.day.alerts++; }
        if (rng() < P.falseAlarm) { w.falseAlertsToday++; w.day.falseAlerts++; }
      }
      // complaints from residents (both worlds)
      if (hour === 10 && d.waste > 150 && d.complaintDay < 0 && rng() < 0.2) d.complaintDay = day;
    }
    if (hour === 0) for (const d of w.dumps) if (d.waste > 20) d.age++;

    // clearance crews
    if (hour === 11 || hour === 15) clearDumps(w, day, hour);

    // emissions this hour (AP-42), wet roads give off ~10%
    let tot = 0;
    const f = TRAFFIC[hour] * (wet ? 0.1 : 1);
    for (let i = 0; i < n; i++) {
      const s = A.segs[i];
      const e = efactor(w.silt[i]) * s.traffic * f * s.len / 1000; // g
      w.emis[i] += e; tot += e;
    }
    w.day.emis += tot;
  }

  function sweep(w, day, wx) {
    const P = sim.P, rng = w.rng, after = w.kind === 'after';
    let budget = P.kmBudget * 1000;
    const chosen = [];
    // the 10% of stretches giving off the most dust (true values), to score targeting
    const ids = A.segs.filter(s => s.routable).map(s => s.id);
    const emitScore = i => efactor(w.silt[i]) * A.segs[i].traffic;
    const sorted = [...ids].sort((a, b) => emitScore(b) - emitScore(a));
    const dirtiest = new Set(sorted.slice(0, Math.ceil(sorted.length * 0.1)));

    if (!after) {
      let guard = 0;
      while (budget > 0 && guard++ < A.beatOrder.length) {
        const id = A.beatOrder[w.beatPtr % A.beatOrder.length]; w.beatPtr++;
        chosen.push(id); budget -= A.segs[id].len;
      }
    } else {
      if (wx.rain > 2) { w.day.rainSkip = true; }
      else {
        const known = ids.filter(i => Number.isFinite(w.est[i])).map(i => w.est[i]).sort((a, b) => a - b);
        const prior = known.length ? known[Math.floor(known.length / 2)] * 0.8 : 1;
        const score = i => {
          const s = A.segs[i];
          const e = Number.isFinite(w.est[i]) ? w.est[i] : prior;
          const stale = w.sweptDay[i] >= day - 1 ? 0.2 : 1;
          return Math.pow(e, 0.91) * Math.sqrt(s.traffic) * s.exposure * stale;
        };
        const ranked = [...ids].sort((a, b) => score(b) - score(a));
        for (const id of ranked) { if (budget <= 0) break; chosen.push(id); budget -= A.segs[id].len; }
      }
    }
    for (const id of chosen) {
      const s = A.segs[id];
      w.day.kmSwept += s.len / 1000; w.totals.kmSwept += s.len / 1000;
      if (dirtiest.has(id)) w.day.dirtiestCleaned++;
      w.preClean[id] = w.est[id]; w.sweptDay[id] = day; w.verified[id] = 0;
      if (rng() < (after ? P.skipAfter : P.skipBefore)) {
        w.day.kmSkipped += s.len / 1000;
        // work-proof node (GPS + brush/pump-on sensor) on SiltLoop sweepers catches km driven with the brush off
        if (after) { w.day.kmCaught += s.len / 1000; w.totals.kmCaught += s.len / 1000; }
        continue;
      }
      w.silt[id] *= 1 - P.sweepEff;
    }
    w.day.dirtiestShare = dirtiest.size ? w.day.dirtiestCleaned / dirtiest.size : 0;
    w.sweptToday = chosen;
  }

  function clearDumps(w, day, hour) {
    const P = sim.P, after = w.kind === 'after';
    let cap = Math.ceil(P.crewPerDay / 2);
    const queue = [];
    for (const d of w.dumps) {
      if (d.waste < 25) continue;
      const weekly = hour === 11 && (d.id % 7) === (day % 7);
      const complaint = d.complaintDay >= 0 && day >= d.complaintDay + 2;
      const alerted = after && d.alertDay === day;
      if (weekly || complaint || alerted) queue.push({ d, pri: (alerted ? 2 : 0) + (complaint ? 1 : 0) + d.waste / 1000 * A.dumps[d.id].exposure });
    }
    queue.sort((a, b) => b.pri - a.pri);
    for (const { d } of queue) {
      if (cap-- <= 0) break;
      w.heapAges.push(d.age);
      if (day - d.lastClear <= 3 && d.lastClear >= 0) d.repeat++;
      d.lastClear = day; d.clears.push(day);
      d.waste = 0; d.age = 0; d.burning = 0; d.complaintDay = -1;
      w.clearsToday.push(d.id); w.day.clears++;
    }
  }

  function gateCheck(w, day) {
    if (w.kind !== 'after') return;
    const vals = [];
    for (let i = 0; i < n; i++) if (w.estDay[i] >= day - 2 && Number.isFinite(w.est[i])) vals.push(w.est[i]);
    vals.sort((a, b) => a - b);
    const median = vals.length ? vals[Math.floor(vals.length / 2)] : Infinity;
    for (const st of A.sites) {
      const g = w.gates[st.id];
      const near = st.footprint.filter(f => f.w > 0.3 && w.estDay[f.seg] >= day - 2);
      if (!near.length) continue;
      const avg = near.reduce((s, f) => s + w.est[f.seg], 0) / near.length;
      g.hot = avg > 2 * median ? g.hot + 1 : 0;
      // clean-gate status: stretches after the gate read close to the area median for 3+ days in a row
      g.cleanStreak = avg < 1.3 * median ? g.cleanStreak + 1 : 0;
      g.status = g.hot >= 2 ? 'flagged' : g.cleanStreak >= 3 ? 'verified' : 'watch';
      if (g.hot >= 2 && g.flaggedDay < 0) { g.flaggedDay = day; w.gateFlagsToday.push(st.id); }
      if (sim.P.gateControl && g.flaggedDay >= 0 && day >= g.flaggedDay + 2) g.washing = true;
    }
  }

  function endDay(w, day) {
    const rec = { ...w.day };
    let mainSum = 0, mainCnt = 0, expo = 0, siltSum = 0, len = 0;
    for (let i = 0; i < n; i++) {
      const s = A.segs[i];
      siltSum += w.silt[i] * s.len; len += s.len;
      if (s.main) { mainSum += pmOf(w, i, true); mainCnt++; }
      if (s.exposure > 1) expo += w.emis[i];
    }
    rec.day = day; rec.date = sim.dateOf(day);
    const wx = sim.weatherOf(day); rec.rainMm = wx.rain; rec.realWeather = wx.real;
    rec.emisKg = rec.emis / 1000;
    rec.pmRoadside = mainSum / Math.max(1, mainCnt);
    rec.avgSilt = siltSum / len;
    rec.exposureKg = expo / 1000;
    rec.heaps = w.dumps.filter(d => d.waste > 50).length;
    rec.wasteOnStreetKg = w.dumps.reduce((s, d) => s + d.waste, 0);
    rec.avgHeapDays = w.heapAges.length ? w.heapAges.reduce((s, x) => s + x, 0) / w.heapAges.length : null;
    rec.flaggedGates = w.gates.filter(g => g.flaggedDay >= 0).length;
    rec.washingGates = w.gates.filter(g => g.washing).length;
    rec.repeatSpots = w.dumps.filter(d => d.repeat >= 2).length;
    rec.verifiedGates = w.gates.filter(g => g.status === 'verified').length;
    delete rec.emis;
    sim.history[w.kind].push(rec);
    bus.emit('orders', { world: w.kind, day, date: rec.date, sweep: [...w.sweptToday], clears: [...w.clearsToday], gateFlags: [...w.gateFlagsToday], alerts: [...w.alertsToday], falseAlerts: w.falseAlertsToday, kmCaught: rec.kmCaught, gates: w.gates.map(g => ({ id: g.id, status: g.status, washing: g.washing })) });
    w.emis.fill(0); w.day = emptyDay(); w.clearsToday = []; w.alertsToday = []; w.gateFlagsToday = []; w.falseAlertsToday = 0;
    return rec;
  }

  // roadside PM10 index for a stretch (modelled, µg/m³-like scale). dailyBasis uses current silt as if it persisted a day.
  function pmOf(w, i, dry = false) {
    const s = A.segs[i];
    const wet = !dry && sim.weatherOf(sim.day).rain > 2;
    return sim.P.bgPM + alpha * efactor(w.silt[i]) * s.traffic * (wet ? 0.1 : 1);
  }
  sim.pmOf = (kind, i) => pmOf(sim.worlds[kind], i);

  // ---------- clock ----------
  sim.advance = minutes => {
    let m = sim.minute + minutes;
    while (m >= 60) {
      m -= 60;
      stepHour(sim.worlds.before, sim.day, sim.hour);
      stepHour(sim.worlds.after, sim.day, sim.hour);
      sim.hour++;
      bus.emit('hour', { day: sim.day, hour: sim.hour });
      if (sim.hour >= 24) {
        gateCheck(sim.worlds.after, sim.day);
        const b = endDay(sim.worlds.before, sim.day);
        const a = endDay(sim.worlds.after, sim.day);
        bus.emit('day', { day: sim.day, date: b.date, before: b, after: a });
        sim.hour = 0; sim.day++;
      }
    }
    sim.minute = m;
  };
  sim.runDays = days => { for (let i = 0; i < days * 24; i++) sim.advance(60); };
  sim.hour = 0;
  sim.timeLabel = () => `${sim.dateOf(sim.day)} ${String(sim.hour).padStart(2, '0')}:${String(Math.floor(sim.minute)).padStart(2, '0')}`;

  // ---------- read-outs for views ----------
  sim.summary = kind => {
    const w = sim.worlds[kind];
    let mainSum = 0, mainCnt = 0, siltSum = 0, len = 0;
    for (let i = 0; i < n; i++) {
      const s = A.segs[i];
      siltSum += w.silt[i] * s.len; len += s.len;
      if (s.main) { mainSum += pmOf(w, i); mainCnt++; }
    }
    const h = sim.history[kind];
    const last = h.at(-1);
    return {
      pmRoadside: mainSum / Math.max(1, mainCnt),
      avgSilt: siltSum / len,
      heaps: w.dumps.filter(d => d.waste > 50).length,
      burningNow: w.dumps.filter(d => d.burning > 0).length,
      wasteKg: w.dumps.reduce((s, d) => s + d.waste, 0),
      burnsTotal: w.totals.burns, kgBurnedTotal: w.totals.kgBurned,
      kmSweptTotal: w.totals.kmSwept,
      kmProvenTotal: h.reduce((s, r) => s + r.kmProven, 0),
      avgHeapDays: w.heapAges.length ? w.heapAges.reduce((s, x) => s + x, 0) / w.heapAges.length : null,
      gatesLeaking: w.gates.filter(g => !g.washing).length,
      gatesFlagged: w.gates.filter(g => g.flaggedDay >= 0).length,
      gatesWashing: w.gates.filter(g => g.washing).length,
      gatesVerified: w.gates.filter(g => g.status === 'verified').length,
      gateStatus: w.gates.map(g => g.status),
      kmCaughtTotal: w.totals.kmCaught,
      kmSkippedTotal: h.reduce((s, r) => s + (r.kmSkipped || 0), 0),
      emisTodayKg: w.day.emis / 1000,
      lastDay: last || null,
      days: h.length,
    };
  };

  // mean over the days simulated so far, for side-by-side comparisons
  sim.compare = () => {
    const avg = (arr, k) => arr.length ? arr.reduce((s, r) => s + (r[k] ?? 0), 0) / arr.length : null;
    const B = sim.history.before, Af = sim.history.after;
    const keys = ['emisKg', 'pmRoadside', 'avgSilt', 'kmSwept', 'kmProven', 'dirtiestShare', 'burns', 'kgBurned', 'heaps', 'exposureKg', 'clears', 'alerts', 'falseAlerts'];
    const out = { days: B.length };
    for (const k of keys) out[k] = { before: avg(B, k), after: avg(Af, k) };
    out.avgHeapDays = { before: sim.summary('before').avgHeapDays, after: sim.summary('after').avgHeapDays };
    return out;
  };

  reset();
  return sim;
}
