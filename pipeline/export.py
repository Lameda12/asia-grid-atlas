#!/usr/bin/env python3
"""Turn data/build/* into the static site's data: public/data/.

  python pipeline/export.py [--release 1.0]

Outputs
  public/data/grid.pmtiles   layers: lines, plants, substations (tippecanoe)
  public/data/meta.json      countries, coverage, annual mix, interconnectors, build info
  public/data/search.json    name index for plants and substations (lazy-loaded)
  data/release/asia-grid-osm-<date>.zip   derived OSM dataset (ODbL) for download
"""
from __future__ import annotations

import argparse
import json
import subprocess
import zipfile
from datetime import datetime, timezone
from pathlib import Path

import osmium

ROOT = Path(__file__).resolve().parents[1]
BUILD = ROOT / "data" / "build"
PUB = ROOT / "public" / "data"
CONFIG = json.loads((ROOT / "config" / "countries.json").read_text())["countries"]
SOURCES = json.loads((ROOT / "config" / "live_sources.json").read_text())

# Lines below this voltage are not exported to tiles at all (distribution).
# Per-country 'min_kv' then sets what is visible by default in the UI.
EXPORT_FLOOR_KV = 66


def line_minzoom(kv: float | None) -> int:
    if kv is None:
        return 6
    if kv >= 220:
        return 2
    if kv >= 110:
        return 5
    return 7


def sub_minzoom(kv: float | None) -> int:
    if kv is None:
        return 9
    return 6 if kv >= 220 else 8


def plant_minzoom(mw: float | None) -> int:
    if mw is None:
        return 6
    if mw >= 100:
        return 2
    return 5 if mw >= 10 else 7


def osm_timestamp(pbf: Path) -> str | None:
    try:
        h = osmium.io.Reader(str(pbf), osmium.osm.osm_entity_bits.NOTHING).header()
        return h.get("osmosis_replication_timestamp") or None
    except Exception:
        return None


def build_links(curated: list[dict], candidates: list[dict], scope: set[str]) -> list[dict]:
    """Curated links (named, sourced) + detected border crossings grouped by country pair."""
    used = {w for l in curated for w in l["osm"]}
    out = [dict(l) for l in curated if set(l["countries"]) <= scope]
    groups: dict[tuple, dict] = {}
    for c in candidates:
        wid = "w" + c["osm"].split("/")[1]
        if wid in used:
            continue
        inside = sorted(x for x in c["countries"] if x in scope)
        outside = "__outside__" in c["countries"]
        key = tuple(inside) + (("other",) if outside else ())
        g = groups.setdefault(key, {"id": "xb-" + "-".join(key).lower(), "name": None, "countries": list(key),
                                    "kind": "ac", "kv": None, "mw": None, "mw_source": None, "osm": [],
                                    "note": "Detected from OSM; not yet named or rated." + (
                                        " Leaves the 11 countries: a non-ASEAN neighbour, or open sea." if outside else "")})
        g["osm"].append(wid)
        if c["kv"] and (g["kv"] is None or c["kv"] > g["kv"]):
            g["kv"] = c["kv"]
    out += sorted(groups.values(), key=lambda g: g["id"])
    return out


