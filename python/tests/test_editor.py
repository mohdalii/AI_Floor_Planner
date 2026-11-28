"""The plan editor: a plan edited by hand is rebuilt with the planner's own
geometry and checks."""

import copy
import json

import pytest

from app.pipeline import edit_plan, generate_plan
from app.planner.builder import PlanError
from app.planner.editor import open_ground, rebuild_plan
from app.planner.openings import shared_segment

FT = 0.3048
EPS = 1e-6


@pytest.fixture(scope="module")
def plan():
    """3 BHK sized to fit (no plot)."""
    return json.loads(json.dumps(generate_plan({"bedrooms": 3, "bathrooms": 2, "balconies": 1, "storages": 1})))


@pytest.fixture(scope="module")
def plot_plan():
    """2 BHK on a 30 x 50 ft plot with open ground around it."""
    return json.loads(json.dumps(generate_plan({"bedrooms": 2, "bathrooms": 2, "balconies": 1, "plinth_area_m2": 75},
                                               plot=(30 * FT, 50 * FT))))


def edited(plan):
    return copy.deepcopy(plan)


def room(plan, room_id):
    return next(r for r in plan["rooms"] if r["id"] == room_id)


def check(plan, key):
    return next(c for c in plan["checks"] if c["id"] == key)


def ordered(walls):
    return sorted(walls, key=lambda w: (w["kind"], [round(v, 6) for v in w["rect"]]))


def on_wall_at(walls, x, y):
    """Whether the point (x, y) is inside any wall piece."""
    return any(rx - EPS <= x <= rx + w + EPS and ry - EPS <= y <= ry + h + EPS for rx, ry, w, h in
               (wall["rect"] for wall in walls))


def stretch(plan, orientation, coord, along, delta):
    """Move a wall line the way the editor does: every room edge on the line
    that overlaps the grabbed one moves with it, and so do the doors and
    windows in those edges."""
    out = edited(plan)

    def span(r):
        if orientation == "v":
            return r["x"], r["x"] + r["width"], r["y"], r["y"] + r["depth"]
        return r["y"], r["y"] + r["depth"], r["x"], r["x"] + r["width"]

    edges = []
    for r in out["rooms"]:
        lo, hi, a0, a1 = span(r)
        if abs(hi - coord) < EPS:
            edges.append((r["id"], "low", a0, a1))
        if abs(lo - coord) < EPS:
            edges.append((r["id"], "high", a0, a1))
    group = [e for e in edges if e[2] - EPS <= along <= e[3] + EPS]
    grew = True
    while grew:
        grew = False
        for e in edges:
            if e not in group and any(min(e[3], g[3]) - max(e[2], g[2]) > EPS for g in group):
                group.append(e)
                grew = True
    new = coord + delta
    for room_id, side, _, _ in group:
        r = room(out, room_id)
        pos, size = ("x", "width") if orientation == "v" else ("y", "depth")
        if side == "low":
            r[size] = new - r[pos]
        else:
            r[size] = r[pos] + r[size] - new
            r[pos] = new

    def on_line(item):
        return (item["orientation"] == orientation and abs(item["position"] - coord) < EPS
                and any(a0 - EPS <= item["start"] and item["end"] <= a1 + EPS for _, _, a0, a1 in group))

    out["doors"] = [dict(d, position=new) if on_line(d) else d for d in out["doors"]]
    out["windows"] = [dict(w, position=new) if on_line(w) else w for w in out["windows"]]
    return out, group


def test_an_unchanged_plan_rebuilds_the_same(plan):
    rebuilt, notes = rebuild_plan(edited(plan))
    assert notes == []
    assert len(rebuilt["walls"]) == len(plan["walls"])
    for a, b in zip(ordered(plan["walls"]), ordered(rebuilt["walls"])):
        assert a["kind"] == b["kind"] and a["rect"] == pytest.approx(b["rect"])
    assert [(d["room"], d["from"], d["type"]) for d in rebuilt["doors"]] == \
        [(d["room"], d["from"], d["type"]) for d in plan["doors"]]
    for a, b in zip(plan["doors"], rebuilt["doors"]):
        assert (a["start"], a["end"], a["position"]) == pytest.approx((b["start"], b["end"], b["position"]))
    assert len(rebuilt["windows"]) == len(plan["windows"])
    assert [(c["id"], c["passed"], c["detail"]) for c in rebuilt["checks"]] == \
        [(c["id"], c["passed"], c["detail"]) for c in plan["checks"]]
    assert rebuilt["metrics"]["built_up_area"] == pytest.approx(plan["metrics"]["built_up_area"])
    assert rebuilt["edited"] is True and rebuilt["title"] == plan["title"]


