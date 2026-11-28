"""
Generate a floor plan from the command line.

    python python/generate_plan.py --bedrooms 3 --bathrooms 2 --balconies 2 --storages 1
    python python/generate_plan.py --bedrooms 2 --bathrooms 2 --plot 30x40ft --out dataset/generated_plans/2bhk
    python python/generate_plan.py --bedrooms 3 --halls 2 --separate-dining --sitout
    python python/generate_plan.py --bedrooms 3 --plot 30x50ft --plinth 1000sqft --parking 1

Writes <out>.png (CAD-style drawing), <out>.dxf, <out>.json (the full plan)
and <out>_stages.png (model prediction -> solver -> final plan).
"""

import argparse
import json
import re
import sys
import time
from pathlib import Path

from app.dxf.export import export_dxf
from app.floor_generator.cad_render import render_plan
from app.floor_generator.stages import render_stages
from app.pipeline import generate_plan
from app.planner.builder import PlanError

ROOT = Path(__file__).resolve().parents[1]
FT = 0.3048


def parse_plot(text):
    """'30x40ft', '9.1x12.2' or '9.1x12.2m' -> (width_m, depth_m)."""
    match = re.fullmatch(r"\s*([\d.]+)\s*[x*]\s*([\d.]+)\s*(ft|m)?\s*", text.lower())
    if not match:
        raise argparse.ArgumentTypeError("plot must look like 30x40ft or 9.1x12.2m")
    width, depth = float(match.group(1)), float(match.group(2))
    if match.group(3) == "ft":
        width, depth = width * FT, depth * FT
    return width, depth


def parse_area(text):
    """'1000sqft', '1000 sq ft' or '95m2' / '95' (m2) -> m2."""
    match = re.fullmatch(r"\s*([\d.]+)\s*(sq\s*ft|sqft|ft2|m2|sqm)?\s*", text.lower())
    if not match:
        raise argparse.ArgumentTypeError("plinth must look like 1000sqft or 95m2")
    value = float(match.group(1))
    return value * FT * FT if match.group(2) and "f" in match.group(2) else value


def main(argv=None):
    parser = argparse.ArgumentParser(description="Generate a floor plan.")
    parser.add_argument("--bedrooms", type=int, default=3)
    parser.add_argument("--bathrooms", type=int, default=2)
    parser.add_argument("--balconies", type=int, default=1)
    parser.add_argument("--storages", type=int, default=0, help="a single store room opens off the kitchen")
    parser.add_argument("--halls", type=int, default=1, choices=[1, 2], help="2 adds a family hall")
    parser.add_argument("--separate-dining", action="store_true", help="dining room separate from the living room")
    parser.add_argument("--sitout", action="store_true", help="sit-out at the entrance")
    parser.add_argument("--parking", type=int, default=0, choices=[0, 1, 2], help="open car parking for N cars")
    parser.add_argument("--plinth", type=parse_area,
                        help="built-up area of the house, e.g. 1000sqft or 95m2; the rest of the plot stays open")
    parser.add_argument("--plot", type=parse_plot, help="plot size, e.g. 30x40ft or 9.1x12.2m (width = road side)")
    parser.add_argument("--variant", type=int, default=0, help="alternative layout number")
    parser.add_argument("--quality", choices=["basic", "standard", "premium"], default="standard")
    parser.add_argument("--out", default=str(ROOT / "dataset" / "generated_plans" / "demo_plan"),
                        help="output path without extension")
    args = parser.parse_args(argv)

    requirements = {"bedrooms": args.bedrooms, "bathrooms": args.bathrooms,
                    "balconies": args.balconies, "storages": args.storages, "halls": args.halls,
                    "separate_dining": args.separate_dining, "sitout": args.sitout, "parking": args.parking,
                    "plinth_area_m2": args.plinth}
    started = time.perf_counter()
    try:
        plan = generate_plan(requirements, plot=args.plot, variant=args.variant, quality=args.quality)
    except PlanError as error:
        print(f"Cannot plan this: {error}")
        return 1
    elapsed = time.perf_counter() - started

    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    title = f"FLOOR PLAN - {plan['title']}"
    render_plan(plan, out.with_suffix(".png"), title=title)
    export_dxf(plan, out.with_suffix(".dxf"), title=title)
    render_stages(plan, out.parent / f"{out.name}_stages.png")
    out.with_suffix(".json").write_text(json.dumps(plan, indent=1), encoding="utf-8")

    m, cost = plan["metrics"], plan["cost"]
    print(f"{plan['title']}  -  generated in {elapsed:.1f} s")
    print(f"Building : {plan['building']['width']:.2f} m x {plan['building']['depth']:.2f} m")
    print(f"Built-up : {m['built_up_area']:.1f} m2 ({m['built_up_area'] * 10.7639:,.0f} sq ft)")
    print(f"Carpet   : {m['carpet_area']:.1f} m2 ({m['carpet_area'] * 10.7639:,.0f} sq ft)")
    print("\nRooms:")
    for room in plan["rooms"]:
        print(f"  {room['label']:<16} {room['size_label']:<18} {room['carpet_area']:5.1f} m2")
    print("\nChecks:")
    for check in plan["checks"]:
        print(f"  [{'x' if check['passed'] else ' '}] {check['label']}")
    tier = cost["tiers"][cost["quality"]]
    print(f"\nEstimated cost ({tier['label']}, Rs {tier['rate_per_sqft']:,}/sq ft): "
          f"Rs {tier['low'] / 1e5:.1f} - {tier['high'] / 1e5:.1f} lakh")
    print(f"\nSaved {out.with_suffix('.png')}, .dxf, .json and {out.name}_stages.png")
    return 0


if __name__ == "__main__":
    sys.exit(main())
