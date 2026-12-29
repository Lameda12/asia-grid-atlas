# Build: Asia Grid Atlas

You are building a public, static web map of electricity grids, from OpenStreetMap power data plus the few official feeds that publish real numbers.

- **Release 1.0: ASEAN, 11 countries.** Brunei, Cambodia, Indonesia, Laos, Malaysia, Myanmar, Philippines, Singapore, Thailand, Timor-Leste, Vietnam.
- **Release 1.1: 9 more, same code.** Kazakhstan, Kyrgyzstan, Tajikistan, Turkmenistan, Uzbekistan, Azerbaijan, Armenia, Georgia, Mongolia.

Ship 1.0 publicly before starting 1.1. Work through the phases in order and stop at each gate marked STOP.

## The one rule

**Never show a modeled number as if it were measured.** Every value on screen carries one of these labels, plus its source and timestamp:

| Label | Meaning |
|---|---|
| `Measured` | Operator-published actuals |
| `Scheduled` | Market dispatch or schedule, not metered |
| `Annual` | Yearly statistics, with the year |
| `Mapped` | From OpenStreetMap tags |
| `No data` | Shown plainly, never filled in |

No simulated dispatch, no random frequency readout, no invented flows or reserve margins.

## References: inspect these first

Clone each into a scratch folder outside the project.

1. **https://github.com/mikoylunas/Philippine-Grid-Live**: the product inspiration. One `index.html`, about 2,400 lines, Leaflet 1.9.4, a canvas particle overlay, Esri tiles, Open-Meteo.
   - Keep the ideas: fuel filter, region tabs, plant card, layer toggles, replay scrubber, share URL (`?fuel=` and `#view=zoom/lat/lng`), Space / L / Esc shortcuts, mobile drawer.
   - Do not repeat: its 47 plants and corridors are typed in by hand, dispatch is formula-driven, reserve capacity uses fixed constants, and the Hz readout is `Math.random()`.
   - It has no license file. Reimplement the ideas; do not copy its code.
2. **https://github.com/jacobwright32/uk-grid-atlas** (MIT): the technical base. It solves OSM extraction, PMTiles and scheduled snapshots for 32 grids. Reuse `scripts/pbf-extract-*.py`, `scripts/build-tiles.mjs`, and the partial-failure pattern in `.github/workflows/live-snapshots.yml`. Keep its MIT notice in `THIRD_PARTY.md`.
3. **https://github.com/electricitymaps/electricitymaps-contrib** (AGPL-3.0): evidence of which feeds exist. Read it to confirm endpoint behavior. Do not copy code; write the adapters yourself from the table below.

## Stack

- Vite, React, TypeScript strict. Static output, no server, no database.
- MapLibre GL JS. Leaflet is replaced because transmission lines for 20 countries need vector tiles.
- Basemap: OpenFreeMap (OSM-based, no key). Keep the style URL in config so it can be swapped.
- Transmission lines: one PMTiles file built with tippecanoe.
- Data pipeline: Python with `osmium`, plus the reused Node scripts.
- Hosting: GitHub Pages. Live snapshots: GitHub Actions.

## OSM pipeline

Use Geofabrik extracts. Do not bulk-query public Overpass servers, and never call Overpass from the browser.

Base URL: `https://download.geofabrik.de/`

| Release | Files (`-latest.osm.pbf`) |
|---|---|
| 1.0 | `asia/` cambodia, indonesia, laos, malaysia-singapore-brunei, myanmar, philippines, thailand, vietnam |
| 1.1 | `asia/` kazakhstan, kyrgyzstan, tajikistan, turkmenistan, uzbekistan, azerbaijan, armenia, mongolia; `europe/` georgia |

The 1.0 set is about 3.4 GB and the 1.1 set about 0.75 GB. The Indonesia file includes Timor-Leste. Keep raw files out of git and cache them.

Requirements:

