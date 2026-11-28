import pytest

from app.solver.layout_solver import build_attach_map, overlap_rate, solve_boxes

# type ids: 0 bedroom, 1 bathroom, 2 kitchen, 3 living, 4 balcony, 5 storage, 7 front door
TYPES = [3, 0, 0, 1, 2, 7]
OVERLAPPING = [
    [0.50, 0.45, 0.50, 0.40],   # living
    [0.30, 0.70, 0.30, 0.30],   # large bedroom
    [0.70, 0.70, 0.25, 0.25],   # small bedroom
    [0.40, 0.60, 0.15, 0.15],   # bathroom, overlapping the living room and a bedroom
    [0.60, 0.40, 0.25, 0.20],   # kitchen, inside the living room
    [0.50, 0.25, 0.03, 0.02],   # front door
]


def test_solver_removes_overlaps():
    solved, log = solve_boxes(OVERLAPPING, TYPES)
    assert overlap_rate(OVERLAPPING) > 0
    assert overlap_rate(solved) == 0
    assert log, "rooms should have been moved"


def test_solver_leaves_valid_layout_alone():
    layout = [
        [0.30, 0.30, 0.40, 0.40],
        [0.75, 0.30, 0.30, 0.30],
        [0.30, 0.65, 0.30, 0.30],   # kitchen sharing a wall with the living room
    ]
    solved, log = solve_boxes(layout, [3, 0, 2])
    assert log == []
    for before, after in zip(layout, solved):
        assert after == pytest.approx(before, abs=1e-6)  # stored at float32 precision


def test_bathrooms_pair_with_largest_bedrooms():
    attach = build_attach_map(OVERLAPPING, TYPES, list(range(len(TYPES))))
    assert attach[3] == 1      # bathroom -> the larger bedroom
    assert attach[4] == 0      # kitchen -> living room
    assert attach[5] == 0      # front door -> living room


def test_solver_is_deterministic():
    assert solve_boxes(OVERLAPPING, TYPES) == solve_boxes(OVERLAPPING, TYPES)
