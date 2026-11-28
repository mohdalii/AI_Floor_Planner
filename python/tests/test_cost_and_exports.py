import ezdxf
import pytest

from app.cost.estimator import SQFT_PER_M2, estimate_cost, load_rates
from app.dxf.export import export_dxf
from app.floor_generator.cad_render import render_plan


def test_cost_tiers_are_ordered(plan_3bhk):
    tiers = plan_3bhk["cost"]["tiers"]
    assert tiers["basic"]["total"] < tiers["standard"]["total"] < tiers["premium"]["total"]
    for tier in tiers.values():
        assert tier["low"] < tier["total"] < tier["high"]


def test_cost_follows_built_up_area(plan_3bhk):
    rates = load_rates()
    cost = estimate_cost(plan_3bhk, "premium")
    sqft = plan_3bhk["metrics"]["built_up_area"] * SQFT_PER_M2
    assert cost["total"] == round(sqft * rates["tiers"]["premium"]["rate_per_sqft"])


def test_cost_breakdown_adds_up(plan_3bhk):
    cost = plan_3bhk["cost"]
    assert sum(item["percent"] for item in cost["breakdown"]) == pytest.approx(100.0)
    assert sum(item["amount"] for item in cost["breakdown"]) == pytest.approx(cost["total"], abs=len(cost["breakdown"]))


def test_unknown_quality_is_rejected(plan_3bhk):
    with pytest.raises(ValueError):
        estimate_cost(plan_3bhk, "luxury")


def test_png_drawing(plan_3bhk):
    image = render_plan(plan_3bhk, title="TEST")
    assert image.startswith(b"\x89PNG")
    assert len(image) > 20_000


def test_dxf_is_valid(plan_3bhk, tmp_path):
    path = export_dxf(plan_3bhk, tmp_path / "plan.dxf", title="TEST")
    doc = ezdxf.readfile(path)
    assert not doc.audit().has_errors
    layers = {e.dxf.layer for e in doc.modelspace()}
    assert {"A-WALL", "A-DOOR", "A-GLAZ", "A-AREA", "A-ANNO", "A-DIMS"} <= layers
    dims = doc.modelspace().query("DIMENSION")
    assert len(dims) == 2


def test_dxf_bytes(plan_3bhk):
    data = export_dxf(plan_3bhk)
    assert b"SECTION" in data and b"A-WALL" in data
