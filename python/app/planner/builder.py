"""
Space planner: turns the solver's arrangement into a buildable plan.

1. Size the building - from the room targets and the model's proportions,
   or from the user's plot (room sizes scale to fit it).
2. Extract a slicing tree from the arrangement and optimise it
   (simulated annealing, see search.py) against the house rules.
3. Add doors, windows and walls, run the final checks and report areas.
"""

import math
import random

from .evaluate import HARD, Evaluator
from .openings import EPS, Geometry, shared_segment
from .program import build_program, oriented_boxes
from .search import front_unit, optimise
from .slicing import CORRIDOR, find, from_boxes, is_corridor, replace
from .standards import DOOR_WIDTH, EXTERIOR_WALL, RAILING, feet_inches, snap

PASSAGE_ALLOWANCE = 1.06   # extra area reserved for a passage (2+ bedrooms)
WALL_FACTOR = 1.12         # wall-to-wall area per m2 of carpet area
MAX_PLOT_SCALE = 1.5       # rooms grow at most this much to use a large plot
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


def size_building(spaces, aspect, plot=None):
    """Returns (width, depth, site). Rescales the space targets in place."""
    n_bed = sum(1 for s in spaces if s.kind == "bedroom")
    allowance = PASSAGE_ALLOWANCE if n_bed >= 2 else 1.0
    required = sum(s.target for s in spaces) * allowance * WALL_FACTOR

    if plot is None:
        aspect = min(max(aspect, 0.75), 1.4)
        width = snap(math.sqrt(required * aspect))
        depth = snap(required / width)
        _scale_targets(spaces, width * depth / allowance)
        return width, depth, None

    plot_w, plot_d = plot
    available = plot_w * plot_d
    needed = minimum_area(spaces, allowance)
    if available < needed:
        raise PlanError(
            f"A {plot_w:.1f} m x {plot_d:.1f} m plot ({available:.0f} m2) is too small for "
            f"these rooms - they need at least {needed:.0f} m2 ({needed * SQFT:.0f} sq ft)."
        )
    if min(plot_w, plot_d) < 4.5:
        raise PlanError("The plot must be at least 4.5 m wide and deep.")

    if available <= required * MAX_PLOT_SCALE:
        width, depth = plot_w, plot_d
        site = {"width": plot_w, "depth": plot_d, "x": 0.0, "y": 0.0}
    else:
        area = required * MAX_PLOT_SCALE
        width = min(snap(math.sqrt(area * plot_w / plot_d)), plot_w)
        depth = min(snap(area / width), plot_d)
        # more open space in front (parking, garden) than behind
        site = {"width": plot_w, "depth": plot_d,
                "x": (plot_w - width) / 2, "y": 0.6 * (plot_d - depth)}
    _scale_targets(spaces, width * depth / allowance)
    return width, depth, site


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
    front = _chain("V", [_chain("H", kitchen + stores)] + dining + [hall] + common + spare)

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
    return tree


START_NAMES = ["model arrangement", "model arrangement, hall moved to the front", "zoned template"]


def plan_layout(rooms, boxes, attach_map, plot=None, seed=0, iterations=None, options=None):
    """Returns (spaces, evaluator, tree, analysis, site, start name)."""
    spaces, aspect = build_program(rooms, boxes, attach_map, options)
    width, depth, site = size_building(spaces, aspect, plot)
    evaluator = Evaluator(spaces, width, depth)

    placed, _ = oriented_boxes(rooms, boxes)
    start = from_boxes([(s.idx,) + tuple(placed[s.model_index]) for s in spaces if s.model_index >= 0])
    start = place_optional(start, spaces)
    unit, rest = front_unit(start, evaluator.anchor)
    starts = [start, ("H", unit, rest), zoned_start(spaces)]
    if iterations is None:
        iterations = 2000 + 250 * max(len(spaces) - 8, 0)

    rng = random.Random(seed)
    tree, score, start_index = optimise(starts, evaluator, rng, iterations, hard=HARD)
    analysis = evaluator.analyse(tree, explain=True)
    return spaces, evaluator, tree, analysis, site, START_NAMES[start_index]


def build_plan(rooms, boxes, attach_map, plot=None, seed=0, iterations=None, options=None):
    spaces, evaluator, tree, analysis, site, start = plan_layout(
        rooms, boxes, attach_map, plot, seed, iterations, options
    )
    plan = assemble(spaces, evaluator, analysis, site)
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
    return names, kinds, labels


def _clear_rect(geometry, leaf, kind):
    """Inside faces of a room's walls - its usable floor."""
    x0, y0, x1, y1 = geometry.rects[leaf]

    def side(orientation, coord, s, e):
        if geometry.on_boundary(orientation, coord):
            return RAILING if kind in ("balcony", "sitout") else EXTERIOR_WALL
        return geometry.wall_thickness(orientation, coord, s, e) / 2

    return [x0 + side("v", x0, y0, y1), y0 + side("h", y0, x0, x1),
            x1 - side("v", x1, y0, y1), y1 - side("h", y1, x0, x1)]


