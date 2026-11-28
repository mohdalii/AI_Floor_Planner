"""
Room geometry prediction for new requirements.

Turns a room programme (counts per room type) into the model's input
tokens, runs RoomGeometryV4 and repairs the boxes with the rule-based
layout solver. Unlike the training scripts, which replay dataset
samples, this works for requirements that are not in the dataset.
"""

import torch

from app.ml.model import DEVICE, MAX_ROOM_INDEX, load_model
from app.solver.layout_solver import (
    build_attach_map,
    boundary_violation_rate,
    overlap_rate,
    solve_boxes,
    validate_layout,
)

# requirement key, model type id, display type
ROOM_COUNTS = [
    ("bedrooms", 0, "bedroom"),
    ("bathrooms", 1, "bathroom"),
    ("kitchens", 2, "kitchen"),
    ("living_rooms", 3, "living"),
    ("balconies", 4, "balcony"),
    ("storages", 5, "storage"),
    ("front_doors", 7, "front_door"),
]


def build_room_list(requirements):
    """One entry per room. Staircases are not generated: the model knows
    the type, but the planner only handles single-storey homes."""
    rooms = []
    for key, type_id, name in ROOM_COUNTS:
        default = 1 if key == "front_doors" else 0
        for i in range(int(requirements.get(key, default))):
            rooms.append({"type": name, "type_id": type_id, "room_index": min(i, MAX_ROOM_INDEX - 1)})
    return rooms


def build_global_features(requirements, plot_area_norm, wall_depth_norm):
    # The last slot is the stairs count the model was trained with; it is
    # always 0 because no staircase is ever generated.
    return torch.tensor(
        [
            float(plot_area_norm),
            float(wall_depth_norm),
            float(requirements.get("bedrooms", 0)),
            float(requirements.get("bathrooms", 0)),
            float(requirements.get("kitchens", 0)),
            float(requirements.get("living_rooms", 0)),
            float(requirements.get("balconies", 0)),
            float(requirements.get("storages", 0)),
            0.0,
        ],
        dtype=torch.float32,
    )


def predict_boxes(requirements, rooms, plot_area_norm, wall_depth_norm, model=None):
    """Raw model output: one (cx, cy, w, h) box per room."""
    model = model or load_model()
    global_x = build_global_features(requirements, plot_area_norm, wall_depth_norm).unsqueeze(0).to(DEVICE)
    room_types = torch.tensor([[r["type_id"] for r in rooms]], dtype=torch.long, device=DEVICE)
    room_indices = torch.tensor([[r["room_index"] for r in rooms]], dtype=torch.long, device=DEVICE)
    padding = torch.zeros(1, len(rooms), dtype=torch.bool, device=DEVICE)
    with torch.no_grad():
        raw = model(global_x, room_types, room_indices, padding)
    return raw[0].cpu().tolist()


def generate_floor_plan(requirements, plot_area_norm=0.12, wall_depth_norm=0.18, model=None):
    """Model prediction followed by the layout solver."""
    rooms = build_room_list(requirements)
    if not any(r["type"] != "front_door" for r in rooms):
        raise ValueError("Requirements must include at least one room.")

    raw = predict_boxes(requirements, rooms, plot_area_norm, wall_depth_norm, model)
    types = [r["type_id"] for r in rooms]
    solved, move_log = solve_boxes(raw, types)

    ids = list(range(len(rooms)))
    attach_map = build_attach_map(solved, types, ids)
    return {
        "rooms": rooms,
        "raw_boxes": raw,
        "solved_boxes": solved,
        "attach_map": attach_map,
        "raw_collision_rate": overlap_rate(raw),
        "solved_collision_rate": overlap_rate(solved),
        "raw_boundary_violation_rate": boundary_violation_rate([raw], [[True] * len(raw)]),
        "move_log": move_log,
        "rooms_moved": len({entry["room_index"] for entry in move_log}),
        "validation_checklist": validate_layout(solved, types, ids, attach_map),
    }
