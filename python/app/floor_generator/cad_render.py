"""
CAD-style floor plan drawing.

Draws a plan produced by the space planner (app.planner.builder) as a
black-and-white architectural drawing: solid walls, door leaves with
swing arcs, windows, balcony railings, room names with clear sizes in
feet and inches, overall dimension lines and simple furniture. Furniture
is placed per room so that it stays clear of every door swing.
"""

from __future__ import annotations

import io
import math
from pathlib import Path

import matplotlib

matplotlib.use("Agg")

import matplotlib.pyplot as plt  # noqa: E402
from matplotlib.lines import Line2D  # noqa: E402
from matplotlib.patches import Arc, Circle, Ellipse, FancyBboxPatch, Rectangle  # noqa: E402

M_TO_FT = 3.2808399
SQFT = 10.7639
INK = "black"
FURN_FILL = "#f4f4f4"
FURN_LW = 0.8


def draw_car(ax, cx, cy, along_y=True, z=3):
    """A car seen from above, 1.8 m x 4.4 m, nose towards the road."""
    w, h = (1.8, 4.4) if along_y else (4.4, 1.8)
    ax.add_patch(FancyBboxPatch((cx - w / 2 + 0.2, cy - h / 2 + 0.2), w - 0.4, h - 0.4,
                                boxstyle="round,pad=0.2", facecolor="white", edgecolor=INK, lw=0.9, zorder=z))
    if along_y:
        # windscreen and rear window
        ax.plot([cx - 0.7, cx + 0.7], [cy - 0.75, cy - 0.75], color=INK, lw=0.7, zorder=z + 0.1)
        ax.plot([cx - 0.65, cx + 0.65], [cy + 1.1, cy + 1.1], color=INK, lw=0.7, zorder=z + 0.1)
        ax.add_patch(Rectangle((cx - 0.75, cy - 0.75), 1.5, 1.85, fill=False, edgecolor=INK, lw=0.5, zorder=z + 0.1))
    else:
        ax.plot([cx - 0.75, cx - 0.75], [cy - 0.7, cy + 0.7], color=INK, lw=0.7, zorder=z + 0.1)
        ax.plot([cx + 1.1, cx + 1.1], [cy - 0.65, cy + 0.65], color=INK, lw=0.7, zorder=z + 0.1)


def draw_open_spaces(ax, plan, pts_per_m):
    """Open ground left on the plot, and the car parking."""
    for o in plan.get("open_spaces", []):
        x, y, w, h = o["x"], o["y"], o["width"], o["depth"]
        parking = o["type"] == "parking"
        ax.add_patch(Rectangle((x, y), w, h, facecolor="white", edgecolor="#c8c8c8",
                               hatch="xx" if parking else "..", lw=0, zorder=0.4))
        if parking:
            cars = max(o.get("cars") or 1, 1)
            for k in range(cars):
                draw_car(ax, x + w * (k + 0.5) / cars, y + min(h, 5.5) / 2 + 0.05, along_y=True)
        label = "CAR PARKING" if parking else "OPEN"
        fs = _fit_fontsize(label, w, h, pts_per_m, 8, 4.0, height_frac=0.3, char_w=0.7)
        if min(w, h) > 0.8:
            ty = y + 0.3 if parking else y + h / 2   # the parking's name by the road, clear of the car
            ax.text(x + w / 2, ty, label, ha="center", va="center", fontsize=fs, fontweight="bold",
                    color="#555555", zorder=8, rotation=90 if h > w * 1.8 and not parking else 0)


def entry_door(plan):
    """Where you walk in from the road: the steps through the sit-out's
    railing, or the main door when there is no sit-out - not a side door
    added in the plan editor, even one in the front wall."""
    doors = plan["doors"]
    types = {r["id"]: r["type"] for r in plan.get("rooms", [])}
    outside = [d for d in doors if d.get("from") == "outside"]
    tests = (
        lambda d: d in outside and types.get(d["room"]) == "sitout",
        lambda d: d in outside and d["type"] == "entrance",
        lambda d: d["type"] == "entrance",
        lambda d: d in outside and d["orientation"] == "h" and abs(d["position"]) < 1e-6,
    )
    for test in tests:
        door = next((d for d in doors if test(d)), None)
        if door is not None:
            return door
    return None