def main(release: str) -> None:
    countries = [c for c in CONFIG if c["release"] <= release]
    scope = {c["iso"] for c in countries}
    PUB.mkdir(parents=True, exist_ok=True)
    lines = json.loads((BUILD / "lines.geojson").read_text())["features"]
    plants = json.loads((BUILD / "plants.geojson").read_text())["features"]
    subs = json.loads((BUILD / "substations.geojson").read_text())["features"]
    coverage = json.loads((BUILD / "coverage.json").read_text())
    annual = json.loads((BUILD / "annual.json").read_text())
    ic_path = ROOT / "data" / "interconnectors.json"
    interconnectors = json.loads(ic_path.read_text()) if ic_path.exists() else {"links": []}
    bounds = json.loads((BUILD / "bounds.json").read_text())

    links = build_links(interconnectors["links"], json.loads((BUILD / "cross_border_candidates.json").read_text()), scope)
    way_link = {w: l["id"] for l in links for w in l["osm"]}

    tiles_in = BUILD / "_tiles"
    tiles_in.mkdir(exist_ok=True)

    def write_layer(name: str, feats: list[dict]) -> Path:
        p = tiles_in / f"{name}.geojson"
        with p.open("w") as fh:
            for f in feats:
                fh.write(json.dumps(f, separators=(",", ":")) + "\n")
        return p

    ln = []
    for f in lines:
        p = f["properties"]
        if p["cc"] not in scope:
            continue
        kv = p["kv"]
        if kv is not None and kv < EXPORT_FLOOR_KV:
            continue
        props = {"id": p["id"], "cc": p["cc"], "vc": p["vc"]}
        if kv is not None:
            props["kv"] = kv
        if p["power"] == "cable":
            props["cable"] = 1
        if p.get("xb"):
            props["xb"] = 1
        if p["id"] in way_link:
            props["lk"] = way_link[p["id"]]
        for k_src, k_dst in (("name", "n"), ("operator", "op"), ("circuits", "ci")):
            if p.get(k_src):
                props[k_dst] = p[k_src]
        ln.append({"type": "Feature", "geometry": f["geometry"], "properties": props,
                   "tippecanoe": {"minzoom": line_minzoom(kv)}})

    pl = []
    for f in plants:
        p = f["properties"]
        if p["cc"] not in scope:
            continue
        props = {"id": p["id"], "cc": p["cc"], "f": p["fuel"]}
        for k_src, k_dst in (("name", "n"), ("name_en", "ne"), ("operator", "op"), ("method", "m"),
                             ("start", "st"), ("mw", "mw")):
            if p.get(k_src) is not None:
                props[k_dst] = p[k_src]
        pl.append({"type": "Feature", "geometry": f["geometry"], "properties": props,
                   "tippecanoe": {"minzoom": plant_minzoom(p["mw"])}})

    sb = []
    for f in subs:
        p = f["properties"]
        if p["cc"] not in scope:
            continue
        kv = p["kv"]
        if kv is not None and kv < EXPORT_FLOOR_KV:
            continue
        props = {"id": p["id"], "cc": p["cc"], "vc": p["vc"]}
        if kv is not None:
            props["kv"] = kv
        for k_src, k_dst in (("name", "n"), ("name_en", "ne"), ("operator", "op")):
            if p.get(k_src):
                props[k_dst] = p[k_src]
        sb.append({"type": "Feature", "geometry": f["geometry"], "properties": props,
                   "tippecanoe": {"minzoom": sub_minzoom(kv)}})

    out = PUB / "grid.pmtiles"
    subprocess.run([
        "tippecanoe", "-o", str(out), "--force", "-q",
        "-Z2", "-z12",
        "-L", f"lines:{write_layer('lines', ln)}",
        "-L", f"plants:{write_layer('plants', pl)}",
        "-L", f"substations:{write_layer('substations', sb)}",
        "--simplification=4", "--no-feature-limit", "--no-tile-size-limit",
        "--detect-shared-borders", "--read-parallel",
    ], check=True)
    mb = out.stat().st_size / 1e6
    print(f"grid.pmtiles {mb:.1f} MB  lines={len(ln)} plants={len(pl)} substations={len(sb)}")
    assert mb < 100, "PMTiles over the 100 MB budget"

    # ---- search index: [name, name_en, kind, cc, lon, lat, id, extra]
    idx = []
    for f in pl:
        p = f["properties"]
        if p.get("n") or p.get("ne"):
            idx.append([p.get("n"), p.get("ne"), "p", p["cc"], *f["geometry"]["coordinates"], p["id"], p["f"]])
    for f in sb:
        p = f["properties"]
        if p.get("n") or p.get("ne"):
            idx.append([p.get("n"), p.get("ne"), "s", p["cc"], *f["geometry"]["coordinates"], p["id"], p.get("kv")])
    (PUB / "search.json").write_text(json.dumps(idx, separators=(",", ":"), ensure_ascii=False))

    # ---- meta
    extracts = {}
    for c in countries:
        for pbf in c["pbf"]:
            name = pbf.split("/")[-1]
            extracts[name] = osm_timestamp(ROOT / "data" / "raw" / f"{name}-latest.osm.pbf")
    meta = {
        "built_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "release": release,
        "osm_extracts": extracts,
        "export_floor_kv": EXPORT_FLOOR_KV,
        "countries": [
            {**{k: c[k] for k in ("iso", "name", "tz", "hz", "min_kv")},
             "bbox": bounds.get(c["iso"]),
             "coverage": coverage.get(c["iso"]),
             "annual": annual.get(c["iso"]),
             "live": SOURCES.get(c["iso"], {"status": "none", "reason": "No public real-time feed found."})}
            for c in countries
        ],
        "interconnectors": links,
    }
    (PUB / "meta.json").write_text(json.dumps(meta, ensure_ascii=False, indent=1))

    # ---- ODbL download (served from a GitHub release, not Pages)
    rel = ROOT / "data" / "release"
    rel.mkdir(parents=True, exist_ok=True)
    zpath = rel / f"asia-grid-osm-{datetime.now(timezone.utc):%Y%m%d}.zip"
    with zipfile.ZipFile(zpath, "w", zipfile.ZIP_DEFLATED) as z:
        for name in ("lines", "plants", "substations"):
            z.write(BUILD / f"{name}.geojson", f"{name}.geojson")
        z.write(BUILD / "coverage.json", "coverage.json")
        z.writestr("LICENSE-DATA.txt", (
            "This dataset is derived from OpenStreetMap and is made available under the\n"
            "Open Database License (ODbL) 1.0: https://opendatacommons.org/licenses/odbl/1-0/\n"
            "© OpenStreetMap contributors. https://www.openstreetmap.org/copyright\n"
            f"Extract timestamps: {json.dumps(extracts)}\n"))
    print("release zip", zpath, f"{zpath.stat().st_size / 1e6:.1f} MB")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--release", default="1.0")
    main(ap.parse_args().release)
