"""
Rule-based layout solver.

Repairs the room boxes predicted by the geometry model. Boxes are
(cx, cy, w, h) in the model's normalised plan space. Overlapping rooms
are pushed apart, rooms that have to share a wall (en-suite bathroom and
its bedroom, kitchen and living room, ...) are pulled together, and the
entrance and balconies are kept on the outside of the building.

Every candidate move is scored with a tiered cost
(overlap, house-rule violations, distance from the model's prediction)
compared lexicographically: clearing a collision always wins, then
satisfying the house rules, and only then staying close to what the
model predicted. A room is only moved when something is actually wrong
with where it is.

Boxes are handled as plain Python lists internally - the loops below are
far too fine-grained for tensor indexing to be anything but overhead.
Tensors are accepted and returned at the public entry points. Stored
coordinates are rounded to float32, the precision of the original tensor
implementation, so solved layouts (and the evaluation numbers produced
with it) stay exactly reproducible.
"""

from __future__ import annotations

import math

import numpy as np

_f32 = np.float32

ROOM_NAMES = {
    0: "bedroom",
    1: "bathroom",
    2: "kitchen",
    3: "living",
    4: "balcony",
    5: "storage",
    6: "stair",       # in the model's vocabulary, never generated
    7: "front_door",
}

# Reasonable area per room type as a fraction of the plan area. Only used
# to repair pathologically sized boxes, never to force a size.
SIZE_RANGES = {
    0: (0.08, 0.24),
    1: (0.035, 0.10),
    2: (0.07, 0.18),
    3: (0.16, 0.42),
    4: (0.025, 0.12),
    5: (0.02, 0.08),
    6: (0.035, 0.12),
    7: (0.006, 0.035),
}

# Settling order: public zone first, then the private zone that depends
# on it, then service and exterior rooms, then the entrance.
PRIORITY = {
    3: 100,  # living
    0: 85,   # bedroom
    1: 70,   # bathroom
    2: 60,   # kitchen
    5: 40,   # storage
    4: 25,   # balcony
    7: 10,   # front door
}

_STRUCTURAL_TYPES = (0, 1, 2, 3, 5)


# ------------------------------------------------------------
# Geometry helpers
# ------------------------------------------------------------

def _clamp(box):
    cx, cy, w, h = (float(_f32(v)) for v in box)
    return [
        float(_f32(min(max(cx, -5.0), 6.0))),
        float(_f32(min(max(cy, -5.0), 6.0))),
        float(_f32(min(max(w, 0.008), 0.80))),
        float(_f32(min(max(h, 0.008), 0.80))),
    ]


def _overlap(a, b):
    ax, ay, aw, ah = a[0], a[1], a[2], a[3]
    bx, by, bw, bh = b[0], b[1], b[2], b[3]
    ow = min(ax + aw / 2, bx + bw / 2) - max(ax - aw / 2, bx - bw / 2)
    oh = min(ay + ah / 2, by + bh / 2) - max(ay - ah / 2, by - bh / 2)
    return ow, oh


def _priority(t):
    return PRIORITY.get(int(t), 50)


def _center(box):
    return float(box[0]), float(box[1])


def _distance(a, b):
    return math.hypot(float(a[0]) - float(b[0]), float(a[1]) - float(b[1]))


def _room_area(boxes, i):
    return float(_f32(boxes[i][2]) * _f32(boxes[i][3]))


def _gap_to_room(boxes, i, j):
    """Edge-to-edge distance between rooms i and j (0 when touching)."""
    ax, ay, aw, ah = (float(v) for v in boxes[i])
    bx, by, bw, bh = (float(v) for v in boxes[j])
    dx = max((ax - aw / 2) - (bx + bw / 2), (bx - bw / 2) - (ax + aw / 2), 0.0)
    dy = max((ay - ah / 2) - (by + bh / 2), (by - bh / 2) - (ay + ah / 2), 0.0)
    return math.hypot(dx, dy)


def _gap_to_nearest(boxes, i, ids):
    best = None
    for j in ids:
        if j != i:
            gap = _gap_to_room(boxes, i, j)
            if best is None or gap < best:
                best = gap
    return best if best is not None else 0.0


