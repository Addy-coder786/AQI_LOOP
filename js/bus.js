// Shared event bus. Events used across the app:
//  'hour'   {day, hour}
//  'day'    {day, date, before: DayRecord, after: DayRecord}
//  'orders' {world, day, date, sweep: segId[], clears: dumpId[], gateFlags: gateId[], alerts: dumpId[], falseAlerts: number}
//  'burn'   {world, dumpId, day, hour}
//  'rig'    RigReading (see fleet.js)
//  'reset'  {}
//  'scene'  {id}
const handlers = new Map();

export const bus = {
  on(evt, fn) {
    if (!handlers.has(evt)) handlers.set(evt, new Set());
    handlers.get(evt).add(fn);
    return () => handlers.get(evt).delete(fn);
  },
  emit(evt, data) {
    const set = handlers.get(evt);
    if (!set) return;
    for (const fn of set) {
      try { fn(data); } catch (e) { console.error(`bus handler for ${evt} failed`, e); }
    }
  },
};
