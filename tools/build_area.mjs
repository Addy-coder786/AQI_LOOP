// Converts the raw OpenStreetMap extract (tools/osm_raw.osm) into data/area.json:
// roads, buildings, construction sites, parks and points of interest in local metres.
// Run: node tools/build_area.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const xml = fs.readFileSync(path.join(here, 'osm_raw.osm'), 'utf8');

const bounds = /<bounds minlat="([\d.]+)" minlon="([\d.]+)" maxlat="([\d.]+)" maxlon="([\d.]+)"/.exec(xml);
const [minlat, minlon, maxlat, maxlon] = bounds.slice(1).map(Number);
const lat0 = (minlat + maxlat) / 2, lon0 = (minlon + maxlon) / 2;
const mPerDegLat = 111320, mPerDegLon = 111320 * Math.cos(lat0 * Math.PI / 180);
const proj = (lat, lon) => [+((lon - lon0) * mPerDegLon).toFixed(1), +(-(lat - lat0) * mPerDegLat).toFixed(1)]; // x east, z south

const nodes = new Map();
const nodeTags = [];
for (const m of xml.matchAll(/<node id="(\d+)"[^>]*?lat="([-\d.]+)" lon="([-\d.]+)"(\/>|>([\s\S]*?)<\/node>)/g)) {
  nodes.set(m[1], [Number(m[2]), Number(m[3])]);
  if (m[5]) {
    const tags = Object.fromEntries([...m[5].matchAll(/<tag k="([^"]+)" v="([^"]*)"\/>/g)].map(t => [t[1], t[2]]));
    nodeTags.push({ id: m[1], lat: +m[2], lon: +m[3], tags });
  }
}

const roads = [], buildings = [], sites = [], parks = [], pois = [];
const roadClasses = new Set(['trunk', 'primary', 'secondary', 'tertiary', 'residential', 'unclassified', 'service', 'trunk_link', 'primary_link', 'secondary_link', 'tertiary_link', 'living_street']);
for (const m of xml.matchAll(/<way id="(\d+)"[^>]*>([\s\S]*?)<\/way>/g)) {
  const body = m[2];
  const refs = [...body.matchAll(/<nd ref="(\d+)"\/>/g)].map(r => r[1]);
  const tags = Object.fromEntries([...body.matchAll(/<tag k="([^"]+)" v="([^"]*)"\/>/g)].map(t => [t[1], t.at(2)]));
  const pts = refs.map(r => nodes.get(r)).filter(Boolean).map(([la, lo]) => proj(la, lo));
  if (pts.length < 2) continue;
  if (tags.highway && roadClasses.has(tags.highway)) {
    roads.push({ id: m[1], cls: tags.highway.replace('_link', ''), name: tags.name || '', oneway: tags.oneway === 'yes', lanes: Number(tags.lanes) || null, pts, ends: [refs[0], refs.at(-1)], refs });
  } else if (tags.building) {
    const levels = Number(tags['building:levels']) || null;
    buildings.push({ pts, levels, h: Number(tags.height) || null, kind: tags.building });
  } else if (tags.landuse === 'construction' || tags.landuse === 'brownfield' || tags.building === 'construction') {
    sites.push({ name: tags.name || '', pts });
  } else if (tags.leisure === 'park' || tags.landuse === 'grass' || tags.leisure === 'garden') {
    parks.push({ pts });
  }
  if (tags.amenity && /school|college|hospital|clinic/.test(tags.amenity)) {
    const c = pts.reduce((a, p) => [a[0] + p[0] / pts.length, a[1] + p[1] / pts.length], [0, 0]);
    pois.push({ kind: tags.amenity, name: tags.name || tags.amenity, x: +c[0].toFixed(1), z: +c[1].toFixed(1) });
  }
}
for (const n of nodeTags) {
  if (n.tags.amenity && /school|college|hospital|clinic/.test(n.tags.amenity)) {
    const [x, z] = proj(n.lat, n.lon);
    pois.push({ kind: n.tags.amenity, name: n.tags.name || n.tags.amenity, x, z });
  }
}

// keep node ids only for graph-building (shared nodes = intersections)
const usage = new Map();
for (const r of roads) for (const id of r.refs) usage.set(id, (usage.get(id) || 0) + 1);
for (const r of roads) {
  r.junctions = r.refs.map((id, i) => (usage.get(id) > 1 || i === 0 || i === r.refs.length - 1) ? id : null);
  delete r.ends;
}

const half = [(maxlon - lon0) * mPerDegLon, (maxlat - lat0) * mPerDegLat];
const out = {
  source: 'OpenStreetMap contributors (ODbL), extract via api.openstreetmap.org',
  extracted: new Date().toISOString().slice(0, 10),
  area: 'Wakad, Pimpri-Chinchwad, Pune',
  bbox: { minlat, minlon, maxlat, maxlon }, center: { lat: lat0, lon: lon0 },
  halfSize: half.map(v => +v.toFixed(1)),
  roads, buildings, sites, parks, pois,
};
fs.writeFileSync(path.join(here, '..', 'data', 'area.json'), JSON.stringify(out));
console.log({ roads: roads.length, buildings: buildings.length, sites: sites.length, parks: parks.length, pois: pois.length, halfSize: out.halfSize, roadClasses: [...new Set(roads.map(r => r.cls))], named: [...new Set(roads.filter(r => r.name).map(r => r.name))].slice(0, 25) });