def test_an_unchanged_plot_plan_rebuilds_the_same(plot_plan):
    rebuilt, notes = rebuild_plan(edited(plot_plan))
    assert notes == []
    assert all(c["passed"] for c in rebuilt["checks"])
    assert [c["id"] for c in rebuilt["checks"]] == [c["id"] for c in plot_plan["checks"]]
    assert rebuilt["metrics"]["open_area"] == pytest.approx(plot_plan["metrics"]["open_area"])
    for a, b in zip(ordered(plot_plan["walls"]), ordered(rebuilt["walls"])):
        assert a["kind"] == b["kind"] and a["rect"] == pytest.approx(b["rect"])


def _interior_wall(plan):
    """A vertical wall line between rooms, with a room either side where it
    is grabbed: (coord, along)."""
    W = plan["building"]["width"]
    for a in plan["rooms"]:
        x = a["x"] + a["width"]
        if x > W - EPS:
            continue
        mid = a["y"] + a["depth"] / 2
        for b in plan["rooms"]:
            if abs(b["x"] - x) < EPS and b["y"] < mid < b["y"] + b["depth"]:
                return x, mid
    raise AssertionError("no interior wall")


def test_stretching_a_wall_resizes_the_rooms_either_side(plan):
    coord, along = _interior_wall(plan)
    for delta in (0.3, -0.3):
        moved, group = stretch(plan, "v", coord, along, delta)
        if all(room(moved, room_id)["width"] >= 1.2 for room_id, *_ in group):
            break
    rebuilt, notes = rebuild_plan(moved)
    assert notes == []
    for room_id, side, _, _ in group:
        before, after = room(plan, room_id), room(rebuilt, room_id)
        assert after["width"] == pytest.approx(before["width"] + (delta if side == "low" else -delta))
        assert after["clear_width"] == pytest.approx(before["clear_width"] + (delta if side == "low" else -delta))
    # the wall is drawn on its new line, and nothing is left on the old one
    new = coord + delta
    assert on_wall_at(rebuilt["walls"], new, along) or any(
        d["orientation"] == "v" and abs(d["position"] - new) < EPS and d["start"] <= along <= d["end"]
        for d in rebuilt["doors"] + rebuilt["windows"])
    assert not on_wall_at(rebuilt["walls"], coord, along)
    assert check(rebuilt, "no_overlaps")["passed"]


def test_taking_a_wall_down_leaves_an_opening(plan):
    coord, along = _interior_wall(plan)
    a = next(r for r in plan["rooms"] if abs(r["x"] + r["width"] - coord) < EPS
             and r["y"] - EPS <= along <= r["y"] + r["depth"] + EPS)
    b = next(r for r in plan["rooms"] if abs(r["x"] - coord) < EPS
             and r["y"] - EPS <= along <= r["y"] + r["depth"] + EPS)
    lo, hi = max(a["y"], b["y"]), min(a["y"] + a["depth"], b["y"] + b["depth"])
    out = edited(plan)
    # as the editor does: the doors and windows in that wall go, the whole wall opens
    def in_wall(item):
        return item["orientation"] == "v" and abs(item["position"] - coord) < EPS and lo - EPS <= item["start"] \
            and item["end"] <= hi + EPS
    out["doors"] = [d for d in out["doors"] if not in_wall(d)]
    out["windows"] = [w for w in out["windows"] if not in_wall(w)]
    out["doors"].append({"type": "opening", "room": a["id"], "from": b["id"], "orientation": "v",
                         "position": coord, "start": lo, "end": hi})
    rebuilt, notes = rebuild_plan(out)
    assert notes == []
    opening = rebuilt["doors"][-1]
    assert opening["type"] == "opening" and opening["start"] == pytest.approx(lo) and opening["end"] == pytest.approx(hi)
    for t in (0.25, 0.5, 0.75):
        assert not on_wall_at(rebuilt["walls"], coord, lo + (hi - lo) * t)
    # the two rooms now open onto each other
    assert check(rebuilt, "reachable")["passed"]


def test_a_room_added_on_open_ground(plot_plan):
    piece = max((o for o in plot_plan["open_spaces"] if o["type"] == "open"), key=lambda o: o["area"])
    out = edited(plot_plan)
    out["rooms"].append({"id": "study_1", "type": "other", "label": "Study", "x": piece["x"], "y": piece["y"],
                         "width": 2.4, "depth": 2.4})
    rebuilt, _ = rebuild_plan(out)
    study = room(rebuilt, "study_1")
    assert rebuilt["metrics"]["built_up_area"] == pytest.approx(plot_plan["metrics"]["built_up_area"] + 2.4 * 2.4)
    assert rebuilt["metrics"]["open_area"] == pytest.approx(plot_plan["metrics"]["open_area"] - 2.4 * 2.4)
    assert study["clear_width"] < 2.4 and study["carpet_area"] > 3.5
    # walls all round it, and no door yet
    assert on_wall_at(rebuilt["walls"], study["x"] + 1.2, study["y"] + 0.05)
    reachable = check(rebuilt, "reachable")
    assert not reachable["passed"] and reachable["rooms"] == ["study_1"]
    # rooms, parking and open ground still tile the plot
    total = sum(r["area"] for r in rebuilt["rooms"]) + rebuilt["metrics"]["open_area"]
    assert total == pytest.approx(30 * FT * 50 * FT)