def _resize_box(box, room_type):
    """Rescale a pathologically sized box into its type's size range."""
    cx, cy, w, h = box
    lo, hi = SIZE_RANGES.get(int(room_type), (0.02, 0.30))
    target = min(max(max(w * h, 1e-6), lo), hi)

    aspect = max(0.55, min(w / max(h, 1e-6), 1.9))
    nw = math.sqrt(target * aspect)
    nh = target / max(nw, 1e-6)

    if int(room_type) == 7:  # the door marker stays small
        nw = min(max(nw, 0.018), 0.055)
        nh = min(max(nh, 0.012), 0.045)
    return _clamp([cx, cy, nw, nh])


def _layout_bbox(boxes, ids, room_types=None):
    """Bounding box of the layout. With room_types given, only structural
    rooms count: balconies and the door attach to the exterior wall, so
    letting them define it makes the wall move whenever they do."""
    use_ids = ids
    if room_types is not None:
        structural = [i for i in ids if int(room_types[i]) in _STRUCTURAL_TYPES]
        if structural:
            use_ids = structural
    x0 = min(boxes[i][0] - boxes[i][2] / 2 for i in use_ids)
    x1 = max(boxes[i][0] + boxes[i][2] / 2 for i in use_ids)
    y0 = min(boxes[i][1] - boxes[i][3] / 2 for i in use_ids)
    y1 = max(boxes[i][1] + boxes[i][3] / 2 for i in use_ids)
    return x0, y0, x1, y1


def _exterior_tolerance(room_type, exterior_tolerance=0.02):
    """How far from the exterior wall a room still counts as on it.
    Shared by the validity check and the exterior snap so they agree."""
    if int(room_type) == 4:  # balconies project, so they get more room
        return 0.12 + exterior_tolerance
    return exterior_tolerance


# ------------------------------------------------------------
# House rules: which room attaches to which
# ------------------------------------------------------------

def build_attach_map(boxes, room_types, ids):
    """Decide which room each bathroom, kitchen, storage, balcony and the
    front door belongs next to.

    - Bedrooms are ranked by size; the largest is the master bedroom.
    - Bathrooms pair one-to-one with bedrooms, largest bedroom first.
      Extra bathrooms are common bathrooms off the living room.
    - The kitchen attaches to the living room, storage to the kitchen.
    - The first balcony belongs to the master bedroom, the rest to the
      living room.
    - The front door always opens into the living room.
    """
    ordered = sorted(ids)
    of_type = {t: [i for i in ordered if int(room_types[i]) == t] for t in range(8)}
    bedrooms, baths, kitchens = of_type[0], of_type[1], of_type[2]
    living, balconies, storages, doors = of_type[3], of_type[4], of_type[5], of_type[7]

    living_id = living[0] if living else None
    attach = {}

    bedrooms_by_size = sorted(bedrooms, key=lambda i: -_room_area(boxes, i))

    n_pairs = min(len(baths), len(bedrooms_by_size))
    for k in range(n_pairs):
        attach[baths[k]] = bedrooms_by_size[k]
    for k in range(n_pairs, len(baths)):
        if living_id is not None:
            attach[baths[k]] = living_id

    for ki in kitchens:
        if living_id is not None:
            attach[ki] = living_id

    service_target = kitchens[0] if kitchens else living_id
    for si in storages:
        if service_target is not None:
            attach[si] = service_target

    for k, bi in enumerate(balconies):
        if k == 0 and bedrooms_by_size:
            attach[bi] = bedrooms_by_size[0]
        elif living_id is not None:
            attach[bi] = living_id

    for di in doors:
        if living_id is not None:
            attach[di] = living_id

    return attach


# kept for scripts written against the old module
_build_attach_map = build_attach_map


# ------------------------------------------------------------
# Tiered cost: (overlap, house rules, distance from prediction)
# ------------------------------------------------------------

def _hard_violation_cost(boxes, i, ids):
    b = boxes[i]
    total = 0.0
    for j in ids:
        if j == i:
            continue
        ow, oh = _overlap(b, boxes[j])
        if ow > 0 and oh > 0:
            total += ow * oh
            total += 0.25 * min(ow / max(b[2], 1e-6), oh / max(b[3], 1e-6))
    return total


