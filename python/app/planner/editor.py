"""
Plans edited by hand.

The plan editor in the web app lets the user move, resize, add and delete
rooms, stretch walls or take them down, and put doors and windows where
they like. It sends the rooms and openings back as they now stand, and
rebuild_plan redraws everything that follows from them with the same
geometry as a generated plan: walls and railings, clear room sizes, the
open ground left on the plot, the areas and the checks.

Doors and windows stay where the user put them as far as the walls allow.
One on a wall that got shorter slides along it; a door between two rooms
that still meet moves onto the wall they now share; a door to outside
with a new room in front of it now opens into that room. Openings that no
longer fit anywhere are left out, with a note saying so.
"""

import math

from .builder import PlanError, _merge_open, label_front_yard, run_checks
from .openings import EPS, RAILED, Geometry, shared_segment
from .program import Space
from .standards import SPECS, feet_inches

ROOM_TYPES = ("living", "dining", "family", "bedroom", "kitchen", "bathroom", "balcony", "storage",
              "sitout", "passage", "other")
LABELS = {"living": "Living Room", "dining": "Dining", "family": "Family Hall", "bedroom": "Bedroom",
          "kitchen": "Kitchen", "bathroom": "Bath", "balcony": "Balcony", "storage": "Store",
          "sitout": "Sit-out", "passage": "Passage", "other": "Room"}
DOOR_TYPES = ("door", "entrance", "opening")
# what an edited plan carries over unchanged from the plan it was made from
CARRIED = ("title", "requirements", "variant", "model", "planner")

MIN_SIDE = 0.6       # m; no room (or parking) can be narrower than this
MAX_COORD = 200.0    # m
MAX_ROOMS = 60
MAX_OPENINGS = 300
MIN_DOOR = 0.6       # m; the narrowest door or opening kept
MIN_WINDOW = 0.3
TOL = 1e-4           # m; how far off its wall line an opening may be sent
# leaf ids, as in the planner: rooms, the parking, passages
PARKING_LEAF = 80
PASSAGE_LEAF = 100


def _number(value, what):
    try:
        number = float(value)
    except (TypeError, ValueError):
        raise PlanError(f"{what} must be a number.") from None
    if not math.isfinite(number) or abs(number) > MAX_COORD:
        raise PlanError(f"{what} is out of range.")
    return number


def _box(item, what):
    x, y = _number(item.get("x"), f"{what}: x"), _number(item.get("y"), f"{what}: y")
    w, d = _number(item.get("width"), f"{what}: width"), _number(item.get("depth"), f"{what}: depth")
    if w < MIN_SIDE - EPS or d < MIN_SIDE - EPS:
        raise PlanError(f"{what} is {w:.2f} x {d:.2f} m - rooms must be at least {MIN_SIDE} m each way.")
    return x, y, w, d


def _rooms(items):
    rooms, ids = [], set()
    for n, item in enumerate(items or []):
        if not isinstance(item, dict):
            raise PlanError("Each room must be an object.")
        kind = item.get("type") if item.get("type") in ROOM_TYPES else "other"
        label = str(item.get("label") or "").strip()[:40] or LABELS[kind]
        x, y, w, d = _box(item, label)
        room_id = str(item.get("id") or "").strip()[:40] or f"{kind}_{n + 1}"
        if room_id in ids or room_id == "outside":
            raise PlanError(f"Two rooms have the id {room_id}.")
        ids.add(room_id)
        index = item.get("model_index")
        rooms.append({"id": room_id, "type": kind, "label": label, "x": x, "y": y, "width": w, "depth": d,
                      "master": bool(item.get("master")) and kind == "bedroom",
                      "model_index": index if isinstance(index, int) and not isinstance(index, bool) else None})
    if not rooms:
        raise PlanError("The plan needs at least one room.")
    if len(rooms) > MAX_ROOMS:
        raise PlanError(f"A plan can have at most {MAX_ROOMS} rooms.")
    return rooms, ids


def _parking(items, ids):
    out = []
    for item in items or []:
        if not isinstance(item, dict) or item.get("type") != "parking":
            continue  # open ground is worked out again from the rooms
        x, y, w, d = _box(item, "The car parking")
        try:
            cars = min(max(int(item.get("cars") or 1), 1), 4)
        except (TypeError, ValueError):
            cars = 1
        key = str(item.get("id") or "").strip()[:40] or f"parking_{len(out) + 1}"
        if key in ids:
            key = f"parking_{len(out) + 1}"
        ids.add(key)
        out.append({"id": key, "type": "parking", "label": f"Car Parking ({cars} car{'s' if cars > 1 else ''})",
                    "x": x, "y": y, "width": w, "depth": d, "cars": cars})
    if len(out) > 4:
        raise PlanError("A plan can have at most 4 car parking spaces.")
    return out


