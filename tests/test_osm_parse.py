import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "pipeline" / "osm"))
from assign import Assigner, dedupe, pick_boundaries  # noqa: E402
from parse import parse_capacity_mw, parse_voltage, voltage_class  # noqa: E402


@pytest.mark.parametrize("raw,volts", [
    ("230000", 230000), ("230000;115000", 230000), ("115000;230000", 230000),
    ("500 kV", 500000), ("22kV", 22000), ("110", 110000), ("1,5kV", 1500),
    ("110000/22000", 110000), (None, None), ("", None), ("medium", None),
    ("unknown;115000", 115000), ("123", None),
])
def test_voltage(raw, volts):
    assert parse_voltage(raw) == volts


@pytest.mark.parametrize("v,cls", [
    (500000, "500+"), (275000, "220-499"), (230000, "220-499"), (150000, "110-219"),
    (110000, "110-219"), (69000, "66-109"), (22000, "<66"), (None, "unknown"),
])
def test_voltage_class(v, cls):
    assert voltage_class(v) == cls


@pytest.mark.parametrize("raw,mw", [
    ("405 MW", 405), ("49.2 MW", 49.2), ("1.2 GW", 1200), ("500 kW", 0.5),
    ("10 MWp", 10), ("1,200 MW", 1200), ("1,5 MW", 1.5), ("yes", None), (None, None),
    ("100", None), ("0 MW", None), ("approx 5 MW", None),
])
def test_capacity(raw, mw):
    assert parse_capacity_mw(raw) == mw


def test_dedupe_by_type_and_id():
    feats = [{"t": "w", "id": 1}, {"t": "n", "id": 1}, {"t": "w", "id": 1, "dup": True}]
    out, n = dedupe(feats)
    assert n == 1 and len(out) == 2 and not any(f.get("dup") for f in out)


SQ_A = "POLYGON ((0 0, 1 0, 1 1, 0 1, 0 0))"
SQ_B = "POLYGON ((1 0, 2 0, 2 1, 1 1, 1 0))"


def test_pick_boundaries_prefers_largest_and_scope():
    small = {"A": {"wkt": "POLYGON ((0 0, 0.5 0, 0.5 0.5, 0 0.5, 0 0))", "area": 0.25}}
    full = {"A": {"wkt": SQ_A, "area": 1.0}, "Z": {"wkt": SQ_B, "area": 1.0}}
    best = pick_boundaries([small, full], {"A"})
    assert set(best) == {"A"} and best["A"]["area"] == 1.0


def test_assign_points_and_lines():
    a = Assigner({"A": {"wkt": SQ_A}, "B": {"wkt": SQ_B}})
    assert a.point(0.5, 0.5) == "A"
    assert a.point(1.5, 0.5) == "B"
    assert a.point(-0.5, 0.5) == "A"  # offshore snap within 1 deg
    assert a.point(-5, 0.5) is None
    iso, touched = a.line([(0.1, 0.5), (0.9, 0.5), (1.2, 0.5)])
    assert iso == "A" and touched == ["A", "B"]
    iso, touched = a.line([(0.5, 0.5), (0.5, 0.9), (0.5, 1.5)])
    assert touched == ["A", "__outside__"]
