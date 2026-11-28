"""
Scoring a candidate slicing plan.

Lower is better. Hard requirements cost HARD each, so a plan that meets
them always beats one that doesn't:

  - every room can be entered from the right place (bedrooms and the
    common bath from a hall or a passage, the kitchen from the dining
    area, attached baths from a bedroom, a single store room from the
    kitchen, ...)
  - rooms meet the code minimum sizes, measured between wall faces
  - the living room, family hall, bedrooms and kitchen get daylight (a
    window on an outside wall, or a door onto a balcony or the sit-out)
  - balconies are on the outside, the entrance (or the sit-out in front
    of it) has frontage on the road side and every passage connects to
    a hall
  - on a plot with room to spare, the parts left open reach the plot's
    edge, the entrance opens onto a front yard - open ground between it
    and the road - and the car parking is on the road, deep enough for a
    car

"Outside" is the plot boundary or an open part of the plot: a room
beside the front yard can have its entrance and windows there.

Preferences then decide between valid plans: comfortable widths and
proportions, attached baths next to their own bedroom, little passage
area and staying close to the arrangement the model predicted.
"""

import math

from .slicing import CORRIDOR, is_corridor, is_open, layout, leaves
from .standards import (
    CORRIDOR_WIDTH, DOOR_CORNER_CLEARANCE, DOOR_WIDTH, EXTERIOR_WALL, INTERIOR_WALL, RAILING,
)

HARD = 1000.0
EPS = 1e-6

ENTRANCE_FRONTAGE = 1.7      # m of front wall the room behind the entrance needs
PASSAGE_OPENING = 0.9        # m of shared wall for a passage to open into the hall
PASSAGE_CLEAR = 1.0          # m between wall faces (NBC minimum for a corridor)
WINDOW_WALL = 1.4            # m of outside wall a habitable room needs for a window
FIDELITY_WEIGHT = 30.0
CAR_BAY = (2.75, 5.0)        # m, one car (NBC equivalent car space): frontage x depth
OPEN_MIN_WIDTH = 1.0         # m, narrower open strips are of little use
YARD_PULL = 4.0              # per m2 of open ground that is not at the front


def door_need(kind):
    """Shared wall length needed to fit a door for this room type."""
    return DOOR_WIDTH.get(kind, 0.9) + 2 * DOOR_CORNER_CLEARANCE + INTERIOR_WALL


def shared_length(a, b):
    ax0, ay0, ax1, ay1 = a
    bx0, by0, bx1, by1 = b
    if abs(ax1 - bx0) < EPS or abs(bx1 - ax0) < EPS:
        return max(min(ay1, by1) - max(ay0, by0), 0.0)
    if abs(ay1 - by0) < EPS or abs(by1 - ay0) < EPS:
        return max(min(ax1, bx1) - max(ax0, bx0), 0.0)
    return 0.0


def gap(a, b):
    dx = max(a[0] - b[2], b[0] - a[2], 0.0)
    dy = max(a[1] - b[3], b[1] - a[3], 0.0)
    return math.hypot(dx, dy)


def below_shared(r, o):
    """Length of r's bottom edge that o sits right in front of."""
    if abs(o[3] - r[1]) < EPS:
        return max(min(r[2], o[2]) - max(r[0], o[0]), 0.0)
    return 0.0