def feet_inches(m):
    total_in = round(m * M_TO_FT * 12.0)
    feet, inches = divmod(total_in, 12)
    return f"{feet}'-{inches}\""


def _fit_fontsize(text, box_w, box_h, pts_per_m, max_fs, min_fs, frac_w=0.86, height_frac=1.0, char_w=0.62):
    if not text:
        return min_fs
    fs_w = (box_w * frac_w * pts_per_m) / max(1, len(text)) / char_w
    fs_h = box_h * height_frac * pts_per_m
    return max(min_fs, min(max_fs, fs_w, fs_h))


# --------------------------------------------------------------------------
# Furniture placement
# --------------------------------------------------------------------------

def _overlaps(a, b):
    return min(a[2], b[2]) - max(a[0], b[0]) > 1e-6 and min(a[3], b[3]) - max(a[1], b[1]) > 1e-6


def _door_keepouts(plan):
    """Squares swept by door leaves, plus a strip in front of openings."""
    zones = []
    for d in plan["doors"]:
        if d["type"] == "opening":
            continue
        xs = [d["hinge"][0], d["leaf"][0], d["closed"][0]]
        ys = [d["hinge"][1], d["leaf"][1], d["closed"][1]]
        zones.append((min(xs) - 0.1, min(ys) - 0.1, max(xs) + 0.1, max(ys) + 0.1))
    return zones


def _free(rect, room, keepouts, taken):
    x0, y0, x1, y1 = room
    if rect[0] < x0 - 1e-6 or rect[1] < y0 - 1e-6 or rect[2] > x1 + 1e-6 or rect[3] > y1 + 1e-6:
        return False
    return not any(_overlaps(rect, k) for k in keepouts) and not any(_overlaps(rect, t) for t in taken)


def _along_wall(room, side, length, depth, offset_frac=0.5, gap=0.05):
    """Rectangle of length x depth placed against one wall of the room."""
    x0, y0, x1, y1 = room
    if side in ("bottom", "top"):
        span = x1 - x0 - 2 * gap - length
        if span < -1e-6:
            return None
        sx = x0 + gap + max(span, 0) * offset_frac
        if side == "bottom":
            return (sx, y0 + gap, sx + length, y0 + gap + depth)
        return (sx, y1 - gap - depth, sx + length, y1 - gap)
    span = y1 - y0 - 2 * gap - length
    if span < -1e-6:
        return None
    sy = y0 + gap + max(span, 0) * offset_frac
    if side == "left":
        return (x0 + gap, sy, x0 + gap + depth, sy + length)
    return (x1 - gap - depth, sy, x1 - gap, sy + length)


def _door_sides(room, plan, room_id):
    """Which walls of the room have its doors on them."""
    x0, y0, x1, y1 = room
    sides = set()
    for d in plan["doors"]:
        if room_id not in (d["room"], d["from"]):
            continue
        p = d["position"]
        if d["orientation"] == "h":
            sides.add("bottom" if abs(p - y0) < abs(p - y1) else "top")
        else:
            sides.add("left" if abs(p - x0) < abs(p - x1) else "right")
    return sides


OPPOSITE = {"top": "bottom", "bottom": "top", "left": "right", "right": "left"}


def _wall_order(sides_with_doors):
    order = []
    for s in sides_with_doors:
        if OPPOSITE[s] not in sides_with_doors:
            order.append(OPPOSITE[s])
    for s in ("top", "left", "right", "bottom"):
        if s not in order and s not in sides_with_doors:
            order.append(s)
    for s in ("top", "left", "right", "bottom"):
        if s not in order:
            order.append(s)
    return order


def _draw_rect(ax, r, fill=FURN_FILL, lw=FURN_LW, z=3):
    ax.add_patch(Rectangle((r[0], r[1]), r[2] - r[0], r[3] - r[1],
                           facecolor=fill, edgecolor=INK, lw=lw, zorder=z))


