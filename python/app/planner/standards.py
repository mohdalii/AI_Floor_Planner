"""
Room size standards and construction constants.

Minimum sizes follow the residential requirements of the National
Building Code of India 2016 (Part 3) as adopted in the model building
bye-laws: a habitable room is at least 9.5 m2 and 2.4 m wide (further
bedrooms may go down to 7.5 m2 / 2.1 m), a kitchen 5.0 m2 and 1.8 m
wide, a combined bath + WC 2.8 m2 and 1.2 m wide, and a corridor at
least 1.0 m wide. Target sizes are typical comfortable sizes for Indian
homes; the planner aims for them and scales them to the plot.
"""

from dataclasses import dataclass

FT = 0.3048
INCH = 0.0254

GRID = 3 * INCH               # every wall line snaps to a 3" grid
EXTERIOR_WALL = 9 * INCH      # 230 mm brick
INTERIOR_WALL = 4.5 * INCH    # 115 mm brick
CORRIDOR_WIDTH = 45 * INCH    # 3'-9" - leaves 1.0 m clear between walls
RAILING = 4 * INCH            # balcony parapet / railing

DOOR_WIDTH = {
    "entrance": 42 * INCH,    # 3'-6"
    "bedroom": 36 * INCH,     # 3'-0"
    "kitchen": 36 * INCH,
    "balcony": 36 * INCH,
    "bathroom": 30 * INCH,    # 2'-6"
    "storage": 30 * INCH,
}

WINDOW_WIDTH = {
    "living": 1.8,
    "bedroom": 1.5,
    "kitchen": 1.2,
    "bathroom": 0.6,          # ventilator
}

# Clear space kept between a door and the wall corner it sits next to.
DOOR_CORNER_CLEARANCE = 0.10


@dataclass(frozen=True)
class RoomSpec:
    target: float         # m2 the planner aims for
    min_area: float       # m2, code minimum (practical minimum where the code has none)
    min_width: float      # m, code minimum
    comfort_width: float  # m, narrowest the planner is happy with
    max_aspect: float     # long side / short side still considered usable


# Sizes are clear (carpet) dimensions, measured between wall faces. The
# code minimums are the hard limits; balconies and stores have none in
# the code, so practical values are used.
SPECS = {
    "living": RoomSpec(0.0, 9.5, 2.4, 3.0, 2.0),
    "master": RoomSpec(13.5, 9.5, 2.4, 2.9, 1.5),
    "bedroom": RoomSpec(11.0, 7.5, 2.1, 2.6, 1.6),
    "kitchen": RoomSpec(7.5, 5.0, 1.8, 2.1, 2.2),
    "bathroom": RoomSpec(3.6, 2.8, 1.2, 1.4, 2.3),
    "balcony": RoomSpec(3.6, 1.8, 1.0, 1.15, 4.0),
    "storage": RoomSpec(2.2, 1.2, 0.9, 1.0, 2.5),
}


def living_target(bedrooms):
    """Living + dining grows with the household: ~16 m2 for a 1BHK,
    ~23 m2 for a 3BHK."""
    return 12.5 + 3.5 * max(bedrooms, 1)


def snap(value):
    return round(value / GRID) * GRID


def feet_inches(meters):
    total = round(meters / INCH)
    feet, inches = divmod(total, 12)
    return f"{feet}'-{inches}\""