class Evaluator:
    def __init__(self, spaces, width, depth, corridor_width=CORRIDOR_WIDTH, open_area=0.0):
        self.spaces = spaces
        self.width = width
        self.depth = depth
        self.corridor_width = corridor_width
        self.open_area = open_area   # m2 of the plot left open, shared by the open leaves
        self.targets = {s.idx: s.target for s in spaces}
        self.kind_of = {s.idx: s.kind for s in spaces}

        def first(kind):
            return next((s.idx for s in spaces if s.kind == kind), None)

        self.living = first("living")
        self.dining = first("dining")
        self.family = first("family")
        self.sitout = first("sitout")
        self.parking = first("parking")
        self.cars = next((s.cars for s in spaces if s.kind == "parking"), 0)
        self.bedrooms = [s.idx for s in spaces if s.kind == "bedroom"]
        self.balconies = [s.idx for s in spaces if s.kind == "balcony"]
        # open-air spaces: railings on the outside, outside-grade walls to the house
        self.open_air = self.balconies + ([self.sitout] if self.sitout is not None else [])
        # what the search moves to the front edge now and then: the hall, or
        # the sit-out with the hall behind it
        self.anchor = (self.sitout, self.living) if self.sitout is not None else self.living
        self._cache = {}

    def rects(self, tree):
        targets = self.targets
        opens = [leaf for leaf in leaves(tree) if is_open(leaf)]
        if opens:
            targets = dict(targets)
            for leaf in opens:
                targets[leaf] = self.open_area / len(opens)
        return layout(tree, self.width, self.depth, targets, self.corridor_width)

    def score(self, tree):
        cached = self._cache.get(tree)
        if cached is None:
            cached = self.analyse(tree)["score"]
            self._cache[tree] = cached
        return cached

    # -- geometry helpers ------------------------------------------------

    def exterior_length(self, r):
        x0, y0, x1, y1 = r
        w, h = x1 - x0, y1 - y0
        return ((x0 < EPS) * h + (x1 > self.width - EPS) * h
                + (y0 < EPS) * w + (y1 > self.depth - EPS) * w)

    def front_length(self, r):
        return (r[2] - r[0]) if r[1] < EPS else 0.0

    def outside_length(self, r, outdoor):
        """Wall that faces outside: on the plot boundary or onto open ground."""
        return self.exterior_length(r) + sum(shared_length(r, o) for o in outdoor)

    def frontage(self, r, front_outdoor):
        """Front wall reachable from the road: on the plot's road edge, or
        onto open ground that reaches it."""
        return self.front_length(r) + sum(below_shared(r, o) for o in front_outdoor)

    @staticmethod
    def edge_index(rect_list):
        """Edges of some rectangles indexed by wall line."""
        edges = {}
        for x0, y0, x1, y1 in rect_list:
            for key, span in ((("v", round(x0, 6)), (y0, y1)), (("v", round(x1, 6)), (y0, y1)),
                              (("h", round(y0, 6)), (x0, x1)), (("h", round(y1, 6)), (x0, x1))):
                edges.setdefault(key, []).append(span)
        return edges

    def balcony_edges(self, rects):
        """Balcony and sit-out edges indexed by wall line, for the
        clear-size lookups."""
        edges = {}
        for b in self.open_air:
            x0, y0, x1, y1 = rects[b]
            for key, span in ((("v", round(x0, 6)), (y0, y1)), (("v", round(x1, 6)), (y0, y1)),
                              (("h", round(y0, 6)), (x0, x1)), (("h", round(y1, 6)), (x0, x1))):
                edges.setdefault(key, []).append(span)
        return edges

    def clear_size(self, r, kind, edges, outdoor_edges=None):
        """Width and depth between wall faces - what code minimums apply to.
        Walls onto a balcony are outside walls, so they are thicker; so are
        walls onto open ground, which stand inside the room."""
        x0, y0, x1, y1 = r
        if kind == "parking":
            return x1 - x0, y1 - y0
        balcony = kind in ("balcony", "sitout")
        outer = RAILING if balcony else EXTERIOR_WALL

        def touches(index, orientation, coord, s, e):
            return any(min(b, e) - max(a, s) > EPS for a, b in (index or {}).get((orientation, round(coord, 6)), ()))

        def side(orientation, coord, s, e, boundary):
            if boundary or touches(outdoor_edges, orientation, coord, s, e):
                return outer
            if balcony:
                return EXTERIOR_WALL / 2
            if touches(edges, orientation, coord, s, e):
                return EXTERIOR_WALL / 2
            return INTERIOR_WALL / 2

        w = ((x1 - x0) - side("v", x0, y0, y1, x0 < EPS)
             - side("v", x1, y0, y1, x1 > self.width - EPS))
        h = ((y1 - y0) - side("h", y0, x0, x1, y0 < EPS)
             - side("h", y1, x0, x1, y1 > self.depth - EPS))
        return w, h

    def _options(self, space, corridors, family_ok):
        """(parent, penalty) ways into a room, most preferred first.
        family_ok: the family hall is connected and can serve as a hall."""
        living, dining = self.living, self.dining
        family = [self.family] if family_ok else []
        dining_room = [dining] if dining is not None else []
        kind = space.kind
        if kind == "bedroom":
            return ([(c, 0) for c in corridors] + [(living, 0)] + [(f, 0) for f in family]
                    + [(d, 10) for d in dining_room])
        if kind == "kitchen":
            if dining is not None:
                # with a separate dining room, the kitchen opens onto it
                return [(dining, 0), (living, HARD)] + [(c, HARD) for c in corridors]
            return [(living, 0)] + [(c, HARD) for c in corridors]
        if kind == "bathroom":
            if space.owner is not None:
                others = [b for b in self.bedrooms if b != space.owner]
                return ([(space.owner, 0)] + [(b, 60) for b in others]
                        + [(c, 70) for c in corridors] + [(living, 90)])
            return ([(c, 0) for c in corridors] + [(f, 5) for f in family] + [(living, 10)]
                    + [(d, 15) for d in dining_room])
        if kind == "storage":
            if space.kitchen_store:
                return [(space.owner, 0)]  # the only store room belongs to the kitchen
            return ([(space.owner, 0)] + [(c, 10) for c in corridors] + [(living, 15)]
                    + [(f, 15) for f in family] + [(b, 40) for b in self.bedrooms])
        if kind == "balcony":
            others = [b for b in self.bedrooms if b != space.owner]
            opts = [(space.owner, 0)] + [(b, 30) for b in others]
            if space.owner != living:
                opts.append((living, 30))
            return opts + [(f, 30) for f in family if f != space.owner]
        return []

    # -- scoring ---------------------------------------------------------

    def analyse(self, tree, explain=False):
        rects = self.rects(tree)
        issues = []
        breakdown = {}
        total = 0.0

        def add(cost, term):
            nonlocal total
            total += cost
            if explain and cost:
                breakdown[term] = breakdown.get(term, 0.0) + cost

        def flag(cost, code, term="rules"):
            add(cost, term)
            if explain and cost >= HARD:
                issues.append(code)

        # Passages, the dining room and the family hall count only when they
        # connect to the living room, directly or through each other. They
        # are joined up as a tree grown from the living room: via[x] is the
        # hall or passage x opens onto, so the openings drawn later can never
        # form a loop cut off from the hall.
        corridors = [leaf for leaf in rects if is_corridor(leaf)]
        order = [self.living]
        via = {}
        pending = sorted(corridors) + [h for h in (self.dining, self.family) if h is not None]
        grew = True
        while grew and pending:
            grew = False
            for c in list(pending):
                need = PASSAGE_OPENING if is_corridor(c) else door_need(self.kind_of[c])
                hub = next((h for h in order if shared_length(rects[c], rects[h]) >= need), None)
                if hub is not None:
                    via[c] = hub
                    order.append(c)
                    pending.remove(c)
                    grew = True
        hubs = set(order)
        connected = [c for c in corridors if c in hubs]
        for c in pending:
            if is_corridor(c):
                flag(HARD, f"passage {c - CORRIDOR + 1} not connected")
        family_ok = self.family is not None and self.family in hubs

        # open ground: the plot left open, and the car parking
        opens = [leaf for leaf in rects if is_open(leaf)]
        outdoor = opens + ([self.parking] if self.parking is not None else [])
        outdoor_rects = [rects[o] for o in outdoor]
        front_outdoor = [rects[o] for o in outdoor if rects[o][1] < EPS]
        outdoor_edges = self.edge_index(outdoor_rects) if outdoor else None
        for o in opens:
            x0, y0, x1, y1 = rects[o]
            if not (x0 < EPS or y0 < EPS or x1 > self.width - EPS or y1 > self.depth - EPS):
                flag(HARD, "open space shut in by the house")
            short = min(x1 - x0, y1 - y0)
            if short < OPEN_MIN_WIDTH:
                add(400 + 800 * (OPEN_MIN_WIDTH - short), "open space")
            if y0 > EPS:
                # the plot's spare ground belongs at the front, as the front yard
                add(YARD_PULL * (x1 - x0) * (y1 - y0), "open space")
        # with part of the plot open, the way in is across a front yard:
        # open ground in front of the entrance that reaches the road
        yard = [rects[o] for o in opens if rects[o][1] < EPS]
        if self.parking is not None:
            x0, y0, x1, y1 = rects[self.parking]
            need = CAR_BAY[0] * self.cars
            if y0 > EPS or x1 - x0 < need - EPS:
                flag(HARD + 100 * (y0 + max(need - (x1 - x0), 0.0)), "parking not on the road")
            if y1 - y0 < CAR_BAY[1] - EPS:
                flag(HARD + 300 * (CAR_BAY[1] - (y1 - y0)), "parking too short for a car")
            door_side = self.sitout if self.sitout is not None else self.living
            add(8 * gap(rects[self.parking], rects[door_side]), "parking")

        # sizes, proportions, closeness to the model
        exterior = {}
        edges = self.balcony_edges(rects) if self.balconies else {}
        for space in self.spaces:
            r = rects[space.idx]
            spec = space.spec
            w, h = self.clear_size(r, space.kind, edges, outdoor_edges)
            short, long_ = min(w, h), max(w, h)
            area = max(w, 0.0) * max(h, 0.0)

            if short < spec.min_width - EPS:
                flag(HARD + 600 * (spec.min_width - short), f"{space.name} narrower than the code allows")
            elif short < spec.comfort_width:
                add(60 + 300 * (spec.comfort_width - short), "proportions")
            if area < spec.min_area - EPS:
                flag(HARD + 80 * (spec.min_area - area), f"{space.name} smaller than the code allows")
            aspect = long_ / max(short, 0.1)
            if aspect > spec.max_aspect:
                excess = aspect - spec.max_aspect
                add(40 * excess + 30 * excess * excess, "proportions")
            rect_area = (r[2] - r[0]) * (r[3] - r[1])
            add(15 * ((rect_area - space.target) / space.target) ** 2, "area")

            ext = exterior[space.idx] = self.outside_length(r, outdoor_rects)
            if space.kind == "balcony":
                rw, rh = r[2] - r[0], r[3] - r[1]
                if ext < min(rw, rh) - EPS:
                    flag(HARD, f"{space.name} not on the outside")
                elif ext < 0.8 * max(rw, rh):
                    add(80, "light")
            elif space.kind == "bathroom" and ext < 0.8:
                add(12, "light")
            if space.kind in ("bathroom", "storage") and self.front_length(r) > EPS:
                add(20, "facade")  # keep toilets and stores off the street side

            cx = (r[0] + r[2]) / 2 / self.width
            cy = (r[1] + r[3]) / 2 / self.depth
            mx, my = space.model_center
            add(FIDELITY_WEIGHT * ((cx - mx) ** 2 + (cy - my) ** 2), "model")

        # how each room is entered
        parents = {}
        children = {}
        used = set()
        for space in self.spaces:
            if space.kind in ("living", "sitout", "parking"):
                continue
            if space.kind in ("dining", "family"):
                # entered through the opening that joins it to the halls
                hub = via.get(space.idx)
                allowed = (self.living, self.family) if space.kind == "dining" else tuple(order)
                if hub is None or hub not in allowed:
                    flag(HARD + 30 * gap(rects[space.idx], rects[self.living]), f"{space.name} does not open off a hall")
                    continue
                parents[space.idx] = hub
                children.setdefault(hub, []).append(space.kind)
                used.add(hub)
                add(30 if space.kind == "dining" and hub == self.family else
                    20 if space.kind == "family" and hub == self.dining else 0, "access")
                continue
            r = rects[space.idx]
            need = door_need(space.kind)
            options = self._options(space, connected, family_ok)
            chosen = None
            for parent, penalty in options:
                if shared_length(r, rects[parent]) >= need:
                    chosen = (parent, penalty)
                    break
            if chosen is None:
                guide = min((gap(r, rects[p]) for p, _ in options), default=0.0)
                flag(HARD + 30 * guide, f"{space.name} has no way in")
                continue
            parent, penalty = chosen
            parents[space.idx] = parent
            children.setdefault(parent, []).append(space.kind)
            used.add(parent)
            if penalty >= HARD:
                flag(penalty, f"{space.name} entered from the wrong room")
            else:
                add(penalty, "access")

        for parent, kinds in children.items():
            if parent in self.bedrooms:
                add(150 * max(kinds.count("bathroom") - 1, 0), "access")
            add(40 * max(kinds.count("balcony") - 1, 0), "access")

        def way_in(r):
            """Front wall the entrance can have its door in: onto the front
            yard when part of the plot is open, else on the road side."""
            if opens:
                return sum(below_shared(r, o) for o in yard)
            return self.frontage(r, front_outdoor)

        def miss(r):
            """How far a room is from a way in - guides the search."""
            if not opens:
                return 10 * r[1]
            if not yard:
                return 10 * min(rects[o][1] for o in opens) + 10 * r[1]
            short = ENTRANCE_FRONTAGE - min(way_in(r), ENTRANCE_FRONTAGE)
            return 50 * short + 10 * min(gap(r, o) for o in yard)

        # entrance on the front: through the sit-out into the hall, or
        # straight into the hall (or a passage)
        entrance = None
        if self.sitout is not None:
            sitout, living = rects[self.sitout], rects[self.living]
            entrance = self.sitout
            if way_in(sitout) < ENTRANCE_FRONTAGE:
                flag(HARD + miss(sitout), "no front yard before the sit-out" if opens else "sit-out not on the front")
            if shared_length(sitout, living) >= door_need("living"):
                parents[self.living] = self.sitout
            else:
                flag(HARD + 30 * gap(sitout, living), "sit-out does not open into the hall")
        elif way_in(rects[self.living]) >= ENTRANCE_FRONTAGE:
            entrance = self.living
        else:
            for c in connected:
                if way_in(rects[c]) >= ENTRANCE_FRONTAGE:
                    entrance = c
                    add(20, "access")
                    break
        if entrance is None:
            flag(HARD + miss(rects[self.living]), "no front yard before the entrance" if opens
                 else "no entrance frontage")
        else:
            used.add(entrance)

        # daylight: a window on an outside wall, or a door onto a balcony or
        # the sit-out; a dining room may borrow light from the hall
        lit = {parents[b] for b in self.balconies if b in parents}
        if self.sitout is not None and parents.get(self.living) == self.sitout:
            lit.add(self.living)
        for space in self.spaces:
            if space.kind not in ("living", "bedroom", "kitchen", "family", "dining"):
                continue
            wall = exterior[space.idx]
            if space.idx == entrance:
                wall -= ENTRANCE_FRONTAGE
            if wall < WINDOW_WALL and space.idx not in lit:
                if space.kind == "dining":
                    add(150, "light")
                else:
                    flag(HARD + 100 * (WINDOW_WALL - max(wall, 0.0)), f"{space.name} gets no daylight", "light")

        for c in corridors:
            r = rects[c]
            short = min(r[2] - r[0], r[3] - r[1])
            if short < self.corridor_width - EPS:
                flag(HARD + 600 * (self.corridor_width - short), "passage squeezed")
            clear = min(self.clear_size(r, "passage", edges, outdoor_edges))
            if clear < PASSAGE_CLEAR - EPS:
                # e.g. a passage running along an outside wall loses 230 mm to it
                flag(HARD + 600 * (PASSAGE_CLEAR - clear), "passage narrower than 1.0 m")
            if c not in used and not any(
                c2 in used and shared_length(r, rects[c2]) >= PASSAGE_OPENING for c2 in corridors if c2 != c
            ):
                add(250, "passages")
            add(10 * (r[2] - r[0]) * (r[3] - r[1]), "passages")
            for c2 in corridors:
                # two passages running side by side is one wide passage
                if c2 > c and shared_length(r, rects[c2]) > 2 * self.corridor_width:
                    add(200, "passages")

        return {"score": total, "rects": rects, "parents": parents, "entrance": entrance,
                "hubs": hubs, "via": via, "issues": issues, "breakdown": breakdown}
