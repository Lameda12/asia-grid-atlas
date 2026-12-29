#!/usr/bin/env python3
"""Merge per-file extracts: dedupe, assign to countries, report coverage.

  python pipeline/osm/build.py data/work/cambodia [data/work/... ...]

Writes data/build/{lines,plants,substations}.geojson, data/build/coverage.json,
data/build/histogram.json and prints the per-country voltage histogram.
"""
from __future__ import annotations

import json
import sys
from collections import Counter, defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from assign import Assigner, dedupe, line_km, pick_boundaries, polygonize_boundaries  # noqa: E402
from parse import parse_capacity_mw, parse_voltage, voltage_class  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
CONFIG = json.loads((ROOT / "config" / "countries.json").read_text())["countries"]


def fuel_of(tags: dict) -> str:
    s = (tags.get("plant:source") or tags.get("generator:source") or "").split(";")[0].strip().lower()
    return {
        "coal": "coal", "gas": "gas", "oil": "oil", "diesel": "oil", "hydro": "hydro",
        "solar": "solar", "wind": "wind", "biomass": "biomass", "biogas": "biomass",
        "biofuel": "biomass", "waste": "waste", "geothermal": "geothermal",
        "nuclear": "nuclear", "battery": "storage",
    }.get(s, "unknown" if not s else "other")