def _bed(ax, room, walls, keepouts, master):
    bw, bl = (1.6, 2.0) if master else (1.35, 1.95)
    for side in walls:
        for frac in (0.5, 0.2, 0.8):
            vertical = side in ("top", "bottom")
            r = _along_wall(room, side, bw, bl, frac)
            if r is None or not _free(r, room, keepouts, []):
                continue
            # leave walking space at the foot of the bed
            foot = (room[3] - room[1]) if vertical else (room[2] - room[0])
            if foot - bl < 0.55:
                continue
            _draw_rect(ax, r)
            x0, y0, x1, y1 = r
            if side == "top":
                pil = [(x0 + 0.08, y1 - 0.38, (x1 - x0) / 2 - 0.12, 0.28), ((x0 + x1) / 2 + 0.04, y1 - 0.38, (x1 - x0) / 2 - 0.12, 0.28)]
                fold = ("h", y0 + (y1 - y0) * 0.4)
            elif side == "bottom":
                pil = [(x0 + 0.08, y0 + 0.1, (x1 - x0) / 2 - 0.12, 0.28), ((x0 + x1) / 2 + 0.04, y0 + 0.1, (x1 - x0) / 2 - 0.12, 0.28)]
                fold = ("h", y0 + (y1 - y0) * 0.6)
            elif side == "left":
                pil = [(x0 + 0.1, y0 + 0.08, 0.28, (y1 - y0) / 2 - 0.12), (x0 + 0.1, (y0 + y1) / 2 + 0.04, 0.28, (y1 - y0) / 2 - 0.12)]
                fold = ("v", x0 + (x1 - x0) * 0.6)
            else:
                pil = [(x1 - 0.38, y0 + 0.08, 0.28, (y1 - y0) / 2 - 0.12), (x1 - 0.38, (y0 + y1) / 2 + 0.04, 0.28, (y1 - y0) / 2 - 0.12)]
                fold = ("v", x0 + (x1 - x0) * 0.4)
            for px, py, pw, ph in pil:
                ax.add_patch(Rectangle((px, py), pw, ph, facecolor="white", edgecolor=INK, lw=0.6, zorder=3.2))
            if fold[0] == "h":
                ax.plot([x0, x1], [fold[1], fold[1]], color=INK, lw=0.6, zorder=3.2)
            else:
                ax.plot([fold[1], fold[1]], [y0, y1], color=INK, lw=0.6, zorder=3.2)
            # bedside table
            if vertical:
                nx0 = x1 + 0.08
                ny = y1 - 0.45 if side == "top" else y0
                t = (nx0, ny, nx0 + 0.45, ny + 0.45)
            else:
                ny0 = y1 + 0.08
                nx = x0 if side == "left" else x1 - 0.45
                t = (nx, ny0, nx + 0.45, ny0 + 0.45)
            if _free(t, room, keepouts, [r]):
                _draw_rect(ax, t, fill="white", lw=0.6)
            return r
    return None


def _wardrobe(ax, room, walls, keepouts, taken):
    for side in walls[1:]:
        for frac in (0.0, 1.0, 0.5):
            vertical = side in ("top", "bottom")
            r = _along_wall(room, side, 1.5, 0.6, frac)
            if r and _free(r, room, keepouts, taken):
                _draw_rect(ax, r, fill="white")
                x0, y0, x1, y1 = r
                # shutter line parallel to the wall
                if vertical:
                    ax.plot([x0, x1], [(y0 + y1) / 2] * 2, color=INK, lw=0.5, zorder=3.1)
                else:
                    ax.plot([(x0 + x1) / 2] * 2, [y0, y1], color=INK, lw=0.5, zorder=3.1)
                return r
    return None


