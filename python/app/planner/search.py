"""
Simulated annealing over slicing trees.

Starts from the tree extracted from the model's arrangement and keeps
mutating it - swapping two rooms, flipping or mirroring a cut, moving a
room elsewhere in the tree, adding or removing a passage or a piece of
open ground, bringing the hall or the car parking to the road, laying a
front yard before the entrance - accepting
worse plans with a probability that shrinks as the temperature drops.
A final greedy pass makes sure the result is a local optimum; if hard
rules are still broken it widens to every possible relocation of every
room and passage.
"""

import math

from .slicing import (
    CORRIDOR, OPEN, get, insert, is_corridor, is_open, leaves, node_paths, relabel, remove, replace,
)


def _internal_paths(tree):
    return [p for p in node_paths(tree) if not isinstance(get(tree, p), int)]


def front_unit(tree, anchor):
    """The anchor taken out of the tree: the living room, or a sit-out with
    the living room right behind it. Returns (unit, rest of the tree)."""
    if isinstance(anchor, tuple):
        sitout, living = anchor
        return ("H", sitout, living), remove(remove(tree, sitout), living)
    return anchor, remove(tree, anchor)


def _to_front(tree, rng, unit, rest):
    """`unit` along the front of the whole plan, or of a part of it."""
    if rng.random() < 0.5:
        return ("H", unit, rest)
    path = rng.choice(list(node_paths(rest)))
    return replace(rest, path, ("H", unit, get(rest, path)))


def mutate(tree, rng, max_corridors, anchor=None, max_open=0, parking=None):
    """One random edit of the tree. `anchor` (the living room, or the
    sit-out and the living room) and the car parking are now and then
    moved to the front edge, where the entrance and the road are."""
    if anchor is not None and rng.random() < 0.04:
        return _to_front(tree, rng, *front_unit(tree, anchor))
    if parking is not None and rng.random() < 0.04:
        return _to_front(tree, rng, parking, remove(tree, parking))
    if anchor is not None and max_open and rng.random() < 0.04:
        # a piece of open ground right in front of the entrance: a front yard
        opens = [leaf for leaf in leaves(tree) if is_open(leaf)]
        if opens:
            yard = rng.choice(opens)
            unit, rest = front_unit(remove(tree, yard), anchor)
            return _to_front(tree, rng, ("H", yard, unit), rest)

    all_leaves = leaves(tree)
    rooms = [leaf for leaf in all_leaves if not is_corridor(leaf)]
    corridors = [leaf for leaf in all_leaves if is_corridor(leaf)]
    opens = [leaf for leaf in all_leaves if is_open(leaf)]
    move = rng.random()

    if move < 0.30 and len(rooms) >= 2:
        a, b = rng.sample(rooms, 2)
        return relabel(tree, {a: b, b: a})

    if move < 0.58:
        paths = _internal_paths(tree)
        if not paths:
            return None
        path = rng.choice(paths)
        kind, first, second = get(tree, path)
        if move < 0.45:
            return replace(tree, path, ("H" if kind == "V" else "V", first, second))
        return replace(tree, path, (kind, second, first))

    if move < 0.88 and len(all_leaves) >= 2:
        leaf = rng.choice(all_leaves)
        rest = remove(tree, leaf)
        path = rng.choice(list(node_paths(rest)))
        return insert(rest, path, leaf, rng.choice("VH"), rng.random() < 0.5)

    if move < 0.92 and len(corridors) < max_corridors:
        new = CORRIDOR + next(k for k in range(10) if CORRIDOR + k not in corridors)
        path = rng.choice(list(node_paths(tree)))
        return insert(tree, path, new, rng.choice("VH"), rng.random() < 0.5)

    # open ground: split it into another piece, or merge a piece away -
    # while the plot has room to spare there is always at least one
    if move < 0.95 and opens and len(opens) < max_open:
        new = OPEN + next(k for k in range(10) if OPEN + k not in opens)
        path = rng.choice(list(node_paths(tree)))
        return insert(tree, path, new, rng.choice("VH"), rng.random() < 0.5)
    if move < 0.97 and len(opens) > 1:
        return remove(tree, rng.choice(opens))

    if corridors:
        return remove(tree, rng.choice(corridors))
    return None