def test_a_door_where_the_user_puts_it(plan):
    W = plan["building"]["width"]
    out = edited(plan)
    out["rooms"].append({"id": "study_1", "type": "other", "label": "Study", "x": W, "y": 0.0,
                         "width": 2.4, "depth": 2.4})
    out["doors"].append({"id": "d-new", "type": "door", "room": "study_1", "from": "outside", "orientation": "h",
                         "position": 0.0, "start": W + 0.6, "end": W + 1.5, "hinge_at_start": False})
    rebuilt, notes = rebuild_plan(out)
    assert notes == []
    assert rebuilt["building"]["width"] == pytest.approx(W + 2.4)
    door = next(d for d in rebuilt["doors"] if d.get("id") == "d-new")
    assert (door["room"], door["from"], door["type"]) == ("study_1", "outside", "door")
    assert door["start"] == pytest.approx(W + 0.6) and door["end"] == pytest.approx(W + 1.5)
    assert door["hinge_at_start"] is False and door["hinge"][0] == pytest.approx(W + 1.5)
    assert check(rebuilt, "reachable")["passed"]
    # no wall where the door is
    assert not on_wall_at(rebuilt["walls"], W + 1.05, 0.1)


def test_a_door_between_rooms_that_no_longer_meet_is_taken_out(plan):
    door = next(d for d in plan["doors"] if d["type"] == "door" and d["from"] != "outside")
    out = edited(plan)
    moved = room(out, door["room"])
    shift = plan["building"]["width"] + 3.0 - moved["x"]   # well clear of the house
    moved["x"] += shift
    for d in out["doors"]:
        if d["room"] == door["room"] or d["from"] == door["room"]:
            if d["orientation"] == "v":
                d["position"] += shift
            else:
                d["start"] += shift
                d["end"] += shift
    rebuilt, notes = rebuild_plan(out)
    assert any("no longer meet" in n for n in notes)
    assert not any(d["room"] == door["room"] and d["from"] == door["from"] for d in rebuilt["doors"])
    assert not check(rebuilt, "reachable")["passed"]


def test_a_sit_out_built_in_front_of_the_main_door(plan):
    """With no plot the frame grows to take the new room, and the main door
    now opens from the sit-out."""
    entrance = next(d for d in plan["doors"] if d["type"] == "entrance")
    living = room(plan, entrance["room"])
    assert entrance["orientation"] == "h" and entrance["position"] == pytest.approx(0.0)
    out = edited(plan)
    out["rooms"].append({"id": "sitout_1", "type": "sitout", "label": "Sit-out", "x": living["x"], "y": -1.5,
                         "width": living["width"], "depth": 1.5})
    rebuilt, notes = rebuild_plan(out)
    assert notes == []
    assert rebuilt["building"]["depth"] == pytest.approx(plan["building"]["depth"] + 1.5)
    assert room(rebuilt, "sitout_1")["y"] == pytest.approx(0.0)
    assert room(rebuilt, living["id"])["y"] == pytest.approx(living["y"] + 1.5)
    main = next(d for d in rebuilt["doors"] if d["type"] == "entrance")
    assert main["from"] == "sitout_1" and main["room"] == living["id"]
    assert not check(rebuilt, "sitout")["passed"]      # no steps in the railing yet
    # steps through the railing, where the client put them before the shift
    out["doors"].append({"type": "opening", "room": "sitout_1", "from": "outside", "orientation": "h",
                         "position": -1.5, "start": living["x"] + 0.5, "end": living["x"] + 1.7})
    rebuilt, notes = rebuild_plan(out)
    assert check(rebuilt, "sitout")["passed"] and check(rebuilt, "entrance")["passed"]
    assert check(rebuilt, "reachable")["passed"]


def test_overlapping_rooms_are_flagged(plan):
    out = edited(plan)
    a = out["rooms"][0]
    b = next(r for r in out["rooms"][1:] if r["x"] > a["x"] + 1.3 or r["y"] > a["y"] + 1.3)
    out["rooms"].append({"id": "extra_1", "type": "other", "label": "Extra", "x": a["x"] + 0.2,
                         "y": a["y"] + 0.2, "width": 1.0, "depth": 1.0})
    rebuilt, _ = rebuild_plan(out)
    overlap = check(rebuilt, "no_overlaps")
    assert not overlap["passed"] and f"{a['label']} overlaps Extra" in overlap["detail"]
    assert "extra_1" in overlap["rooms"] and a["id"] in overlap["rooms"]
    assert b["id"] not in overlap["rooms"]


