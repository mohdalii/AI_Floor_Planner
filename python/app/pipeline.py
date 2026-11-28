"""
End-to-end plan generation.

    requirements --> RoomGeometryV4 --> layout solver --> space planner --> cost estimate
     (room counts,    (learned room      (house rules,     (buildable plan:
      optional plot)   boxes)             no overlaps)      walls, doors, windows)

`variant` asks for an alternative layout of the same requirements: it
changes the layout-style feature the model is conditioned on and the
planner's random seed.

Optional rooms - a second (family) hall, a separate dining room and a
sit-out - are not shown to the model: every plan it was trained on has
exactly one living room and none of these. The planner adds them next to
the rooms they belong with.
"""

import time

from app.cost.estimator import estimate_cost
from app.ml.predict import build_room_list, predict_boxes
from app.planner.builder import PASSAGE_ALLOWANCE, WALL_FACTOR, PlanError, build_plan
from app.planner.evaluate import HARD
from app.planner.program import front_side
from app.planner.standards import (
    KITCHEN_STORE_TARGET, SPECS, dining_target, family_target, living_target, sitout_target,
)
from app.solver.layout_solver import build_attach_map, overlap_rate, solve_boxes, validate_layout

# Values of the model's wall-depth feature used for alternative layouts:
# the training median first, then points across the 5th-95th percentile
# range (0.16 - 0.27) of the ResPlan training data.
LAYOUT_STYLES = [0.207, 0.175, 0.245, 0.19, 0.225, 0.16, 0.265, 0.2]
TIME_BUDGET = 8.0   # seconds; no new attempt starts after this

LIMITS = {"bedrooms": (1, 5), "bathrooms": (1, 5), "balconies": (0, 3), "storages": (0, 2), "halls": (1, 2)}
DEFAULTS = {"halls": 1}


def normalise_requirements(requirements):
    req = {"kitchens": 1, "living_rooms": 1, "front_doors": 1}
    for key, (lo, hi) in LIMITS.items():
        value = int(requirements.get(key, DEFAULTS.get(key, lo)))
        if not lo <= value <= hi:
            raise PlanError(f"{key.replace('_', ' ').capitalize()} must be between {lo} and {hi}.")
        req[key] = value
    if req["bathrooms"] > req["bedrooms"] + 1:
        raise PlanError("At most one bathroom more than the number of bedrooms is supported.")
    req["separate_dining"] = bool(requirements.get("separate_dining", False))
    req["sitout"] = bool(requirements.get("sitout", False))
    return req


def planner_options(req):
    return {"separate_dining": req["separate_dining"], "family_hall": req["halls"] > 1, "sitout": req["sitout"]}


def estimated_area(req):
    """Rough built-up area of the programme, used to condition the model."""
    n_bed = req["bedrooms"]
    rooms = (living_target(n_bed, req["separate_dining"]) + SPECS["master"].target
             + SPECS["bedroom"].target * (n_bed - 1)
             + SPECS["kitchen"].target + SPECS["bathroom"].target * req["bathrooms"]
             + SPECS["balcony"].target * req["balconies"]
             + (KITCHEN_STORE_TARGET if req["storages"] == 1 else SPECS["storage"].target * req["storages"]))
    if req["separate_dining"]:
        rooms += dining_target(n_bed)
    if req["halls"] > 1:
        rooms += family_target(n_bed)
    if req["sitout"]:
        rooms += sitout_target(n_bed)
    return rooms * WALL_FACTOR * (PASSAGE_ALLOWANCE if n_bed >= 2 else 1.0)


def generate_plan(requirements, plot=None, variant=0, quality="standard", iterations=None):
    """Generate a plan. plot is an optional (width_m, depth_m) - width is
    the road frontage. Raises PlanError for requirements that can't be met."""
    req = normalise_requirements(requirements)
    rooms = build_room_list(req)
    types = [r["type_id"] for r in rooms]

    area = plot[0] * plot[1] if plot else estimated_area(req)
    ids = list(range(len(rooms)))

    # If the planner can't satisfy every hard rule from the model's first
    # arrangement, ask the model for its next layout style and keep the
    # best result - for small homes, whose attempts take well under a
    # second, through every style; for large ones until the time budget
    # runs out.
    best = None
    started = time.perf_counter()
    for attempt in range(len(LAYOUT_STYLES)):
        if attempt and time.perf_counter() - started > TIME_BUDGET:
            break
        style = LAYOUT_STYLES[(variant + attempt) % len(LAYOUT_STYLES)]
        raw = predict_boxes(req, rooms, area / 1000.0, style)
        solved, move_log = solve_boxes(raw, types)
        attach_map = build_attach_map(solved, types, ids)
        plan = build_plan(rooms, solved, attach_map, plot=plot, seed=variant + 101 * attempt,
                          iterations=iterations, options=planner_options(req))
        if best is None or plan["metrics"]["score"] < best[0]["metrics"]["score"]:
            best = (plan, raw, solved, move_log, attach_map, style)
        if plan["metrics"]["score"] < HARD:
            break
    plan, raw, solved, move_log, attach_map, style = best

    names = {r["model_index"]: r["id"] for r in plan["rooms"] if r["model_index"] is not None}
    labels = {r["id"]: r["label"] for r in plan["rooms"]}
    model_rooms = []
    for i, room in enumerate(rooms):
        room_id = names.get(i, room["type"])
        model_rooms.append({
            "id": room_id,
            "type": room["type"],
            "label": labels.get(room_id, "Entrance"),
            "raw": raw[i],
            "solved": solved[i],
        })

    plan["requirements"] = {k: v for k, v in req.items() if k != "front_doors"}
    plan["plot"] = {"width": plot[0], "depth": plot[1]} if plot else None
    plan["variant"] = variant
    plan["title"] = f"{req['bedrooms']} BHK"
    plan["model"] = {
        "rooms": model_rooms,
        "layout_style": style,
        "front_side": front_side(rooms, solved),
        "raw_overlap_rate": overlap_rate(raw),
        "solved_overlap_rate": overlap_rate(solved),
        "rooms_moved_by_solver": len({e["room_index"] for e in move_log}),
        "solver_checks": validate_layout(solved, types, ids, attach_map),
    }
    plan["cost"] = estimate_cost(plan, quality)
    return plan
