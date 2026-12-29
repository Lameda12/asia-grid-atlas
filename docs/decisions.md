# Decisions log

Routine decisions made without asking. Newest last.

| # | Date | Decision | Why |
|---|---|---|---|
| 1 | 2026-12-29 | Python deps in a project `.venv` (osmium 4.4, shapely 2.2, pytest); tippecanoe 2.79 via Homebrew. | System Python is externally managed (PEP 668). |
| 2 | 2026-12-29 | Extractor rewritten as one module (`pipeline/osm/extract.py`) using pyosmium's area assembler, following the pass structure of uk-grid-atlas' extractors (MIT). | Needed cables, untagged lines, substations, site relations and boundaries in one tool; per-file output cached in `data/work/`. |
| 3 | 2026-12-29 | `power=minor_line` excluded. | Distribution, not transmission. |
| 4 | 2026-12-29 | Voltage: split on `;` and `/`, take max; `kV` suffix honoured; a bare number <1000 is accepted only if it is on the standard kV ladder (e.g. `115` → 115 kV), else unparsed. | Avoids guessing while recovering common mistags. |
| 5 | 2026-12-29 | Voltage classes: 500+, 220–499, 110–219, 66–109, <66, unknown. | Matches Asian ladders (500/275/230/220 · 150/138/132/115/110 · 70/69/66). |
| 6 | 2026-12-29 | Capacity parsed only with a unit (W/kW/MW/GW, optional `p`). Bare numbers and `yes` → null. `1,200 MW` = 1200; `1,5 MW` = 1.5. | Never guess; null ≠ 0. |
| 7 | 2026-12-29 | Line → country by length-weighted majority of segment midpoints; endpoints and midpoints also recorded as "touched" for cross-border detection. Points/lines outside all polygons snap to nearest scope country within 1° (offshore), else dropped. | Simple, deterministic, handles offshore plants and cables. |
| 8 | 2026-12-29 | Boundary per ISO code = largest assembled polygon across all files. | Clipped neighbour boundaries fail to assemble or are smaller. |
| 9 | 2026-12-29 | Dedup key (OSM type, id), first occurrence wins. | Geofabrik files overlap at borders. |
| 10 | 2026-12-29 | KH threshold stays 110 kV (histogram: 100 % of tagged km is 110–230 kV). | Prompt default. |
| 11 | 2026-12-29 | Created private repo `Lameda12/asia-grid-atlas` to probe feeds from GitHub's network. | GitHub-side reachability decides adapter viability. |
| 12 | 2026-12-29 | Probing uses stdlib `urllib` with default SSL context (verification on). | Matches the "keep TLS on" rule; showed IEMOP does not need `verify=False`. |
| 13 | 2026-12-29 | Annual fallback source: Ember yearly CSV (no key). | API needs a key; CSV is public, CC BY 4.0. |
| 14 | 2026-12-29 | Singapore `Solar` series ignored. | It is byte-identical to `Demand` — a source defect. |
| 15 | 2026-12-30 | Repo made public (approved); code licensed MIT; README written. | Needed for GitHub Pages. |
| 16 | 2026-12-30 | Code licence switched from MIT to MITNC-1.1 (owner's request), text pinned to upstream tag v1.1, holder "Amadi". README states MITNC covers code/docs only; OSM-derived data stays ODbL (share-alike requires it), Ember stays CC BY 4.0. uk-grid-atlas MIT notice kept in THIRD_PARTY.md. | Owner decision; ODbL cannot be relicensed. |
| 17 | 2026-12-30 | README preview image rendered from real extracts by `scripts/render_preview.py` (matplotlib, dev-only dependency). | Show progress honestly before the UI exists. |
| 18 | 2026-12-30 | Boundaries: member ways unioned across all extracts and polygonized; dangling endpoints joined with straight segments (≤1°). PH needed one closure (maritime segment at 4.38°N, in no extract). | Geofabrik clips boundaries; sea-only ways can be in no file. |
| 19 | 2026-12-30 | Thresholds from histograms: BN `min_kv` 66 (66 kV is 66% of Brunei's mapped km; its backbone). PH `min_kv` 66 (69 kV is 20% of km and the only grid on Bohol, Palawan, Mindoro and other islands). All others 110. Lines < 66 kV are not exported. | Prompt rule 4. |
| 20 | 2026-12-30 | MapLibre 5 (not 6). | v6 ships a separate 500 KB worker; v5's single bundle keeps first load under 500 KB. |
| 21 | 2026-12-30 | Site data published as GitHub releases (`data-*`), pulled by the deploy workflow; not committed to main. | Keeps main history small; release also hosts the ODbL download. |
| 22 | 2026-12-30 | Interconnectors: 3 curated (TH–MY HVDC 300 MW, Leyte–Luzon HVDC 440 MW, MVIP 450 MW, each with source); all other border crossings listed unnamed and unrated. | Prompt rule 7. |
| 23 | 2026-12-30 | ID stays at 110 kV (150/275/500 kV = 88% of km; 70 kV = 8%, toggleable). TL: all mapped lines are 150 kV. Indonesia's Geofabrik extract does contain Timor-Leste and its full boundary (35/35 ways). | Histograms. |
