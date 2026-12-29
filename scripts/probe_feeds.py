#!/usr/bin/env python3
"""Phase 0 probe: one request per 1.0 feed, TLS verification on, project UA.

Writes docs/probe/<runner>/<name>.txt with status + first 4 KB of body, and a
summary.json. Used locally and from GitHub Actions to compare reachability.
No retries, no proxies, no workarounds.
"""
from __future__ import annotations

import json
import os
import socket
import ssl
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

UA = "AsiaGridAtlas/0.1 (+https://github.com/Lameda12/asia-grid-atlas; feed probe)"
TIMEOUT = 45


def local(tz_hours: int) -> datetime:
    return datetime.now(timezone.utc) + timedelta(hours=tz_hours)


def feeds():
    my = local(8).strftime("%d/%m/%Y")
    th = local(7).strftime("%d-%m-%Y")
    sg = local(8).strftime("%Y-%m-%d")
    gso = "https://www.gso.org.my/SystemData/"
    jh = {"Content-Type": "application/json; charset=utf-8"}
    body = json.dumps({"Fromdate": my, "Todate": my}).encode()
    yield "gso-gen", "POST", gso + "CurrentGen.aspx/GetChartDataSource", body, jh
    yield "gso-demand", "POST", gso + "SystemDemand.aspx/GetChartDataSource", body, jh
    for line in ("PLTG", "EGAT", "HVDC"):
        b = json.dumps({"Fromdate": my, "Todate": my, "Line": line}).encode()
        yield f"gso-tie-{line}", "POST", gso + "TieLine.aspx/GetChartDataSource", b, jh
    fh = {"Content-Type": "application/x-www-form-urlencoded"}
    for pid in ("5754", "5770"):
        b = urllib.parse.urlencode({"action": "display_filtered_market_data_files", "sort": "", "page": "1", "post_id": pid}).encode()
        yield f"iemop-{pid}", "POST", "https://www.iemop.ph/wp-admin/admin-ajax.php", b, fh
    b = urllib.parse.urlencode({"name": "SYSTEM_GEN(MW)", "day": th}).encode()
    yield "th-sysgen", "POST", "https://www.sothailand.com/sysgen/ws/sysgen/actual", b, fh
    yield "vn-demand", "GET", "https://www.nldc.evn.vn/api/services/app/Pages/GetChartPhuTaiVM", None, {}
    yield "sg-emc", "GET", f"https://www.home.emcsg.com/api/DataSync/Get?value=14&fromDate={sg}&toDate={sg}", None, {}
    yield "mn-ndc", "GET", "https://disnews.energy.mn/convertt.php", None, {}


def main(runner: str) -> None:
    out = Path(__file__).resolve().parents[1] / "docs" / "probe" / runner
    out.mkdir(parents=True, exist_ok=True)
    ctx = ssl.create_default_context()  # verification ON
    summary = {"runner": runner, "at": datetime.now(timezone.utc).isoformat(), "results": {}}
    for name, method, url, body, headers in feeds():
        t0 = time.time()
        req = urllib.request.Request(url, data=body, method=method, headers={"User-Agent": UA, **headers})
        rec = {"url": url, "method": method}
        try:
            with urllib.request.urlopen(req, timeout=TIMEOUT, context=ctx) as r:
                data = r.read()
                rec |= {"status": r.status, "bytes": len(data), "ctype": r.headers.get("content-type")}
        except urllib.error.HTTPError as e:
            data = e.read()
            rec |= {"status": e.code, "bytes": len(data), "ctype": e.headers.get("content-type")}
        except (urllib.error.URLError, socket.timeout, TimeoutError, ssl.SSLError, OSError) as e:
            data = b""
            rec |= {"status": None, "error": repr(getattr(e, "reason", e))}
        rec["seconds"] = round(time.time() - t0, 2)
        (out / f"{name}.txt").write_bytes(json.dumps(rec).encode() + b"\n\n" + data[:4096])
        summary["results"][name] = rec
        print(name, rec.get("status"), rec.get("bytes"), rec.get("error", ""), rec["seconds"])
    (out / "summary.json").write_text(json.dumps(summary, indent=1))


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else os.environ.get("RUNNER_NAME", "local"))