def main(work_dirs: list[str], scope: set[str] | None = None) -> None:
    cfg = {c["iso"]: c for c in CONFIG}
    scope = scope or set(cfg)
    lines, points, bounds, raws = [], [], [], []
    for d in work_dirs:
        f = json.loads((Path(d) / "features.json").read_text())
        lines += f["lines"]
        points += f["points"]
        bounds.append(json.loads((Path(d) / "boundaries.json").read_text()))
        bw = Path(d) / "boundary_ways.json"
        if bw.exists():
            raws.append(json.loads(bw.read_text()))
    lines, dl = dedupe(lines)
    points, dp = dedupe(points)
    boundaries = pick_boundaries(bounds, scope)
    poly, status = polygonize_boundaries(raws, scope)
    print("boundary linework:", status)
    for iso, rec in poly.items():
        # Prefer the assembled area when it exists (it handles inner rings
        # exactly); fall back to the cross-file polygonized linework.
        if iso not in boundaries:
            boundaries[iso] = rec
    missing = scope - set(boundaries)
    if missing:
        print("WARNING: no boundary for", sorted(missing))
    print(f"dedupe: {dl} line dupes, {dp} point dupes; boundaries: {sorted(boundaries)}")
    A = Assigner(boundaries)
    from shapely import wkt as _wkt
    bounds_out = {}
    for iso, rec in boundaries.items():
        g = _wkt.loads(rec["wkt"])
        # Antimeridian is not an issue for this region; plain bbox.
        bounds_out[iso] = [round(v, 3) for v in g.bounds]
    (ROOT / "data" / "build").mkdir(parents=True, exist_ok=True)
    (ROOT / "data" / "build" / "bounds.json").write_text(json.dumps(bounds_out))

    out_lines, out_plants, out_subs = [], [], []
    hist: dict[str, Counter] = defaultdict(Counter)  # iso -> kV -> km
    cov: dict[str, dict] = defaultdict(lambda: {
        "plants": 0, "plants_with_capacity": 0, "mapped_mw": 0.0, "substations": 0,
        "line_km": Counter(), "line_km_total": 0.0, "line_km_with_voltage": 0.0,
        "cable_km": 0.0, "lines": 0, "unassigned": 0,
    })
    dropped = Counter()
    cross = []

    for l in lines:
        iso, touched = A.line(l["g"])
        if iso is None:
            dropped["line_outside_scope"] += 1
            continue
        v = parse_voltage(l["tags"].get("voltage"))
        km = line_km(l["g"])
        vc = voltage_class(v)
        hist[iso]["unknown" if v is None else str(v // 1000)] += km
        c = cov[iso]
        c["lines"] += 1
        c["line_km"][vc] += km
        c["line_km_total"] += km
        if v is not None:
            c["line_km_with_voltage"] += km
        if l["tags"].get("power") == "cable":
            c["cable_km"] += km
        multi = len(touched) > 1
        if multi:
            cross.append({"osm": f"way/{l['id']}", "countries": touched, "kv": v and v // 1000,
                          "power": l["tags"].get("power"), "name": l["tags"].get("name")})
        out_lines.append({"type": "Feature", "geometry": {"type": "LineString", "coordinates": l["g"]},
                          "properties": {"id": f"w{l['id']}", "cc": iso, "kv": v and round(v / 1000, 1),
                                         "vc": vc, "power": l["tags"].get("power"),
                                         "name": l["tags"].get("name:en") or l["tags"].get("name"),
                                         "operator": l["tags"].get("operator"),
                                         "circuits": l["tags"].get("circuits"), "xb": multi}})

    for p in points:
        iso = A.point(p["lon"], p["lat"])
        if iso is None:
            dropped["point_outside_scope"] += 1
            continue
        t = p["tags"]
        props = {"id": f"{p['t']}{p['id']}", "cc": iso,
                 "name": t.get("name"), "name_en": t.get("name:en"),
                 "operator": t.get("operator:en") or t.get("operator")}
        geom = {"type": "Point", "coordinates": [p["lon"], p["lat"]]}
        if t.get("power") == "plant":
            mw = parse_capacity_mw(t.get("plant:output:electricity"))
            props |= {"fuel": fuel_of(t), "method": t.get("plant:method"), "mw": mw,
                      "mw_raw": t.get("plant:output:electricity"), "start": t.get("start_date")}
            c = cov[iso]
            c["plants"] += 1
            if mw is not None:
                c["plants_with_capacity"] += 1
                c["mapped_mw"] += mw
            out_plants.append({"type": "Feature", "geometry": geom, "properties": props})
        else:
            v = parse_voltage(t.get("voltage"))
            props |= {"kv": v and round(v / 1000, 1), "vc": voltage_class(v)}
            cov[iso]["substations"] += 1
            out_subs.append({"type": "Feature", "geometry": geom, "properties": props})

    build = ROOT / "data" / "build"
    build.mkdir(parents=True, exist_ok=True)
    for name, feats in (("lines", out_lines), ("plants", out_plants), ("substations", out_subs)):
        (build / f"{name}.geojson").write_text(json.dumps({"type": "FeatureCollection", "features": feats}))

    coverage = {}
    for iso, c in sorted(cov.items()):
        coverage[iso] = {
            "plants": c["plants"],
            "plants_capacity_pct": round(100 * c["plants_with_capacity"] / c["plants"], 1) if c["plants"] else None,
            "mapped_mw": round(c["mapped_mw"], 1),
            "substations": c["substations"],
            "lines": c["lines"],
            "line_km_by_class": {k: round(v, 1) for k, v in sorted(c["line_km"].items())},
            "line_km_total": round(c["line_km_total"], 1),
            "lines_voltage_pct": round(100 * c["line_km_with_voltage"] / c["line_km_total"], 1) if c["line_km_total"] else None,
            "cable_km": round(c["cable_km"], 1),
        }
    (build / "coverage.json").write_text(json.dumps(coverage, indent=1))
    (build / "histogram.json").write_text(json.dumps({k: {kv: round(km, 1) for kv, km in v.items()} for k, v in hist.items()}, indent=1))
    (build / "cross_border_candidates.json").write_text(json.dumps(cross, indent=1))

    for iso in sorted(hist):
        print(f"\n== {iso} voltage histogram (km by max kV)")
        rows = sorted(hist[iso].items(), key=lambda kv: (kv[0] == "unknown", -int(kv[0]) if kv[0] != "unknown" else 0))
        tot = sum(hist[iso].values())
        for kv, km in rows:
            print(f"  {kv:>8} kV {km:9.1f} km {100 * km / tot:5.1f}%")
    print("\ncoverage:", json.dumps(coverage, indent=1))
    print("dropped:", dict(dropped), "cross-border candidates:", len(cross))


if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    main(sys.argv[1:])
