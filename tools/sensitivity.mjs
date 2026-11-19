import fs from 'node:fs';
import { buildArea } from '../js/area.js';
import { createSim } from '../js/sim.js';
const A = buildArea(JSON.parse(fs.readFileSync('data/area.json','utf8')));
const W = JSON.parse(fs.readFileSync('data/weather.json','utf8'));
const pct = (b,a)=>((a-b)/b*100);
function run(p){ const s=createSim(A,W,p); s.runDays(30); const c=s.compare(); return {pm:pct(c.pmRoadside.before,c.pmRoadside.after), dust:pct(c.emisKg.before,c.emisKg.after), heap:pct(c.avgHeapDays.before,c.avgHeapDays.after), burned:pct(c.kgBurned.before,c.kgBurned.after)}; }
const cases = [
 ['Base case',{}],
 ['No wheel-washing (targeting only)',{gateControl:false}],
 ['Noisy sensors (noise 0.6)',{noise:0.6}],
 ['Very noisy sensors (noise 1.0, under-read 0.4)',{noise:1.0, underRead:0.4}],
 ['Weak sweepers (20% pick-up)',{sweepEff:0.2}],
 ['Strong sweepers (60% pick-up)',{sweepEff:0.6}],
 ['Faster dust build-up (x1.5)',{buildMult:1.5}],
 ['Monsoon start (Jul 2026)',{startDate:'2026-07-01'}],
 ['Half the sweeping km (3 km/day)',{kmBudget:3}],
 ['Dashcam detects 70%, 20% false alarms',{detect:0.7,falseAlarm:0.2}],
 ['More burning at night (90%)',{nightShare:0.9}],
];
const out=[];
for (const [name,p] of cases){ const r=run(p); out.push({name,...r}); console.log(name.padEnd(48), 'PM10', r.pm.toFixed(0)+'%', 'dust', r.dust.toFixed(0)+'%', 'heapdays', r.heap.toFixed(0)+'%', 'burned', r.burned.toFixed(0)+'%'); }
fs.writeFileSync('tools/sensitivity.json', JSON.stringify(out,null,1));
