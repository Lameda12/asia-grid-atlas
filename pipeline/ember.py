#!/usr/bin/env python3
"""Latest yearly generation mix per country from Ember (CC BY 4.0).

  python pipeline/ember.py            # downloads the CSV into data/raw if missing
Writes data/build/annual.json: {ISO2: {year, total_twh, mix: {fuel: twh}, source_url}}.
Countries Ember does not cover are simply absent (the UI shows `No data`).
"""
from __future__ import annotations

import csv
import json
import urllib.request
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
URL = "https://files.ember-energy.org/public-downloads/generation/outputs/release_generation_yearly_global.csv"
RAW = ROOT / "data" / "raw" / "ember_yearly_global.csv"
ISO3 = {"BRN": "BN", "KHM": "KH", "IDN": "ID", "LAO": "LA", "MYS": "MY", "MMR": "MM", "PHL": "PH",
        "SGP": "SG", "THA": "TH", "TLS": "TL", "VNM": "VN", "KAZ": "KZ", "KGZ": "KG", "TJK": "TJ",
        "TKM": "TM", "UZB": "UZ", "AZE": "AZ", "ARM": "AM", "GEO": "GE", "MNG": "MN"}
FUEL = {"coal": "coal", "gas": "gas", "other fossil": "other_fossil", "hydro": "hydro",
        "solar": "solar", "wind": "wind", "bioenergy": "biomass", "nuclear": "nuclear",
        "other renewables": "other_renewables", "net imports": "net_imports"}
# Ember groups geothermal into "Other renewables"; we keep Ember's category name
# rather than relabelling it geothermal.


def main() -> None:
    if not RAW.exists():
        RAW.parent.mkdir(parents=True, exist_ok=True)
        req = urllib.request.Request(URL, headers={"User-Agent": "AsiaGridAtlas/0.1"})
        RAW.write_bytes(urllib.request.urlopen(req, timeout=120).read())
    rows = defaultdict(lambda: defaultdict(dict))  # iso -> year -> fuel -> twh
    demand = defaultdict(dict)
    for r in csv.DictReader(RAW.open()):
        iso = ISO3.get(r["ISO 3 code"])
        src = r["Electricity source"].lower()
        if iso and src == "demand" and r["Generation (TWh)"]:
            demand[iso][int(r["Year"])] = float(r["Generation (TWh)"])
        if not iso or r["Is aggregated source"] == "True" or src not in FUEL:
            continue
        if r["Generation (TWh)"] == "":
            continue
        rows[iso][int(r["Year"])][FUEL[src]] = float(r["Generation (TWh)"])
    out = {}
    for iso, years in rows.items():
        y = max(years)
        net_imports = years[y].pop("net_imports", None)
        mix = {k: round(v, 3) for k, v in years[y].items() if v > 0}
        out[iso] = {"year": y, "total_twh": round(sum(mix.values()), 2), "mix": mix,
                    "demand_twh": demand[iso].get(y), "net_imports_twh": net_imports,
                    "label": "Annual", "source": "Ember yearly electricity data (CC BY 4.0)",
                    "source_url": "https://ember-energy.org/data/yearly-electricity-data/"}
    dst = ROOT / "data" / "build" / "annual.json"
    dst.parent.mkdir(parents=True, exist_ok=True)
    dst.write_text(json.dumps(out, indent=1, sort_keys=True))
    print({k: v["year"] for k, v in sorted(out.items())})


if __name__ == "__main__":
    main()
