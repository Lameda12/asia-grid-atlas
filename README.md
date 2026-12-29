# Asia Grid Atlas

[![License: MITNC-1.1](https://img.shields.io/badge/License-MITNC--1.1-red.svg)](LICENSE)
![status: v1 in progress](https://img.shields.io/badge/status-v1%20in%20progress-orange.svg)

A static web map of the power grids of Southeast Asia: transmission lines, submarine cables, substations and power plants from OpenStreetMap, plus live numbers from the few grid operators that publish them.

**Release 1.0** covers ASEAN: Brunei, Cambodia, Indonesia, Laos, Malaysia, Myanmar, the Philippines, Singapore, Thailand, Timor-Leste and Vietnam. **Release 1.1** adds Central Asia and the Caucasus (Kazakhstan, Kyrgyzstan, Tajikistan, Turkmenistan, Uzbekistan, Azerbaijan, Armenia, Georgia) and Mongolia, using the same code.

> **Still being built.** This is the road to v1.0, not a finished product. The extraction pipeline works, and the probes have shown which feeds can be reached. The web map is being built now and hasn't been deployed. Expect breaking changes, missing countries and rough edges until `v1.0.0` is tagged.

![Preview of mapped transmission lines and plants in Myanmar, Laos, Cambodia, Peninsular Malaysia, Singapore, Brunei and Sabah/Sarawak](docs/img/preview.png)

<sub>A preview render of the countries extracted so far, straight from OSM tags (`scripts/render_preview.py`). Line weight follows voltage. Filled plants have a mapped capacity, hollow ones don't. Thailand, Vietnam, the Philippines and Indonesia are still downloading. This isn't the web UI.</sub>

### Progress

- [x] Phase 0: reference review, live-feed probes, OSM pipeline on Cambodia ([findings](docs/findings.md))
- [ ] Phase 1: static map of all 11 countries on GitHub Pages
- [ ] Phase 2: live adapters, hourly snapshots, country panel, HVDC particles, 24-hour scrubber
- [ ] Phase 3: release checks, `v1.0.0`
- [ ] Phase 4: Central Asia, the Caucasus and Mongolia (`v1.1.0`)

## The rule

Every number on screen says where it came from and how it was produced.

| Label | Meaning |
|---|---|
| `Measured` | Actuals published by the operator |
| `Scheduled` | Market dispatch or schedule, not metered |
| `Annual` | Yearly statistics, with the year |
| `Mapped` | Read from OpenStreetMap tags |
| `No data` | Shown plainly, never filled in |

There is no simulated dispatch, no animated "live" frequency and no invented flows. Particles move only on links with a published flow, which in 1.0 means the two Philippine HVDC links. Every other line stays still. A plant without a capacity tag is drawn hollow and labelled "capacity not mapped"; it never gets a zero or an estimate.

## Where the numbers come from

Probed from GitHub Actions on 29 Dec 2026. Results and sample payloads are in [`docs/findings.md`](docs/findings.md).

| Country | Source | What it gives | Label | Status |
|---|---|---|---|---|
| Philippines | IEMOP market reports | Scheduled generation for Luzon, Visayas and Mindanao; Leyte–Luzon and Mindanao–Visayas HVDC flows | Scheduled | works |
| Thailand | EGAT system generation | National total, 1-minute resolution, no fuel mix | Measured | works |
| Singapore | EMC | Half-hourly demand, up to yesterday | Measured, delayed | works |
| Malaysia | GSO | — | — | blocked by Cloudflare outside Malaysia |
| Vietnam | NLDC | — | — | does not accept connections from outside Vietnam |
| Others | Ember yearly dataset | Generation mix for the latest year | Annual | Timor-Leste has none, so it shows `No data` |

Feeds that block foreign servers are marked unavailable, and the map says why. The project does not use proxies or other ways around a block.

## How the map is built

```
Geofabrik .osm.pbf ──► extract.py ──► build.py ──► tippecanoe ──► PMTiles ──► MapLibre
   (one per country)   lines, cables,  assign to       (one file)        (static site,
                       plants, subs,   countries,                        GitHub Pages)
                       boundaries      dedupe, report
```

- **Extract** (`pipeline/osm/extract.py`) reads one Geofabrik extract with pyosmium. It keeps `power=line` and `power=cable` (so the submarine links between islands survive), plants mapped as nodes, ways, multipolygons or site relations, substations, and the `admin_level=2` boundaries.
- **Build** (`pipeline/osm/build.py`) merges all extracts and removes duplicates by OSM type and id, since neighbouring files overlap at the borders. It assigns each feature to a country by point-in-polygon against the OSM boundaries, not by which file it came from. It writes a coverage report and a voltage histogram per country, and lists every line that crosses a border.
- **Parse** (`pipeline/osm/parse.py`):
  - Voltage tags such as `230000;115000` resolve to their maximum, here 230 kV. Untagged lines go into an `unknown` class that is hidden by default.
  - Capacity is read only when the tag has a unit (W, kW, MW or GW). A bare `100` or `yes` stays null.
- **Interconnectors** are found automatically. Their names and MW ratings are added by hand in `data/interconnectors.json`, each with a source URL. A link without a source keeps a null rating.

OpenStreetMap completeness varies a lot. In Cambodia 91% of line length has a voltage tag and 75% of plants have a capacity tag, and some countries will be far lower. The coverage report appears in the UI next to the map, so a gap in the data isn't mistaken for a gap in the grid.

## Running it

Needs Python 3.11+, Node 22+ and [tippecanoe](https://github.com/felt/tippecanoe) 2.17+.

```sh
python3 -m venv .venv && .venv/bin/pip install osmium shapely pytest

# one country end to end
curl -LO --output-dir data/raw https://download.geofabrik.de/asia/cambodia-latest.osm.pbf
.venv/bin/python pipeline/osm/extract.py data/raw/cambodia-latest.osm.pbf data/work/cambodia
.venv/bin/python pipeline/osm/build.py data/work/cambodia

.venv/bin/python -m pytest tests          # parsers, assignment, dedupe
python3 scripts/probe_feeds.py local      # one request per live feed
```

The raw extracts (about 3.4 GB for 1.0) stay in `data/raw/` and out of git. Per-file extracts are cached in `data/work/`.

## Layout

```
config/countries.json   one entry per country: extract, timezone, nominal Hz, voltage threshold
pipeline/osm/           extract, assign, parse, build
scripts/                feed probes; later the tile build and live adapters
tests/                  pytest, run against saved fixtures
docs/findings.md        Phase 0 probe results
docs/decisions.md       every routine decision and the reason for it
```

Adding a country should mean adding one entry to `config/countries.json` and nothing else. If a country needs special handling in the map code, the abstraction gets fixed instead.

## Licences and credits

- **Code and docs:** [MIT + No Capture License, MITNC-1.1](LICENSE). It gives MIT-style rights to everyone except AI labs that meet its exclusion clause. This is a source-available licence, not OSI open source. (The "NC" stands for No Capture, not NonCommercial.)
- **Data isn't covered by MITNC.** Each dataset stays under its upstream licence: the OSM-derived grid data under ODbL, and Ember under CC BY 4.0.
- Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL. The derived grid dataset will be downloadable under the same licence.
- Basemap from [OpenFreeMap](https://openfreemap.org) using the [OpenMapTiles](https://openmaptiles.org) schema.
- Yearly generation data from [Ember](https://ember-energy.org), CC BY 4.0.
- Live data © IEMOP, EGAT and EMC. Their terms are reviewed before publication and recorded in `docs/sources.md`.
- The extraction approach is adapted from [uk-grid-atlas](https://github.com/jacobwright32/uk-grid-atlas) (MIT; see [`THIRD_PARTY.md`](THIRD_PARTY.md)).
- Inspired by [Philippine-Grid-Live](https://github.com/mikoylunas/Philippine-Grid-Live). Its ideas were reimplemented here; none of its code was copied.

Not affiliated with any grid operator, market operator or government.
