"""
The room programme handed to the space planner.

Built from the model's room list and the solver's arrangement: one entry
per room with its target size, the room it is entered from, and where
the model placed it. The arrangement is rotated so the front door ends
up on the bottom edge - the planner always puts the entrance on the
front (road) side of the building.
"""

from dataclasses import dataclass

from .standards import SPECS, RoomSpec, living_target

TYPE_NAMES = {0: "bedroom", 1: "bathroom", 2: "kitchen", 3: "living",
              4: "balcony", 5: "storage", 7: "front_door"}


@dataclass
class Space:
    idx: int
    kind: str                 # living, bedroom, kitchen, bathroom, balcony, storage
    name: str                 # unique id, e.g. "bedroom_2"
    label: str                # drawing label
    spec: RoomSpec
    target: float             # m2
    owner: int | None = None  # room it should open from
    model_center: tuple = (0.5, 0.5)
    model_index: int = -1
    master: bool = False


def _front_side(door, bbox):
    cx, cy = door[0], door[1]
    x0, y0, x1, y1 = bbox
    distances = {"bottom": cy - y0, "top": y1 - cy, "left": cx - x0, "right": x1 - cx}
    return min(distances, key=distances.get)


def rotate_box(box, side):
    """Rotate a (cx, cy, w, h) box so that `side` becomes the bottom."""
    cx, cy, w, h = box
    if side == "top":
        return (-cx, -cy, w, h)
    if side == "left":
        return (-cy, cx, h, w)
    if side == "right":
        return (cy, -cx, h, w)
    return (cx, cy, w, h)


def _bbox(items):
    return (min(b[0] - b[2] / 2 for b in items), min(b[1] - b[3] / 2 for b in items),
            max(b[0] + b[2] / 2 for b in items), max(b[1] + b[3] / 2 for b in items))


def front_side(rooms, boxes):
    """Side of the arrangement the front door is on."""
    real = [boxes[i] for i, r in enumerate(rooms) if r["type_id"] != 7]
    doors = [boxes[i] for i, r in enumerate(rooms) if r["type_id"] == 7]
    return _front_side(doors[0], _bbox(real)) if doors and real else "bottom"


def oriented_boxes(rooms, boxes):
    """Room boxes (excluding the door marker) rotated so the entrance is at
    the bottom and rescaled to the unit square. Returns ({room index:
    (x0, y0, x1, y1)}, aspect ratio of the arrangement)."""
    real = [i for i, r in enumerate(rooms) if r["type_id"] != 7]
    side = front_side(rooms, boxes)
    rotated = {i: rotate_box(boxes[i], side) for i in real}
    x0, y0, x1, y1 = _bbox(list(rotated.values()))
    sx, sy = max(x1 - x0, 1e-6), max(y1 - y0, 1e-6)

    out = {}
    for i, (cx, cy, w, h) in rotated.items():
        out[i] = ((cx - w / 2 - x0) / sx, (cy - h / 2 - y0) / sy,
                  (cx + w / 2 - x0) / sx, (cy + h / 2 - y0) / sy)
    return out, sx / sy


def build_program(rooms, boxes, attach_map):
    """rooms: the model's room list; boxes: solved (cx, cy, w, h) boxes;
    attach_map: the solver's house rules (room -> room it belongs to)."""
    placed, aspect = oriented_boxes(rooms, boxes)

    def area(i):
        return boxes[i][2] * boxes[i][3]

    by_type = {}
    for i, r in enumerate(rooms):
        if r["type_id"] != 7:
            by_type.setdefault(TYPE_NAMES[r["type_id"]], []).append(i)

    bedrooms = sorted(by_type.get("bedroom", []), key=lambda i: -area(i))
    n_bed = len(bedrooms)

    order = (by_type.get("living", []) + bedrooms + by_type.get("kitchen", [])
             + by_type.get("bathroom", []) + by_type.get("balcony", [])
             + by_type.get("storage", []))
    space_of = {model_i: k for k, model_i in enumerate(order)}
    living_space = space_of[by_type["living"][0]]

    # Bathrooms: always keep one common bath that guests can reach from the
    # hall; the others are attached to the largest bedrooms, following the
    # solver's pairing where it has one.
    baths = by_type.get("bathroom", [])
    paired = [b for b in baths if attach_map.get(b) is not None
              and rooms[attach_map[b]]["type_id"] == 0]
    paired.sort(key=lambda b: bedrooms.index(attach_map[b]))
    attached = {}
    for b in paired[:max(len(baths) - 1, 0)]:
        attached[b] = attach_map[b]
    free_beds = [i for i in bedrooms if i not in attached.values()]
    for b in baths:
        if len(attached) >= len(baths) - 1 or not free_beds:
            break
        if b not in attached:
            attached[b] = free_beds.pop(0)

    spaces = []
    counts = {}
    for k, i in enumerate(order):
        kind = TYPE_NAMES[rooms[i]["type_id"]]
        counts[kind] = counts.get(kind, 0) + 1
        x0, y0, x1, y1 = placed[i]
        space = Space(
            idx=k, kind=kind, name=f"{kind}_{counts[kind]}", label="",
            spec=SPECS[kind], target=SPECS[kind].target,
            model_center=((x0 + x1) / 2, (y0 + y1) / 2), model_index=i,
        )
        partner = attach_map.get(i)

        if kind == "living":
            space.label = "Living / Dining"
            space.target = living_target(n_bed)
        elif kind == "bedroom":
            space.master = i == bedrooms[0]
            if space.master:
                space.label, space.spec = "Master Bedroom", SPECS["master"]
                space.target = SPECS["master"].target
            else:
                space.label = f"Bedroom {bedrooms.index(i) + 1}"
        elif kind == "kitchen":
            space.label, space.owner = "Kitchen", living_space
            if n_bed >= 3:
                space.target += 1.0
        elif kind == "bathroom":
            if i in attached:
                space.owner = space_of[attached[i]]
                space.label = "Bath"
                space.target = 4.2 if attached[i] == bedrooms[0] else 3.6
            else:
                space.label, space.target = "Common Bath", 3.5
        elif kind == "balcony":
            space.owner = space_of.get(partner, living_space)
            space.label = "Balcony"
            if space.owner == living_space:
                space.target = 4.2
        elif kind == "storage":
            space.owner = space_of.get(partner, living_space)
            space.label = "Store"
        spaces.append(space)

    for kind in ("balcony", "storage"):
        same = [s for s in spaces if s.kind == kind]
        if len(same) > 1:
            for n, s in enumerate(same, 1):
                s.label = f"{s.label} {n}"

    return spaces, aspect