def test_a_room_off_the_plot_is_flagged(plot_plan):
    out = edited(plot_plan)
    out["rooms"].append({"id": "shed_1", "type": "storage", "label": "Shed", "x": 30 * FT - 1.0,
                         "y": 50 * FT - 1.0, "width": 2.0, "depth": 2.0})
    rebuilt, _ = rebuild_plan(out)
    overlap = check(rebuilt, "no_overlaps")
    assert not overlap["passed"] and "Shed is outside the plot" in overlap["detail"]


def _box(r):
    return (r["x"], r["y"], r["x"] + r["width"], r["y"] + r["depth"])


def test_a_window_on_an_inside_wall_gives_no_daylight(plan):
    joined = {}
    for d in plan["doors"]:
        joined.setdefault(d["room"], set()).add(d["from"])
        joined.setdefault(d["from"], set()).add(d["room"])
    types = {r["id"]: r["type"] for r in plan["rooms"]}
    bedroom = next(r for r in plan["rooms"] if r["type"] == "bedroom"
                   and not any(types.get(o) == "balcony" for o in joined.get(r["id"], ())))
    slot = None
    for other in plan["rooms"]:
        seg = shared_segment(_box(bedroom), _box(other)) if other["type"] not in ("balcony", "sitout") else None
        if seg is None or other["id"] == bedroom["id"]:
            continue
        o, c, s0, e0 = seg
        taken = [(d["start"], d["end"]) for d in plan["doors"] + plan["windows"]
                 if d["orientation"] == o and abs(d["position"] - c) < EPS]
        start = s0 + 0.4
        while start + 0.6 <= e0 - 0.4 and slot is None:
            if all(start + 0.6 <= a - 0.05 or start >= b + 0.05 for a, b in taken):
                slot = (o, c, start)
            start += 0.1
        if slot:
            break
    assert slot is not None
    out = edited(plan)
    out["windows"] = [w for w in out["windows"] if w["room"] != bedroom["id"]]
    o, c, start = slot
    out["windows"].append({"room": bedroom["id"], "orientation": o, "position": c,
                           "start": start, "end": start + 0.6})
    rebuilt, notes = rebuild_plan(out)
    assert notes == []
    window = next(w for w in rebuilt["windows"] if w["room"] == bedroom["id"])
    assert window["start"] == pytest.approx(start)
    daylight = check(rebuilt, "daylight")
    assert not daylight["passed"] and bedroom["id"] in daylight["rooms"]


def test_deleting_a_room_takes_its_doors_and_windows(plan):
    out = edited(plan)
    gone = next(r for r in out["rooms"] if r["type"] == "balcony")
    out["rooms"] = [r for r in out["rooms"] if r["id"] != gone["id"]]
    rebuilt, notes = rebuild_plan(out)
    assert notes == []
    assert not any(gone["id"] in (d["room"], d["from"]) for d in rebuilt["doors"])
    assert rebuilt["metrics"]["built_up_area"] == pytest.approx(plan["metrics"]["built_up_area"] - gone["area"])


@pytest.mark.parametrize("change, message", [
    (lambda p: p.update(rooms=[]), "at least one room"),
    (lambda p: p["rooms"][0].update(width=0.2), "at least 0.6 m"),
    (lambda p: p["rooms"][1].update(id=p["rooms"][0]["id"]), "Two rooms"),
    (lambda p: p["rooms"][0].update(x="left"), "must be a number"),
])
def test_bad_edits_are_rejected(plan, change, message):
    out = edited(plan)
    change(out)
    with pytest.raises(PlanError, match=message):
        rebuild_plan(out)


def test_edits_are_priced_again(plan):
    out = edited(plan)
    out["rooms"].append({"id": "study_1", "type": "other", "label": "Study",
                         "x": plan["building"]["width"], "y": 0.0, "width": 3.0, "depth": 3.0})
    rebuilt, _ = edit_plan(out)
    assert rebuilt["cost"]["quality"] == plan["cost"]["quality"]
    assert rebuilt["cost"]["total"] > plan["cost"]["total"]
    premium, _ = edit_plan(out, "premium")
    assert premium["cost"]["quality"] == "premium" and premium["cost"]["total"] > rebuilt["cost"]["total"]


def test_open_ground_is_what_the_rooms_leave():
    pieces = open_ground(10.0, 8.0, [(0, 0, 4, 8), (4, 0, 10, 3)])
    assert sum((x1 - x0) * (y1 - y0) for x0, y0, x1, y1 in pieces) == pytest.approx(6 * 5)
    assert pieces == [[4.0, 3.0, 10.0, 8.0]]