def _relationship_cost(boxes, i, room_types, ids, attach_map, bedroom_ids, living_id, bbox):
    t = int(room_types[i])
    cx, cy = boxes[i][0], boxes[i][1]
    cost = 0.0

    target = attach_map.get(i)
    if target is not None:
        cost += _gap_to_room(boxes, i, target)
    elif t != 3:
        # no specific partner (e.g. a bedroom without an en-suite):
        # still better next to something than floating alone
        cost += 0.4 * _gap_to_nearest(boxes, i, ids)

    x0, y0, x1, y1 = bbox
    edge = min(cx - x0, cy - y0, x1 - cx, y1 - cy)
    if t == 7:
        cost += 8.0 * max(edge - 0.05, 0.0)
    elif t == 4:
        cost += 5.0 * max(edge - 0.12, 0.0)
    elif t in (1, 5):
        # bathrooms and storage shouldn't use up exterior wall that a
        # habitable room needs for windows
        cost += 1.2 * max(0.05 - edge, 0.0)

    if t == 0:
        others = [r for r in bedroom_ids if r != i]
        if others:
            ocx = sum(boxes[r][0] for r in others) / len(others)
            ocy = sum(boxes[r][1] for r in others) / len(others)
            cost += 0.7 * math.hypot(cx - ocx, cy - ocy)   # private zone cohesion
        if living_id is not None:
            d = math.hypot(cx - boxes[living_id][0], cy - boxes[living_id][1])
            cost += 1.0 * max(0.22 - d, 0.0)              # not on top of the hall

    return cost


def _geometry_cost(boxes, i, original, room_types):
    """Displacement from the model's prediction, weighted by priority so a
    living room is ~4x more reluctant to move than the front door."""
    dx = boxes[i][0] - original[i][0]
    dy = boxes[i][1] - original[i][1]
    weight = 0.3 + _priority(int(room_types[i])) / 50.0
    return weight * math.hypot(dx, dy)


def _total_priority_cost(boxes, room_types, original, ids, attach_map, bedroom_ids, living_id):
    bbox = _layout_bbox(boxes, ids, room_types)
    hard = relationship = geometry = 0.0
    for i in ids:
        hard += _hard_violation_cost(boxes, i, ids)
        relationship += _relationship_cost(
            boxes, i, room_types, ids, attach_map, bedroom_ids, living_id, bbox
        )
        geometry += _geometry_cost(boxes, i, original, room_types)
    return (hard, relationship, geometry)


# ------------------------------------------------------------
# Candidate search
# ------------------------------------------------------------

def _candidate_centers(box, room_type, living_center=None, attach_box=None, bbox=None):
    cx, cy, w, h = box
    candidates = [(cx, cy)]

    # local moves at increasing scale
    for step in (0.03, 0.06, 0.10, 0.16, 0.24):
        for dx, dy in (
            (-step, 0), (step, 0), (0, -step), (0, step),
            (-step, -step), (-step, step), (step, -step), (step, step),
        ):
            candidates.append((cx + dx, cy + dy))

    t = int(room_type)

    if living_center is not None and t != 3:
        lx, ly = living_center
        candidates += [(lx - 0.28, ly), (lx + 0.28, ly), (lx, ly - 0.28), (lx, ly + 0.28)]

    if attach_box is not None:
        tx, ty, tw, th = attach_box
        # flush against the partner room, plus a few slides along its wall
        for off in (0.0, 0.06, -0.06, 0.12, -0.12):
            candidates += [
                (tx + tw / 2 + w / 2, ty + off),
                (tx - tw / 2 - w / 2, ty + off),
                (tx + off, ty + th / 2 + h / 2),
                (tx + off, ty - th / 2 - h / 2),
            ]
        # coarser jumps for rooms that start far away from their partner
        for r in (0.12, 0.20, 0.30):
            candidates += [(tx - r, ty), (tx + r, ty), (tx, ty - r), (tx, ty + r)]

    if t in (4, 7) and bbox is not None:
        # balcony / door: positions right on the current exterior wall
        x0, y0, x1, y1 = bbox
        for frac in (0.1, 0.3, 0.5, 0.7, 0.9):
            coord_x = x0 + frac * (x1 - x0)
            coord_y = y0 + frac * (y1 - y0)
            candidates += [
                (coord_x, y0 + h / 2 + 0.01),
                (coord_x, y1 - h / 2 - 0.01),
                (x0 + w / 2 + 0.01, coord_y),
                (x1 - w / 2 - 0.01, coord_y),
            ]

    return candidates


