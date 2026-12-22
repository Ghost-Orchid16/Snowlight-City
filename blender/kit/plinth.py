"""The display base: the brownstone's piece of snowy street, set on a painted plinth like a scale model.

Blender space. The pavement top is at z = 0.05 (flags sit on the plinth's ground at z = 0), the road
is lower, behind a granite kerb. Not a street corner: one stretch of pavement and road, no
intersection, no lamps, no other buildings. Snow goes in material slot 1.
"""

import math

from . import shapes
from .mesh import Builder, Mesh
from .shapes import box_between as cube

PAVEMENT = 0.05  # top of the pavement flags
KERB_Y = (-10.9, -10.6)
ROAD_TOP = -0.13
BUILDING = (-3.28, 3.28, -5.12, 5.0)  # footprint incl. base course (x0, x1, y0, y1)
FENCE_Y = -6.6
STOOP = (-2.95, -1.05, -8.55)  # x0, x1, front y
AREAWAY_END = 3.21  # outer face of the areaway curb (x)
CURB = 0.15  # height of the stone curbs along the yards

PAINT = "iron_black"
SNOW = "snow"


def build_base(spec, palette):
    x0, x1 = spec["x"]
    y0, y1 = spec["y"]
    depth = spec["depth"]
    mesh = Mesh(spec["object"], ["M_Palette", "M_Snow"])
    b = Builder(mesh, palette)
    b.attribute("_WINDOW", "FLOAT2", (0.0, 0.0))  # same layout as the building, so they could merge
    b.paint(PAINT)

    def snow(piece):
        with b.using(swatch=SNOW, slot=1):
            b.add(piece)

    # Plinth: a painted block with softly chamfered edges, a step down for the road.
    with b.using(swatch=PAINT):
        b.add(cube((x0, y0, -depth), (x1, y1, -0.15), 0.05))
        b.add(cube((x0, -10.75, -0.15), (x1, y1, 0.0), 0.03, ("-z",)))
    with b.using(swatch="asphalt"):
        b.add(cube((x0, y0, -0.15), (x1, KERB_Y[0], ROAD_TOP), 0.0, ("-z", "+y")))
    with b.using(swatch="concrete"):  # granite kerb
        b.add(cube((x0, KERB_Y[0], -0.15), (x1, KERB_Y[1], PAVEMENT), 0.025, ("-z",)))

    # Pavement flags (1.5 m), with real joints between them.
    rows = [-10.6, -9.27, -7.93, FENCE_Y]
    cols = [x0 + 1.5 * k for k in range(int(math.ceil((x1 - x0) / 1.5)) + 1)]
    cols[-1] = x1
    with b.using(swatch="concrete"):
        for j in range(len(rows) - 1):
            for i in range(len(cols) - 1):
                b.add(cube((cols[i] + 0.006, rows[j] + 0.006, 0.0), (cols[i + 1] - 0.006, rows[j + 1] - 0.006, PAVEMENT), 0.012, ("-z",)))
        # Areaway and the strip beside the stoop: smaller stone flags.
        for ax0, ax1 in ((-1.05, 3.1), (BUILDING[0], STOOP[0])):
            b.add(cube((ax0, FENCE_Y + 0.11, 0.0), (ax1, BUILDING[2], 0.02), 0.01, ("-z",)))

    # Road snow: packed between two tyre ruts, a plough bank along the kerb.
    ruts = (y0 + 0.75, y0 + 1.6)

    def road(x, y):
        k = 1.0
        for r in ruts:
            k = min(k, 1.0 - 0.88 * math.exp(-((y - r) / 0.16) ** 2))
        return k

    snow(shapes.snow_field(x0, x1, y0, KERB_Y[0], ROAD_TOP, 0.07, cell=0.22, seed=301, noise=0.35, shape=road,
                           edges={"-x": "soft", "+x": "soft", "-y": "soft", "+y": "wall"}, edge_width=0.15, scale=0.6))
    bank = [(x0 + 0.05, -11.05, ROAD_TOP + 0.02), (x1 - 0.05, -11.05, ROAD_TOP + 0.02)]
    snow(shapes.snow_ridge(bank, (0.0, -1.0, 0.0), 0.22, 0.34, 0.36, droop=0.05, seed=311, noise=0.45, step=0.3, sides=8))

    # Pavement: shovelled clear down the middle, snow kept at the kerb and along the railings.
    snow(shapes.snow_field(x0, x1, KERB_Y[1] - 0.02, -9.75, PAVEMENT, 0.13, cell=0.3, seed=321, noise=0.4,
                           edges={"-x": "soft", "+x": "soft", "-y": "wall", "+y": "soft"}, edge_width=0.3))
    for sx0, sx1 in ((x0, STOOP[0] - 0.05), (STOOP[1] + 0.05, x1)):
        snow(shapes.snow_field(sx0, sx1, -7.5, FENCE_Y - 0.11, PAVEMENT, 0.1, cell=0.3, seed=331 + int(sx0), noise=0.4,
                               edges={"-x": "soft", "+x": "soft", "-y": "soft", "+y": "wall"}, edge_width=0.25))

    # Areaway and the strip beside the stoop.
    snow(shapes.snow_field(-1.05, 3.1 - 0.11, FENCE_Y + 0.11, BUILDING[2], 0.02, 0.14, cell=0.25, seed=341,
                           edges={"-x": "wall", "+x": "wall", "-y": "wall", "+y": "wall"}))
    snow(shapes.snow_field(BUILDING[0], STOOP[0], FENCE_Y, BUILDING[2], 0.02, 0.16, cell=0.2, seed=351,
                           edges={"-x": "soft", "+x": "wall", "-y": "soft", "+y": "wall"}))

    # Stone curbs along the front of the side yards, in line with the areaway's curb.
    with b.using(swatch="brownstone_dark"):
        for cx0, cx1, open_faces in ((x0, STOOP[0], ("-z", "+x")), (AREAWAY_END, x1, ("-z", "-x"))):
            b.add(cube((cx0, FENCE_Y - 0.11, 0.0), (cx1, FENCE_Y + 0.11, CURB), 0.02, open_faces))
    for k, (cx0, cx1, ends) in enumerate(((x0 + 0.02, STOOP[0], (True, False)), (AREAWAY_END, x1 - 0.02, (False, True)))):
        snow(shapes.snow_ridge([(cx0, FENCE_Y, CURB), (cx1, FENCE_Y, CURB)], (0.0, -1.0, 0.0), 0.11, 0.12, 0.05, droop=0.02, seed=371 + k, ends=ends))

    # Yard snow round the sides and back: one blanket with the building cut out, drifted against its walls.
    bx0, bx1, by0, by1 = BUILDING

    def against_walls(x, y):
        dx = max(bx0 - x, 0.0, x - bx1)
        dy = max(by0 - y, 0.0, y - by1)
        d = math.hypot(dx, dy)
        return 1.0 + 0.7 * (1.0 - shapes._smoothstep(0.0, 1.2, d))

    def under_building(x, y):
        return (bx0 + 0.15 < x < bx1 - 0.15 and by0 + 0.15 < y < by1 - 0.15) or (y < by0 + 0.15 and bx0 - 0.12 < x < bx1 + 0.12)

    snow(shapes.snow_field(x0, x1, FENCE_Y + 0.11, y1, 0.0, 0.24, cell=0.35, seed=361, noise=0.3, scale=1.4,
                           edges={"-x": "soft", "+x": "soft", "-y": "soft", "+y": "soft"}, edge_width=0.3, shape=against_walls, skip=under_building))
    mesh.check()
    return mesh
