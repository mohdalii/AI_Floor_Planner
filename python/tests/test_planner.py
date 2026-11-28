from collections import Counter

import pytest

from app.pipeline import generate_plan
from app.planner.builder import PlanError
from app.planner.standards import SPECS

from .conftest import THREE_BHK

FT = 0.3048

PROGRAMMES = [
    {"bedrooms": 1, "bathrooms": 1, "balconies": 1},
    {"bedrooms": 2, "bathrooms": 2, "balconies": 1, "storages": 1},
    {"bedrooms": 3, "bathrooms": 3, "balconies": 2},
    {"bedrooms": 4, "bathrooms": 3, "balconies": 2, "storages": 1},
]


@pytest.mark.parametrize("requirements", PROGRAMMES, ids=lambda r: f"{r['bedrooms']}bhk")
def test_plans_pass_every_check(requirements):
    plan = generate_plan(requirements)
    failed = [f"{c['label']}: {c['detail']}" for c in plan["checks"] if not c["passed"]]
    assert not failed


def test_checks_name_the_rooms_they_fail_on(plan_3bhk):
    ids = {r["id"] for r in plan_3bhk["rooms"]}
    for check in plan_3bhk["checks"]:
        assert isinstance(check["rooms"], list)
        assert set(check["rooms"]) <= ids
        if check["passed"]:
            assert check["rooms"] == []


def test_rooms_match_the_request(plan_3bhk):
    counts = Counter(r["type"] for r in plan_3bhk["rooms"])
    assert counts["bedroom"] == 3
    assert counts["bathroom"] == 2
    assert counts["balcony"] == 2
    assert counts["storage"] == 1
    assert counts["kitchen"] == 1
    assert counts["living"] == 1


def test_rooms_tile_the_building(plan_3bhk):
    rooms = plan_3bhk["rooms"]
    building = plan_3bhk["building"]
    assert sum(r["area"] for r in rooms) == pytest.approx(building["width"] * building["depth"])
    for i, a in enumerate(rooms):
        assert a["x"] >= -1e-9 and a["x"] + a["width"] <= building["width"] + 1e-9
        assert a["y"] >= -1e-9 and a["y"] + a["depth"] <= building["depth"] + 1e-9
        for b in rooms[i + 1:]:
            overlap_x = min(a["x"] + a["width"], b["x"] + b["width"]) - max(a["x"], b["x"])
            overlap_y = min(a["y"] + a["depth"], b["y"] + b["depth"]) - max(a["y"], b["y"])
            assert overlap_x <= 1e-6 or overlap_y <= 1e-6, f"{a['id']} overlaps {b['id']}"


def test_rooms_meet_code_minimums(plan_3bhk):
    for room in plan_3bhk["rooms"]:
        if room["type"] == "passage":
            assert min(room["clear_width"], room["clear_depth"]) >= 1.0 - 1e-6
            continue
        spec = SPECS["master"] if room["master"] else SPECS[room["type"]]
        assert room["carpet_area"] >= spec.min_area - 1e-6, room["id"]
        assert min(room["clear_width"], room["clear_depth"]) >= spec.min_width - 1e-6, room["id"]


def test_every_room_has_a_door_and_the_entrance_is_at_the_front(plan_3bhk):
    entered = {d["room"] for d in plan_3bhk["doors"]}
    for room in plan_3bhk["rooms"]:
        assert room["id"] in entered, f"{room['id']} has no door"
    entrance = [d for d in plan_3bhk["doors"] if d["type"] == "entrance"]
    assert len(entrance) == 1
    assert entrance[0]["orientation"] == "h" and entrance[0]["position"] == 0.0


def test_generation_is_deterministic():
    assert generate_plan(THREE_BHK) == generate_plan(THREE_BHK)


def test_variants_give_different_layouts():
    def layout(plan):
        return sorted((r["type"], round(r["x"], 2), round(r["y"], 2)) for r in plan["rooms"])
    assert layout(generate_plan(THREE_BHK, variant=0)) != layout(generate_plan(THREE_BHK, variant=1))


def test_plot_size_is_used():
    plot = (30 * FT, 40 * FT)
    plan = generate_plan({"bedrooms": 2, "bathrooms": 2, "balconies": 1}, plot=plot)
    assert plan["building"]["width"] == pytest.approx(plot[0])
    assert plan["building"]["depth"] == pytest.approx(plot[1])
    assert plan["metrics"]["plot_coverage"] == pytest.approx(1.0)


