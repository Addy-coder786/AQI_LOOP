// Converts the OpenStreetMap extract of the IIT Bombay campus (tools/osm_iitb_raw.json, Overpass "out geom")
// into data/iitb.json for the Live page's location map: roads, buildings, parks and water in local metres.
// Run: node tools/build_iitb.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const raw = JSON.parse(fs.readFileSync(path.join(here, 'osm_iitb_raw.json'), 'utf8'));

const bbox = { minlat: 19.1225, minlon: 72.9055, maxlat: 19.1395, maxlon: 72.9215 };
const lat0 = +((bbox.minlat + bbox.maxlat) / 2).toFixed(5), lon0 = +((bbox.minlon + bbox.maxlon) / 2).toFixed(5);
const mLat = 111320, mLon = 111320 * Math.cos(lat0 * Math.PI / 180);
const proj = (lat, lon) => [+((lon - lon0) * mLon).toFixed(1), +(-(lat - lat0) * mLat).toFixed(1)];   // x east, z south
const inBox = (p, pad = 0.002) => p.lat > bbox.minlat - pad && p.lat < bbox.maxlat + pad && p.lon > bbox.minlon - pad && p.lon < bbox.maxlon + pad;

const roads = [], buildings = [], parks = [], water = [];
const ROAD = /^(trunk|primary|secondary|tertiary|residential|unclassified|service|living_street)(_link)?$/;
for (const e of raw.elements) {
  if (e.type !== 'way' || !e.geometry || e.geometry.length < 2 || !e.geometry.some(p => inBox(p))) continue;
  const t = e.tags || {}, pts = e.geometry.map(p => proj(p.lat, p.lon));
  if (t.highway && ROAD.test(t.highway)) roads.push({ id: String(e.id), cls: t.highway.replace('_link', ''), name: t.name || '', pts });
  else if (t.building) buildings.push({ pts });
  else if (t.natural === 'water') water.push({ pts });
  else if (t.leisure) parks.push({ pts });
}

// Powai Lake (OSM relation 8546709) as Nominatim returns it: tools/osm_powai_lake.json
try {
  const lake = JSON.parse(fs.readFileSync(path.join(here, 'osm_powai_lake.json'), 'utf8')).find(x => x.osm_id === 8546709);
  const ring = lake.geojson.type === 'Polygon' ? lake.geojson.coordinates[0] : lake.geojson.coordinates[0][0];
  water.push({ name: 'Powai Lake', pts: ring.map(([lo, la]) => proj(la, lo)) });
} catch { /* the lake is decoration only */ }

const out = {
  source: 'OpenStreetMap contributors (ODbL), extract via overpass-api.de ' + raw.osm3s.timestamp_osm_base.slice(0, 10),
  area: 'IIT Bombay, Powai, Mumbai', short: 'IIT Bombay', city: 'Powai, Mumbai',
  bbox, center: { lat: lat0, lon: lon0 },
  halfSize: [+((bbox.maxlon - bbox.minlon) / 2 * mLon).toFixed(1), +((bbox.maxlat - bbox.minlat) / 2 * mLat).toFixed(1)],
  roads: roads.map(({ id, cls, name, pts }) => ({ id, cls, name, pts })), buildings, parks, water,
};
fs.writeFileSync(path.join(here, '..', 'data', 'iitb.json'), JSON.stringify(out));
console.log(`roads ${roads.length} (${roads.filter(r => r.name).length} named) · buildings ${buildings.length} · parks ${parks.length} · water ${water.length}`);