def anneal(tree, evaluator, rng, iterations, max_corridors, t_start=250.0, t_end=0.5, max_open=0):
    current = best = tree
    current_score = best_score = evaluator.score(tree)
    anchor = getattr(evaluator, "anchor", getattr(evaluator, "living", None))
    parking = getattr(evaluator, "parking", None)
    for step in range(iterations):
        temperature = t_start * (t_end / t_start) ** (step / iterations)
        candidate = mutate(current, rng, max_corridors, anchor, max_open, parking)
        if candidate is None:
            continue
        score = evaluator.score(candidate)
        if score <= current_score or rng.random() < math.exp((current_score - score) / temperature):
            current, current_score = candidate, score
            if score < best_score:
                best, best_score = candidate, score
    return best, best_score


def _relocations(tree, leaf):
    rest = remove(tree, leaf)
    for path in node_paths(rest):
        for kind in ("V", "H"):
            yield insert(rest, path, leaf, kind, True)
            yield insert(rest, path, leaf, kind, False)


def _neighbours(tree, deep=False, max_corridors=2):
    all_leaves = leaves(tree)
    rooms = [leaf for leaf in all_leaves if not is_corridor(leaf)]
    corridors = [leaf for leaf in all_leaves if is_corridor(leaf)]
    opens = [leaf for leaf in all_leaves if is_open(leaf)]
    for leaf in corridors:
        yield remove(tree, leaf)
    if len(opens) > 1:
        for leaf in opens:
            yield remove(tree, leaf)
    for i, a in enumerate(rooms):
        for b in rooms[i + 1:]:
            yield relabel(tree, {a: b, b: a})
    for path in _internal_paths(tree):
        kind, first, second = get(tree, path)
        yield replace(tree, path, ("H" if kind == "V" else "V", first, second))
        yield replace(tree, path, (kind, second, first))
    if deep:
        for leaf in all_leaves:
            yield from _relocations(tree, leaf)
        if len(corridors) < max_corridors:
            new = CORRIDOR + next(k for k in range(10) if CORRIDOR + k not in corridors)
            for path in node_paths(tree):
                for kind in ("V", "H"):
                    yield insert(tree, path, new, kind, True)
                    yield insert(tree, path, new, kind, False)


def polish(tree, evaluator, max_rounds=6, hard=None):
    """Greedy improvement. While the score is at or above `hard` (some
    hard rule broken) every relocation is tried as well."""
    score = evaluator.score(tree)
    for _ in range(max_rounds):
        improved = False
        deep = hard is not None and score >= hard
        for candidate in _neighbours(tree, deep=deep):
            s = evaluator.score(candidate)
            if s < score - 1e-9:
                tree, score, improved = candidate, s, True
        if not improved:
            break
    return tree, score


def optimise(starts, evaluator, rng, iterations=2500, max_corridors=2, hard=None, max_open=0):
    """Anneal from every start and keep the best. Returns (tree, score,
    index of the start it came from)."""
    best = best_score = best_start = None
    for k, start in enumerate(starts):
        tree, _ = anneal(start, evaluator, rng, iterations, max_corridors, max_open=max_open)
        tree, score = polish(tree, evaluator)
        if best_score is None or score < best_score:
            best, best_score, best_start = tree, score, k
    if hard is not None and best_score >= hard:
        # one more round from the best plan so far, then a full repair pass
        tree, _ = anneal(best, evaluator, rng, iterations, max_corridors, max_open=max_open)
        tree, score = polish(tree, evaluator)
        if score < best_score:
            best, best_score = tree, score
        if best_score >= hard:
            best, best_score = polish(best, evaluator, max_rounds=8, hard=hard)
    return best, best_score, best_start