def _living(ax, room, walls, keepouts, kitchen_center):
    x0, y0, x1, y1 = room
    taken = []
    long_x = (x1 - x0) >= (y1 - y0)
    # dining half is the half closer to the kitchen
    if kitchen_center and (x1 - x0) * (y1 - y0) > 14:
        if long_x:
            mid = (x0 + x1) / 2
            near_low = abs(kitchen_center[0] - x0) < abs(kitchen_center[0] - x1)
            dining = (x0, y0, mid, y1) if near_low else (mid, y0, x1, y1)
            lounge = (mid, y0, x1, y1) if near_low else (x0, y0, mid, y1)
            open_side = "left" if near_low else "right"
        else:
            mid = (y0 + y1) / 2
            near_low = abs(kitchen_center[1] - y0) < abs(kitchen_center[1] - y1)
            dining = (x0, y0, x1, mid) if near_low else (x0, mid, x1, y1)
            lounge = (x0, mid, x1, y1) if near_low else (x0, y0, x1, mid)
            open_side = "bottom" if near_low else "top"
        _dining_table(ax, dining, keepouts, taken)
    else:
        lounge, open_side = room, None

    for side in walls:
        if side == open_side:
            continue  # the sofa goes against a real wall, not the dining side
        vertical = side in ("top", "bottom")
        span = (lounge[2] - lounge[0]) if vertical else (lounge[3] - lounge[1])
        length = min(2.2, span - 0.3)
        if length < 1.4:
            continue
        for frac in (0.5, 0.0, 1.0):
            r = _along_wall(lounge, side, length, 0.85, frac)
            if r is None or not _free(r, room, keepouts, taken):
                continue
            _draw_rect(ax, r)
            sx0, sy0, sx1, sy1 = r
            for k in (1, 2):
                if vertical:
                    xx = sx0 + (sx1 - sx0) * k / 3
                    ax.plot([xx, xx], [sy0, sy1], color=INK, lw=0.5, zorder=3.1)
                else:
                    yy = sy0 + (sy1 - sy0) * k / 3
                    ax.plot([sx0, sx1], [yy, yy], color=INK, lw=0.5, zorder=3.1)
            taken.append(r)
            # coffee table in front of the sofa
            if side == "top":
                t = ((sx0 + sx1) / 2 - 0.5, sy0 - 0.95, (sx0 + sx1) / 2 + 0.5, sy0 - 0.4)
            elif side == "bottom":
                t = ((sx0 + sx1) / 2 - 0.5, sy1 + 0.4, (sx0 + sx1) / 2 + 0.5, sy1 + 0.95)
            elif side == "left":
                t = (sx1 + 0.4, (sy0 + sy1) / 2 - 0.5, sx1 + 0.95, (sy0 + sy1) / 2 + 0.5)
            else:
                t = (sx0 - 0.95, (sy0 + sy1) / 2 - 0.5, sx0 - 0.4, (sy0 + sy1) / 2 + 0.5)
            if _free(t, room, keepouts, taken):
                _draw_rect(ax, t, fill="white")
            return
    return


def _dining_table(ax, area, keepouts, taken):
    x0, y0, x1, y1 = area
    long_x = (x1 - x0) >= (y1 - y0)
    tw, th = (1.5, 0.9) if long_x else (0.9, 1.5)
    if (x1 - x0) < tw + 1.2 or (y1 - y0) < th + 1.2:
        tw, th = (1.2, 0.8) if long_x else (0.8, 1.2)
    for fx, fy in ((0.5, 0.5), (0.5, 0.35), (0.5, 0.65), (0.35, 0.5), (0.65, 0.5), (0.5, 0.25), (0.5, 0.75)):
        cx, cy = x0 + (x1 - x0) * fx, y0 + (y1 - y0) * fy
        outer = (cx - tw / 2 - 0.55, cy - th / 2 - 0.55, cx + tw / 2 + 0.55, cy + th / 2 + 0.55)
        if _free(outer, area, keepouts, taken):
            break
    else:
        return
    table = (cx - tw / 2, cy - th / 2, cx + tw / 2, cy + th / 2)
    _draw_rect(ax, table, fill="white")
    chairs = []
    n = 3 if max(tw, th) >= 1.5 else 2
    for k in range(n):
        if long_x:
            px = table[0] + (k + 0.5) * tw / n - 0.2
            chairs += [(px, table[3] + 0.08, px + 0.4, table[3] + 0.48), (px, table[1] - 0.48, px + 0.4, table[1] - 0.08)]
        else:
            py = table[1] + (k + 0.5) * th / n - 0.2
            chairs += [(table[2] + 0.08, py, table[2] + 0.48, py + 0.4), (table[0] - 0.48, py, table[0] - 0.08, py + 0.4)]
    for c in chairs:
        _draw_rect(ax, c, lw=0.6)
    taken.append(outer)


