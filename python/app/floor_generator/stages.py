"""
Pipeline stages figure: what the model predicted, what the rule-based
solver made of it, and the final plan from the space planner - side by
side, for reports and debugging.
"""

from pathlib import Path

import matplotlib

matplotlib.use("Agg")

import matplotlib.pyplot as plt  # noqa: E402
from matplotlib.patches import Rectangle  # noqa: E402

from app.floor_generator.cad_render import entry_door  # noqa: E402
from app.planner.program import rotate_box  # noqa: E402

COLORS = {
    "bedroom": "#8ecae6",
    "bathroom": "#adb5bd",
    "kitchen": "#ffb703",
    "living": "#90be6d",
    "balcony": "#f4a261",
    "storage": "#cdb4db",
    "dining": "#b5d99c",
    "family": "#a7c957",
    "sitout": "#e9c46a",
    "front_door": "#264653",
    "passage": "#e9ecef",
}


def _draw_boxes(ax, rooms, key, title, side="bottom"):
    xs, ys = [], []
    for room in rooms:
        cx, cy, w, h = rotate_box(room[key], side)
        x0, y0 = cx - w / 2, cy - h / 2
        ax.add_patch(Rectangle((x0, y0), w, h, facecolor=COLORS.get(room["type"], "#999999"),
                               edgecolor="black", alpha=0.65, lw=1.2))
        label = "door" if room["type"] == "front_door" else room["label"]
        ax.text(cx, cy, label, ha="center", va="center", fontsize=6)
        xs += [x0, x0 + w]
        ys += [y0, y0 + h]
    pad = 0.04
    ax.set_xlim(min(xs) - pad, max(xs) + pad)
    ax.set_ylim(min(ys) - pad, max(ys) + pad)
    ax.set_aspect("equal")
    ax.set_title(title, fontsize=9)
    ax.set_xticks([])
    ax.set_yticks([])


def _draw_plan(ax, plan, title):
    for o in plan.get("open_spaces", []):
        ax.add_patch(Rectangle((o["x"], o["y"]), o["width"], o["depth"], facecolor="#f4f4f0",
                               edgecolor="#bbbbbb", lw=0.6, hatch=".." if o["type"] == "open" else "xx"))
    for room in plan["rooms"]:
        ax.add_patch(Rectangle((room["x"], room["y"]), room["width"], room["depth"],
                               facecolor=COLORS.get(room["type"], "#999999"), edgecolor="black", lw=1.2))
        ax.text(room["x"] + room["width"] / 2, room["y"] + room["depth"] / 2,
                f"{room['label']}\n{room['carpet_area']:.1f} m²", ha="center", va="center", fontsize=6)
    door = entry_door(plan)
    if door:
        ax.plot([(door["start"] + door["end"]) / 2], [0], marker="^", color="crimson", ms=9)
    width, depth = plan["building"]["width"], plan["building"]["depth"]
    ax.set_xlim(-0.3, width + 0.3)
    ax.set_ylim(-0.5, depth + 0.3)
    ax.set_aspect("equal")
    ax.set_title(title, fontsize=9)
    ax.tick_params(labelsize=6)


def render_stages(plan, output_path):
    model = plan["model"]
    side = model.get("front_side", "bottom")
    fig, axes = plt.subplots(1, 3, figsize=(15, 5.4))
    _draw_boxes(axes[0], model["rooms"], "raw",
                f"1. Model prediction\noverlapping room pairs: {model['raw_overlap_rate']:.0%}", side)
    _draw_boxes(axes[1], model["rooms"], "solved",
                f"2. After the rule-based solver\nrooms moved: {model['rooms_moved_by_solver']}, "
                f"overlaps: {model['solved_overlap_rate']:.0%}", side)
    passed = sum(c["passed"] for c in plan["checks"])
    _draw_plan(axes[2], plan,
               f"3. Final plan (metres, entrance at the bottom)\n"
               f"{plan['building']['width']:.2f} x {plan['building']['depth']:.2f} m, "
               f"checks passed: {passed}/{len(plan['checks'])}")
    fig.suptitle(f"{plan['title']} - generation stages (all drawn with the entrance at the bottom)",
                 fontsize=11)
    fig.tight_layout()
    output_path = Path(output_path)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    fig.savefig(output_path, dpi=150)
    plt.close(fig)
    return output_path
