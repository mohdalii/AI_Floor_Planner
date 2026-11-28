"""
Walls, doors and windows for a layout of rectangular rooms.

Everything is computed once here, in metres with the origin at the
front-left corner of the plot (y grows away from the road), so the PNG
renderer, the DXF exporter and the web viewer all draw exactly the same
geometry.

Walls follow the rooms. A stretch of a room's edge with another room on
the other side is an interior wall, centred on the line between them. A
stretch with no room on the other side - the plot boundary, an open part
of the plot, the car parking - is an outside wall, built inside the room.
The rooms don't have to fill a rectangle: the generator leaves parts of
the plot open, and the plan editor accepts any arrangement of rooms.
"""

import math

from .standards import (
    DOOR_CORNER_CLEARANCE, DOOR_WIDTH, EXTERIOR_WALL, INTERIOR_WALL, RAILING, WINDOW_WIDTH,
)

EPS = 1e-6

# Parts of the plot that are not rooms: no walls of their own.
OUTDOOR = ("open", "parking")
# Covered but open spaces: railings where they face outside, and the walls
# between them and the house are outside walls.
RAILED = ("balcony", "sitout")
STEPS_WIDTH = 1.2   # gap in the sit-out's railing for the steps


def shared_segment(a, b):
    """(orientation, coord, start, end) of the wall rooms a and b share."""
    ax0, ay0, ax1, ay1 = a
    bx0, by0, bx1, by1 = b
    if abs(ax1 - bx0) < EPS or abs(bx1 - ax0) < EPS:
        x = ax1 if abs(ax1 - bx0) < EPS else ax0
        s, e = max(ay0, by0), min(ay1, by1)
        if e - s > EPS:
            return ("v", x, s, e)
    if abs(ay1 - by0) < EPS or abs(by1 - ay0) < EPS:
        y = ay1 if abs(ay1 - by0) < EPS else ay0
        s, e = max(ax0, bx0), min(ax1, bx1)
        if e - s > EPS:
            return ("h", y, s, e)
    return None


def _merge(intervals):
    merged = []
    for s, e in sorted(intervals):
        if merged and s <= merged[-1][1] + EPS:
            merged[-1][1] = max(merged[-1][1], e)
        else:
            merged.append([s, e])
    return merged


