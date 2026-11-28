"""
Space planner: turns the solver's arrangement into a buildable plan.

1. Size the plan - the plot (or, without one, a rectangle around the
   house and its parking) and the plinth area of the house inside it,
   which the user can set. Room sizes scale to the plinth.
2. Extract a slicing tree from the arrangement and optimise it
   (simulated annealing, see search.py) against the house rules. Parts
   of the plot the house doesn't need are open leaves of the tree, so
   the house can be L-, T- or U-shaped, not just a rectangle.
3. Add doors, windows and walls, run the final checks and report areas.
"""

import math
import random

from .evaluate import HARD, Evaluator
from .evaluate import CAR_BAY
from .openings import EPS, OUTDOOR, Geometry, shared_segment
from .program import build_program, oriented_boxes
from .search import front_unit, optimise
from .slicing import CORRIDOR, OPEN, find, from_boxes, get, is_corridor, is_open, remove, replace
from .standards import DOOR_WIDTH, feet_inches, snap

PASSAGE_ALLOWANCE = 1.06   # extra area reserved for a passage (2+ bedrooms)
WALL_FACTOR = 1.12         # wall-to-wall area per m2 of carpet area
MAX_PLOT_SCALE = 1.5       # rooms grow at most this much to use a large plot
MIN_OPEN = 2.0             # m2; less open ground than this goes to the house
PLINTH_TOLERANCE = 0.05    # the plinth comes out within 5% of what was asked
GAP_MIN = 0.3              # m; open ground narrower than this is a slip, not a yard
SQFT = 10.7639


class PlanError(ValueError):
    """The requested programme can't be planned (e.g. plot too small)."""


# ------------------------------------------------------------
# Building size
# ------------------------------------------------------------

def _floor_area(space):
    """Smallest area the planner will shrink a room to."""
    return max(space.spec.min_area * 1.25, space.target * 0.75)


def minimum_area(spaces, allowance):
    return sum(_floor_area(s) for s in spaces) * allowance * WALL_FACTOR


def _scale_targets(spaces, room_area):
    total = sum(s.target for s in spaces)
    if room_area >= total:
        factor = room_area / total
        for s in spaces:
            s.target *= factor
        return
    floors = {s.idx: _floor_area(s) for s in spaces}
    spare = total - sum(floors.values())
    alpha = (room_area - sum(floors.values())) / spare if spare > 0 else 0.0
    for s in spaces:
        s.target = floors[s.idx] + (s.target - floors[s.idx]) * max(alpha, 0.0)


def _sqft(m2):
    return f"{m2:.0f} m2 ({m2 * SQFT:,.0f} sq ft)"


def size_building(spaces, aspect, plot=None, plinth=None):
    """Size the frame the plan is laid out in and the house inside it.

    The frame is the plot or, without one, a rectangle around the house
    and its car parking. plinth is the house's built-up area: what the user
    asked for, or what the rooms need (on a plot, up to half as much again
    to make use of it). The rest of the frame, apart from the parking, is
    left open. Returns (width, depth, plinth, open_area) and rescales the
    room targets in place."""
    rooms = [s for s in spaces if s.kind != "parking"]
    parking = sum(s.target for s in spaces if s.kind == "parking")
    n_bed = sum(1 for s in rooms if s.kind == "bedroom")
    allowance = PASSAGE_ALLOWANCE if n_bed >= 2 else 1.0
    required = sum(s.target for s in rooms) * allowance * WALL_FACTOR
    needed = minimum_area(rooms, allowance)
    if plinth is not None and plinth < needed:
        raise PlanError(f"A plinth area of {_sqft(plinth)} is too small for these rooms - "
                        f"they need at least {_sqft(needed)}.")

    if plot is None:
        plinth = plinth or required
        aspect = min(max(aspect, 0.75), 1.4)
        total = plinth + parking
        width = snap(math.sqrt(total * aspect))
        depth = snap(total / width)
    else:
        width, depth = plot
        if min(width, depth) < 4.5:
            raise PlanError("The plot must be at least 4.5 m wide and deep.")
        available = width * depth - parking
        with_parking = " with the car parking" if parking else ""
        if available < needed:
            raise PlanError(f"A {width:.1f} m x {depth:.1f} m plot ({_sqft(width * depth)}) is too small for "
                            f"these rooms{with_parking} - they need at least {_sqft(needed + parking)}.")
        if plinth is None:
            plinth = min(available, required * MAX_PLOT_SCALE)
        elif plinth > available + 1e-6:
            raise PlanError(f"A plinth area of {_sqft(plinth)} does not fit on a {width:.1f} m x {depth:.1f} m "
                            f"plot{with_parking} - the most it can take is {_sqft(available)}.")
    open_area = width * depth - parking - plinth
    if open_area < MIN_OPEN:
        # too little to be of use (or rounding): the house takes it
        plinth, open_area = width * depth - parking, 0.0
    _scale_targets(rooms, plinth / allowance)
    return width, depth, plinth, open_area


