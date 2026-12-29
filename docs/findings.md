# Phase 0 findings

Probed 29–30 Dec 2026 (UTC). Each feed got one request per runner: project User-Agent, TLS verification on, no retries, no proxies.
Runners: **local** (this machine, Kazakhstan, residential ISP) and **GitHub Actions** (`ubuntu-latest`, US, AS8075 Microsoft).
Raw responses (first 4 KB) are in `docs/probe/local-kz/`, `docs/probe/github-actions/` and `docs/probe/github-actions-iemop/`.

## 1. Live feeds

| Feed | Local (KZ) | GitHub Actions (US) | Verdict for 1.0 |
|---|---|---|---|
| Malaysia GSO `CurrentGen` / `SystemDemand` / `TieLine` ×3 | 403 Cloudflare "Attention Required" | 403 Cloudflare "you have been blocked" | **unavailable**. Electricity Maps reaches it through a Malaysian proxy, and we don't use proxies. |
| Philippines IEMOP list (5754 dispatch, 5770 HVDC) | TCP connect timeout | **200**, works with TLS verification on | **works** (Scheduled) |
| Philippines IEMOP file download | n/a | **200** zip/csv | **works** |
| Thailand `sothailand.com` sysgen | 200 (one response came back with an empty list) | **200** | **works** (Measured) |
| Vietnam NLDC `GetChartPhuTaiVM` | TCP connect timeout | TCP connect timeout (45 s) | **unavailable** from both networks |
| Singapore EMC `DataSync/Get?value=14` | 200 | **200** | **works** (Measured, delayed) |
| Mongolia NDC `convertt.php` (1.1) | 200 | **200** | works, adapter comes in 1.1 |
| Georgia ENTSO-E (1.1) | not probed (needs token) | — | 1.1 |

### Observed payloads, with details that differ from the prompt

**IEMOP has changed shape since the Electricity Maps parser was written.** The list response is now
`{"count": N, "source": [base64 path, …], "data": {base64 path: {"filename", "date"}}}`.
The base64 decodes to a server path such as `/var/www/html/…/DIPCER/DIPCER_202612300000.zip`. You download a file with
`GET <report page>?md_file=<base64>`, where the report page is `/market-data/dipc-energy-results-raw/` for 5754 and `/market-data/rtd-hvdc-schedules/` for 5770.
- *Dispatch (`DIPCER_YYYYMMDDHH00.zip`, hourly, about 160 KB)* is one CSV with columns `TIME_INTERVAL, REGION_NAME, RESOURCE_NAME, PRICING_FLAG, LMP, SCHED_MW, …`. Rows are per resource at 5-minute intervals. Loads (`_L01`) are negative and generators (`_G01`, `_U01`) are positive. **There is no fuel column.** A fuel mix would need a resource→fuel table, which we would have to write ourselves (we can't copy Electricity Maps' AGPL table). → 1.0 shows the *scheduled generation total per region* (Luzon/Visayas/Mindanao) and no fuel mix. PH fuel mix falls back to Ember `Annual`.
- *HVDC (`RTDHS_YYYYMMDD.csv`, daily, about 42 KB)* has `RUN_TIME, MKT_TYPE, TIME_INTERVAL, HVDC_NAME, CONGESTION_FLAG, FLOW_FROM, FLOW_TO`, every 5 minutes, for `MINVIS1` (Mindanao–Visayas) and `VISLUZ1` (Leyte–Luzon). Sample: VISLUZ1 100 MW, MINVIS1 114–133 MW. → These are the **only two links that get particles in 1.0**. The file covers the previous day.
- Timestamps are local (PHT, UTC+8) in `M/D/YYYY h:mm:ss AM` format.
- TLS verification passes. Electricity Maps' `verify=False` isn't needed.

**Thailand.** `list` is `[[seconds_since_local_midnight, MW, x], …]` at 60 s cadence. The third value (about 24.x) is undocumented and won't be used. There is no fuel mix. One local request came back with `"list":[]` while a request from GitHub two minutes later had 131 points, so the adapter treats an empty list as "no new data" and keeps the last good snapshot. The response is `text/html` but contains JSON, and Electricity Maps notes a malformed `,list:` key when the list is empty.

**Singapore.** One response holds 7 days × 48 half-hours (336 labels such as `"23 Dec 00:00-00:30"`, no year), ending at 23:30 yesterday SGT. The datasets are `USEP` (price, ignored, not in 1.0), `Demand` (MW), `VCP` (ignored) and `Solar`. **`Solar` is identical to `Demand`, value for value.** That looks like a defect in the chart data, so `Solar` is not used.