def _kitchen(ax, room, door_sides, keepouts):
    x0, y0, x1, y1 = room
    sides = sorted(("top", "bottom", "left", "right"),
                   key=lambda s: (s in door_sides, -((x1 - x0) if s in ("top", "bottom") else (y1 - y0))))
    for side in sides:
        vertical = side in ("top", "bottom")
        length = ((x1 - x0) if vertical else (y1 - y0)) - 0.1
        for shrink in (0.0, 0.6, 1.0):
            run = length - shrink
            if run < 1.2:
                break
            for frac in (0.0, 1.0):
                r = _along_wall(room, side, run, 0.6, frac)
                if r is None or not _free(r, room, keepouts, []):
                    continue
                _draw_rect(ax, r)
                cx0, cy0, cx1, cy1 = r
                # hob: four burners near one end, sink near the other
                if vertical:
                    bx, by = cx0 + min(0.45, run * 0.25), (cy0 + cy1) / 2
                    sx, sy, sw, sh = cx1 - min(0.9, run * 0.45), cy0 + 0.12, 0.55, 0.36
                else:
                    bx, by = (cx0 + cx1) / 2, cy0 + min(0.45, run * 0.25)
                    sx, sy, sw, sh = cx0 + 0.12, cy1 - min(0.9, run * 0.45), 0.36, 0.55
                for dx in (-0.12, 0.12):
                    for dy in (-0.12, 0.12):
                        ax.add_patch(Circle((bx + dx, by + dy), 0.07, facecolor="white", edgecolor=INK, lw=0.6, zorder=3.2))
                ax.add_patch(FancyBboxPatch((sx, sy), sw, sh, boxstyle="round,pad=0,rounding_size=0.05",
                                            facecolor="white", edgecolor=INK, lw=0.6, zorder=3.2))
                return


def _bathroom(ax, room, door_sides, keepouts):
    x0, y0, x1, y1 = room
    taken = []
    # WC on a wall without a door, as far from the door as possible
    for side in _wall_order(door_sides):
        for frac in (1.0, 0.0, 0.5):
            vertical = side in ("top", "bottom")
            r = _along_wall(room, side, 0.42, 0.65, frac)
            if r is None or not _free(r, room, keepouts, taken):
                continue
            wx0, wy0, wx1, wy1 = r
            if side == "top":
                tank = (wx0, wy1 - 0.18, wx1, wy1)
                bowl = ((wx0 + wx1) / 2, wy0 + 0.25, wx1 - wx0 - 0.04, 0.42)
            elif side == "bottom":
                tank = (wx0, wy0, wx1, wy0 + 0.18)
                bowl = ((wx0 + wx1) / 2, wy1 - 0.25, wx1 - wx0 - 0.04, 0.42)
            elif side == "left":
                tank = (wx0, wy0, wx0 + 0.18, wy1)
                bowl = (wx1 - 0.25, (wy0 + wy1) / 2, 0.42, wy1 - wy0 - 0.04)
            else:
                tank = (wx1 - 0.18, wy0, wx1, wy1)
                bowl = (wx0 + 0.25, (wy0 + wy1) / 2, 0.42, wy1 - wy0 - 0.04)
            _draw_rect(ax, tank)
            ax.add_patch(Ellipse((bowl[0], bowl[1]), bowl[2], bowl[3], facecolor="white", edgecolor=INK, lw=0.7, zorder=3.1))
            taken.append(r)
            break
        if taken:
            break
    # wash basin
    for side in _wall_order(door_sides)[::-1]:
        for frac in (0.5, 0.0, 1.0):
            vertical = side in ("top", "bottom")
            r = _along_wall(room, side, 0.5, 0.4, frac)
            if r and _free(r, room, keepouts, taken):
                ax.add_patch(FancyBboxPatch((r[0], r[1]), r[2] - r[0], r[3] - r[1],
                                            boxstyle="round,pad=0,rounding_size=0.08",
                                            facecolor="white", edgecolor=INK, lw=0.7, zorder=3.1))
                ax.add_patch(Circle(((r[0] + r[2]) / 2, (r[1] + r[3]) / 2), 0.04, facecolor=INK, zorder=3.2))
                return