def test_large_plot_leaves_open_space():
    plan = generate_plan({"bedrooms": 1, "bathrooms": 1}, plot=(50 * FT, 80 * FT))
    assert plan["metrics"]["plot_coverage"] < 0.5
    assert plan["open_spaces"] and all(o["type"] == "open" for o in plan["open_spaces"])
    built = sum(r["area"] for r in plan["rooms"])
    assert built + plan["metrics"]["open_area"] == pytest.approx(50 * FT * 80 * FT)


def _overlap(a, b):
    return (min(a["x"] + a["width"], b["x"] + b["width"]) - max(a["x"], b["x"]) > 1e-6
            and min(a["y"] + a["depth"], b["y"] + b["depth"]) - max(a["y"], b["y"]) > 1e-6)


@pytest.fixture(scope="module")
def plan_on_plot():
    """3 BHK on a 30 x 50 ft plot with 95 m2 of plinth and parking for a car."""
    return generate_plan({"bedrooms": 3, "bathrooms": 2, "balconies": 1, "parking": 1, "plinth_area_m2": 95},
                         plot=(30 * FT, 50 * FT))


def test_plinth_and_parking_fit_the_plot(plan_on_plot):
    failed = [f"{c['label']}: {c['detail']}" for c in plan_on_plot["checks"] if not c["passed"]]
    assert not failed
    assert {"plinth", "parking"} <= {c["id"] for c in plan_on_plot["checks"]}
    assert plan_on_plot["metrics"]["built_up_area"] == pytest.approx(95, rel=0.05)
    # rooms and open ground tile the plot exactly, with no overlaps
    pieces = plan_on_plot["rooms"] + plan_on_plot["open_spaces"]
    assert sum(p["area"] for p in pieces) == pytest.approx(30 * FT * 50 * FT)
    for i, a in enumerate(pieces):
        for b in pieces[i + 1:]:
            assert not _overlap(a, b), (a["id"], b["id"])


def test_parking_is_on_the_road_and_car_sized(plan_on_plot):
    parking = next(o for o in plan_on_plot["open_spaces"] if o["type"] == "parking")
    assert parking["y"] == pytest.approx(0.0)
    assert parking["width"] >= 2.75 - 1e-6 and parking["depth"] >= 5.0 - 1e-6


def test_walls_follow_the_outline(plan_on_plot):
    """A room beside open ground has an outside wall on that side."""
    open_ground = plan_on_plot["open_spaces"]
    exterior = [w["rect"] for w in plan_on_plot["walls"] if w["kind"] == "exterior"]
    for o in open_ground:
        for room in plan_on_plot["rooms"]:
            if abs(room["x"] - (o["x"] + o["width"])) < 1e-6:   # room right of the open ground
                lo, hi = max(room["y"], o["y"]), min(room["y"] + room["depth"], o["y"] + o["depth"])
                if hi - lo > 0.5:
                    assert any(abs(x - room["x"]) < 1e-6 and y < hi and y + h > lo for x, y, w, h in exterior)


@pytest.mark.parametrize("plinth, message", [(30, "too small"), (400, "does not fit")])
def test_impossible_plinth_is_rejected(plinth, message):
    with pytest.raises(PlanError, match=message):
        generate_plan({"bedrooms": 2, "bathrooms": 1, "plinth_area_m2": plinth}, plot=(30 * FT, 40 * FT))


def test_small_plot_is_rejected():
    with pytest.raises(PlanError, match="too small"):
        generate_plan({"bedrooms": 4, "bathrooms": 3}, plot=(6.0, 8.0))


@pytest.mark.parametrize("requirements", [
    {"bedrooms": 0, "bathrooms": 1},
    {"bedrooms": 6, "bathrooms": 2},
    {"bedrooms": 1, "bathrooms": 3},
    {"bedrooms": 2, "bathrooms": 1, "balconies": 4},
])
def test_invalid_requirements_are_rejected(requirements):
    with pytest.raises(PlanError):
        generate_plan(requirements)


# ---------------------------------------------------------------- optional rooms

WITH_OPTIONS = {"bedrooms": 3, "bathrooms": 2, "balconies": 1, "storages": 1,
                "halls": 2, "separate_dining": True, "sitout": True}


@pytest.fixture(scope="module")
def plan_options():
    return generate_plan(WITH_OPTIONS)


def _by_type(plan):
    return {r["type"]: r for r in plan["rooms"]}


def test_optional_rooms_pass_every_check(plan_options):
    failed = [f"{c['label']}: {c['detail']}" for c in plan_options["checks"] if not c["passed"]]
    assert not failed
    assert {"sitout", "dining", "kitchen_store"} <= {c["id"] for c in plan_options["checks"]}