def _openings(items, door):
    out = []
    for item in items or []:
        if not isinstance(item, dict) or item.get("orientation") not in ("h", "v"):
            continue
        try:
            position, start, end = (float(item.get(k)) for k in ("position", "start", "end"))
        except (TypeError, ValueError):
            continue
        if not all(math.isfinite(v) and abs(v) <= MAX_COORD for v in (position, start, end)):
            continue
        start, end = min(start, end), max(start, end)
        clean = {"id": item.get("id") if isinstance(item.get("id"), str) else None,
                 "room": item.get("room"), "orientation": item["orientation"],
                 "position": position, "start": start, "end": end}
        if door:
            clean["type"] = item.get("type") if item.get("type") in DOOR_TYPES else "door"
            clean["from"] = item.get("from")
            clean["hinge_at_start"] = item.get("hinge_at_start", True) is not False
        out.append(clean)
    if len(out) > MAX_OPENINGS:
        raise PlanError(f"A plan can have at most {MAX_OPENINGS} doors and windows.")
    return out


def _shift(items, doors, windows, dx, dy):
    for item in items:
        item["x"] += dx
        item["y"] += dy
    for item in doors + windows:
        along, across = (dy, dx) if item["orientation"] == "v" else (dx, dy)
        item["position"] += across
        item["start"] += along
        item["end"] += along


# ------------------------------------------------------------
# Where doors and windows go now
# ------------------------------------------------------------

def _line_parts(geometry, leaf, orientation, coord):
    """Stretches of a room's edges that lie on one wall line."""
    return [p for p in geometry.edge_parts(leaf) if p[0] == orientation and abs(p[1] - coord) < TOL]


def _nearest(parts, start, end):
    """The stretch overlapping [start, end] the most, else the closest."""
    def key(part):
        overlap = min(part[3], end) - max(part[2], start)
        return (0, -overlap) if overlap > EPS else (1, max(part[2] - end, start - part[3]))
    return min(parts, key=key)


def _fit(lo, hi, start, end, minimum):
    """[start, end] slid (and if need be narrowed) to lie within [lo, hi];
    None if less than `minimum` would be left."""
    width = min(end - start, hi - lo)
    if width < minimum - EPS:
        return None
    start = min(max(start, lo), hi - width)
    return start, start + width


def _door_wall(geometry, room, other, door):
    """The stretch of wall (orientation, coord, start, end, other) a door of
    `room` to `other` (None: outside) goes in now, and the span it asks for
    there - or None."""
    o, c, s, e = door["orientation"], door["position"], door["start"], door["end"]
    parts = _line_parts(geometry, room, o, c)
    same = [p for p in parts if p[5] == other]
    if same:
        p = _nearest(same, s, e)
        return (p[0], p[1], p[2], p[3], other), (s, e)
    if other is not None:
        seg = shared_segment(geometry.rects[room], geometry.rects[other])
        if seg is not None:
            so, sc, ss, se = seg
            if so != o:
                # the rooms now meet on another side: the door goes to its middle
                mid, half = (ss + se) / 2, (e - s) / 2
                s, e = mid - half, mid + half
            return (so, sc, ss, se, other), (s, e)
        return None
    if parts:
        # a door to outside with a room (a sit-out, a porch) now in front of it
        p = _nearest(parts, s, e)
        return (p[0], p[1], p[2], p[3], p[5]), (s, e)
    return None


def _free(geometry, orientation, coord, start, end):
    return all(min(b, end) - max(a, start) <= EPS
               for a, b in geometry.cuts.get((orientation, round(coord, 6)), []))


def _place_doors(geometry, doors, leaf_of, label_of, notes):
    for d in doors:
        room = leaf_of.get(d["room"])
        if room is None or geometry.kinds[room] in ("parking",):
            continue  # its room was deleted: the door went with it
        outside = d["from"] in (None, "outside")
        other = None if outside else leaf_of.get(d["from"])
        if not outside and (other is None or other == room or geometry.kinds[other] == "parking"):
            continue
        name = (f"The opening between {label_of[room]} and {label_of[other]}" if d["type"] == "opening"
                and other is not None else
                f"The door between {label_of[room]} and {label_of[other]}" if other is not None
                else f"The door from outside into {label_of[room]}")
        found = _door_wall(geometry, room, other, d)
        if found is None:
            notes.append(f"{name} was taken out - the rooms no longer meet." if other is not None
                         else f"{name} was taken out - that wall is no longer on the outside.")
            continue
        (o, c, lo, hi, other), (s, e) = found
        if d["type"] != "opening":
            lo, hi = geometry.usable(o, c, lo, hi)   # doors keep clear of the corners
        fit = _fit(lo, hi, s, e, MIN_DOOR)
        if fit is None:
            notes.append(f"{name} was taken out - the wall it was in is too short now.")
            continue
        if not _free(geometry, o, c, *fit):
            notes.append(f"{name} was taken out - it ran into another door or window.")
            continue
        if d["type"] == "opening":
            record = geometry.opening_at(room, other, o, c, *fit)
        else:
            record = geometry.door_at(room, other, o, c, *fit, hinge_at_start=d["hinge_at_start"],
                                      door_type=d["type"])
        record["id"] = d["id"]


