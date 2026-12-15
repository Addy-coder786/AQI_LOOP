# SiltLoop digital twin (hackathon demo)

A simulation-based digital twin of Wakad, Pimpri-Chinchwad (Pune). Real roads, buildings and weather; simulated dust, garbage, vehicles and sensor readings. It shows how SiltLoop decides and what it could change under stated assumptions. It is not a measured AQI reduction.

## Run it

1. Install Node.js if it is not installed.
2. Double-click `start.bat`, or run `node server.js` in this folder and open http://localhost:5173.

Everything runs offline: the libraries (Three.js 0.160, Chart.js 4.4.1) and all data are in this folder. The dashboard tries a live fetch of Copernicus air-quality data and falls back to the saved copy.

Open a screen directly with `#scene=1` … `#scene=6`, for example http://localhost:5173/#scene=5.

Keys: left/right arrows switch screens, 1–6 jump to a screen, space pauses.

## The six screens (from the sketch)

| # | Screen | What it shows |
|---|---|---|
| 1 | Before · Road dust | Today's practice: trucks leave sites, roads get dusty, sweepers on fixed beats |
| 2 | Before · Garbage dumps | Heaps sit for days and get burned, mostly at night |
| 3 | After · SiltLoop on roads | Dust Boxes on buses and garbage trucks, targeted sweeping, gates flagged for wheel-washing |
| 4 | After · Burn Watch on dumps | Dashcam alerts, reviewer filters false alarms, crews clear heaps first |
| 5 | Hardware kit | Planned Dust Box wiring (ESP32 + 2× PMS5003 + NEO-6M + SHT31 + microSD + ESP32-CAM), live simulated readings, serial monitor, data flow to the city bodies, parts and cost |
| 6 | Dashboard | City operations console: KPIs, dust map, work orders, contractor scorecard, charts, real data, assumption sliders, CSV export |

## What is real and what is simulated

| Input | Status | Source |
|---|---|---|
| Roads (1,679 stretches, 84 km) and 1,378 buildings | Real | OpenStreetMap contributors (ODbL), extracted 2026-11-19 via api.openstreetmap.org |
| Daily rain, temperature, humidity for Wakad | Real | Open-Meteo historical weather archive |
| PM10 / PM2.5 for Wakad, last 92 days | Real model output, not a station | Copernicus CAMS via Open-Meteo Air Quality API |
| Schools, colleges, hospitals | Real | OpenStreetMap |
| Construction sites | 1 from OpenStreetMap, 7 demo placeholders on open plots | Replace with sites mapped from satellite imagery or MahaRERA |
| Garbage spots | Demo placeholders beside lanes | Replace with spots marked by hand |
| Dust emission per vehicle-km | Published equation | US EPA AP-42 §13.2.1 (Jan 2011); used to compare scenarios, not to claim tonnes |
| Silt build-up, track-out, wash-off, burning chance, sweeper pick-up, sensor error | Assumptions | Each is a slider on the dashboard |
| Roadside PM10 index | Modelled | Scaled so today's practice averages Pune's press-reported 101 µg/m³ over the first 30 days |

## Files

- `js/area.js` – builds the road network, routing graph, construction gates, garbage spots and fleet routes from `data/area.json`
- `js/sim.js` – the simulation: two worlds (today vs SiltLoop) on the same roads and weather
- `js/fleet.js` – vehicles on the real roads; rigs emit simulated sensor readings
- `js/twin3d.js` – the 3D twin (Three.js)
- `js/hardware.js`, `js/dashboard.js` – screens 5 and 6
- `login.html` – sign-in with a **User** and an **Admin** tab. **For now sign-in is open** (`OPEN_LOGIN` in `lib/auth.js`): any username and password get in, the Admin tab as an admin, the User tab as a user who sees every box. Set it to false (or `OPEN_LOGIN=off` in Vercel) to require real accounts; open sign-ins then end. With it off, on the first visit while no admin exists, the Admin tab creates the admin account; its setup key field takes any text while `SETUP_KEY` is not set in the Vercel environment, and needs that key once it is. After that only the admin makes accounts.
- `admin.html` – the control room (admins only): all boxes together (boxes reporting, average and highest road dust, humidity and temperature, rows stored, cleaning orders), every box on the IIT Bombay map, a tile per box plus empty slots for hardware not built yet, one box in detail, all boxes on one chart over the last hour, **Add Dust Box** (gives the new box its ID and its own device key, shown once) and the account list (who may see which box).
- `live.html` – the user page: live Dust Box readings, **Online** (rows the box uploaded) or **USB** (Web Serial in Chrome/Edge). Needs a sign-in; a user sees only the boxes the admin gave them. Signed in, it passes each real USB row on to the database so the control room sees it (values added with the keypad travel beside the real ones as `added`, shown as "by hand").
- `lib/auth.js` – accounts (scrypt password hashes), 7-day sessions (HttpOnly cookie; Redis keeps only a hash of the token), the wrong-password limit and the box list (`boxes:list`). `api/auth.js` signs in and out and manages accounts; `api/boxes.js` lists, adds and removes boxes.
- `api/readings.js` – Vercel function the box posts to (`POST`, needs the device key: dustbox-1 the key in the firmware, an added box its own key) and the signed-in pages read from (`GET ?id=dustbox-1&n=180`). Stores the last 24 h per box in Upstash Redis: in Vercel open Storage -> Upstash for Redis -> connect to this project, then redeploy. `node server.js` runs it locally with rows kept in memory.
- `api/dispatch.js` – cleaning orders and the worker list (`fleet:<id>` in the same Redis). Orders go to the first worker ticked on duty with no open order; with no workers added, to the demo vehicles SW-01 / SW-02. Needs a sign-in, and only for your own boxes.
- `live.html` demo feed: `C` connects (or open `live.html?sim`): about 3 s of "Connecting… / Initializing sensors…", then normal room readings made by the page with small natural changes, at Convocation Hall, IIT Bombay (19.13195 N, 72.91430 E, location set by hand). `D` disconnects and clears every reading and the location. Labelled "simulated" on the page. Signed in, the page also sends the feed to `demo:<id>` in Redis (apart from the box's own rows, gone an hour after the feed stops), so the control room shows Box 1 with the same readings, labelled "Simulated · demo feed"; `D` empties it there too. The box's own readings, when they arrive, always win. With the box (USB/Online) or the feed running, the keypad adds to the readings: `8`/`2` road dust, `6`/`4` or arrows humidity, `]`/`[` temperature, `5` back to normal; shown as "adjusted by hand". USB reconnects by itself once the port was chosen.
- `tools/build_iitb.mjs` – rebuilds `data/iitb.json` (IIT Bombay roads and Powai Lake for the location map) from `tools/osm_iitb_raw.json` and `tools/osm_powai_lake.json`
- `tools/build_area.mjs` – rebuilds `data/area.json` from a fresh OpenStreetMap extract (`tools/osm_raw.osm`)
- `tools/test_sim.mjs` – runs 30 simulated days headless: `node tools/test_sim.mjs`
