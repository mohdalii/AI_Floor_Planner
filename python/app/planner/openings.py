"""
Walls, doors and windows for a solved layout.

Everything is computed once here, in metres with the origin at the
front-left corner of the building (y grows away from the road), so the
PNG renderer, the DXF exporter and the web viewer all draw exactly the
same geometry. Exterior walls sit inside the footprint; interior walls
are centred on the line between two rooms.
"""

import math

from .standards import (
    DOOR_CORNER_CLEARANCE, DOOR_WIDTH, EXTERIOR_WALL, INTERIOR_WALL, RAILING, WINDOW_WIDTH,
)

EPS = 1e-6

# open-air spaces: railings where they meet the outside, and the walls
# between them and the house are outside walls
OPEN_AIR = ("balcony", "sitout")
STEPS_WIDTH = 1.2   # gap in the sit-out's front railing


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


class Geometry:
    def __init__(self, width, depth, rects, kinds):
        self.width = width
        self.depth = depth
        self.rects = rects          # leaf -> (x0, y0, x1, y1)
        self.kinds = kinds          # leaf -> room kind ("passage" for corridors)
        self.cuts = {}              # (orientation, coord) -> [(start, end)]
        self.doors = []
        self.windows = []

    # -- helpers -------------------------------------------------------

    def on_boundary(self, orientation, coord):
        limit = self.width if orientation == "v" else self.depth
        return coord < EPS or coord > limit - EPS

    def wall_thickness(self, orientation, coord, start, end):
        if self.on_boundary(orientation, coord):
            return EXTERIOR_WALL
        # walls onto a balcony or the sit-out are outside walls of the house
        for leaf, r in self.rects.items():
            if self.kinds[leaf] not in OPEN_AIR:
                continue
            if orientation == "v" and (abs(r[0] - coord) < EPS or abs(r[2] - coord) < EPS):
                if min(r[3], end) - max(r[1], start) > EPS:
                    return EXTERIOR_WALL
            if orientation == "h" and (abs(r[1] - coord) < EPS or abs(r[3] - coord) < EPS):
                if min(r[2], end) - max(r[0], start) > EPS:
                    return EXTERIOR_WALL
        return INTERIOR_WALL

    def _end_clearance(self, orientation, value):
        """Clearance needed at a segment end: more where it meets an
        exterior wall."""
        limit = self.depth if orientation == "v" else self.width
        if value < EPS or value > limit - EPS:
            return EXTERIOR_WALL + DOOR_CORNER_CLEARANCE
        return INTERIOR_WALL / 2 + DOOR_CORNER_CLEARANCE

    def usable(self, orientation, start, end):
        return (start + self._end_clearance(orientation, start),
                end - self._end_clearance(orientation, end))

    def _cut(self, orientation, coord, start, end):
        self.cuts.setdefault((orientation, round(coord, 6)), []).append((start, end))

    # -- doors ---------------------------------------------------------

    def add_door(self, served, parent, kind, reference=None, centred=False, door_type="door"):
        """Door in the wall between `served` and `parent`, swinging into
        `served`. `reference` is a point the door should sit close to."""
        seg = shared_segment(self.rects[served], self.rects[parent])
        if seg is None:
            return None
        orientation, coord, s, e = seg
        u0, u1 = self.usable(orientation, s, e)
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
        g1 = g0 + width

        r = self.rects[served]
        center = ((r[0] + r[2]) / 2, (r[1] + r[3]) / 2)
        door = self._door_shape(orientation, coord, g0, g1, hinge_at_start, center, door_type)
        door.update({"room": served, "from": parent})
        self._cut(orientation, coord, g0, g1)
        self.doors.append(door)
        return door

    def add_entrance(self, leaf):
        """Main door on the front (y = 0) wall of `leaf`."""
        x0, _, x1, _ = self.rects[leaf]
        u0, u1 = self.usable("h", x0, x1)
        width = min(DOOR_WIDTH["entrance"], u1 - u0)
        if width < 0.8:
            return None
        # towards the middle of the facade, a little in from the room corner
        middle = self.width / 2
        if abs(middle - u0) <= abs(middle - u1):
            g0, hinge_at_start = min(max(u0 + 0.3, u0), u1 - width), True
        else:
            g0, hinge_at_start = max(u1 - 0.3 - width, u0), False
        g1 = g0 + width
        center = ((x0 + x1) / 2, self.depth / 2)
        door = self._door_shape("h", 0.0, g0, g1, hinge_at_start, center, "entrance")
        door.update({"room": leaf, "from": None})
        self._cut("h", 0.0, g0, g1)
        self.doors.append(door)
        return door

    def add_sitout_entry(self, sitout, living):
        """Main door from the sit-out into the hall, and the gap in the
        sit-out's front railing for the steps, in line with the door."""
        door = self.add_door(living, sitout, "living", centred=True, door_type="entrance")
        x0, _, x1, _ = self.rects[sitout]
        u0, u1 = self.usable("h", x0, x1)
        width = min(STEPS_WIDTH, u1 - u0)
        if width < 0.6:
            return door
        mid = (door["start"] + door["end"]) / 2 if door and door["orientation"] == "h" else (x0 + x1) / 2
        g0 = min(max(mid - width / 2, u0), u1 - width)
        self._cut("h", 0.0, g0, g0 + width)
        self.doors.append({
            "type": "opening", "room": sitout, "from": None, "orientation": "h", "position": 0.0,
            "start": g0, "end": g0 + width, "width": width, "thickness": RAILING,
        })
        return door

    def add_opening(self, a, b, width=None):
        """Doorless opening between two rooms: along the whole shared wall
        (passage to hall), or `width` wide in the middle of it (an arch)."""
        seg = shared_segment(self.rects[a], self.rects[b])
        if seg is None:
            return None
        orientation, coord, s, e = seg
        u0, u1 = self.usable(orientation, s, e)
        if u1 - u0 < 0.6:
            return None
        if width is not None and width < u1 - u0:
            mid = (u0 + u1) / 2
            u0, u1 = mid - width / 2, mid + width / 2
        thickness = self.wall_thickness(orientation, coord, s, e)
        door = {
            "type": "opening", "room": a, "from": b, "orientation": orientation,
            "position": coord, "start": u0, "end": u1, "width": u1 - u0,
            "thickness": thickness,
        }
        self._cut(orientation, coord, u0, u1)
        self.doors.append(door)
        return door

    def _door_shape(self, orientation, coord, g0, g1, hinge_at_start, room_center, door_type):
        thickness = self.wall_thickness(orientation, coord, g0, g1)
        width = g1 - g0
        if orientation == "v":
            side = 1.0 if room_center[0] > coord else -1.0
            if self.on_boundary("v", coord):
                face = coord + side * thickness if coord < EPS else coord - thickness
            else:
                face = coord + side * thickness / 2
            hy, oy = (g0, g1) if hinge_at_start else (g1, g0)
            hinge, closed = (face, hy), (face, oy)
            leaf = (face + side * width, hy)
        else:
            side = 1.0 if room_center[1] > coord else -1.0
            if self.on_boundary("h", coord):
                face = coord + thickness if coord < EPS else coord - thickness
            else:
                face = coord + side * thickness / 2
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
            "swing": [start, start + 90.0],
        }

    # -- windows -------------------------------------------------------

    def exterior_sides(self, leaf):
        x0, y0, x1, y1 = self.rects[leaf]
        sides = []
        if y0 < EPS:
            sides.append(("h", 0.0, x0, x1))
        if y1 > self.depth - EPS:
            sides.append(("h", self.depth, x0, x1))
        if x0 < EPS:
            sides.append(("v", 0.0, y0, y1))
        if x1 > self.width - EPS:
            sides.append(("v", self.width, y0, y1))
        return sides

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
        (e.g. the wall onto the sit-out) are used when there is none."""
        width_wanted = WINDOW_WIDTH.get(kind)
        if width_wanted is None:
            return None
        best = None
        for sides in (self.exterior_sides(leaf), list(extra_sides)):
            for orientation, coord, s, e in sides:
                u0, u1 = s + self._end_clearance(orientation, s) + 0.1, e - self._end_clearance(orientation, e) - 0.1
                for a, b in self._free_intervals(orientation, coord, u0, u1):
                    if b - a >= 0.5 and (best is None or b - a > best[3] - best[2]):
                        best = (orientation, coord, a, b)
            if best is not None:
                break
        if best is None:
            return None
        orientation, coord, a, b = best
        width = min(width_wanted, b - a)
        if width < 0.5:
            return None
        mid = (a + b) / 2
        w0, w1 = mid - width / 2, mid + width / 2
        self._cut(orientation, coord, w0, w1)
        window = {"room": leaf, "orientation": orientation, "position": coord,
                  "start": w0, "end": w1, "width": width, "rect": self._wall_rect(orientation, coord, w0, w1, EXTERIOR_WALL)}
        self.windows.append(window)
        return window

    # -- walls ---------------------------------------------------------

    def _wall_rect(self, orientation, coord, s, e, thickness):
        if orientation == "v":
            if coord < EPS:
                x = 0.0
            elif coord > self.width - EPS:
                x = self.width - thickness
            else:
                x = coord - thickness / 2
            return [x, s, thickness, e - s]
        if coord < EPS:
            y = 0.0
        elif coord > self.depth - EPS:
            y = self.depth - thickness
        else:
            y = coord - thickness / 2
        return [s, y, e - s, thickness]

    def walls(self):
        """Wall pieces as rectangles, with door and window gaps cut out."""
        lines = {}
        railings = []
        for leaf, (x0, y0, x1, y1) in self.rects.items():
            open_air = self.kinds[leaf] in OPEN_AIR
            for orientation, coord, s, e in (("v", x0, y0, y1), ("v", x1, y0, y1),
                                             ("h", y0, x0, x1), ("h", y1, x0, x1)):
                if open_air and self.on_boundary(orientation, coord):
                    railings.append((orientation, coord, s, e))
                    continue
                lines.setdefault((orientation, round(coord, 6)), []).append((s, e))

        def gaps_removed(orientation, coord, s, e):
            cuts = sorted(self.cuts.get((orientation, round(coord, 6)), []))
            cursor = s
            for g0, g1 in cuts:
                if g1 <= cursor or g0 >= e:
                    continue
                if g0 > cursor:
                    yield cursor, g0
                cursor = max(cursor, g1)
            if e > cursor:
                yield cursor, e

        pieces = []
        for (orientation, coord), intervals in lines.items():
            intervals.sort()
            merged = [list(intervals[0])]
            for s, e in intervals[1:]:
                if s <= merged[-1][1] + EPS:
                    merged[-1][1] = max(merged[-1][1], e)
                else:
                    merged.append([s, e])
            for s, e in merged:
                pieces += [(orientation, coord, a, b) for a, b in gaps_removed(orientation, coord, s, e)]

        out = []
        for orientation, coord, s, e in pieces:
            if e - s < EPS:
                continue
            thickness = self.wall_thickness(orientation, coord, s, e)
            kind = "exterior" if thickness == EXTERIOR_WALL else "interior"
            # let exterior walls run through the corners
            if self.on_boundary(orientation, coord):
                limit = self.depth if orientation == "v" else self.width
                s = 0.0 if s < EXTERIOR_WALL + EPS else s
                e = limit if e > limit - EXTERIOR_WALL - EPS else e
            out.append({"kind": kind, "rect": self._wall_rect(orientation, coord, s, e, thickness)})
        for orientation, coord, s, e in railings:
            for a, b in gaps_removed(orientation, coord, s, e):
                out.append({"kind": "railing", "rect": self._wall_rect(orientation, coord, a, b, RAILING)})
        return out