def _place_windows(geometry, windows, leaf_of, label_of, notes):
    for w in windows:
        leaf = leaf_of.get(w["room"])
        if leaf is None or geometry.kinds[leaf] in RAILED + ("parking",):
            continue
        name = f"A window in {label_of[leaf]}"
        parts = _line_parts(geometry, leaf, w["orientation"], w["position"])
        if not parts:
            notes.append(f"{name} was taken out - the wall it was in has gone.")
            continue
        o, c, s, e = _nearest(parts, w["start"], w["end"])[:4]
        fit = _fit(*geometry.usable(o, c, s, e), w["start"], w["end"], MIN_WINDOW)
        if fit is None:
            notes.append(f"{name} was taken out - the wall it was in is too short now.")
            continue
        if not _free(geometry, o, c, *fit):
            notes.append(f"{name} was taken out - it ran into a door or another window.")
            continue
        geometry.window_at(leaf, o, c, *fit)["id"] = w["id"]


# ------------------------------------------------------------
# The rebuilt plan
# ------------------------------------------------------------

def _dedupe(values):
    out = []
    for v in sorted(values):
        if not out or v - out[-1] > 1e-6:
            out.append(v)
    return out


def open_ground(width, depth, boxes):
    """The parts of the plot that `boxes` (x0, y0, x1, y1) leave uncovered,
    as rectangles."""
    xs = _dedupe([0.0, width] + [min(max(v, 0.0), width) for b in boxes for v in (b[0], b[2])])
    ys = _dedupe([0.0, depth] + [min(max(v, 0.0), depth) for b in boxes for v in (b[1], b[3])])
    runs = []
    for y0, y1 in zip(ys, ys[1:]):
        row, cy = None, (y0 + y1) / 2
        for x0, x1 in zip(xs, xs[1:]):
            cx = (x0 + x1) / 2
            if any(b[0] < cx < b[2] and b[1] < cy < b[3] for b in boxes):
                row = None
            elif row is not None:
                row[2] = x1
            else:
                row = [x0, y0, x1, y1]
                runs.append(row)
    return _merge_open(runs)


def _reached_from(doors):
    """How each room is first reached from the entrance, door by door."""
    links = {}
    for d in doors:
        links.setdefault(d["from"], []).append(d["room"])
        if d["from"] != "outside":
            links.setdefault(d["room"], []).append(d["from"])
    parent, queue, seen = {}, ["outside"], {"outside"}
    while queue:
        node = queue.pop(0)
        for nxt in links.get(node, ()):
            if nxt not in seen:
                seen.add(nxt)
                parent[nxt] = node
                queue.append(nxt)
    return parent


