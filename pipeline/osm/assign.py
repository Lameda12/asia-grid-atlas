"""Country assignment and deduplication. Pure functions over plain dicts."""
from __future__ import annotations

import math
from collections import Counter

from shapely import STRtree, wkt
from shapely.geometry import Point
from shapely.prepared import prep

OFFSHORE_SNAP_DEG = 1.0  # ~110 km: offshore features snap to nearest scope country


def dedupe(features: list[dict]) -> tuple[list[dict], int]:
    """Deduplicate by (OSM type, id). First occurrence wins (files overlap at borders)."""
    seen: set[tuple[str, int]] = set()
    out, dupes = [], 0
    for f in features:
        key = (f["t"], f["id"])
        if key in seen:
            dupes += 1
            continue
        seen.add(key)
        out.append(f)
    return out, dupes


def pick_boundaries(per_file: list[dict], scope: set[str]) -> dict:
    """Each file yields the boundaries it could assemble. Keep, per ISO code in
    scope, the largest valid polygon (a clipped neighbour assembles smaller or
    not at all)."""
    best: dict[str, dict] = {}
    for b in per_file:
        for iso, rec in b.items():
            if iso not in scope:
                continue
            if iso not in best or rec["area"] > best[iso]["area"]:
                best[iso] = rec
    return best


def polygonize_boundaries(per_file_raw: list[dict], scope: set[str]) -> tuple[dict, dict]:
    """Union each scope country's boundary member ways across files and
    polygonize. Returns ({iso: {wkt, area, rel, name}}, {iso: status})."""
    from shapely import polygonize, unary_union
    from shapely.geometry import LineString, MultiPolygon, Polygon

    merged: dict[str, dict] = {}
    for raw in per_file_raw:
        for iso, rec in raw.items():
            if iso not in scope:
                continue
            m = merged.setdefault(iso, {"rel": rec["rel"], "name": rec["name"], "ways": {}, "n_ways": rec["n_ways"]})
            m["n_ways"] = max(m["n_ways"], rec["n_ways"])
            m["ways"].update(rec["ways"])
    out, status = {}, {}
    for iso, m in merged.items():
        outer = [LineString(w["g"]) for w in m["ways"].values() if w["role"] != "inner"]
        inner = [LineString(w["g"]) for w in m["ways"].values() if w["role"] == "inner"]
        if not outer:
            status[iso] = "no ways"
            continue
        merged_outer, gaps = close_gaps(outer)
        polys = list(polygonize([merged_outer]).geoms)
        holes = list(polygonize([unary_union(inner)]).geoms) if inner else []
        if not polys:
            status[iso] = f"no closed rings ({len(m['ways'])}/{m['n_ways']} ways)"
            continue
        # Nested rings from polygonize: keep the outermost shells only.
        shell = unary_union(polys)
        if holes:
            shell = shell.difference(unary_union(holes))
        if isinstance(shell, Polygon):
            shell = MultiPolygon([shell])
        out[iso] = {"rel": m["rel"], "name": m["name"], "wkt": shell.wkt, "area": shell.area}
        status[iso] = f"ok ({len(m['ways'])}/{m['n_ways']} ways" + (f", {gaps} gap(s) closed)" if gaps else ")")
    return out, status


MAX_GAP_DEG = 1.0


def close_gaps(lines):
    """Boundary ways that lie entirely at sea are often in no Geofabrik extract
    (e.g. the straight maritime segment at 4.38°N in the PH boundary). Join the
    dangling endpoints of the merged linework pairwise with straight segments,
    nearest first, within MAX_GAP_DEG. Returns (linework, gaps_closed)."""
    from shapely.geometry import LineString, Point
    from shapely.ops import linemerge, unary_union

    merged = linemerge(unary_union(lines))
    parts = list(getattr(merged, "geoms", [merged]))
    ends = []
    for g in parts:
        if not g.is_ring:
            ends += [g.coords[0], g.coords[-1]]
    added = []
    while len(ends) >= 2:
        best = None
        for i in range(len(ends)):
            for j in range(i + 1, len(ends)):
                d = Point(ends[i]).distance(Point(ends[j]))
                if d > 0 and (best is None or d < best[0]):
                    best = (d, i, j)
        if best is None or best[0] > MAX_GAP_DEG:
            break
        _, i, j = best
        added.append(LineString([ends[i], ends[j]]))
        ends = [e for k, e in enumerate(ends) if k not in (i, j)]
    if not added:
        return merged, 0
    return unary_union(parts + added), len(added)


class Assigner:
    def __init__(self, boundaries: dict[str, dict]):
        self.isos = list(boundaries)
        self.geoms = [wkt.loads(boundaries[i]["wkt"]) for i in self.isos]
        self.prepared = [prep(g) for g in self.geoms]
        self.tree = STRtree(self.geoms)

    def point(self, lon: float, lat: float, snap: bool = True) -> str | None:
        p = Point(lon, lat)
        for idx in self.tree.query(p):
            if self.prepared[idx].contains(p):
                return self.isos[idx]
        if not snap:
            return None
        idx = self.tree.nearest(p)
        if idx is not None and self.geoms[idx].distance(p) <= OFFSHORE_SNAP_DEG:
            return self.isos[idx]
        return None

    def line(self, coords: list[tuple[float, float]]) -> tuple[str | None, list[str]]:
        """Assign by length-weighted majority of segment midpoints.
        Returns (country, countries_touched). 'countries_touched' includes
        '__outside__' when part of the line lies outside every scope polygon,
        which flags lines to non-scope neighbours (e.g. Laos-China)."""
        weights: Counter = Counter()
        touched: set[str] = set()
        for (x1, y1), (x2, y2) in zip(coords, coords[1:]):
            mid = ((x1 + x2) / 2, (y1 + y2) / 2)
            w = haversine_km(x1, y1, x2, y2)
            c = self.point(*mid, snap=False)
            touched.add(c or "__outside__")
            if c:
                weights[c] += w
        for x, y in (coords[0], coords[-1]):
            touched.add(self.point(x, y, snap=False) or "__outside__")
        if weights:
            return weights.most_common(1)[0][0], sorted(touched)
        # Entirely outside (offshore cable): snap by its midpoint.
        mx, my = coords[len(coords) // 2]
        return self.point(mx, my, snap=True), sorted(touched)


def haversine_km(lon1: float, lat1: float, lon2: float, lat2: float) -> float:
    r = 6371.0088
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = p2 - p1, math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def line_km(coords) -> float:
    return sum(haversine_km(*a, *b) for a, b in zip(coords, coords[1:]))