def _storage(ax, room, door_sides, keepouts):
    for side in _wall_order(door_sides):
        vertical = side in ("top", "bottom")
        length = ((room[2] - room[0]) if vertical else (room[3] - room[1])) - 0.1
        r = _along_wall(room, side, length, 0.4)
        if r and length > 0.5 and _free(r, room, keepouts, []):
            _draw_rect(ax, r, fill="white", lw=0.7)
            for k in range(1, 4):
                if vertical:
                    xx = r[0] + (r[2] - r[0]) * k / 4
                    ax.plot([xx, xx], [r[1], r[3]], color=INK, lw=0.4, zorder=3.1)
                else:
                    yy = r[1] + (r[3] - r[1]) * k / 4
                    ax.plot([r[0], r[2]], [yy, yy], color=INK, lw=0.4, zorder=3.1)
            return


def _tiles(ax, room, step=0.3):
    x0, y0, x1, y1 = room
    x = x0 + step
    while x < x1 - 1e-6:
        ax.plot([x, x], [y0, y1], color="#d0d0d0", lw=0.3, zorder=1)
        x += step
    y = y0 + step
    while y < y1 - 1e-6:
        ax.plot([x0, x1], [y, y], color="#d0d0d0", lw=0.3, zorder=1)
        y += step


def draw_furniture(ax, plan):
    keepouts = _door_keepouts(plan)
    kitchen = next((r for r in plan["rooms"] if r["type"] == "kitchen"), None)
    kitchen_center = None
    # with a separate dining room the hall only gets the sofa set
    if kitchen and not any(r["type"] == "dining" for r in plan["rooms"]):
        kitchen_center = (kitchen["x"] + kitchen["width"] / 2, kitchen["y"] + kitchen["depth"] / 2)
    for r in plan["rooms"]:
        room = tuple(r["clear"])
        sides = _door_sides(room, plan, r["id"])
        walls = _wall_order(sides)
        if r["type"] == "bedroom":
            bed = _bed(ax, room, walls, keepouts, r["master"])
            _wardrobe(ax, room, walls, keepouts, [bed] if bed else [])
        elif r["type"] == "living":
            _living(ax, room, walls, keepouts, kitchen_center)
        elif r["type"] == "family":
            _living(ax, room, walls, keepouts, None)
        elif r["type"] == "dining":
            _dining_table(ax, room, keepouts, [])
        elif r["type"] == "kitchen":
            _kitchen(ax, room, sides, keepouts)
        elif r["type"] == "bathroom":
            _tiles(ax, room)
            _bathroom(ax, room, sides, keepouts)
        elif r["type"] == "storage":
            _storage(ax, room, sides, keepouts)


# --------------------------------------------------------------------------
# Walls, doors, windows
# --------------------------------------------------------------------------

def draw_walls(ax, plan):
    for wall in plan["walls"]:
        x, y, w, h = wall["rect"]
        if wall["kind"] == "railing":
            ax.add_patch(Rectangle((x, y), w, h, facecolor="white", edgecolor=INK, lw=0.8, zorder=5))
        else:
            ax.add_patch(Rectangle((x, y), w, h, facecolor=INK, edgecolor=INK, lw=0, zorder=5))


def draw_windows(ax, plan):
    for win in plan["windows"]:
        x, y, w, h = win["rect"]
        ax.add_patch(Rectangle((x, y), w, h, facecolor="white", edgecolor=INK, lw=0.8, zorder=6))
        if win["orientation"] == "h":
            ax.plot([x, x + w], [y + h / 2, y + h / 2], color=INK, lw=0.6, zorder=6.1)
        else:
            ax.plot([x + w / 2, x + w / 2], [y, y + h], color=INK, lw=0.6, zorder=6.1)


def draw_doors(ax, plan):
    for d in plan["doors"]:
        if d["type"] == "opening":
            continue
        hx, hy = d["hinge"]
        lx, ly = d["leaf"]
        lw = 1.6 if d["type"] == "entrance" else 1.1
        ax.add_line(Line2D([hx, lx], [hy, ly], color=INK, lw=lw, zorder=6))
        ax.add_patch(Arc((hx, hy), 2 * d["width"], 2 * d["width"], theta1=d["swing"][0],
                         theta2=d["swing"][1], color=INK, lw=0.7, zorder=6))


