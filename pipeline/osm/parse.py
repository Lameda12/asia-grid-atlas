"""Pure tag parsers: voltage and capacity. No I/O, fully unit-tested.

Rules (see docs/decisions.md):
- voltage: split on ';' (also ',' and '/', which appear in the wild), parse each
  part, take the maximum. Bare numbers are volts. Numbers with a 'kv' suffix are
  kilovolts. Anything unparseable -> None (the 'unknown' class), never guessed.
- capacity: 'plant:output:electricity' with W/kW/MW/GW (optionally 'p' for
  peak, e.g. MWp). Bare numbers are ambiguous and stay None. 'yes' -> None.
  Never zero-filled.
"""
from __future__ import annotations

import re

_NUM = r"[0-9]+(?:[.,][0-9]+)?"
_VPART = re.compile(rf"^\s*({_NUM})\s*(k?v)?\s*$", re.IGNORECASE)


def _num(s: str) -> float:
    # '1,5' -> 1.5 (decimal comma); thousands separators are not used in voltage tags
    return float(s.replace(",", "."))


def parse_voltage(raw: str | None) -> int | None:
    """Return the maximum voltage in volts, or None if nothing parseable."""
    if not raw:
        return None
    best: float | None = None
    for part in re.split(r"[;/]", raw):
        m = _VPART.match(part)
        if not m:
            continue
        value = _num(m.group(1))
        unit = (m.group(2) or "").lower()
        if unit == "kv":
            value *= 1000
        elif unit == "" and value < 1000:
            # A bare '115' is almost certainly kV mistagged; but it's a guess,
            # so we only accept the common kV ladder values.
            if value in KV_LADDER:
                value *= 1000
            else:
                continue
        if value <= 0:
            continue
        best = value if best is None else max(best, value)
    return int(round(best)) if best is not None else None


KV_LADDER = {6.6, 11, 20, 22, 33, 35, 66, 69, 70, 110, 115, 132, 138, 150, 220, 230,
             275, 330, 345, 400, 500, 750, 800, 1000, 1150}

# Voltage classes, kV lower bounds. Order matters (first match wins).
VOLTAGE_CLASSES: list[tuple[str, float]] = [
    ("500+", 500),
    ("220-499", 220),
    ("110-219", 110),
    ("66-109", 66),
    ("<66", 0),
]


def voltage_class(volts: int | None) -> str:
    if volts is None:
        return "unknown"
    kv = volts / 1000
    for name, lo in VOLTAGE_CLASSES:
        if kv >= lo:
            return name
    return "<66"


_CAP = re.compile(rf"^\s*({_NUM})\s*(w|kw|mw|gw)(p|e)?\s*$", re.IGNORECASE)
_CAP_MULT = {"w": 1e-6, "kw": 1e-3, "mw": 1.0, "gw": 1e3}


def parse_capacity_mw(raw: str | None) -> float | None:
    """Return capacity in MW, or None. Never 0 for missing data."""
    if not raw:
        return None
    raw = raw.strip()
    m = _CAP.match(raw)
    if not m:
        return None
    # '1,200 MW' is ambiguous (thousands vs decimal); treat comma followed by
    # exactly 3 digits as a thousands separator, otherwise decimal.
    num = m.group(1)
    if re.fullmatch(r"[0-9]{1,3},[0-9]{3}", num):
        value = float(num.replace(",", ""))
    else:
        value = _num(num)
    value *= _CAP_MULT[m.group(2).lower()]
    if value <= 0:
        return None
    return round(value, 3)
