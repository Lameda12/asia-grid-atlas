#!/usr/bin/env python3
"""Render a static preview of the extracted grid for the README.

  .venv/bin/python scripts/render_preview.py docs/img/preview.png data/work/*

Draws real OSM lines and plants from data/work/*/features.json. Nothing is
simulated. Line weight follows voltage; untagged lines are drawn dashed and faint.
"""
import json
import sys
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
from matplotlib.collections import LineCollection  # noqa: E402
from shapely import wkt  # noqa: E402

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "pipeline" / "osm"))
from assign import dedupe  # noqa: E402
from parse import parse_capacity_mw, parse_voltage  # noqa: E402

STYLE = [  # (min kV, colour, width)
    (500, "#b3261e", 1.5),
    (220, "#1f3a93", 1.0),
    (110, "#2f6f4f", 0.6),
    (0, "#8a8a8a", 0.35),
]
FUEL = {"coal": "#3b3b3b", "gas": "#d08c00", "oil": "#7a4b2a", "hydro": "#1d72b8",
        "solar": "#e0b000", "wind": "#3aa39a", "geothermal": "#b5523b", "biomass": "#6b8e23"}


def main(out: str, dirs: list[str]) -> None:
    lines, points, bounds = [], [], {}
    for d in dirs:
        f = json.loads((Path(d) / "features.json").read_text())
        lines += f["lines"]
        points += f["points"]
        bounds |= json.loads((Path(d) / "boundaries.json").read_text())
    lines, _ = dedupe(lines)
    points, _ = dedupe(points)

    fig, ax = plt.subplots(figsize=(12, 9), dpi=160)
    fig.patch.set_facecolor("#f6f4ee")
    ax.set_facecolor("#f6f4ee")
    for b in bounds.values():
        g = wkt.loads(b["wkt"])
        for poly in getattr(g, "geoms", [g]):
            x, y = poly.exterior.xy
            ax.fill(x, y, color="#ffffff", lw=0, zorder=0)
            ax.plot(x, y, color="#b9b4a6", lw=0.4, zorder=1)

    unknown = [l["g"] for l in lines if parse_voltage(l["tags"].get("voltage")) is None]
    ax.add_collection(LineCollection(unknown, colors="#9a9a9a", linewidths=0.3,
                                     linestyles=(0, (2, 2)), alpha=0.6, zorder=2))
    for lo, col, w in reversed(STYLE):
        hi = next((s[0] for s in STYLE if s[0] > lo), 10**9)
        segs = [l["g"] for l in lines
                if (v := parse_voltage(l["tags"].get("voltage"))) is not None and lo <= v / 1000 < hi]
        lc = LineCollection(segs, colors=col, linewidths=w, zorder=3 + lo / 1000)
        ax.add_collection(lc)
        ax.plot([], [], color=col, lw=w * 2, label=f"{lo}+ kV" if lo else "< 110 kV")
    ax.plot([], [], color="#9a9a9a", lw=0.8, ls=(0, (2, 2)), label="voltage not tagged")

    for p in points:
        t = p["tags"]
        if t.get("power") != "plant":
            continue
        mw = parse_capacity_mw(t.get("plant:output:electricity"))
        src = (t.get("plant:source") or "").split(";")[0]
        col = FUEL.get(src, "#777777")
        if mw is None:
            ax.scatter(p["lon"], p["lat"], s=6, facecolors="none", edgecolors=col, linewidths=0.4, zorder=6)
        else:
            ax.scatter(p["lon"], p["lat"], s=min(4 + mw / 15, 90), color=col, alpha=0.85, lw=0, zorder=6)

    ax.autoscale()
    ax.set_aspect("equal")
    ax.tick_params(labelsize=7, colors="#6b6658")
    for s in ax.spines.values():
        s.set_color("#b9b4a6")
    leg = ax.legend(loc="lower left", fontsize=7, frameon=True, title="Mapped transmission (OSM)", title_fontsize=7)
    leg.get_frame().set_edgecolor("#b9b4a6")
    ax.set_title("Asia Grid Atlas: OpenStreetMap power data, preview render (not the web UI)",
                 fontsize=9, color="#3d3a32", loc="left", family="monospace")
    fig.text(0.99, 0.01, "© OpenStreetMap contributors, ODbL. Filled = capacity mapped, hollow = not mapped.",
             ha="right", fontsize=6, color="#6b6658")
    Path(out).parent.mkdir(parents=True, exist_ok=True)
    fig.savefig(out, bbox_inches="tight", facecolor=fig.get_facecolor())
    print(out, len(lines), "lines", sum(1 for p in points if p["tags"].get("power") == "plant"), "plants")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2:])