**Mongolia.** Returns `{"date":"2026-12-30 02:00:00","syssum":"1533.1","dts":1203.4,"sumnar":-0.4,"sumsalhit":60.9,"energyimport":"221.8",…}`. Numbers come as a mix of strings and floats, and the response has HTML whitespace around the JSON. `sumnar` (solar) is negative at night, so the validation range has to allow a small negative value or clamp it to 0 with a note.

### Annual fallback: Ember
`https://files.ember-energy.org/public-downloads/generation/outputs/release_generation_yearly_global.csv` (16 MB, CC BY 4.0, no key; the API needs a key, the CSV doesn't).
Latest year per country: 2025 for KH, ID, MY, PH, SG, TH, VN; 2024 for BN, LA, MM. **Timor-Leste is not in Ember**, so it shows `No data`. All nine 1.1 countries are present (TKM 2024, the rest 2025).

## 2. OSM pipeline on Cambodia

`data/raw/cambodia-latest.osm.pbf` (40 MB) → `pipeline/osm/extract.py` (0.8 s) → `pipeline/osm/build.py`.
- 311 `power=line`, 0 `power=cable`, 55 plants (52 ways, 3 relations, 0 nodes), 74 substations (70 ways, 4 nodes).
- The KH `admin_level=2` boundary assembles from the file itself. Neighbours (TH, LA, VN) don't, as expected: Geofabrik clips them.
- Line PMTiles for KH: **123 KB**, built with tippecanoe 2.79 at z3–11.

**Voltage histogram, Cambodia (km by max kV):**

| kV | km | share |
|---|---|---|
| 230 | 2231.5 | 59.9 % |
| 220 | 226.1 | 6.1 % |
| 115 | 897.4 | 24.1 % |
| 110 | 31.7 | 0.8 % |
| untagged | 340.7 | 9.1 % |

The tagged voltages are exactly 230/220/115/110 kV. No mismatched raw values: all 44 lines without a parsed voltage have no `voltage` tag at all. → The 110 kV threshold keeps the whole tagged grid, so there's no reason to lower it for KH.

**Coverage, Cambodia:** 55 plants, 74.5 % with capacity, 4,963.6 MW mapped. 74 substations. 3,727 km of line, 90.9 % with voltage. 0 km of cable.
Capacity: 41 parsed, 11 missing, 3 tagged `yes`; all 14 unparsed stay null. Fuels: solar 29, hydro 14, coal 6, oil 5, oil;gas 1.
**Cross-border candidates:** 4 lines (3 tagged 230/115 kV, 1 untagged) leave the KH polygon. Their far side shows up as `__outside__` until the neighbours' boundaries are loaded in Phase 1.

## 3. Changes to the plan

1. **Live coverage in 1.0 is narrower than the prompt's table:**
   - Measured: Thailand (total generation) and Singapore (demand, about one day behind).
   - Scheduled: Philippines (regional totals plus the 2 HVDC links).
   - Malaysia and Vietnam become `unavailable` with the reason shown. Their panels show Ember `Annual`.
   - No Malaysia tie-line flows, so no particles on MY–SG and MY–TH. Particles only on PH HVDC.
2. **No PH fuel mix in 1.0.** IEMOP has no fuel column. Building a resource→fuel table is possible later, but it would be our own hand-mapped dataset and need its own sources.
3. **The scrubber appears only for TH, SG and PH**, the countries that have stored history.
4. **Interconnectors to countries outside the 11** (China, India, Bangladesh, PNG…) are detected as lines leaving the scope polygons (`__outside__`). The far country and the rating are filled in by hand in `data/interconnectors.json`, with sources. Offshore cables that leave territorial waters will also get flagged and need a manual look.
5. **Hosting.** I created the repo `Lameda12/asia-grid-atlas` as **private**, just to probe from GitHub's network. GitHub Pages on a free account needs a public repo.

## 4. Still to do before data is published (Phase 2)
- Terms of use for IEMOP, EGAT/sothailand.com, EMC and Ember, recorded in `docs/sources.md`. Ember is CC BY 4.0. The others aren't reviewed yet.
- Check whether Indonesia's Geofabrik extract really contains the Timor-Leste `admin_level=2` boundary (download running).