def test_sit_out_leads_into_the_hall(plan_options):
    rooms = _by_type(plan_options)
    assert rooms["sitout"]["y"] == pytest.approx(0.0)
    assert rooms["sitout"]["entered_from"] == "outside"
    assert rooms["living"]["entered_from"] == rooms["sitout"]["id"]
    entrance = next(d for d in plan_options["doors"] if d["type"] == "entrance")
    assert (entrance["room"], entrance["from"]) == (rooms["living"]["id"], rooms["sitout"]["id"])
    # the steps: a gap in the sit-out's front railing, in line with the main
    # door when that is in the front wall of the hall
    steps = next(d for d in plan_options["doors"] if d["room"] == rooms["sitout"]["id"])
    assert (steps["from"], steps["orientation"], steps["position"]) == ("outside", "h", 0.0)
    sitout = rooms["sitout"]
    assert sitout["x"] - 1e-6 <= steps["start"] < steps["end"] <= sitout["x"] + sitout["width"] + 1e-6
    if entrance["orientation"] == "h":
        assert steps["start"] <= (entrance["start"] + entrance["end"]) / 2 <= steps["end"]


def test_dining_sits_between_hall_and_kitchen(plan_options):
    rooms = _by_type(plan_options)
    assert rooms["living"]["label"] == "Living Room"
    assert rooms["dining"]["entered_from"] in (rooms["living"]["id"], rooms["family"]["id"])
    assert rooms["kitchen"]["entered_from"] == rooms["dining"]["id"]


def test_family_hall_is_reached_from_a_hall_or_passage(plan_options):
    rooms = _by_type(plan_options)
    parent = next(r for r in plan_options["rooms"] if r["id"] == rooms["family"]["entered_from"])
    assert parent["type"] in ("living", "dining", "passage")


def test_optional_rooms_meet_minimums(plan_options):
    for room in plan_options["rooms"]:
        if room["type"] in ("dining", "family", "sitout"):
            spec = SPECS[room["type"]]
            assert room["carpet_area"] >= spec.min_area - 1e-6, room["id"]
            assert min(room["clear_width"], room["clear_depth"]) >= spec.min_width - 1e-6, room["id"]


def test_single_store_opens_off_the_kitchen(plan_3bhk):
    rooms = _by_type(plan_3bhk)
    assert rooms["storage"]["entered_from"] == rooms["kitchen"]["id"]
    check = next(c for c in plan_3bhk["checks"] if c["id"] == "kitchen_store")
    assert check["passed"]


def test_optional_rooms_are_off_by_default(plan_3bhk):
    assert not {"dining", "family", "sitout"} & {r["type"] for r in plan_3bhk["rooms"]}
    assert plan_3bhk["requirements"]["halls"] == 1
    assert {c["id"] for c in plan_3bhk["checks"]}.isdisjoint({"sitout", "dining"})


def test_front_yard_before_the_main_door(plan_on_plot):
    """With part of the plot left open, the way in from the road crosses a
    front yard: open ground that reaches the road, right in front of the door."""
    from app.planner.builder import way_in

    check = next(c for c in plan_on_plot["checks"] if c["id"] == "front_yard")
    assert check["passed"], check["detail"]
    yard = next(o for o in plan_on_plot["open_spaces"] if o.get("front"))
    assert yard["type"] == "open" and yard["label"] == "Front yard"
    assert yard["y"] == pytest.approx(0.0)
    door = way_in(plan_on_plot["doors"], plan_on_plot["rooms"])
    assert door["from"] == "outside" and door["orientation"] == "h"
    assert door["position"] == pytest.approx(yard["depth"])
    assert yard["x"] - 1e-6 <= door["start"] and door["end"] <= yard["x"] + yard["width"] + 1e-6


def test_sit_out_steps_open_onto_the_front_yard():
    plan = generate_plan({"bedrooms": 2, "bathrooms": 2, "balconies": 1, "sitout": True, "parking": 1,
                          "plinth_area_m2": 75}, plot=(30 * FT, 50 * FT))
    failed = [f"{c['label']}: {c['detail']}" for c in plan["checks"] if not c["passed"]]
    assert not failed
    sitout = next(r for r in plan["rooms"] if r["type"] == "sitout")
    steps = next(d for d in plan["doors"] if d["room"] == sitout["id"] and d["from"] == "outside")
    yard = next(o for o in plan["open_spaces"] if o.get("front"))
    assert steps["position"] == pytest.approx(yard["depth"]) == pytest.approx(sitout["y"])


def test_no_front_yard_check_without_open_ground(plan_3bhk):
    assert not any(c["id"] == "front_yard" for c in plan_3bhk["checks"])
