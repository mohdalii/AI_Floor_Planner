"""
Slicing floor plans.

A slicing plan cuts the building rectangle in two with a straight wall,
then cuts each half again, and so on - a binary tree whose leaves are
rooms. Any such tree fills the rectangle exactly, with no leftover
space, and because every cut is placed according to the area the rooms
on each side need, rooms come out at their target areas. The shape of
the tree decides who ends up next to whom.

Trees are nested tuples so they are cheap to copy, compare and cache:
a leaf is an int (room index, CORRIDOR + k for a passage, OPEN + k for a
part of the plot left open) and a split is (kind, first, second) where
kind is "V" (vertical wall, first = left) or "H" (horizontal wall,
first = bottom). With open leaves the rectangle is the plot, and the
house - every leaf that isn't open - can take any shape inside it.
"""

import math

from .standards import GRID

CORRIDOR = 100
OPEN = 200


def is_corridor(leaf):
    return isinstance(leaf, int) and CORRIDOR <= leaf < OPEN


def is_open(leaf):
    return isinstance(leaf, int) and leaf >= OPEN


def leaves(tree):
    if isinstance(tree, int):
        return [tree]
    return leaves(tree[1]) + leaves(tree[2])


def node_paths(tree, prefix=()):
    """Every node's path from the root (a tuple of 1 = first, 2 = second)."""
    yield prefix
    if not isinstance(tree, int):
        yield from node_paths(tree[1], prefix + (1,))
        yield from node_paths(tree[2], prefix + (2,))


def get(tree, path):
    for step in path:
        tree = tree[step]
    return tree


def replace(tree, path, new):
    if not path:
        return new
    kind, first, second = tree
    if path[0] == 1:
        return (kind, replace(first, path[1:], new), second)
    return (kind, first, replace(second, path[1:], new))


def find(tree, leaf, prefix=()):
    if isinstance(tree, int):
        return prefix if tree == leaf else None
    return find(tree[1], leaf, prefix + (1,)) or find(tree[2], leaf, prefix + (2,))


def remove(tree, leaf):
    """Drop a leaf; its sibling takes the parent's place."""
    path = find(tree, leaf)
    if not path:
        return tree
    parent = get(tree, path[:-1])
    sibling = parent[2] if path[-1] == 1 else parent[1]
    return replace(tree, path[:-1], sibling)


def insert(tree, path, leaf, kind, leaf_first):
    node = get(tree, path)
    new = (kind, leaf, node) if leaf_first else (kind, node, leaf)
    return replace(tree, path, new)


def relabel(tree, mapping):
    if isinstance(tree, int):
        return mapping.get(tree, tree)
    return (tree[0], relabel(tree[1], mapping), relabel(tree[2], mapping))


# ------------------------------------------------------------
# Building a tree from an existing arrangement
# ------------------------------------------------------------

def from_boxes(items):
    """Slicing tree that reproduces an arrangement of rectangles.

    items: list of (leaf, x0, y0, x1, y1). At each level the boxes are
    split along x or y wherever they separate cleanly; when no clean
    cut exists the cut that slices through the least is used.
    """
    if len(items) == 1:
        return items[0][0]

    span_x = max(it[3] for it in items) - min(it[1] for it in items)
    span_y = max(it[4] for it in items) - min(it[2] for it in items)

    best_key = best = None
    for kind, lo, hi, span in (("V", 1, 3, span_x), ("H", 2, 4, span_y)):
        order = sorted(items, key=lambda it: (it[lo] + it[hi]) / 2)
        for k in range(1, len(order)):
            first, second = order[:k], order[k:]
            end = max(it[hi] for it in first)
            start = min(it[lo] for it in second)
            crossing = max(end - start, 0.0) / max(span, 1e-9)
            gap = max(start - end, 0.0) / max(span, 1e-9)
            balance = abs(k - len(order) / 2) / len(order)
            key = (round(crossing, 3), -round(gap, 3), balance)
            if best_key is None or key < best_key:
                best_key, best = key, (kind, first, second)

    kind, first, second = best
    return (kind, from_boxes(first), from_boxes(second))


# ------------------------------------------------------------
# Laying a tree out in a rectangle
# ------------------------------------------------------------

def _annotate(tree, area_of):
    if type(tree) is int:
        return tree, area_of(tree)
    first, a = _annotate(tree[1], area_of)
    second, b = _annotate(tree[2], area_of)
    return (tree[0], first, second, a, b), a + b


def _cut(lo, hi, share, first, second, corridor_width):
    first_corridor = first is not None and is_corridor(first)
    second_corridor = second is not None and is_corridor(second)
    if first_corridor and not second_corridor:
        return min(lo + corridor_width, hi)
    if second_corridor and not first_corridor:
        return max(hi - corridor_width, lo)
    cut = lo + (hi - lo) * share
    if hi - lo > 4 * GRID:
        cut = min(max(round(cut / GRID) * GRID, lo + GRID), hi - GRID)
    return cut


def _place(node, x0, y0, x1, y1, out, corridor_width):
    if type(node) is int:
        out[node] = (x0, y0, x1, y1)
        return
    kind, first, second, a, b = node
    share = a / (a + b) if a + b > 0 else 0.5
    f = first if type(first) is int else None
    s = second if type(second) is int else None
    if kind == "V":
        cut = _cut(x0, x1, share, f, s, corridor_width)
        _place(first, x0, y0, cut, y1, out, corridor_width)
        _place(second, cut, y0, x1, y1, out, corridor_width)
    else:
        cut = _cut(y0, y1, share, f, s, corridor_width)
        _place(first, x0, y0, x1, cut, out, corridor_width)
        _place(second, x0, cut, x1, y1, out, corridor_width)


def layout(tree, width, depth, targets, corridor_width):
    """Rectangles {leaf: (x0, y0, x1, y1)} filling width x depth.

    targets maps room and open leaves to target areas. A corridor always
    takes corridor_width across its cut; its area estimate (needed to size
    the branch it sits in) is refined with a second pass.
    """
    guess = corridor_width * math.sqrt(width * depth) * 0.6
    corridor_area = {}

    def area_of(leaf):
        if is_corridor(leaf):
            return corridor_area.setdefault(leaf, guess)
        return targets[leaf]

    annotated, _ = _annotate(tree, area_of)
    rects = {}
    _place(annotated, 0.0, 0.0, width, depth, rects, corridor_width)
    if corridor_area:
        # second pass with the passages' real areas
        for leaf in corridor_area:
            x0, y0, x1, y1 = rects[leaf]
            corridor_area[leaf] = (x1 - x0) * (y1 - y0)
        annotated, _ = _annotate(tree, area_of)
        rects = {}
        _place(annotated, 0.0, 0.0, width, depth, rects, corridor_width)
    return rects
