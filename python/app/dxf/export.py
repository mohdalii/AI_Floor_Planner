"""
DXF export of a generated plan (AutoCAD R2010, drawing units in metres).

Layers follow the usual architectural naming:

    A-WALL  walls, outlined and solid-hatched
    A-DOOR  door leaves and swing arcs
    A-GLAZ  windows
    A-RAIL  balcony railings
    A-AREA  room outlines at the wall faces (handy for area take-offs)
    A-ANNO  room names and clear sizes
    A-DIMS  overall dimensions
    A-SITE  plot boundary, open ground and car parking, when the house doesn't fill the plot
"""

import io
from pathlib import Path

import ezdxf
from ezdxf.enums import TextEntityAlignment

LAYERS = {
    "A-WALL": 7,
    "A-DOOR": 4,
    "A-GLAZ": 5,
    "A-RAIL": 8,
    "A-AREA": 9,
    "A-ANNO": 7,
    "A-DIMS": 1,
    "A-SITE": 8,
}


def _rect(msp, x, y, w, h, layer):
    pts = [(x, y), (x + w, y), (x + w, y + h), (x, y + h)]
    msp.add_lwpolyline(pts, close=True, dxfattribs={"layer": layer})
    return pts


def _text(msp, text, x, y, height, layer="A-ANNO"):
    entity = msp.add_text(text, height=height, dxfattribs={"layer": layer, "style": "OpenSans"})
    entity.set_placement((x, y), align=TextEntityAlignment.MIDDLE_CENTER)
    return entity


def build_document(plan, title=None):
    doc = ezdxf.new("R2010", setup=True)
    doc.units = ezdxf.units.M
    msp = doc.modelspace()
    for name, color in LAYERS.items():
        doc.layers.add(name, color=color)

    for wall in plan["walls"]:
        x, y, w, h = wall["rect"]
        if wall["kind"] == "railing":
            _rect(msp, x, y, w, h, "A-RAIL")
            continue
        pts = _rect(msp, x, y, w, h, "A-WALL")
        hatch = msp.add_hatch(dxfattribs={"layer": "A-WALL"})
        hatch.paths.add_polyline_path(pts, is_closed=True)

    for win in plan["windows"]:
        x, y, w, h = win["rect"]
        _rect(msp, x, y, w, h, "A-GLAZ")
        if win["orientation"] == "h":
            msp.add_line((x, y + h / 2), (x + w, y + h / 2), dxfattribs={"layer": "A-GLAZ"})
        else:
            msp.add_line((x + w / 2, y), (x + w / 2, y + h), dxfattribs={"layer": "A-GLAZ"})

    for door in plan["doors"]:
        if door["type"] == "opening":
            continue
        msp.add_line(door["hinge"], door["leaf"], dxfattribs={"layer": "A-DOOR"})
        msp.add_arc(center=door["hinge"], radius=door["width"], start_angle=door["swing"][0],
                    end_angle=door["swing"][1], dxfattribs={"layer": "A-DOOR"})

    for room in plan["rooms"]:
        x0, y0, x1, y1 = room["clear"]
        _rect(msp, x0, y0, x1 - x0, y1 - y0, "A-AREA")
        cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
        small = min(x1 - x0, y1 - y0) < 1.6
        _text(msp, room["label"].upper(), cx, cy + (0 if small else 0.16), 0.16 if small else 0.22)
        if not small and room["type"] != "passage":
            _text(msp, f"{room['size_label']}  ({room['carpet_area']:.1f} m2)", cx, cy - 0.16, 0.13)

    width, depth = plan["building"]["width"], plan["building"]["depth"]
    override = {"dimlfac": 1.0, "dimtxt": 0.2, "dimasz": 0.15, "dimexe": 0.1, "dimexo": 0.1, "dimdec": 2,
                "dimtsz": 0.1, "dimgap": 0.05, "dimpost": "<> m"}
    msp.add_linear_dim(base=(0, depth + 0.8), p1=(0, depth), p2=(width, depth), dimstyle="EZDXF",
                       override=override, dxfattribs={"layer": "A-DIMS"}).render()
    msp.add_linear_dim(base=(-0.8, 0), p1=(0, 0), p2=(0, depth), angle=90, dimstyle="EZDXF",
                       override=override, dxfattribs={"layer": "A-DIMS"}).render()

    site = plan.get("site")
    if site and (site["x"] > 0.01 or site["y"] > 0.01):
        _rect(msp, -site["x"], -site["y"], site["width"], site["depth"], "A-SITE")
    if plan.get("open_spaces"):
        # the plot boundary, and the open ground and parking on it
        _rect(msp, 0, 0, width, depth, "A-SITE")
        for o in plan["open_spaces"]:
            _rect(msp, o["x"], o["y"], o["width"], o["depth"], "A-SITE")
            label = "CAR PARKING" if o["type"] == "parking" else "OPEN"
            _text(msp, label, o["x"] + o["width"] / 2, o["y"] + o["depth"] / 2, 0.16)

    if title:
        _text(msp, title, width / 2, -1.2, 0.35)
    return doc


def export_dxf(plan, output_path=None, title=None):
    """Write the plan to output_path, or return the DXF as bytes."""
    doc = build_document(plan, title)
    if output_path is None:
        stream = io.StringIO()
        doc.write(stream)
        return stream.getvalue().encode("utf-8")
    output_path = Path(output_path)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    doc.saveas(output_path)
    return output_path