# --------------------------------------------------------------------------
# Labels and dimensions
# --------------------------------------------------------------------------

def draw_labels(ax, plan, pts_per_m):
    halo = dict(boxstyle="square,pad=0.12", facecolor="white", edgecolor="none", alpha=0.85)
    for r in plan["rooms"]:
        x0, y0, x1, y1 = r["clear"]
        w, h = x1 - x0, y1 - y0
        cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
        label = r["label"].upper()
        size = r["size_label"]
        label_fs = _fit_fontsize(label, w, h, pts_per_m, 11, 4.5, height_frac=0.28, char_w=0.7)
        size_fs = _fit_fontsize(size, w, h, pts_per_m, 8, 4.0, height_frac=0.16)
        show_size = r["type"] != "passage" and w > 0.9 and h > 0.9
        if show_size:
            gap = 1.5 / pts_per_m
            ax.text(cx, cy + gap + label_fs * 0.55 / pts_per_m, label, ha="center", va="center",
                    fontsize=label_fs, fontweight="bold", zorder=8, bbox=halo)
            ax.text(cx, cy - gap - size_fs * 0.55 / pts_per_m, size, ha="center", va="center",
                    fontsize=size_fs, color="#333333", zorder=8, bbox=halo)
        else:
            rot = 90 if h > w * 1.6 else 0
            fs = _fit_fontsize(label, h if rot else w, w if rot else h, pts_per_m, 9, 4.0, height_frac=0.5, char_w=0.7)
            ax.text(cx, cy, label, ha="center", va="center", fontsize=fs, rotation=rot,
                    fontweight="bold", zorder=8, bbox=halo)


def _dim_line(ax, p0, p1, offset, text, tick, fontsize):
    ox, oy = offset
    q0 = (p0[0] + ox, p0[1] + oy)
    q1 = (p1[0] + ox, p1[1] + oy)
    for p, q in ((p0, q0), (p1, q1)):
        ax.add_line(Line2D([p[0], q[0] + ox * 0.15], [p[1], q[1] + oy * 0.15], color="#444444", lw=0.6, zorder=3))
    ax.add_line(Line2D([q0[0], q1[0]], [q0[1], q1[1]], color=INK, lw=0.8, zorder=3))
    dx, dy = q1[0] - q0[0], q1[1] - q0[1]
    length = math.hypot(dx, dy) or 1.0
    ux, uy = dx / length, dy / length
    px, py = -uy, ux
    for qx, qy in (q0, q1):
        ax.add_line(Line2D([qx - (ux - px) * tick / 2, qx + (ux - px) * tick / 2],
                           [qy - (uy - py) * tick / 2, qy + (uy - py) * tick / 2], color=INK, lw=1.2, zorder=4))
    mx, my = (q0[0] + q1[0]) / 2, (q0[1] + q1[1]) / 2
    ax.text(mx + px * tick * 1.8, my + py * tick * 1.8, text, ha="center", va="center",
            fontsize=fontsize, rotation=0 if abs(ux) >= abs(uy) else 90, zorder=4,
            bbox=dict(boxstyle="round,pad=0.15", facecolor="white", edgecolor="none"))


def draw_dimensions(ax, W, D, pts_per_m):
    tick = max(0.08, min(min(W, D) * 0.02, 0.22))
    fs = max(7.5, min(10, pts_per_m * 0.09))
    _dim_line(ax, (0, D), (W, D), (0, 0.75), f"{W:.2f} m  ({feet_inches(W)})", tick, fs)
    _dim_line(ax, (0, 0), (0, D), (-0.75, 0), f"{D:.2f} m  ({feet_inches(D)})", tick, fs)


# --------------------------------------------------------------------------
# Main entry point
# --------------------------------------------------------------------------

