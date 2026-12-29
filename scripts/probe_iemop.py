#!/usr/bin/env python3
"""Phase 0 deep probe for IEMOP: list format + one file download per report kind."""
import base64, io, json, ssl, sys, urllib.parse, urllib.request, zipfile
from pathlib import Path
UA = "AsiaGridAtlas/0.1 (+https://github.com/Lameda12/asia-grid-atlas; feed probe)"
CTX = ssl.create_default_context()
OUT = Path("docs/probe/github-actions-iemop"); OUT.mkdir(parents=True, exist_ok=True)
PAGES = {"5754": "https://www.iemop.ph/market-data/dipc-energy-results-raw/",
         "5770": "https://www.iemop.ph/market-data/rtd-hvdc-schedules/"}
def req(url, data=None):
    r = urllib.request.Request(url, data=data, headers={"User-Agent": UA})
    with urllib.request.urlopen(r, timeout=60, context=CTX) as f:
        return f.status, dict(f.headers), f.read()
for pid, page in PAGES.items():
    body = urllib.parse.urlencode({"action": "display_filtered_market_data_files", "sort": "", "page": "1", "post_id": pid}).encode()
    st, h, raw = req("https://www.iemop.ph/wp-admin/admin-ajax.php", body)
    d = json.loads(raw)
    info = {"keys": list(d), "count": d.get("count")}
    for k, v in d.items():
        info[f"type:{k}"] = type(v).__name__
        if isinstance(v, list): info[f"sample:{k}"] = v[:3]
        elif isinstance(v, dict): info[f"sample:{k}"] = dict(list(v.items())[:3])
    src = d["source"][0]
    info["decoded0"] = base64.b64decode(src).decode()
    for candidate in (f"{page}?md_file={urllib.parse.quote(src)}",):
        try:
            st, h, data = req(candidate)
            info["download"] = {"url": candidate, "status": st, "ctype": h.get("Content-Type"), "bytes": len(data)}
            if data[:2] == b"PK":
                z = zipfile.ZipFile(io.BytesIO(data))
                info["zip"] = z.namelist()
                first = z.read(z.namelist()[0]).decode("utf-8", "replace")
                (OUT / f"{pid}-sample.csv").write_text("\n".join(first.splitlines()[:40]))
            else:
                (OUT / f"{pid}-sample.csv").write_text("\n".join(data.decode("utf-8", "replace").splitlines()[:40]))
        except Exception as e:
            info["download_error"] = repr(e)
    (OUT / f"{pid}-info.json").write_text(json.dumps(info, indent=1))
    print(json.dumps(info)[:1500])