def _close(a, b):
    return all(abs(x - y) <= 1e-6 + 1e-5 * abs(y) for x, y in zip(a, b))


def _place_one(boxes, i, room_types, original, ids, attach_map, bedroom_ids, living_id):
    current = list(boxes[i])
    best = current
    best_cost = _total_priority_cost(
        boxes, room_types, original, ids, attach_map, bedroom_ids, living_id
    )

    target = attach_map.get(i)
    attach_box = tuple(boxes[target]) if target is not None else None
    living_center = (boxes[living_id][0], boxes[living_id][1]) if living_id is not None else None
    bbox = _layout_bbox(boxes, ids, room_types)

    for cx, cy in _candidate_centers(current, room_types[i], living_center, attach_box, bbox):
        trial = _clamp([cx, cy, current[2], current[3]])
        boxes[i] = trial
        cost = _total_priority_cost(
            boxes, room_types, original, ids, attach_map, bedroom_ids, living_id
        )
        if cost < best_cost:
            best_cost = cost
            best = trial

    boxes[i] = best
    return not _close(best, current)


def _collision_mover(room_types, boxes, i, j):
    """The lower-priority room of a colliding pair moves; ties go to the
    smaller room, then the lower index."""
    pi, pj = _priority(room_types[i]), _priority(room_types[j])
    if pi != pj:
        return i if pi < pj else j
    ai, aj = _room_area(boxes, i), _room_area(boxes, j)
    if ai != aj:
        return i if ai < aj else j
    return i if i < j else j


def _validity_reason(boxes, i, room_types, ids, attach_map,
                     touch_tolerance=0.02, exterior_tolerance=0.02):
    """Why room i needs to move, or None if it is fine where it is."""
    b = boxes[i]
    for j in ids:
        if j != i:
            ow, oh = _overlap(b, boxes[j])
            if ow > 1e-5 and oh > 1e-5:
                return "collision"

    t = int(room_types[i])
    cx, cy = b[0], b[1]
    x0, y0, x1, y1 = _layout_bbox(boxes, ids, room_types)
    edge = min(cx - x0, cy - y0, x1 - cx, y1 - cy)

    if t == 7 and edge > _exterior_tolerance(t, exterior_tolerance):
        return "front_door_not_on_exterior_wall"
    if t == 4 and edge > _exterior_tolerance(t, exterior_tolerance):
        return "balcony_not_on_exterior_wall"

    target = attach_map.get(i)
    if target is not None and _gap_to_room(boxes, i, target) > touch_tolerance:
        return "required_adjacency_not_satisfied"
    return None


def validate_layout(boxes, room_types, ids, attach_map):
    """Checklist for a solved layout: {check_name: passed}."""
    boxes = _as_lists(boxes)
    room_types = [int(t) for t in room_types]
    checks = {"no_staircase": not any(room_types[i] == 6 for i in ids)}

    collision_free = True
    for p in range(len(ids)):
        for q in range(p + 1, len(ids)):
            ow, oh = _overlap(boxes[ids[p]], boxes[ids[q]])
            if ow > 1e-5 and oh > 1e-5:
                collision_free = False
    checks["no_overlaps"] = collision_free

    x0, y0, x1, y1 = _layout_bbox(boxes, ids, room_types)
    doors = [i for i in ids if room_types[i] == 7]
    living = [i for i in ids if room_types[i] == 3]
    living_id = living[0] if living else None
    kitchens = [i for i in ids if room_types[i] == 2]
    balconies = [i for i in ids if room_types[i] == 4]
    baths = [i for i in ids if room_types[i] == 1]

    def edge_dist(i):
        cx, cy = boxes[i][0], boxes[i][1]
        return min(cx - x0, cy - y0, x1 - cx, y1 - cy)

    checks["front_door_on_exterior"] = all(edge_dist(d) <= 0.05 for d in doors)
    checks["front_door_near_living"] = living_id is None or all(
        _gap_to_room(boxes, d, living_id) <= 0.03 for d in doors
    )
    checks["kitchen_adjacent_to_living"] = living_id is None or all(
        _gap_to_room(boxes, k, living_id) <= 0.03 for k in kitchens
    )
    checks["balconies_on_exterior"] = all(edge_dist(b) <= 0.14 for b in balconies)
    checks["ensuite_bathrooms_adjacent"] = all(
        _gap_to_room(boxes, b, attach_map[b]) <= 0.03
        for b in baths
        if attach_map.get(b) is not None and room_types[attach_map[b]] == 0
    )
    checks["living_room_not_oversized"] = (
        living_id is None or _room_area(boxes, living_id) <= 0.5
    )
    return checks