def assemble(spaces, evaluator, analysis, site):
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

    rooms = []
    for leaf in sorted(rects, key=lambda leaf: (is_corridor(leaf), leaf)):
        x0, y0, x1, y1 = rects[leaf]
        kind = kinds[leaf]
        clear = _clear_rect(geometry, leaf, kind)
        cw, cd = max(clear[2] - clear[0], 0.0), max(clear[3] - clear[1], 0.0)
        space = by_idx.get(leaf)
        parent = parents.get(leaf)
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

    checks = run_checks(spaces, rooms, doors, windows, geometry, analysis)
    built_up = width * depth
    carpet = sum(r["carpet_area"] for r in rooms)
    circulation = sum(r["area"] for r in rooms if r["type"] == "passage")
    plot_area = site["width"] * site["depth"] if site else built_up

    return {
        "units": "m",
        "building": {"width": width, "depth": depth, "area": built_up},
        "site": site,
        "rooms": rooms,
        "doors": doors,
        "windows": windows,
        "walls": walls,
        "checks": checks,
        "metrics": {
            "built_up_area": built_up,
            "carpet_area": carpet,
            "circulation_area": circulation,
            "efficiency": carpet / built_up if built_up else 0.0,
            "plot_area": plot_area,
            "plot_coverage": built_up / plot_area if plot_area else 1.0,
            "score": analysis["score"],
        },
    }


# ------------------------------------------------------------
# Final checks
# ------------------------------------------------------------

def run_checks(spaces, rooms, doors, windows, geometry, analysis):
    room_by_id = {r["id"]: r for r in rooms}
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

    # how each room is entered: its door, or the arched opening of a dining
    # room or family hall
    entered = {d["room"]: d["from"] for d in doors
               if d["type"] != "opening" or room_by_id.get(d["room"], {}).get("type") in ("dining", "family")}

    def entered_type(room_id):
        return room_by_id.get(entered.get(room_id, ""), {}).get("type")

    hall_types = ("living", "dining", "family", "passage")
    private = [s for s in spaces if s.kind == "bedroom" and entered_type(s.name) not in hall_types]
    check("bedroom_privacy", "Bedrooms open off a hall or a passage",
          [room_by_id[s.name]["label"] for s in private],
          "No bedroom is entered through another room.", [s.name for s in private])

    kitchen = [s for s in spaces if s.kind == "kitchen" and entered_type(s.name) not in ("living", "dining")]
    check("kitchen_living", "Kitchen opens onto the living / dining area",
          [f"{room_by_id[s.name]['label']} is not entered from the living area" for s in kitchen],
          "The kitchen is next to and opens onto the dining area.", [s.name for s in kitchen])

    baths = [s for s in spaces if s.kind == "bathroom"]
    hub_baths = [s for s in baths if entered_type(s.name) in hall_types]
    attached = len(baths) - len(hub_baths)
    check("bathrooms", "A common bathroom opens off a hall or a passage",
          [] if hub_baths or not baths else ["Every bathroom is inside a bedroom"],
          f"{len(hub_baths)} common and {attached} attached bathroom{'s' if attached != 1 else ''}.",
          [s.name for s in baths])

    lit = {w["room"] for w in windows}
    lit |= {d["from"] for d in doors if room_by_id.get(d["room"], {}).get("type") == "balcony"}
    lit |= {d["room"] for d in doors if room_by_id.get(d["from"], {}).get("type") == "sitout"}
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
    front = any(d["type"] == "entrance" for d in doors)
    if sitout is not None:
        front = front and room_by_id[sitout.name]["y"] < EPS
    check("entrance", "Main entrance on the front of the house",
          [] if front else ["No room behind the front wall can take the main door"],
          "The main door opens from the sit-out into the living room." if sitout is not None
          else "The main door opens from the front into the living area.",
          [s.name for s in spaces if s.kind in ("living", "sitout")])

    # checks for the optional rooms, only when they were asked for
    if sitout is not None:
        living = next(s for s in spaces if s.kind == "living")
        ok = room_by_id[sitout.name]["y"] < EPS and entered.get(living.name) == sitout.name
        check("sitout", "Sit-out at the entrance, opening into the hall",
              [] if ok else ["The sit-out is not in front of the living room's main door"],
              "The sit-out is on the road side and the main door opens from it into the living room.",
              [sitout.name, living.name])
    dining = next((s for s in spaces if s.kind == "dining"), None)
    if dining is not None:
        problems = []
        if entered_type(dining.name) not in ("living", "family"):
            problems.append("Dining does not open off a hall")
        kitchens = [s for s in spaces if s.kind == "kitchen"]
        if any(entered.get(k.name) != dining.name for k in kitchens):
            problems.append("Kitchen does not open onto the dining room")
        check("dining", "Dining room between the hall and the kitchen", problems,
              "The dining room opens off the hall and the kitchen opens onto it.",
              [dining.name] + [k.name for k in kitchens])
    stores = [s for s in spaces if s.kind == "storage"]
    if len(stores) == 1:
        store = stores[0]
        ok = entered_type(store.name) == "kitchen"
        check("kitchen_store", "Store room opens off the kitchen",
              [] if ok else [f"{store.label} is not entered from the kitchen"],
              "The store room is entered from the kitchen.", [store.name])

    total = sum(r["area"] for r in rooms)
    building = geometry.width * geometry.depth
    tiled = abs(total - building) < 1e-3
    overlaps = []
    rects = list(analysis["rects"].values())
    for i in range(len(rects)):
        for j in range(i + 1, len(rects)):
            a, b = rects[i], rects[j]
            if min(a[2], b[2]) - max(a[0], b[0]) > EPS and min(a[3], b[3]) - max(a[1], b[1]) > EPS:
                overlaps.append("rooms overlap")
                break
    check("no_overlaps", "Rooms fill the building without overlaps or gaps",
          overlaps[:1] + ([] if tiled else ["rooms leave unassigned space"]),
          "Rooms tile the floor exactly - no overlaps, no wasted space.")
    return checks