def render_plan(plan, output=None, title="FLOOR PLAN", subtitle=None, fmt="png", dpi=200):
    """Draw a plan. Writes to `output` (path) or returns the image bytes."""
    W, D = plan["building"]["width"], plan["building"]["depth"]
    site = plan.get("site")

    left, bottom = -1.6, -1.6
    right, top = W + 0.8, D + 1.6
    if site and site["x"] < 0.01 and site["y"] < 0.01:
        site = None  # the house fills the plot
    if site:
        left = min(left, -site["x"] - 0.6)
        bottom = min(bottom, -site["y"] - 0.8)
        right = max(right, site["width"] - site["x"] + 0.6)
        top = max(top, site["depth"] - site["y"] + 0.6)

    scale = 12.5 / max(right - left, top - bottom)
    fig, ax = plt.subplots(figsize=((right - left) * scale, (top - bottom) * scale))
    pts_per_m = scale * 72.0
    ax.set_xlim(left, right)
    ax.set_ylim(bottom, top)
    ax.set_aspect("equal")
    ax.axis("off")
    fig.patch.set_facecolor("white")

    if site:
        ax.add_patch(Rectangle((-site["x"], -site["y"]), site["width"], site["depth"], fill=False,
                               edgecolor="#555555", lw=1.0, linestyle=(0, (8, 3, 2, 3)), zorder=1))
        ax.text(-site["x"] + 0.15, -site["y"] + site["depth"] - 0.15,
                f"PLOT {site['width']:.2f} m x {site['depth']:.2f} m", ha="left", va="top",
                fontsize=7, color="#555555", zorder=2)
    if plan.get("open_spaces"):
        # the plot boundary: the house no longer fills it
        ax.add_patch(Rectangle((0, 0), W, D, fill=False, edgecolor="#555555", lw=1.0,
                               linestyle=(0, (8, 3, 2, 3)), zorder=1))
        draw_open_spaces(ax, plan, pts_per_m)

    for r in plan["rooms"]:
        if r["type"] == "passage":
            x0, y0, x1, y1 = r["clear"]
            ax.add_patch(Rectangle((x0, y0), x1 - x0, y1 - y0, facecolor="#f2f2f2", edgecolor="none", zorder=0.5))
        elif r["type"] == "balcony":
            x0, y0, x1, y1 = r["clear"]
            ax.add_patch(Rectangle((x0, y0), x1 - x0, y1 - y0, facecolor="white", edgecolor="#bbbbbb",
                                   hatch="////", lw=0, zorder=0.5))
        elif r["type"] == "sitout":
            # paved, covered sit-out
            x0, y0, x1, y1 = r["clear"]
            ax.add_patch(Rectangle((x0, y0), x1 - x0, y1 - y0, facecolor="white", edgecolor="#bbbbbb",
                                   hatch="++", lw=0, zorder=0.5))

    draw_furniture(ax, plan)
    draw_walls(ax, plan)
    draw_windows(ax, plan)
    draw_doors(ax, plan)
    draw_labels(ax, plan, pts_per_m)
    draw_dimensions(ax, W, D, pts_per_m)

    entrance = entry_door(plan)
    if entrance:
        ex = (entrance["start"] + entrance["end"]) / 2
        ax.annotate("ENTRY", xy=(ex, -0.05), xytext=(ex, -0.9), ha="center", va="center", fontsize=8,
                    fontweight="bold", arrowprops=dict(arrowstyle="-|>", color=INK, lw=1.0), zorder=7)

    m = plan["metrics"]
    subtitle = subtitle or (f"Built-up {m['built_up_area']:.1f} m² ({m['built_up_area'] * SQFT:,.0f} sq ft)"
                            f"   ·   Carpet {m['carpet_area']:.1f} m² ({m['carpet_area'] * SQFT:,.0f} sq ft)")
    ax.set_title(f"{title}\n", fontsize=14, fontweight="bold", pad=10)
    ax.text(0.5, 1.0, subtitle, transform=ax.transAxes, ha="center", va="bottom", fontsize=9, color="#333333")

    if output is None:
        buf = io.BytesIO()
        fig.savefig(buf, format=fmt, dpi=dpi, facecolor="white", bbox_inches="tight")
        plt.close(fig)
        return buf.getvalue()
    output = Path(output)
    output.parent.mkdir(parents=True, exist_ok=True)
    fig.savefig(output, dpi=dpi, facecolor="white", bbox_inches="tight")
    plt.close(fig)
    return output