def _enforce_exterior(boxes, room_types, ids, attach_map=None):
    """Snap a balcony / front door that drifted inwards back onto the
    exterior wall nearest its partner room - only if that doesn't create
    a collision it didn't already have."""
    x0, y0, x1, y1 = _layout_bbox(boxes, ids, room_types)

    for i in ids:
        t = int(room_types[i])
        if t not in (4, 7):
            continue
        cx, cy, w, h = boxes[i]
        edge = min(cx - x0, cy - y0, x1 - cx, y1 - cy)
        if edge <= _exterior_tolerance(t):
            continue

        ref_x, ref_y = cx, cy
        target = attach_map.get(i) if attach_map else None
        if target is not None:
            ref_x, ref_y = boxes[target][0], boxes[target][1]

        current = boxes[i]
        current_hard = _hard_violation_cost(boxes, i, ids)
        best = best_key = None
        for x, y in (
            (cx, y0 + h / 2 + 0.01),
            (cx, y1 - h / 2 - 0.01),
            (x0 + w / 2 + 0.01, cy),
            (x1 - w / 2 - 0.01, cy),
        ):
            trial = _clamp([x, y, w, h])
            boxes[i] = trial
            hard = _hard_violation_cost(boxes, i, ids)
            boxes[i] = current
            if hard > current_hard + 1e-9:
                continue
            dist = (x - ref_x) ** 2 + (y - ref_y) ** 2
            if best_key is None or dist < best_key:
                best_key, best = dist, trial
        if best is not None:
            boxes[i] = best

    for i in range(len(boxes)):
        boxes[i] = _clamp(boxes[i])


# ------------------------------------------------------------
# Solver
# ------------------------------------------------------------

def solve_boxes(prediction, room_types, ids=None, iterations=70, margin=0.008):
    """Solve one plan given as plain lists.

    prediction: list of [cx, cy, w, h]; room_types: list of type ids;
    ids: indices of real rooms (default: all). Returns (boxes, move_log).
    """
    room_types = [int(t) for t in room_types]
    original = [_clamp(list(map(float, b))) for b in prediction]
    boxes = [list(b) for b in original]
    ids = list(range(len(boxes))) if ids is None else list(ids)
    if not ids:
        return boxes, []

    # only repair near-zero or absurdly large boxes
    for i in ids:
        t = room_types[i]
        area = max(boxes[i][2] * boxes[i][3], 1e-6)
        lo, hi = SIZE_RANGES.get(t, (0.02, 0.30))
        if area < lo * 0.3 or area > hi * 2.0:
            boxes[i] = _resize_box(boxes[i], t)

    bedroom_ids = [i for i in ids if room_types[i] == 0]
    living_ids = [i for i in ids if room_types[i] == 3]
    living_id = max(living_ids, key=lambda i: _room_area(boxes, i)) if living_ids else None

    attach_map = build_attach_map(boxes, room_types, ids)
    _enforce_exterior(boxes, room_types, ids, attach_map)

    ids.sort(key=lambda i: (-_priority(room_types[i]), -_room_area(boxes, i)))
    move_log = []

    def log(i, reason, before):
        move_log.append({
            "room_index": i,
            "type": ROOM_NAMES.get(room_types[i], "?"),
            "reason": reason,
            "displacement": _distance(before, boxes[i]),
        })

    for _ in range(iterations):
        changed = False

        for i in ids:
            reason = _validity_reason(boxes, i, room_types, ids, attach_map)
            if reason is None:
                continue
            before = list(boxes[i])
            if _place_one(boxes, i, room_types, original, ids, attach_map, bedroom_ids, living_id):
                changed = True
                log(i, reason, before)

        _enforce_exterior(boxes, room_types, ids, attach_map)

        # Safety net for pairs the search above couldn't separate: push the
        # lower-priority room flush against the other one.
        for p in range(len(ids)):
            for q in range(p + 1, len(ids)):
                i, j = ids[p], ids[q]
                ow, oh = _overlap(boxes[i], boxes[j])
                if ow <= 1e-5 or oh <= 1e-5:
                    continue

                mover = _collision_mover(room_types, boxes, i, j)
                anchor = i if mover == j else j
                mx, my, mw, mh = boxes[mover]
                ax, ay, aw, ah = boxes[anchor]

                before = list(boxes[mover])
                best = before
                best_cost = _total_priority_cost(
                    boxes, room_types, original, ids, attach_map, bedroom_ids, living_id
                )
                for x, y in (
                    (ax - aw / 2 - mw / 2 - margin, my),
                    (ax + aw / 2 + mw / 2 + margin, my),
                    (mx, ay - ah / 2 - mh / 2 - margin),
                    (mx, ay + ah / 2 + mh / 2 + margin),
                ):
                    trial = _clamp([x, y, mw, mh])
                    boxes[mover] = trial
                    c = _total_priority_cost(
                        boxes, room_types, original, ids, attach_map, bedroom_ids, living_id
                    )
                    if c < best_cost:
                        best_cost, best = c, trial
                boxes[mover] = best

                if not _close(best, before):
                    changed = True
                    log(mover, "collision", before)

        if not changed:
            break

    return boxes, move_log