1. **Split by boundary, not by file.** Assign each feature to a country by point-in-polygon against OSM `admin_level=2` boundaries. Deduplicate by OSM type and id across files.
2. **Include cables.** The reused line extractor keeps only `power=line`. Extend it to `power=cable`, or the submarine links that join these archipelagos disappear.
3. **Parse voltage as numbers.** The reused extractor matches a regex and drops untagged lines. Split on `;`, take the maximum, and classify it. Keep untagged lines in a separate `unknown` class, off by default.
4. **Print a voltage histogram per country before choosing thresholds.** Start at 110 kV and above. Lower it for a country whose main grid would otherwise vanish, and record why.
5. **Plants:** `power=plant` nodes, ways and relations. Read name, `name:en`, operator, `plant:source`, `plant:method`, `plant:output:electricity`, `start_date`. Parse kW, MW and GW. Missing capacity stays null, never zero and never guessed.
6. **Substations:** `power=substation` at the chosen thresholds.
7. **Interconnectors:** detect lines and cables that cross a border. Add names and MW ratings by hand in `data/interconnectors.json`, each with a source URL. Without a source, leave the rating null.
8. **Coverage report** per country: plant count, percent with capacity, total mapped MW, line km by voltage, percent of lines with voltage. Show it in the UI, because OSM completeness varies a lot between countries.

If `data/raw/gem.xlsx` exists (Global Integrated Power Tracker, a manual form download, CC BY 4.0), compare mapped MW with it in the report. The build must work without it, and its rows are not merged into the OSM dataset.

## Live feeds

These endpoints come from reading the Electricity Maps parsers on 29 Dec 2026. They have **not** been called for this prompt. Probe each before writing its adapter.

| Country | Endpoint | What it gives | Label |
|---|---|---|---|
| Malaysia (Peninsula) | POST `https://www.gso.org.my/SystemData/CurrentGen.aspx/GetChartDataSource`, JSON body `{"Fromdate":"dd/mm/yyyy","Todate":"dd/mm/yyyy"}`. `SystemDemand.aspx` takes the same body; `TieLine.aspx` also needs `Line`: `PLTG` (Singapore), `EGAT` or `HVDC` (Thailand). Response is JSON inside a JSON string under `d`. | Fuel mix, demand, tie flows | Measured |
| Philippines | IEMOP report list via POST `https://www.iemop.ph/wp-admin/admin-ajax.php`, action `display_filtered_market_data_files`, `post_id` 5754 (dispatch) or 5770 (HVDC schedules) | Luzon, Visayas, Mindanao dispatch; HVDC | Scheduled |
| Thailand | POST `https://www.sothailand.com/sysgen/ws/sysgen/actual`, form `name=SYSTEM_GEN(MW)`, `day=dd-mm-yyyy`. Can return invalid JSON when the list is empty. | Total generation only, no fuel mix | Measured |
| Vietnam | GET `https://www.nldc.evn.vn/api/services/app/Pages/GetChartPhuTaiVM` | Demand: national, north, central, south | Measured |
| Singapore | GET `https://www.home.emcsg.com/api/DataSync/Get`, `value=14`, `fromDate`, `toDate`. | Half-hourly demand and price up to yesterday. The metered fuel mix is about two weeks late, so skip it in 1.0. | Measured, delayed |
| Mongolia (1.1) | GET `https://disnews.energy.mn/convertt.php` | Demand, thermal, solar, wind, net import | Measured |
| Georgia (1.1) | ENTSO-E Transparency API, needs `ENTSOE_TOKEN` as a GitHub secret | Generation, demand, cross-border flows | Measured |

No live feed was found there for the other 13 countries or for East Malaysia. Show their latest yearly mix from Ember labeled `Annual`, or `No data` where Ember has none.

Adapter rules:

- One file per source, one shared schema: `{ zone, ts_utc, metric, value_mw, fuel?, label, source_url, fetched_at }`.
- Validate units, sign, timestamp and a plausible range. On failure keep the last good snapshot and show its age. Mark it stale after 3 times its normal interval.
- One failed source never blocks the others.
- Electricity Maps uses in-country proxies for Thailand and Malaysia, so GitHub's servers may be refused. If so, set the source to `unavailable` with the reason. Do not add proxies or work around a block.
- Keep TLS verification on, including for IEMOP.
- Identify the project in the User-Agent, fetch at most hourly, and check each site's terms before publishing its data. Record the result in `docs/sources.md`.
- Keep a rolling 48 hours. Write snapshots to a separate `live-data` branch as a single amended commit so `main` history stays small.

## Interface

- Full-screen map with a compact side panel. Tabs: ASEAN, then each country.
- **Country panel:** latest demand or generation, fuel mix, data label, age, source link, and the coverage report.
- **Plant card:** name in English and local script, fuel, capacity or "capacity not mapped", operator, start date, link to the OSM object. No per-plant output.
- **Lines** are weighted by voltage. **Plants** are sized by capacity and colored by fuel. Plants without capacity get a hollow marker.
- **Moving particles appear only on links with a measured or scheduled flow.** All other lines stay still.
- **24-hour scrubber** only for countries with stored history. Show local time and UTC.
- Grid frequency appears as a fixed nominal fact (60 Hz Philippines, 50 Hz elsewhere), never as a live reading.
- Search, fuel filter, voltage filter, light and dark themes, share URL, keyboard use, mobile drawer.
- Fonts must render Thai, Lao, Khmer, Burmese and Vietnamese, then Cyrillic, Georgian and Armenian for 1.1.

**Visual direction:** an engineer's single-line diagram laid over a map. Use substation and transformer symbols, precise line weights, tabular numerals and small technical annotations. Avoid neon glow, glass cards and generic dashboard tiles.

**Attribution, always visible:** © OpenStreetMap contributors (ODbL), OpenFreeMap, OpenMapTiles, and each data source. Offer the derived OSM dataset for download under ODbL. State that the site is not affiliated with any grid operator.

## Phases

**0. Probe.** Read the references, test every 1.0 feed, and run the full OSM pipeline on Cambodia, the smallest 1.0 file. Write `docs/findings.md`: what works, what is blocked, sample payloads, voltage histogram.
**STOP.** Report the findings and any change to the plan.

**1. Static map.** All 11 countries, lines, cables, plants, substations, interconnectors, coverage report. Deploy to GitHub Pages.
**STOP.** Share the URL and the coverage table.

**2. Live data.** Adapters, hourly workflow, country panel, particles, scrubber.

**3. Release 1.0.** Pass the checks below, write the README, tag `v1.0.0`.
**STOP.** Wait for approval before 1.1.

**4. Release 1.1.** Add 9 config entries plus the Mongolia and Georgia adapters. If a map component needs a country-specific change, fix the abstraction instead. For contested areas (Abkhazia, South Ossetia, Karabakh), use OSM boundaries unchanged and document that choice.

## Done means

- All 11 countries render lines and plants, and the counts match the coverage report.
- The Leyte-Luzon and Mindanao-Visayas submarine links are visible, or the report explains which OSM objects are missing.
- Automated tests cover capacity and voltage parsing, boundary assignment, deduplication and every adapter, using saved fixtures.
- With all live feeds disabled the map still works and shows honest states.
- A search of the source finds no `Math.random` or formula behind any displayed energy value.
- First load without map tiles is under 500 KB compressed, and the PMTiles file is under 100 MB.
- The map pans smoothly on a mid-range phone, and there are no console errors.

## Not in 1.0

Accounts, AI features, forecasts, price analytics, outage alerts, per-plant output, modeled power flow, weather layer.

Start with Phase 0. Make routine decisions yourself and log them in `docs/decisions.md`. Ask only when a choice changes scope, costs money or creates a legal question.