class Geometry:
    def __init__(self, width, depth, rects, kinds):
        self.width = width          # the plot (or the frame the plan was laid out in)
        self.depth = depth
        self.rects = rects          # leaf -> (x0, y0, x1, y1)
        self.kinds = kinds          # leaf -> kind ("passage", "open", "parking", room types)
        self.rooms = [leaf for leaf in rects if kinds[leaf] not in OUTDOOR]
        self.cuts = {}              # (orientation, coord) -> [(start, end)] door and window gaps
        self.doors = []
        self.windows = []
        self._parts = {}

    # -- what is on the other side of each wall --------------------------

    def on_boundary(self, orientation, coord):
        limit = self.width if orientation == "v" else self.depth
        return coord < EPS or coord > limit - EPS

    def edge_parts(self, leaf):
        """A room's edges split into stretches: (orientation, coord, start,
        end, inward, other). inward is +1 when the room lies on the
        higher-coordinate side of the line; other is the room across the
        line, or None where the stretch faces outside."""
        cached = self._parts.get(leaf)
        if cached is not None:
            return cached
        x0, y0, x1, y1 = self.rects[leaf]
        parts = []
        for orientation, coord, s, e, inward in (("v", x0, y0, y1, 1), ("v", x1, y0, y1, -1),
                                                 ("h", y0, x0, x1, 1), ("h", y1, x0, x1, -1)):
            covered = []
            for other in self.rooms:
                if other == leaf:
                    continue
                ox0, oy0, ox1, oy1 = self.rects[other]
                if orientation == "v":
                    edge, lo, hi = (ox1 if inward > 0 else ox0), oy0, oy1
                else:
                    edge, lo, hi = (oy1 if inward > 0 else oy0), ox0, ox1
                if abs(edge - coord) < EPS:
                    a, b = max(s, lo), min(e, hi)
                    if b - a > EPS:
                        covered.append((a, b, other))
            covered.sort()
            cursor = s
            for a, b, other in covered:
                if a > cursor + EPS:
                    parts.append((orientation, coord, cursor, a, inward, None))
                if b > cursor + EPS:
                    parts.append((orientation, coord, max(a, cursor), b, inward, other))
                    cursor = b
            if e > cursor + EPS:
                parts.append((orientation, coord, cursor, e, inward, None))
        self._parts[leaf] = parts
        return parts

    def outside_parts(self, leaf):
        """Stretches of a room's edges that face outside."""
        return [p for p in self.edge_parts(leaf) if p[5] is None]

    def exterior_sides(self, leaf):
        """Outside stretches as (orientation, coord, start, end)."""
        return [(o, c, s, e) for o, c, s, e, _, _ in self.outside_parts(leaf)]

    def _wall_at(self, orientation, coord, start, end):
        """(thickness, outside, inward) of the wall along [start, end] on a
        line; an outside wall lies inside the room, on side `inward`."""
        outside, railed, inward = False, False, None
        for leaf in self.rooms:
            for o, c, s, e, side, other in self.edge_parts(leaf):
                if o != orientation or abs(c - coord) > EPS or min(e, end) - max(s, start) <= EPS:
                    continue
                if other is None:
                    outside, inward = True, side
                    railed = railed or self.kinds[leaf] in RAILED
                elif self.kinds[leaf] in RAILED or self.kinds[other] in RAILED:
                    railed = True
        if outside:
            return (RAILING if railed else EXTERIOR_WALL), True, inward
        return (EXTERIOR_WALL if railed else INTERIOR_WALL), False, None

    def wall_thickness(self, orientation, coord, start, end):
        return self._wall_at(orientation, coord, start, end)[0]

    def opens_out(self, orientation, coord, start, end):
        """Whether a stretch of wall faces outside or onto a balcony or
        sit-out - where a window lets in daylight."""
        thickness, outside, _ = self._wall_at(orientation, coord, start, end)
        return outside or thickness > INTERIOR_WALL + EPS

    def _end_clearance(self, orientation, value, coord):
        """Room a door needs from the end of a wall stretch: more where the
        wall it runs into is an outside wall, built inside the room."""
        perpendicular = "h" if orientation == "v" else "v"
        thickness, outside, _ = self._wall_at(perpendicular, value, coord - 0.01, coord + 0.01)
        return (thickness if outside else thickness / 2) + DOOR_CORNER_CLEARANCE

    def usable(self, orientation, coord, start, end):
        return (start + self._end_clearance(orientation, start, coord),
                end - self._end_clearance(orientation, end, coord))

    def _cut(self, orientation, coord, start, end):
        self.cuts.setdefault((orientation, round(coord, 6)), []).append((start, end))

    # -- doors -----------------------------------------------------------

    def add_door(self, served, parent, kind, reference=None, centred=False, door_type="door"):
        """Door in the wall between `served` and `parent`, swinging into
        `served`. `reference` is a point the door should sit close to."""
        seg = shared_segment(self.rects[served], self.rects[parent])
        if seg is None:
            return None
        orientation, coord, s, e = seg
        u0, u1 = self.usable(orientation, coord, s, e)
        width = min(DOOR_WIDTH.get(kind, 0.9), u1 - u0)
        if width < 0.6:
            return None

        if centred:
            g0 = (u0 + u1) / 2 - width / 2
            hinge_at_start = True
        else:
            if reference is None:
                pr = self.rects[parent]
                reference = ((pr[0] + pr[2]) / 2, (pr[1] + pr[3]) / 2)
            along = reference[1] if orientation == "v" else reference[0]
            hinge_at_start = abs(along - u0) <= abs(along - u1)
            g0 = u0 if hinge_at_start else u1 - width
        return self.door_at(served, parent, orientation, coord, g0, g0 + width, hinge_at_start, door_type)

    def door_at(self, served, parent, orientation, coord, g0, g1, hinge_at_start=True, door_type="door"):
        """A door at an exact place: between g0 and g1 on a wall line,
        swinging into `served` (parent None: from outside)."""
        door = self._door_shape(served, orientation, coord, g0, g1, hinge_at_start, door_type)
        door.update({"room": served, "from": parent})
        self._cut(orientation, coord, g0, g1)
        self.doors.append(door)
        return door

    def _yard_spans(self, part):
        """Where a front wall looks onto the front yard: open ground right in
        front of it that reaches the road."""
        orientation, coord, s, e, inward, _ = part
        if orientation != "h" or inward < 0:
            return []
        spans = []
        for leaf, (x0, y0, x1, y1) in self.rects.items():
            if self.kinds.get(leaf) == "open" and y0 < EPS and abs(y1 - coord) < EPS:
                a, b = max(s, x0), min(e, x1)
                if b - a > EPS:
                    spans.append((a, b))
        return spans

    def _road_parts(self, leaf):
        """Outside stretches of a room, those facing the road first: onto the
        front yard, then on the plot's front edge, then other stretches
        with open ground in front."""
        def rank(part):
            orientation, coord, s, e, inward, _ = part
            yard = sum(b - a for a, b in self._yard_spans(part))
            return (yard, orientation == "h" and coord < EPS, orientation == "h" and inward > 0, e - s)
        return sorted(self.outside_parts(leaf), key=rank, reverse=True)

    def _way_out(self, part, u0, u1):
        """The part of [u0, u1] a way in from the road should use: the
        longest stretch facing the front yard, if the wall has one."""
        spans = self._yard_spans(part)
        if not spans:
            return u0, u1
        a, b = max(spans, key=lambda span: span[1] - span[0])
        return max(u0, a), min(u1, b)

    def add_entrance(self, leaf):
        """Main door into `leaf` from outside, on the side facing the road
        (onto the front yard when there is one)."""
        for part in self._road_parts(leaf):
            orientation, coord, s, e, _, _ = part
            u0, u1 = self._way_out(part, *self.usable(orientation, coord, s, e))
            width = min(DOOR_WIDTH["entrance"], u1 - u0)
            if width < 0.8:
                continue
            if orientation == "h" and coord < EPS:
                # towards the middle of the facade, a little in from the room corner
                middle = self.width / 2
                if abs(middle - u0) <= abs(middle - u1):
                    g0, hinge_at_start = min(u0 + 0.3, u1 - width), True
                else:
                    g0, hinge_at_start = max(u1 - 0.3 - width, u0), False
            else:
                g0, hinge_at_start = (u0 + u1) / 2 - width / 2, True
            return self.door_at(leaf, None, orientation, coord, g0, g0 + width, hinge_at_start, "entrance")
        return None

    def add_sitout_entry(self, sitout, living):
        """Main door from the sit-out into the hall, and the gap in the
        sit-out's railing for the steps - facing the road, and in line with
        the door where it can be."""
        door = self.add_door(living, sitout, "living", centred=True, door_type="entrance")
        for part in self._road_parts(sitout):
            orientation, coord, s, e, _, _ = part
            u0, u1 = self._way_out(part, s + RAILING, e - RAILING)
            width = min(STEPS_WIDTH, u1 - u0)
            if width < 0.6:
                continue
            in_line = door is not None and door["orientation"] == orientation
            mid = (door["start"] + door["end"]) / 2 if in_line else (u0 + u1) / 2
            g0 = min(max(mid - width / 2, u0), u1 - width)
            self._cut(orientation, coord, g0, g0 + width)
            self.doors.append({
                "type": "opening", "room": sitout, "from": None, "orientation": orientation, "position": coord,
                "start": g0, "end": g0 + width, "width": width, "thickness": RAILING,
            })
            break
        return door

    def add_opening(self, a, b, width=None):
        """Doorless opening between two rooms: along the whole shared wall
        (passage to hall, a removed wall), or `width` wide in the middle of
        it (an arch)."""
        seg = shared_segment(self.rects[a], self.rects[b])
        if seg is None:
            return None
        orientation, coord, s, e = seg
        u0, u1 = self.usable(orientation, coord, s, e)
        if u1 - u0 < 0.6:
            return None
        if width is not None and width < u1 - u0:
            mid = (u0 + u1) / 2
            u0, u1 = mid - width / 2, mid + width / 2
        return self.opening_at(a, b, orientation, coord, u0, u1)

    def opening_at(self, a, b, orientation, coord, start, end):
        door = {
            "type": "opening", "room": a, "from": b, "orientation": orientation,
            "position": coord, "start": start, "end": end, "width": end - start,
            "thickness": self.wall_thickness(orientation, coord, start, end),
        }
        self._cut(orientation, coord, start, end)
        self.doors.append(door)
        return door

    def _door_shape(self, served, orientation, coord, g0, g1, hinge_at_start, door_type):
        thickness, outside, _ = self._wall_at(orientation, coord, g0, g1)
        r = self.rects[served]
        # which side of the line the room being entered is on
        if orientation == "v":
            side = 1.0 if (r[0] + r[2]) / 2 > coord else -1.0
        else:
            side = 1.0 if (r[1] + r[3]) / 2 > coord else -1.0
        face = coord + side * (thickness if outside else thickness / 2)
        width = g1 - g0
        if orientation == "v":
            hy, oy = (g0, g1) if hinge_at_start else (g1, g0)
            hinge, closed = (face, hy), (face, oy)
            leaf = (face + side * width, hy)
        else:
            hx, ox = (g0, g1) if hinge_at_start else (g1, g0)
            hinge, closed = (hx, face), (ox, face)
            leaf = (hx, face + side * width)

        a_leaf = math.degrees(math.atan2(leaf[1] - hinge[1], leaf[0] - hinge[0])) % 360
        a_closed = math.degrees(math.atan2(closed[1] - hinge[1], closed[0] - hinge[0])) % 360
        start = a_leaf if (a_closed - a_leaf) % 360 == 90 else a_closed
        return {
            "type": door_type, "orientation": orientation, "position": coord,
            "start": g0, "end": g1, "width": width, "thickness": thickness,
            "hinge": [hinge[0], hinge[1]], "leaf": [leaf[0], leaf[1]], "closed": [closed[0], closed[1]],
            "swing": [start, start + 90.0], "hinge_at_start": hinge_at_start,
        }

    # -- windows ---------------------------------------------------------

    def _free_intervals(self, orientation, coord, s, e):
        taken = sorted(self.cuts.get((orientation, round(coord, 6)), []))
        free, cursor = [], s
        for a, b in taken:
            if b <= s or a >= e:
                continue
            if a - 0.15 > cursor:
                free.append((cursor, a - 0.15))
            cursor = max(cursor, b + 0.15)
        if cursor < e:
            free.append((cursor, e))
        return free

    def add_window(self, leaf, kind, extra_sides=()):
        """Window on the longest free stretch of outside wall; `extra_sides`
        ((orientation, coord, start, end) - e.g. the wall onto the sit-out)
        are used when there is none."""
        width_wanted = WINDOW_WIDTH.get(kind)
        if width_wanted is None:
            return None
        best = None
        for sides in (self.exterior_sides(leaf), list(extra_sides)):
            for orientation, coord, s, e in sides:
                u0, u1 = self.usable(orientation, coord, s, e)
                for a, b in self._free_intervals(orientation, coord, u0 + 0.1, u1 - 0.1):
                    if b - a >= 0.5 and (best is None or b - a > best[3] - best[2]):
                        best = (orientation, coord, a, b)
            if best is not None:
                break
        if best is None:
            return None
        orientation, coord, a, b = best
        width = min(width_wanted, b - a)
        mid = (a + b) / 2
        return self.window_at(leaf, orientation, coord, mid - width / 2, mid + width / 2)

    def window_at(self, leaf, orientation, coord, w0, w1):
        """A window at an exact place on one of the room's walls (an inside
        wall too: the plan editor allows borrowed light)."""
        thickness, outside, inward = self._wall_at(orientation, coord, w0, w1)
        self._cut(orientation, coord, w0, w1)
        window = {"room": leaf, "orientation": orientation, "position": coord, "start": w0, "end": w1,
                  "width": w1 - w0,
                  "rect": self._wall_rect(orientation, coord, w0, w1,
                                          max(thickness, EXTERIOR_WALL) if outside else thickness,
                                          inward if outside else None)}
        self.windows.append(window)
        return window

    # -- walls -----------------------------------------------------------

    def _wall_rect(self, orientation, coord, s, e, thickness, inward=None):
        """Rectangle of a wall piece: inside the room on side `inward`, or
        centred on the line when inward is None."""
        if inward is None:
            low = coord - thickness / 2
        else:
            low = coord if inward > 0 else coord - thickness
        if orientation == "v":
            return [low, s, thickness, e - s]
        return [s, low, e - s, thickness]

    def clear_rect(self, leaf):
        """Inside faces of a room's walls - its usable floor."""
        x0, y0, x1, y1 = self.rects[leaf]
        if self.kinds[leaf] in OUTDOOR:
            return [x0, y0, x1, y1]
        inset = {("v", 1): 0.0, ("v", -1): 0.0, ("h", 1): 0.0, ("h", -1): 0.0}
        railed = self.kinds[leaf] in RAILED
        for orientation, _, _, _, inward, other in self.edge_parts(leaf):
            if other is None:
                depth = RAILING if railed else EXTERIOR_WALL
            elif railed or self.kinds[other] in RAILED:
                depth = EXTERIOR_WALL / 2
            else:
                depth = INTERIOR_WALL / 2
            inset[(orientation, inward)] = max(inset[(orientation, inward)], depth)
        return [x0 + inset[("v", 1)], y0 + inset[("h", 1)], x1 - inset[("v", -1)], y1 - inset[("h", -1)]]

    def walls(self):
        """Wall pieces as rectangles, with door and window gaps cut out."""
        pieces = {}   # (kind, orientation, coord, inward, thickness) -> [(start, end)]
        for leaf in self.rooms:
            railed = self.kinds[leaf] in RAILED
            for orientation, coord, s, e, inward, other in self.edge_parts(leaf):
                if other is None:
                    key = ("railing" if railed else "exterior", orientation, round(coord, 6), inward,
                           RAILING if railed else EXTERIOR_WALL)
                elif leaf < other:
                    # a wall between two rooms is drawn once, centred on the line
                    open_air = railed or self.kinds[other] in RAILED
                    key = ("exterior" if open_air else "interior", orientation, round(coord, 6), None,
                           EXTERIOR_WALL if open_air else INTERIOR_WALL)
                else:
                    continue
                pieces.setdefault(key, []).append((s, e))

        out = []
        for (kind, orientation, coord, inward, thickness), intervals in pieces.items():
            cuts = sorted(self.cuts.get((orientation, coord), []))
            for s, e in _merge(intervals):
                cursor = s
                for g0, g1 in cuts:
                    if g1 <= cursor or g0 >= e:
                        continue
                    if g0 > cursor + EPS:
                        out.append({"kind": kind, "rect": self._wall_rect(orientation, coord, cursor, g0, thickness, inward)})
                    cursor = max(cursor, g1)
                if e > cursor + EPS:
                    out.append({"kind": kind, "rect": self._wall_rect(orientation, coord, cursor, e, thickness, inward)})
        return out