# ------------------------------------------------------------
# Tensor entry points (batch API used by the training scripts)
# ------------------------------------------------------------

def _as_lists(boxes):
    if hasattr(boxes, "tolist"):
        return boxes.tolist()
    return [list(map(float, b)) for b in boxes]


def refine_single_layout(prediction, room_types, mask, iterations=70, margin=0.008,
                         return_log=False):
    import torch

    mask_list = [bool(m) for m in mask.tolist()]
    ids = [i for i, m in enumerate(mask_list) if m]
    boxes, move_log = solve_boxes(
        prediction.detach().tolist(), room_types.tolist(), ids, iterations, margin
    )
    out = torch.tensor(boxes, dtype=prediction.dtype, device=prediction.device)
    out = out * torch.tensor(mask_list, dtype=out.dtype, device=out.device).unsqueeze(-1)
    return (out, move_log) if return_log else out


def refine_layout(prediction, room_types, mask, iterations=70, margin=0.008,
                  return_log=False):
    import torch

    results, logs = [], []
    for b in range(prediction.shape[0]):
        boxes, log = refine_single_layout(
            prediction[b], room_types[b], mask[b], iterations, margin, return_log=True
        )
        results.append(boxes)
        logs.append(log)
    stacked = torch.stack(results, dim=0)
    return (stacked, logs) if return_log else stacked


# ------------------------------------------------------------
# Metrics
# ------------------------------------------------------------

def overlap_rate(boxes, ids=None):
    """Fraction of room pairs that overlap."""
    boxes = _as_lists(boxes)
    ids = list(range(len(boxes))) if ids is None else ids
    total = bad = 0
    for p in range(len(ids)):
        for q in range(p + 1, len(ids)):
            total += 1
            ow, oh = _overlap(boxes[ids[p]], boxes[ids[q]])
            bad += int(ow > 1e-5 and oh > 1e-5)
    return bad / max(total, 1)


def collision_rate(prediction, mask):
    total = bad = 0
    pred = _as_lists(prediction)
    mask = mask.tolist() if hasattr(mask, "tolist") else mask
    for b in range(len(pred)):
        ids = [i for i in range(len(pred[b])) if bool(mask[b][i])]
        for p in range(len(ids)):
            for q in range(p + 1, len(ids)):
                total += 1
                ow, oh = _overlap(pred[b][ids[p]], pred[b][ids[q]])
                bad += int(ow > 1e-5 and oh > 1e-5)
    return bad / max(total, 1)


def boundary_violation_rate(prediction, mask):
    total = bad = 0
    pred = _as_lists(prediction)
    mask = mask.tolist() if hasattr(mask, "tolist") else mask
    for b in range(len(pred)):
        for i in range(len(pred[b])):
            if not bool(mask[b][i]):
                continue
            total += 1
            cx, cy, w, h = pred[b][i]
            bad += int(
                cx - w / 2 < -1e-5 or cy - h / 2 < -1e-5
                or cx + w / 2 > 1.00001 or cy + h / 2 > 1.00001
            )
    return bad / max(total, 1)
