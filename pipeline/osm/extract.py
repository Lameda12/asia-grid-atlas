#!/usr/bin/env python3
"""Extract power features + admin_level=2 boundaries from one Geofabrik .osm.pbf.

Adapted from the approach of uk-grid-atlas scripts/pbf-extract-{lines,plants}.py
(MIT, see THIRD_PARTY.md), extended to: power=cable, untagged-voltage lines,
substations, plant site relations, and country boundaries.

  python pipeline/osm/extract.py data/raw/cambodia-latest.osm.pbf data/work/cambodia

Writes <out>/features.json and <out>/boundaries.json (WKT, per ISO code).
No country assignment here: that happens across all files in build.py.
"""
from __future__ import annotations

import json
import sys
import time
from pathlib import Path

import osmium
import shapely.wkb

LINE_POWER = {"line", "cable"}  # minor_line excluded: distribution
POINT_POWER = {"plant", "substation"}

KEEP_TAGS = {
    "power", "voltage", "cables", "circuits", "frequency", "name", "name:en",
    "operator", "operator:en", "ref", "location", "line", "substation",
    "plant:source", "plant:method", "plant:output:electricity", "start_date",
    "generator:source", "construction", "disused", "abandoned", "layer",
}


def _tags(obj) -> dict:
    out = {}
    for t in obj.tags:
        if t.k in KEEP_TAGS or t.k.startswith("name:"):
            out[t.k] = t.v
    return out