def rebuild_plan(plan):
    """An edited plan (rooms, parking, doors, windows as the user left them)
    -> (complete plan, notes about doors and windows that had to go)."""
    if not isinstance(plan, dict):
        raise PlanError("Send the plan to rebuild.")
    notes = []
    rooms, ids = _rooms(plan.get("rooms"))
    parking = _parking(plan.get("open_spaces"), ids)
    doors = _openings(plan.get("doors"), door=True)
    windows = _openings(plan.get("windows"), door=False)

    plot = plan.get("plot")
    if isinstance(plot, dict) and plot.get("width") and plot.get("depth"):
        width, depth = _number(plot["width"], "The plot width"), _number(plot["depth"], "The plot depth")
        if min(width, depth) <= 0:
            raise PlanError("The plot must have a width and a depth.")
        plot = {"width": width, "depth": depth}
    else:
        # no plot: the plan is drawn in a rectangle around the house and its
        # parking, with its corner at the origin
        plot = None
        boxes = rooms + parking
        x0, y0 = min(b["x"] for b in boxes), min(b["y"] for b in boxes)
        if abs(x0) > EPS or abs(y0) > EPS:
            _shift(boxes, doors, windows, -x0, -y0)
        width = max(b["x"] + b["width"] for b in boxes)
        depth = max(b["y"] + b["depth"] for b in boxes)

    rects, kinds, leaf_of, room_of = {}, {}, {}, {}
    count = passages = 0
    for r in rooms:
        if r["type"] == "passage":
            leaf, passages = PASSAGE_LEAF + passages, passages + 1
        else:
            leaf, count = count, count + 1
        rects[leaf] = (r["x"], r["y"], r["x"] + r["width"], r["y"] + r["depth"])
        kinds[leaf], leaf_of[r["id"]], room_of[leaf] = r["type"], leaf, r
    for k, p in enumerate(parking):
        leaf = PARKING_LEAF + k
        rects[leaf] = (p["x"], p["y"], p["x"] + p["width"], p["y"] + p["depth"])
        kinds[leaf], leaf_of[p["id"]] = "parking", leaf
    label_of = {leaf: r["label"] for leaf, r in room_of.items()}

    geometry = Geometry(width, depth, rects, kinds)
    _place_doors(geometry, doors, leaf_of, label_of, notes)
    _place_windows(geometry, windows, leaf_of, label_of, notes)
    walls = geometry.walls()

    name_of = {leaf: r["id"] for leaf, r in room_of.items()}
    door_records = []
    for d in geometry.doors:
        record = dict(d, room=name_of[d["room"]], **{"from": name_of[d["from"]] if d["from"] is not None else "outside"})
        door_records.append(record)
    window_records = [dict(w, room=name_of[w["room"]]) for w in geometry.windows]

    open_spaces = [dict(p, area=p["width"] * p["depth"]) for p in parking]
    if plot is not None:
        pieces = open_ground(width, depth, list(rects.values()))
        for n, (x0, y0, x1, y1) in enumerate(pieces, 1):
            open_spaces.append({"id": f"open_{n}", "type": "open",
                                "label": "Open space" if len(pieces) == 1 else f"Open space {n}",
                                "x": x0, "y": y0, "width": x1 - x0, "depth": y1 - y0,
                                "area": (x1 - x0) * (y1 - y0), "cars": 0})

    label_front_yard(open_spaces, door_records, rooms)
    reached = _reached_from(door_records)
    joined = {}
    for d in door_records:
        if d["from"] != "outside":
            joined.setdefault(d["room"], set()).add(d["from"])
            joined.setdefault(d["from"], set()).add(d["room"])
    out_rooms = []
    for leaf, r in sorted(room_of.items(), key=lambda item: rooms.index(item[1])):
        clear = geometry.clear_rect(leaf)
        cw, cd = max(clear[2] - clear[0], 0.0), max(clear[3] - clear[1], 0.0)
        attached = None
        if r["type"] == "bathroom":
            others = joined.get(r["id"], set())
            if len(others) == 1:
                only = next(iter(others))
                if room_of[leaf_of[only]]["type"] == "bedroom":
                    attached = only
        out_rooms.append({
            "id": r["id"], "type": r["type"], "label": r["label"],
            "x": r["x"], "y": r["y"], "width": r["width"], "depth": r["depth"],
            "area": r["width"] * r["depth"],
            "clear": clear, "clear_width": cw, "clear_depth": cd, "carpet_area": cw * cd,
            "size_label": f"{feet_inches(cw)} x {feet_inches(cd)}",
            "master": r["master"], "model_index": r["model_index"],
            "attached_to": attached, "entered_from": reached.get(r["id"]),
        })

    spaces = [Space(idx=leaf, kind=r["type"], name=r["id"], label=r["label"],
                    spec=SPECS["master"] if r["master"] else SPECS[r["type"]], target=0.0, master=r["master"])
              for leaf, r in room_of.items() if r["type"] != "passage"]
    built_up = sum(r["area"] for r in out_rooms)
    carpet = sum(r["carpet_area"] for r in out_rooms)
    metrics = plan.get("metrics") if isinstance(plan.get("metrics"), dict) else {}
    plinth_asked = metrics.get("plinth_asked")
    plinth_asked = float(plinth_asked) if isinstance(plinth_asked, (int, float)) and plinth_asked > 0 else None
    checks = run_checks(spaces, out_rooms, door_records, window_records, geometry, open_spaces, built_up,
                        plinth_asked)
    plot_area = width * depth

    out = {key: plan[key] for key in CARRIED if key in plan}
    out.update({
        "units": "m",
        "building": {"width": width, "depth": depth, "area": built_up},
        "site": None,
        "plot": plot,
        "rooms": out_rooms,
        "open_spaces": open_spaces,
        "doors": door_records,
        "windows": window_records,
        "walls": walls,
        "checks": checks,
        "metrics": {
            "built_up_area": built_up,
            "plinth_asked": plinth_asked,
            "carpet_area": carpet,
            "circulation_area": sum(r["area"] for r in out_rooms if r["type"] == "passage"),
            "open_area": sum(o["area"] for o in open_spaces),
            "efficiency": carpet / built_up if built_up else 0.0,
            "plot_area": plot_area if plot else None,
            "plot_coverage": built_up / plot_area if plot else None,
            "score": None,
        },
        "edited": True,
    })
    return out, notes