# ------------------------------------------------------------
# Planning
# ------------------------------------------------------------

def _chain(kind, items):
    """Items side by side (kind "V") or stacked (kind "H")."""
    items = [i for i in items if i is not None]
    if not items:
        return None
    tree = items[0]
    for item in items[1:]:
        tree = (kind, tree, item)
    return tree


def zoned_start(spaces):
    """A generic arrangement to search from alongside the model's: hall,
    dining, kitchen and common bath in a band along the front (the sit-out
    in front of the hall, the family hall behind it), a passage behind
    them and bedroom suites (bedroom + attached bath + balcony) along the
    passage. Larger homes get a second row of suites."""
    by_kind = {}
    for s in spaces:
        by_kind.setdefault(s.kind, []).append(s)
    living = by_kind["living"][0].idx
    owned = {}
    for s in spaces:
        if s.kind in ("bathroom", "balcony") and s.owner is not None:
            owned.setdefault(s.owner, []).append(s)

    suites = []
    for bed in by_kind.get("bedroom", []):
        baths = [s.idx for s in owned.get(bed.idx, []) if s.kind == "bathroom"]
        balconies = [s.idx for s in owned.get(bed.idx, []) if s.kind == "balcony"]
        suites.append(_chain("H", [_chain("V", [bed.idx] + baths)] + balconies))
    spare = [s.idx for s in by_kind.get("balcony", []) if s.owner == living]

    kitchen = [s.idx for s in by_kind.get("kitchen", [])]
    stores = [s.idx for s in by_kind.get("storage", [])]
    common = [s.idx for s in by_kind.get("bathroom", []) if s.owner is None]
    dining = [s.idx for s in by_kind.get("dining", [])]
    hall = _chain("H", [s.idx for s in by_kind.get("sitout", [])] + [living]
                  + [s.idx for s in by_kind.get("family", [])])
    parking = [s.idx for s in by_kind.get("parking", [])]
    front = _chain("V", [_chain("H", kitchen + stores)] + dining + [hall] + common + spare + parking)

    if len(suites) <= 3:
        return ("H", front, ("H", CORRIDOR, _chain("V", suites)))
    # two rows of suites either side of the passage, with a second passage
    # through the near row linking it to the hall
    near, far = suites[:len(suites) // 2], suites[len(suites) // 2:]
    split = (len(near) + 1) // 2
    middle = _chain("V", near[:split] + [CORRIDOR + 1] + near[split:])
    return ("H", front, ("H", middle, ("H", CORRIDOR, _chain("V", far))))


def place_optional(tree, spaces):
    """Put the rooms the model does not place next to the hall: the family
    hall behind it, the dining room on the kitchen's side and the sit-out
    in front."""
    first = {}
    for s in spaces:
        first.setdefault(s.kind, s)
    living = first["living"]
    L = living.idx

    def wrap(make):
        return replace(tree, find(tree, L), make)

    if "family" in first:
        tree = wrap(("H", L, first["family"].idx))
    if "dining" in first:
        D = first["dining"].idx
        kitchen = first.get("kitchen")
        dx = kitchen.model_center[0] - living.model_center[0] if kitchen else 1.0
        dy = kitchen.model_center[1] - living.model_center[1] if kitchen else 0.0
        if abs(dx) >= abs(dy):
            tree = wrap(("V", L, D) if dx >= 0 else ("V", D, L))
        else:
            tree = wrap(("H", L, D) if dy >= 0 else ("H", D, L))
    if "sitout" in first:
        tree = wrap(("H", first["sitout"].idx, L))
    if "parking" in first:
        # beside the hall (and its sit-out), on the side the model leaves free
        path = find(tree, first["sitout"].idx if "sitout" in first else L)
        if "sitout" in first:
            path = path[:-1]
        node, P = get(tree, path), first["parking"].idx
        tree = replace(tree, path, ("V", P, node) if first["parking"].model_center[0] < 0.5 else ("V", node, P))
    return tree


START_NAMES = ["model arrangement", "model arrangement, hall moved to the front", "zoned template"]


def plan_layout(rooms, boxes, attach_map, plot=None, seed=0, iterations=None, options=None):
    """Returns (spaces, evaluator, tree, analysis, plinth, start name)."""
    options = options or {}
    spaces, aspect = build_program(rooms, boxes, attach_map, options)
    width, depth, plinth, open_area = size_building(spaces, aspect, plot, options.get("plinth"))
    evaluator = Evaluator(spaces, width, depth, open_area=open_area)

    placed, _ = oriented_boxes(rooms, boxes)
    start = from_boxes([(s.idx,) + tuple(placed[s.model_index]) for s in spaces if s.model_index >= 0])
    start = place_optional(start, spaces)
    unit, rest = front_unit(start, evaluator.anchor)
    starts = [start, ("H", unit, rest), zoned_start(spaces)]
    max_open = 0
    if open_area > 0:
        # the plot's spare ground starts out as a front yard across the
        # road side, with the car parking beside it
        max_open = 3
        parking = next((s for s in spaces if s.kind == "parking"), None)
        left = parking is not None and parking.model_center[0] < 0.5
        if parking is None:
            starts = [("H", OPEN, tree) for tree in starts]
        else:
            # a front band of yard and parking side by side - or, when there
            # is too little open ground to make that band deep enough for a
            # car, the hall with its own yard in front and the parking beside
            starts = [_behind_yard(starts[0], parking, left), _yard_before_hall(rest, unit, parking, not left),
                      _behind_yard(starts[2], parking, False)]
    if iterations is None:
        iterations = 2000 + 250 * max(len(spaces) - 8, 0) + 400 * max_open

    rng = random.Random(seed)
    tree, score, start_index = optimise(starts, evaluator, rng, iterations, hard=HARD, max_open=max_open)
    analysis = evaluator.analyse(tree, explain=True)
    return spaces, evaluator, tree, analysis, plinth, START_NAMES[start_index]


def _behind_yard(tree, parking, parking_left):
    """The plan set back behind a front yard, with the car parking on the
    road beside the yard."""
    rest = remove(tree, parking.idx)
    band = ("V", parking.idx, OPEN) if parking_left else ("V", OPEN, parking.idx)
    return ("H", band, rest)


def _yard_before_hall(rest, unit, parking, parking_left):
    """The hall (and its sit-out) at the front with a yard of its own before
    it, the car parking beside them on the road, the rest of the plan
    behind."""
    column = ("H", OPEN, unit)
    band = ("V", parking.idx, column) if parking_left else ("V", column, parking.idx)
    return ("H", band, remove(rest, parking.idx))


def build_plan(rooms, boxes, attach_map, plot=None, seed=0, iterations=None, options=None):
    options = options or {}
    spaces, evaluator, tree, analysis, plinth, start = plan_layout(
        rooms, boxes, attach_map, plot, seed, iterations, options
    )
    plan = assemble(spaces, evaluator, analysis, plot=plot, plinth_asked=options.get("plinth"))
    plan["planner"] = {"start": start, "issues": analysis["issues"], "score": analysis["score"],
                       "score_breakdown": {k: round(v, 1) for k, v in analysis["breakdown"].items()}}
    return plan


# ------------------------------------------------------------
# Assembly: openings, room schedule, checks
# ------------------------------------------------------------

def _names(spaces, rects):
    names, kinds, labels = {}, {}, {}
    for s in spaces:
        names[s.idx], kinds[s.idx], labels[s.idx] = s.name, s.kind, s.label
    passages = sorted(leaf for leaf in rects if is_corridor(leaf))
    for n, leaf in enumerate(passages, 1):
        names[leaf] = f"passage_{n}"
        kinds[leaf] = "passage"
        labels[leaf] = "Passage" if len(passages) == 1 else f"Passage {n}"
    opens = sorted(leaf for leaf in rects if is_open(leaf))
    for n, leaf in enumerate(opens, 1):
        names[leaf] = f"open_{n}"
        kinds[leaf] = "open"
        labels[leaf] = "Open space" if len(opens) == 1 else f"Open space {n}"
    return names, kinds, labels


def _merge_open(rects):
    """Open pieces side by side that together make a rectangle are one
    open space on the drawing."""
    items = [list(r) for r in rects]
    merged = True
    while merged:
        merged = False
        for i in range(len(items)):
            for j in range(i + 1, len(items)):
                a, b = items[i], items[j]
                stacked = (abs(a[0] - b[0]) < EPS and abs(a[2] - b[2]) < EPS
                           and (abs(a[3] - b[1]) < EPS or abs(b[3] - a[1]) < EPS))
                beside = (abs(a[1] - b[1]) < EPS and abs(a[3] - b[3]) < EPS
                          and (abs(a[2] - b[0]) < EPS or abs(b[2] - a[0]) < EPS))
                if stacked or beside:
                    items[i] = [min(a[0], b[0]), min(a[1], b[1]), max(a[2], b[2]), max(a[3], b[3])]
                    del items[j]
                    merged = True
                    break
            if merged:
                break
    return items


def way_in(doors, rooms):
    """The way into the house from the road: the steps into the sit-out,
    else the main door from outside, else another door from outside."""
    types = {r["id"]: r["type"] for r in rooms}
    outside = [d for d in doors if d["from"] == "outside"]
    for found in (
        next((d for d in outside if types.get(d["room"]) == "sitout"), None),
        next((d for d in outside if d["type"] == "entrance"), None),
        next((d for d in doors if d["type"] == "entrance"), None),
        next((d for d in outside if d["orientation"] == "h" and abs(d["position"]) < EPS), None),
        outside[0] if outside else None,
    ):
        if found is not None:
            return found
    return None


def front_yard(open_spaces, door):
    """The open ground the way in opens onto, if it reaches the road."""
    if door is None or door["from"] != "outside" or door["orientation"] != "h":
        return None
    for o in open_spaces:
        if (o["type"] == "open" and o["y"] < EPS and abs(o["y"] + o["depth"] - door["position"]) < 1e-4
                and min(o["x"] + o["width"], door["end"]) - max(o["x"], door["start"]) > EPS):
            return o
    return None


def label_front_yard(open_spaces, doors, rooms):
    """Name the open ground in front of the main door the front yard."""
    for o in open_spaces:
        o["front"] = False
    yard = front_yard(open_spaces, way_in(doors, rooms))
    if yard is not None:
        yard["front"] = True
        yard["label"] = "Front yard"


def assemble(spaces, evaluator, analysis, plot=None, plinth_asked=None):
    width, depth = evaluator.width, evaluator.depth
    rects = analysis["rects"]
    parents = analysis["parents"]
    names, kinds, labels = _names(spaces, rects)
    by_idx = {s.idx: s for s in spaces}
    attached_to = {}
    common = []
    for s in spaces:
        if s.kind == "bathroom":
            parent = parents.get(s.idx)
            if parent is not None and kinds.get(parent) == "bedroom":
                attached_to[s.idx] = parent
                labels[s.idx] = "Bath"
            else:
                common.append(s.idx)
    for n, idx in enumerate(common, 1):
        labels[idx] = "Common Bath" if len(common) == 1 else f"Common Bath {n}"
    geometry = Geometry(width, depth, rects, kinds)

    # doors: entrance, passages, then rooms - bedrooms before the
    # bathrooms and balconies that open off them
    door_of = {}
    living, sitout = evaluator.living, evaluator.sitout
    if sitout is not None and parents.get(living) == sitout:
        door_of["entrance"] = geometry.add_sitout_entry(sitout, living)
    elif analysis["entrance"] is not None:
        door_of["entrance"] = geometry.add_entrance(analysis["entrance"])
    # each connected passage opens onto the hall or passage that joins it up
    for c, hub in analysis["via"].items():
        if is_corridor(c):
            geometry.add_opening(c, hub)
    order = sorted(parents, key=lambda i: (by_idx[i].kind != "bedroom", by_idx[i].kind == "bathroom", i))
    for idx in order:
        parent = parents[idx]
        kind = by_idx[idx].kind
        if kind == "living":
            continue  # the main door from the sit-out, added above
        if kind in ("dining", "family"):
            # an arched opening, not a door: the rooms stay separate but open
            door_of[idx] = geometry.add_opening(idx, parent, width=DOOR_WIDTH[kind])
            continue
        reference = None
        parent_door = door_of.get(parent)
        if parent_door is not None and "hinge" in parent_door:
            reference = parent_door["hinge"]
        door_of[idx] = geometry.add_door(idx, parent, kind, reference=reference,
                                         centred=kind == "balcony")

    for kind in ("living", "family", "dining", "bedroom", "kitchen", "bathroom"):
        for s in spaces:
            if s.kind != kind:
                continue
            extra = []
            if kind == "living" and sitout is not None:
                # a hall behind the sit-out can have its window onto it
                seg = shared_segment(rects[s.idx], rects[sitout])
                if seg is not None:
                    extra.append(seg)
            geometry.add_window(s.idx, kind, extra)
    walls = geometry.walls()

    open_spaces = []
    for leaf in rects:
        if kinds[leaf] == "parking":
            x0, y0, x1, y1 = rects[leaf]
            open_spaces.append({"id": names[leaf], "type": "parking", "label": labels[leaf], "x": x0, "y": y0,
                                "width": x1 - x0, "depth": y1 - y0, "area": (x1 - x0) * (y1 - y0),
                                "cars": by_idx[leaf].cars})
    pieces = _merge_open([rects[leaf] for leaf in sorted(rects) if is_open(leaf)])
    for n, (x0, y0, x1, y1) in enumerate(pieces, 1):
        open_spaces.append({"id": f"open_{n}", "type": "open",
                            "label": "Open space" if len(pieces) == 1 else f"Open space {n}",
                            "x": x0, "y": y0, "width": x1 - x0, "depth": y1 - y0,
                            "area": (x1 - x0) * (y1 - y0), "cars": 0})

    rooms = []
    for leaf in sorted(rects, key=lambda leaf: (is_corridor(leaf), leaf)):
        x0, y0, x1, y1 = rects[leaf]
        kind = kinds[leaf]
        if kind in OUTDOOR:
            continue
        clear = geometry.clear_rect(leaf)
        cw, cd = max(clear[2] - clear[0], 0.0), max(clear[3] - clear[1], 0.0)
        space = by_idx.get(leaf)
        # a passage opens off the hall or passage that joins it up
        parent = parents.get(leaf, analysis["via"].get(leaf) if is_corridor(leaf) else None)
        rooms.append({
            "id": names[leaf], "type": kind, "label": labels[leaf],
            "x": x0, "y": y0, "width": x1 - x0, "depth": y1 - y0,
            "area": (x1 - x0) * (y1 - y0),
            "clear": clear, "clear_width": cw, "clear_depth": cd, "carpet_area": cw * cd,
            "size_label": f"{feet_inches(cw)} x {feet_inches(cd)}",
            "master": bool(space and space.master),
            "model_index": space.model_index if space and space.model_index >= 0 else None,
            "attached_to": names[attached_to[leaf]] if leaf in attached_to else None,
            "entered_from": "outside" if leaf == analysis["entrance"] else (names[parent] if parent is not None else None),
        })

    def door_record(d):
        rec = dict(d)
        rec["room"] = names[d["room"]]
        rec["from"] = names[d["from"]] if d["from"] is not None else "outside"
        return rec

    doors = [door_record(d) for d in geometry.doors]
    windows = [dict(w, room=names[w["room"]]) for w in geometry.windows]
    label_front_yard(open_spaces, doors, rooms)

    # the plinth: everything built - rooms, passages, balconies, sit-out
    built_up = sum(r["area"] for r in rooms)
    carpet = sum(r["carpet_area"] for r in rooms)
    circulation = sum(r["area"] for r in rooms if r["type"] == "passage")
    plot_area = width * depth
    checks = run_checks(spaces, rooms, doors, windows, geometry, open_spaces, built_up, plinth_asked)

    return {
        "units": "m",
        # the frame the plan is drawn in: the plot, or a rectangle around the house
        "building": {"width": width, "depth": depth, "area": built_up},
        "site": None,
        "rooms": rooms,
        "open_spaces": open_spaces,
        "doors": doors,
        "windows": windows,
        "walls": walls,
        "checks": checks,
        "metrics": {
            "built_up_area": built_up,
            "plinth_asked": plinth_asked,
            "carpet_area": carpet,
            "circulation_area": circulation,
            "open_area": sum(o["area"] for o in open_spaces),
            "efficiency": carpet / built_up if built_up else 0.0,
            "plot_area": plot_area if plot else None,
            "plot_coverage": built_up / plot_area if plot else None,
            "score": analysis["score"],
        },
    }


# ------------------------------------------------------------
# Final checks
# ------------------------------------------------------------

def run_checks(spaces, rooms, doors, windows, geometry, open_spaces=(), built_up=None, plinth_asked=None):
    """The checks a plan is stamped with - for a generated plan and for one
    edited by hand alike. A door or an opening links the rooms on either
    side, whichever way it swings."""
    room_by_id = {r["id"]: r for r in rooms}
    parking = next((o for o in open_spaces if o["type"] == "parking"), None)
    spaces = [s for s in spaces if s.kind != "parking"]
    checks = []

    # `rooms` lists the ids of the rooms a failed check is about, so a
    # drawing can mark them
    def check(key, label, failures, ok_detail, ids=()):
        checks.append({"id": key, "label": label, "passed": not failures,
                       "detail": "; ".join(failures) if failures else ok_detail,
                       "rooms": list(dict.fromkeys(ids)) if failures else []})

    small, small_ids = [], []
    for s in spaces:
        r = room_by_id[s.name]
        short = min(r["clear_width"], r["clear_depth"])
        if r["carpet_area"] < s.spec.min_area - 1e-6 or short < s.spec.min_width - 1e-6:
            small.append(f"{s.label} is {r['clear_width']:.2f} x {r['clear_depth']:.2f} m "
                         f"(min {s.spec.min_area:g} m2, {s.spec.min_width:g} m wide)")
            small_ids.append(s.name)
    for r in rooms:
        if r["type"] == "passage" and min(r["clear_width"], r["clear_depth"]) < 1.0 - 1e-6:
            small.append(f"{r['label']} is {min(r['clear_width'], r['clear_depth']):.2f} m wide (min 1.0 m)")
            small_ids.append(r["id"])
    check("minimum_sizes", "Rooms meet minimum sizes (NBC 2016)", small,
          "All rooms meet the minimum area and width.", small_ids)

    # reachability through doors and openings, starting from outside
    links = {}
    for d in doors:
        links.setdefault(d["from"], set()).add(d["room"])
        if d["from"] != "outside":
            links.setdefault(d["room"], set()).add(d["from"])
    seen, stack = set(), ["outside"]
    while stack:
        node = stack.pop()
        for nxt in links.get(node, ()):
            if nxt not in seen:
                seen.add(nxt)
                stack.append(nxt)
    unreachable = [r for r in rooms if r["id"] not in seen]
    check("reachable", "Every room can be reached from the entrance",
          [f"{', '.join(r['label'] for r in unreachable)} cannot be reached"] if unreachable else [],
          "Every room has a door on a route from the main entrance.",
          [r["id"] for r in unreachable])

    # the rooms each room opens onto: through a door, an arch, the opening
    # between a passage and a hall, or a wall taken down
    joined = {}
    for d in doors:
        if d["from"] != "outside":
            joined.setdefault(d["room"], set()).add(d["from"])
            joined.setdefault(d["from"], set()).add(d["room"])

    def opens_onto(room_id, types):
        return any(room_by_id.get(other, {}).get("type") in types for other in joined.get(room_id, ()))

    hall_types = ("living", "dining", "family", "passage")
    private = [s for s in spaces if s.kind == "bedroom" and not opens_onto(s.name, hall_types)]
    check("bedroom_privacy", "Bedrooms open off a hall or a passage",
          [room_by_id[s.name]["label"] for s in private],
          "No bedroom is entered through another room.", [s.name for s in private])

    kitchen = [s for s in spaces if s.kind == "kitchen" and not opens_onto(s.name, ("living", "dining"))]
    check("kitchen_living", "Kitchen opens onto the living / dining area",
          [f"{room_by_id[s.name]['label']} is not entered from the living area" for s in kitchen],
          "The kitchen is next to and opens onto the dining area.", [s.name for s in kitchen])

    baths = [s for s in spaces if s.kind == "bathroom"]
    hub_baths = [s for s in baths if opens_onto(s.name, hall_types)]
    attached = len(baths) - len(hub_baths)
    check("bathrooms", "A common bathroom opens off a hall or a passage",
          [] if hub_baths or not baths else ["Every bathroom is inside a bedroom"],
          f"{len(hub_baths)} common and {attached} attached bathroom{'s' if attached != 1 else ''}.",
          [s.name for s in baths])

    # daylight: a window in a wall facing outside (or onto a balcony or the
    # sit-out), or a door out onto a balcony or the sit-out
    lit = {w["room"] for w in windows
           if geometry.opens_out(w["orientation"], w["position"], w["start"], w["end"])}
    lit |= {room_id for room_id in room_by_id if opens_onto(room_id, ("balcony", "sitout"))}
    dark = [s for s in spaces if s.kind in ("living", "family", "bedroom", "kitchen") and s.name not in lit]
    check("daylight", "Halls, bedrooms and kitchen get daylight",
          [f"{', '.join(room_by_id[s.name]['label'] for s in dark)} without a window or balcony door"]
          if dark else [],
          "Every habitable room has a window on an outside wall or a balcony door.",
          [s.name for s in dark])

    inner = [s for s in spaces if s.kind == "balcony" and not geometry.exterior_sides(s.idx)]
    check("balconies", "Balconies are on the outside of the building",
          [f"{s.label} is not on an outside wall" for s in inner],
          "Every balcony is on an outside wall.", [s.name for s in inner])

    sitout = next((s for s in spaces if s.kind == "sitout"), None)
    living = next((s for s in spaces if s.kind == "living"), None)
    front = any(d["type"] == "entrance" for d in doors)
    steps = sitout is not None and any(d["room"] == sitout.name and d["from"] == "outside" for d in doors)
    if sitout is not None:
        front = front and steps
    check("entrance", "Main entrance on the front of the house",
          [] if front else ["No room behind the front wall can take the main door"],
          "The main door opens from the sit-out into the living room." if sitout is not None
          else "The main door opens from the front into the living area.",
          [s.name for s in spaces if s.kind in ("living", "sitout")])

    # with part of the plot left open, it lies in front of the way in
    if any(o["type"] == "open" for o in open_spaces):
        door = way_in(doors, rooms)
        yard = front_yard(open_spaces, door)
        check("front_yard", "Open space in front of the main door",
              [] if yard else ["The way in from the road does not open onto open ground at the front"],
              f"A {yard['depth']:.1f} m ({feet_inches(yard['depth'])}) deep front yard between the road "
              "and the main door." if yard else "",
              [door["room"]] if door else [s.name for s in spaces if s.kind in ("living", "sitout")])

    # checks for the optional rooms, only when the plan has them
    if sitout is not None:
        ok = steps and living is not None and living.name in joined.get(sitout.name, ())
        check("sitout", "Sit-out at the entrance, opening into the hall",
              [] if ok else ["The sit-out is not in front of the living room's main door"],
              "The sit-out is on the road side and the main door opens from it into the living room.",
              [sitout.name] + ([living.name] if living is not None else []))
    dining = next((s for s in spaces if s.kind == "dining"), None)
    if dining is not None:
        problems = []
        if not opens_onto(dining.name, ("living", "family")):
            problems.append("Dining does not open off a hall")
        kitchens = [s for s in spaces if s.kind == "kitchen"]
        if any(dining.name not in joined.get(k.name, ()) for k in kitchens):
            problems.append("Kitchen does not open onto the dining room")
        check("dining", "Dining room between the hall and the kitchen", problems,
              "The dining room opens off the hall and the kitchen opens onto it.",
              [dining.name] + [k.name for k in kitchens])
    stores = [s for s in spaces if s.kind == "storage"]
    if len(stores) == 1:
        store = stores[0]
        check("kitchen_store", "Store room opens off the kitchen",
              [] if opens_onto(store.name, ("kitchen",)) else [f"{store.label} is not entered from the kitchen"],
              "The store room is entered from the kitchen.", [store.name])

    if parking is not None:
        need = CAR_BAY[0] * parking["cars"]
        problems = []
        if parking["y"] > EPS:
            problems.append("The parking does not reach the road")
        if parking["width"] < need - EPS or parking["depth"] < CAR_BAY[1] - EPS:
            problems.append(f"The parking is {parking['width']:.2f} x {parking['depth']:.2f} m - "
                            f"{parking['cars']} car{'s need' if parking['cars'] > 1 else ' needs'} "
                            f"{need:.2f} x {CAR_BAY[1]:.2f} m")
        check("parking", "Car parking on the road side, big enough for the cars", problems,
              f"Open parking for {parking['cars']} car{'s' if parking['cars'] > 1 else ''}, "
              f"{parking['width']:.1f} x {parking['depth']:.1f} m, straight off the road.")
    if plinth_asked:
        off = (built_up - plinth_asked) / plinth_asked
        check("plinth", "Plinth area as asked",
              [] if abs(off) <= PLINTH_TOLERANCE else
              [f"The house is {built_up:.0f} m2 ({built_up * SQFT:,.0f} sq ft) for {plinth_asked:.0f} m2 asked"],
              f"{built_up:.1f} m2 ({built_up * SQFT:,.0f} sq ft) built for {plinth_asked:.1f} m2 "
              f"({plinth_asked * SQFT:,.0f} sq ft) asked - {abs(off) * 100:.1f}% {'more' if off >= 0 else 'less'}.")

    # rooms and the parking don't overlap or stick out of the plot, and the
    # open ground left between them is wide enough to be of use
    problems, ids = [], []
    boxes = [(r["id"], r["label"], r["x"], r["y"], r["x"] + r["width"], r["y"] + r["depth"]) for r in rooms]
    boxes += [(o["id"], o["label"], o["x"], o["y"], o["x"] + o["width"], o["y"] + o["depth"])
              for o in open_spaces if o["type"] == "parking"]
    for i in range(len(boxes)):
        for j in range(i + 1, len(boxes)):
            a, b = boxes[i], boxes[j]
            if min(a[4], b[4]) - max(a[2], b[2]) > EPS and min(a[5], b[5]) - max(a[3], b[3]) > EPS:
                problems.append(f"{a[1]} overlaps {b[1]}")
                ids += [a[0], b[0]]
    for key, label, x0, y0, x1, y1 in boxes:
        if x0 < -EPS or y0 < -EPS or x1 > geometry.width + EPS or y1 > geometry.depth + EPS:
            problems.append(f"{label} is outside the plot")
            ids.append(key)
    for o in open_spaces:
        narrow = min(o["width"], o["depth"])
        if o["type"] == "open" and narrow < GAP_MIN - EPS:
            problems.append(f"a {narrow:.2f} m strip of open ground is too narrow to use")
    whole = "the plot" if open_spaces else "the building"
    check("no_overlaps", f"Rooms fill {whole} without overlaps or gaps", problems,
          "Rooms and open spaces tile the plot exactly - no overlaps, no wasted space." if open_spaces
          else "Rooms tile the floor exactly - no overlaps, no wasted space.", ids)
    return checks