def extract(pbf: str, out_dir: str) -> dict:
    t0 = time.time()
    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)

    # ---- pass 1: site relations for plants (type=site, not area-assemblable)
    site_rels = []
    site_ways: set[int] = set()
    site_nodes: set[int] = set()
    bnd_rels: dict[str, dict] = {}  # iso -> {rel, name, ways:{id: role}}
    for r in osmium.FileProcessor(pbf, osmium.osm.RELATION).with_filter(
        osmium.filter.KeyFilter("power", "boundary")
    ):
        if r.tags.get("boundary") == "administrative" and r.tags.get("admin_level") == "2":
            iso = r.tags.get("ISO3166-1:alpha2") or r.tags.get("ISO3166-1")
            if iso:
                bnd_rels[iso] = {"rel": r.id, "name": r.tags.get("name:en") or r.tags.get("name"),
                                 "ways": {m.ref: m.role for m in r.members if m.type == "w"}}
            continue
        if r.tags.get("power") not in POINT_POWER:
            continue
        if r.tags.get("type") in ("multipolygon", "boundary"):
            continue  # handled by the area assembler
        ways = [m.ref for m in r.members if m.type == "w"]
        nodes = [m.ref for m in r.members if m.type == "n"]
        site_rels.append({"id": r.id, "tags": _tags(r), "ways": ways, "nodes": nodes})
        site_ways.update(ways)
        site_nodes.update(nodes)

    # ---- pass 2: everything else, with locations and areas
    lines, points, boundaries = [], [], {}
    way_centroid: dict[int, tuple[float, float, int]] = {}  # for site members
    node_loc: dict[int, tuple[float, float]] = {}

    area_filter = osmium.filter.TagFilter(
        ("power", "plant"), ("power", "substation"), ("boundary", "administrative")
    )
    fp = (
        osmium.FileProcessor(pbf)
        .with_locations()
        .with_areas(area_filter)
        .with_filter(osmium.filter.KeyFilter("power", "boundary"))
    )
    # KeyFilter would drop untagged member nodes/ways of site relations; those
    # are resolved in pass 3 instead.
    for obj in fp:
        if obj.is_way():
            p = obj.tags.get("power")
            if p in LINE_POWER:
                coords = [
                    (round(n.lon, 6), round(n.lat, 6)) for n in obj.nodes if n.location.valid()
                ]
                if len(coords) >= 2:
                    lines.append({"t": "w", "id": obj.id, "tags": _tags(obj), "g": coords})
            if obj.id in site_ways:
                xs = [(n.lon, n.lat) for n in obj.nodes if n.location.valid()]
                if xs:
                    way_centroid[obj.id] = (
                        sum(x for x, _ in xs) / len(xs), sum(y for _, y in xs) / len(xs), len(xs)
                    )
        elif obj.is_node():
            p = obj.tags.get("power")
            if p in POINT_POWER:
                points.append({
                    "t": "n", "id": obj.id, "tags": _tags(obj),
                    "lon": round(obj.lon, 6), "lat": round(obj.lat, 6),
                })
            if obj.id in site_nodes:
                node_loc[obj.id] = (obj.lon, obj.lat)
        elif obj.is_area():
            tags = obj.tags
            if tags.get("boundary") == "administrative" and tags.get("admin_level") == "2":
                if obj.from_way():
                    continue
                iso = tags.get("ISO3166-1:alpha2") or tags.get("ISO3166-1")
                if not iso:
                    continue
                try:
                    geom = shapely.wkb.loads(osmium.geom.WKBFactory().create_multipolygon(obj), hex=True)
                except Exception as e:  # incomplete neighbour boundaries
                    print(f"  boundary {iso} r{obj.orig_id()} not assembled: {e}")
                    continue
                boundaries[iso] = {
                    "rel": obj.orig_id(), "name": tags.get("name:en") or tags.get("name"),
                    "wkt": geom.wkt, "area": geom.area,
                }
            elif tags.get("power") in POINT_POWER:
                try:
                    geom = shapely.wkb.loads(osmium.geom.WKBFactory().create_multipolygon(obj), hex=True)
                except Exception:
                    continue
                c = geom.representative_point()
                points.append({
                    "t": "w" if obj.from_way() else "r", "id": obj.orig_id(), "tags": _tags(obj),
                    "lon": round(c.x, 6), "lat": round(c.y, 6),
                })

    # Site-relation members are often untagged, so pass 2 (KeyFilter) misses
    # them. Resolve the remainder in a targeted pass.
    bnd_way_ids = {w for b in bnd_rels.values() for w in b["ways"]}
    bnd_coords: dict[int, list] = {}
    missing_w = site_ways - way_centroid.keys()
    missing_n = site_nodes - node_loc.keys()
    if missing_w or missing_n or bnd_way_ids:
        fp3 = osmium.FileProcessor(pbf, osmium.osm.NODE | osmium.osm.WAY).with_locations()
        for obj in fp3:
            if obj.is_node() and obj.id in missing_n:
                node_loc[obj.id] = (obj.lon, obj.lat)
            elif obj.is_way() and obj.id in bnd_way_ids:
                cs = [(round(n.lon, 7), round(n.lat, 7)) for n in obj.nodes if n.location.valid()]
                if len(cs) == len(obj.nodes) and len(cs) >= 2:
                    bnd_coords[obj.id] = cs
            if obj.is_way() and obj.id in missing_w:
                xs = [(n.lon, n.lat) for n in obj.nodes if n.location.valid()]
                if xs:
                    way_centroid[obj.id] = (
                        sum(x for x, _ in xs) / len(xs), sum(y for _, y in xs) / len(xs), len(xs)
                    )

    for r in site_rels:
        pts = [node_loc[n] for n in r["nodes"] if n in node_loc]
        pts += [way_centroid[w][:2] for w in r["ways"] if w in way_centroid]
        if not pts:
            continue
        points.append({
            "t": "r", "id": r["id"], "tags": r["tags"],
            "lon": round(sum(x for x, _ in pts) / len(pts), 6),
            "lat": round(sum(y for _, y in pts) / len(pts), 6),
        })

    (out / "features.json").write_text(json.dumps({"source": Path(pbf).name, "lines": lines, "points": points}))
    (out / "boundaries.json").write_text(json.dumps(boundaries))
    # Raw boundary linework: build.py unions ways across files and polygonizes,
    # so a boundary clipped in one extract is completed from a neighbour's.
    raw = {iso: {"rel": b["rel"], "name": b["name"],
                 "ways": {str(w): {"role": role, "g": bnd_coords[w]} for w, role in b["ways"].items() if w in bnd_coords},
                 "n_ways": len(b["ways"])}
           for iso, b in bnd_rels.items()}
    (out / "boundary_ways.json").write_text(json.dumps(raw))
    stats = {
        "file": Path(pbf).name, "lines": len(lines), "points": len(points),
        "boundaries": sorted(boundaries), "seconds": round(time.time() - t0, 1),
    }
    print(json.dumps(stats))
    return stats


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    extract(sys.argv[1], sys.argv[2])
