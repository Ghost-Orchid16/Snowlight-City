"""The buildings that a district is known by: city hall with its clock tower, the school, the white chapel, the
playhouse, and the market hall under a roof of glass. Generic names only.
"""

import math

from . import letters, parts, roofs, shapes
from .building import SIDES, Building
from .civic import portico, steps
from .flats import crown
from .mesh import m_rotate, m_translate
from .shapes import box_between as cube
from .skyline import Outline
from .towers import lamp_line, simple_window

IRON = "iron_black"


def dial(k, z, radius, rim, hour=11, minute=55):
    """A clock face on a wall, lit from inside, its middle at (0, z)."""
    count = 24 if shapes.COARSE < 2 else 10

    def turned(outline, a):
        return [(x * math.cos(a) + y * math.sin(a), z - x * math.sin(a) + y * math.cos(a)) for x, y in outline]  # clockwise from twelve

    k.put(parts.plate(turned([(radius * math.cos(2.0 * math.pi * i / count), radius * math.sin(2.0 * math.pi * i / count)) for i in range(count)], 0.0), -0.12, 0.0), "sign_lit")
    with k.b.at(m_translate((0.0, -0.12, z)), m_rotate("x", 90.0)):
        k.put(shapes.torus((0.0, 0.0, 0.0), radius, 0.08 * radius + 0.02, segments=count, sides=6), rim)
    for i in range(12):
        a, long, wide = math.pi * i / 6.0, 0.16 if i % 3 else 0.26, 0.022 if i % 3 else 0.045
        k.put(parts.plate(turned([(-wide * radius, (0.88 - long) * radius), (wide * radius, (0.88 - long) * radius), (wide * radius, 0.88 * radius), (-wide * radius, 0.88 * radius)], a), -0.15, -0.12), IRON)
    for a, long, wide in ((math.pi * (hour + minute / 60.0) / 6.0, 0.5, 0.055), (math.pi * minute / 30.0, 0.8, 0.035)):
        k.put(parts.plate(turned([(-wide * radius, -0.14 * radius), (wide * radius, -0.14 * radius), (0.4 * wide * radius, long * radius), (-0.4 * wide * radius, long * radius)], a), -0.2, -0.15), IRON, keep=True)


def _rows(B, block, side, columns, rows, wide, *, frame, reveal, sill, skip=()):
    """Plain windows in rows: rows is a list of (low, high). Call it before B.walls; what it returns builds them."""
    u0, u1 = block.span(side)
    rects = []
    for c in range(columns):
        xc = u0 + (u1 - u0) * (c + 0.5) / columns
        for r, (low, high) in enumerate(rows):
            if (c, r) not in skip:
                rects.append((xc - wide / 2.0, xc + wide / 2.0, low, high))
                block.hole(side, *rects[-1])

    def build():
        with B.facade(block, side):
            for rect in rects:
                simple_window(B.k, *rect, B.window_seed(), recess=0.24, frame=frame, reveal=reveal, sill=sill)
    return build


def city_hall(spec, palette):
    """Two wings, a portico at the top of wide steps, and a tower with four lit clock faces under a copper dome."""
    B = Building(spec, palette)
    k = B.k
    w, d = spec["w"], spec["d"]
    stone, base, trim = B.colour("wall", "limestone"), B.colour("base", "granite"), B.colour("trim", "limestone_dark")
    copper, gold, frame = B.colour("dome", "copper_green"), B.colour("gold", "gold_trim"), B.colour("frame", "bronze")
    x1, y1 = w / 2.0, d / 2.0
    mid, foot, eave = 8.6, 1.4, 13.0
    front, high = -y1 + 6.6, eave + 2.2
    middle = B.block(-mid, mid, front, y1, 0.0, high, stone)
    wings = [B.block(-x1, -mid, front + 1.6, y1 - 1.6, 0.0, eave, stone, sides=("front", "back", "left")),
             B.block(mid, x1, front + 1.6, y1 - 1.6, 0.0, eave, stone, sides=("front", "right", "back"))]
    rows = [(1.7, 3.5), (5.0, 8.2), (9.7, 11.4)]
    plain, tall = [], []
    for wing, end in zip(wings, ("left", "right")):
        plain.append(_rows(B, wing, "back", 4, rows, 1.3, frame=frame, reveal=stone, sill=trim))
        plain.append(_rows(B, wing, end, 4, rows, 1.3, frame=frame, reveal=stone, sill=trim))
        plain.append(_rows(B, wing, "front", 4, [rows[0], rows[2]], 1.4, frame=frame, reveal=stone, sill=trim))
        u0, u1 = wing.span("front")
        for c in range(4):
            xc = u0 + (u1 - u0) * (c + 0.5) / 4
            tall.append((wing, (xc - 0.8, xc + 0.8, 4.8, 8.5)))
            wing.hole("front", *tall[-1][1])
    plain.append(_rows(B, middle, "back", 5, rows, 1.4, frame=frame, reveal=stone, sill=trim))
    for x in (-4.4, 0.0, 4.4):
        middle.hole("front", x - 0.95, x + 0.95, foot, foot + 3.6)
        tall.append((middle, (x - 0.95, x + 0.95, 6.2, 9.2)))
        middle.hole("front", *tall[-1][1])
    for block in (middle, *wings):
        B.walls(block)
    for build in plain:
        build()
    for block, rect in tall:
        with B.facade(block, "front"), k.panes("glass_hall"):
            parts.arched_window(k, *rect, B.window_seed(), recess=0.28, sash_swatch=frame, wall=stone, arch_swatch=trim, sill_swatch=trim)
    with B.facade(middle, "front"):
        for x in (-4.4, 0.0, 4.4):
            parts.door(k, x - 0.95, x + 0.95, foot, foot + 3.6, colour=frame, wall=stone, recess=0.4, leaves=2, glazed=True, seeds=(B.window_seed(), B.window_seed()),
                       transom=B.window_seed(), transom_h=0.9, surround="casing", surround_swatch=trim, wreath_on=True, step=False)
        for x in (-2.2, 2.2):
            parts.wall_lantern(k, x, foot + 2.6)
    for block in (middle, *wings):
        for side in block.sides:
            u0, u1 = block.span(side)
            with B.facade(block, side):
                parts.band(k, u0, u1, 0.0, 1.2, 0.14, base)
                parts.band(k, u0, u1, 4.05, 0.3, 0.12, trim)
    # The portico with its steps, and lamps on either side of them.
    y = front - 3.7
    k.put(cube((-7.4, y, 0.0), (7.4, front, foot), 0.02, ("-z", "+y")), base)
    portico(B, -7.0, 7.0, y + 0.1, front, foot, 7.7, 6, stone=stone, text=spec["sign"], letters_swatch=gold, pediment=True, pitch=17.0, roof_back=front + 0.3)
    steps(k, -5.8, 5.8, y, foot, base, B.iseed + 1)
    for s in (-1.0, 1.0):
        k.put(cube((s * 6.7 - 0.8, y - 2.9, 0.0), (s * 6.7 + 0.8, y, foot + 0.1), 0.03, ("-z", "+y")), base)
        k.put(shapes.lathe([(0.32, 0.0), (0.3, 0.15), (0.09, 0.3), (0.07, 2.2), (0.2, 2.35)], 8, (s * 6.7, y - 2.1, foot + 0.1), caps=(None, "flat")), IRON)
        k.put(shapes.ellipsoid((s * 6.7, y - 2.1, foot + 2.8), (0.36, 0.36, 0.4), 12, 7), "lamp_gold")
        k.snow(shapes.lathe([(0.3, 0.0), (0.16, 0.12), (0.0, 0.16)], 8, (s * 6.7, y - 2.1, foot + 3.05)))
        k.snow(shapes.snow_field(s * 6.7 - 0.76, s * 6.7 + 0.76, y - 1.7, y - 0.05, foot + 0.1, 0.12, cell=0.4, seed=B.iseed + 2))
    # Roofs, and a line of bulbs under the cornice of the wings.
    for n, wing in enumerate(wings):
        crown(k, [(wing.x0, wing.y0), (wing.x1, wing.y0), (wing.x1, wing.y1), (wing.x0, wing.y1)], eave - 0.6, trim, B.iseed + 3 + n, scale=1.3)
        roofs.flat_roof(k, wing.x0, wing.x1, wing.y0, wing.y1, eave - 0.6, eave, wall=stone, coping=trim, thick=0.3, coping_sides="", seed=B.iseed + 5 + n, sides="fb" + ("l" if n == 0 else "r"),
                        blocks=[roofs.skylight(k, 0.5 * (wing.x0 + wing.x1) - 2.6, 0.5 * (wing.x0 + wing.x1) + 2.6, wing.y0 + 4.6, wing.y0 + 7.8, eave - 0.55, seed=B.iseed + 7 + n)])
        with B.facade(wing, "front"):
            u0, u1 = wing.span("front")
            parts.string_lights(k, [(u0 + 0.2 + (u1 - u0 - 0.4) * i / 4.0, -0.2, eave - 0.85) for i in range(5)], ["bulb_warm"], sag=0.35, spacing=0.4, seed=B.iseed + n)
    crown(k, [(-mid, front), (mid, front), (mid, y1), (-mid, y1)], high - 0.6, trim, B.iseed + 9, scale=1.3)
    yt, z = front + 5.4, high - 0.6
    roofs.flat_roof(k, -mid, mid, front, y1, z, high, wall=stone, coping=trim, thick=0.3, coping_sides="", seed=B.iseed + 10, blocks=[(-3.7, 3.7, yt - 3.7, yt + 3.7)])
    # The tower: a square shaft, the clocks, a ring of columns round a lit hall, the dome.
    with k.b.at(m_translate((0.0, yt, 0.0))):
        lower = B.block(-3.7, 3.7, -3.7, 3.7, z, z + 9.4, stone)
        upper = B.block(-3.3, 3.3, -3.3, 3.3, z + 9.4, z + 15.0, stone)
        for side in SIDES:
            lower.hole(side, -0.9, 0.9, z + 2.6, z + 7.4)
        with k.floodlit(z, 17.0):
            B.walls(lower)
            B.walls(upper)
            for side in SIDES:
                with B.facade(lower, side):
                    for s in (-1.0, 1.0):
                        a, c = sorted((s * 3.7, s * 2.7))
                        k.put(cube((a, -0.16, z), (c, 0.0, z + 9.0), 0.015, ("+y", "-z")), stone)
                with B.facade(upper, side):
                    for s in (-1.0, 1.0):
                        a, c = sorted((s * 3.3, s * 2.5))
                        k.put(cube((a, -0.14, z + 9.4), (c, 0.0, z + 14.6), 0.015, ("+y", "-z")), stone)
        for side in SIDES:
            with B.facade(lower, side), k.panes("glass_hall"):
                parts.arched_window(k, -0.9, 0.9, z + 2.6, z + 7.4, B.window_seed(), recess=0.3, sash_swatch=frame, wall=stone, arch_swatch=trim, sill_swatch=trim)
            with B.facade(upper, side):
                dial(k, z + 12.2, 1.9, gold)
        crown(k, [(-3.7, -3.7), (3.7, -3.7), (3.7, 3.7), (-3.7, 3.7)], z + 8.9, trim, B.iseed + 11, scale=1.2, back=0.5)
        k.put(shapes.quad((-3.7, -3.7, z + 9.4), (3.7, -3.7, z + 9.4), (3.7, 3.7, z + 9.4), (-3.7, 3.7, z + 9.4)), trim)
        crown(k, [(-3.3, -3.3), (3.3, -3.3), (3.3, 3.3), (-3.3, 3.3)], z + 14.5, trim, B.iseed + 12, scale=1.2, back=0.6)
        t = z + 15.0
        k.put(shapes.quad((-3.3, -3.3, t), (3.3, -3.3, t), (3.3, 3.3, t), (-3.3, 3.3, t)), trim)
        lamp_line(k, -2.6, 2.6, -2.6, 2.6, t)
        hall = Outline([(1.75 * math.cos(math.radians(45.0 * i - 112.5)), 1.75 * math.sin(math.radians(45.0 * i - 112.5))) for i in range(8)])
        for side in hall.sides:
            u0, u1 = hall.span(side)
            with B.facade(hall, side), k.panes("glass_hall"):
                parts.glazed_grid(k, u0, u1, t, t + 4.0, 2, 3, 0.0, B.window_seed(), frame)
        with k.floodlit(t, 5.0):
            for i in range(8):
                a = math.radians(45.0 * i + 22.5)
                k.put(shapes.lathe([(0.3, 0.0), (0.24, 0.2), (0.21, 3.7), (0.3, 4.0)], 8, (2.55 * math.cos(a), 2.55 * math.sin(a), t), caps=(None, None)), stone)
        turn = math.radians(22.5)
        k.put(shapes.lathe([(1.6, 0.0), (3.0, 0.0), (3.0, 0.35), (3.2, 0.5), (3.2, 0.7), (2.6, 0.7)], 8, (0.0, 0.0, t + 4.0), phase=turn, caps=(None, None), smooth=False), trim)
        k.snow(shapes.lathe([(3.2, 0.68), (3.1, 0.82), (2.6, 0.86)], 8, (0.0, 0.0, t + 4.0), phase=turn))
        arch = [(2.7 * math.cos(0.5 * math.pi * i / 6), 3.2 * math.sin(0.5 * math.pi * i / 6)) for i in range(6)] + [(0.0, 3.2)]
        k.put(shapes.lathe(arch, 16, (0.0, 0.0, t + 4.7)), copper)
        roofs.dome_snow(k, (0.0, 0.0, t + 4.7), 2.7, 3.2, segments=16, seed=B.iseed + 13)
        k.put(shapes.lathe([(0.62, 0.0), (0.62, 0.3)], 8, (0.0, 0.0, t + 7.8), caps=(None, "flat"), smooth=False), trim)
        k.put(shapes.lathe([(0.4, 0.0), (0.4, 1.1)], 8, (0.0, 0.0, t + 8.1), caps=(None, None)), "lamp_gold")
        k.lamplit(0.0, 0.0, t + 8.9, 5.0, 0.8)
        k.put(shapes.lathe([(0.7, 0.0), (0.12, 0.9), (0.05, 3.2), (0.0, 3.3)], 8, (0.0, 0.0, t + 9.2), caps=("flat", None)), gold)
    return B.finish()


def school(spec, palette):
    """A brick school with wide classroom windows, a gabled middle with a clock in it, and a bell in a white cupola."""
    B = Building(spec, palette)
    k = B.k
    k.pane = "glass_plain"
    w, d = spec["w"], spec["d"]
    wall, stone, sash, roof = B.colour("wall", "brick_red"), B.colour("stone", "limestone"), B.colour("sash", "wood_white"), B.colour("roof", "shingle_grey")
    x0, x1, y0, y1 = -w / 2.0, w / 2.0, -d / 2.0, d / 2.0
    half, deep, storey = 6.4, 3.6, 3.7
    eave = 0.9 + 2 * storey + 0.4
    main = B.block(x0, x1, y0 + deep, y1, 0.0, eave, wall)
    centre = B.block(-half, half, y0, y0 + deep, 0.0, eave, wall, sides=("front", "right", "left"))
    rooms = []

    def classrooms(block, side, a, c, count, floors=(0, 1), skip=()):
        for n in range(count):
            xc = a + (c - a) * (n + 0.5) / count
            for f in floors:
                if (n, f) not in skip:
                    rooms.append((block, side, (xc - 1.7, xc + 1.7, 0.9 + f * storey + 0.95, 0.9 + f * storey + 3.25)))
                    block.hole(side, *rooms[-1][2])

    long = -half - x0
    classrooms(main, "front", x0, -half, int(long / 4.4))
    classrooms(main, "front", half, x1, int(long / 4.4))
    classrooms(main, "back", x0, x1, int(w / 4.6), skip=((int(w / 4.6) // 2, 0),))
    for side in ("left", "right"):
        u0, u1 = main.span(side)
        classrooms(main, side, u0, u1, 2)
    classrooms(centre, "front", -half, -1.6, 1)
    classrooms(centre, "front", 1.6, half, 1)
    centre.hole("front", -1.1, 1.1, 0.6, 3.9)
    centre.hole("front", -0.9, 0.9, 0.9 + storey + 0.95, 0.9 + storey + 3.25)
    main.hole("back", -1.0, 1.0, 0.1, 3.2)
    for block in (main, centre):
        for side in block.sides:
            u0, u1 = block.span(side)
            with B.facade(block, side):
                for a, c in ((u0, -half), (half, u1)) if (block, side) == (main, "front") else ((u0, u1),):  # nothing behind the middle
                    k.put(shapes.wall(a, c, 0.0, eave, parts.WALL_FRAME, [o for o in block.openings[side] if a <= o[0] and o[1] <= c]), wall)
                    if (block, side) != (main, "back"):
                        for p, q in ((a, -1.1), (1.1, c)) if (block, side) == (centre, "front") else ((a, c),):
                            parts.band(k, p, q, 0.0, 0.8, 0.1, stone)
                    parts.band(k, a, c, eave - 0.45, 0.3, 0.12, stone)
    for block, side, (a, c, z0, z1) in rooms:  # one room behind each: a wide window in three parts
        with B.facade(block, side):
            k.put(shapes.reveal(a, c, z0, z1, 0.2, parts.WALL_FRAME, "lrtb"), wall)
            parts.glazed_grid(k, a, c, z0, z1, 6, 4, 0.2, B.window_seed(), sash, bar=0.05)
            for x in (a + (c - a) / 3.0, a + 2.0 * (c - a) / 3.0):
                k.put(cube((x - 0.09, 0.06, z0), (x + 0.09, 0.2, z1), 0.0, ("+y", "-z", "+z")), sash)
            parts.sill(k, a - 0.1, c + 0.1, z0, 0.14, 0.1, stone, seed=B.iseed + int(10 * a))
            k.put(cube((a - 0.15, -0.05, z1), (c + 0.15, 0.0, z1 + 0.28), 0.0, ("+y",)), stone)
    with B.facade(centre, "front"):
        parts.door(k, -1.1, 1.1, 0.6, 3.9, colour=B.colour("door", "door_green"), wall=wall, recess=0.35, leaves=2, glazed=True, seeds=(B.window_seed(), B.window_seed()),
                   transom=B.window_seed(), transom_h=0.6, surround="pediment", surround_swatch=stone, wreath_on=True, step=False, lanterns=True)
        parts.window(k, -0.9, 0.9, 0.9 + storey + 0.95, 0.9 + storey + 3.25, B.window_seed(), recess=0.2, bars="6/6", sash_swatch=sash, reveal=wall, sill_swatch=stone, lintel="keystone", lintel_swatch=stone)
        tall = 0.46
        wide = letters.text_width(spec["sign"], tall) / 2.0 + 0.3
        k.put(cube((-wide, -0.14, eave - 0.62), (wide, 0.0, eave + 0.16), 0.015, ("+y",)), stone)
        k.puts(letters.text_pieces(spec["sign"], 0.0, eave - 0.46, tall, depth=0.03, y_face=-0.14), "paint_navy")
    with B.facade(main, "back"):
        parts.door(k, -1.0, 1.0, 0.1, 3.2, colour=B.colour("door", "door_green"), wall=wall, recess=0.3, leaves=2, transom=B.window_seed(), transom_h=0.6, surround="casing", surround_swatch=stone, lanterns=True)
    steps(k, -2.0, 2.0, y0, 0.6, stone, B.iseed + 1)
    # Roofs: the long one, and the gable of the middle that runs into it.
    pitch = 35.0
    ridge = roofs.gable_roof(k, x0, x1, y0 + deep, y1, eave, pitch, swatch=roof, wall=wall, trim=sash, overhang=0.45, gable_over=0.35, seed=B.iseed + 2)
    yc = 0.5 * (y0 + deep + y1)
    with B.b.at(m_rotate("z", 90.0)):
        top = roofs.gable_roof(k, y0, yc - 0.6, -half, half, eave, pitch - 3.0, swatch=roof, wall=wall, trim=sash, overhang=0.45, gable_over=0.35, seed=B.iseed + 3, gable_walls=(True, False))
    with B.facade(centre, "front"):
        dial(k, 0.42 * eave + 0.58 * top - 0.5, 0.95, stone, 8, 0)
    for s in (-1.0, 1.0):
        roofs.chimney(k, s * 0.62 * x1, yc, 1.0, 1.5, ridge - 1.2, ridge + 1.6, swatch=wall, cap=stone, seed=B.iseed + 4 + int(s))
    # The cupola with the bell, straddling the ridge.
    with k.b.at(m_translate((0.0, yc, 0.0))):
        k.put(cube((-1.4, -1.4, ridge - 1.3), (1.4, 1.4, ridge + 0.9), 0.02, ("-z",)), sash)
        k.put(cube((-1.6, -1.6, ridge + 0.9), (1.6, 1.6, ridge + 1.1), 0.02), sash)
        roofs.snow_ring(k, -1.6, 1.6, -1.6, 1.6, ridge + 1.1, 0.5, B.iseed + 6)
        turn, z = math.radians(22.5), ridge + 1.1
        with k.floodlit(z, 2.6):
            for i in range(8):
                a = turn + 0.25 * math.pi * i
                k.put(cube((1.12 * math.cos(a) - 0.09, 1.12 * math.sin(a) - 0.09, z), (1.12 * math.cos(a) + 0.09, 1.12 * math.sin(a) + 0.09, z + 2.0), 0.0, ("-z", "+z")), sash)
        k.put(shapes.lathe([(0.5, 0.0), (0.46, 0.1), (0.3, 0.55), (0.2, 0.8), (0.0, 0.86)], 12, (0.0, 0.0, z + 0.75), caps=("flat", None)), "gold_trim")
        k.put(shapes.ellipsoid((0.0, 0.0, z + 0.3), (0.16, 0.16, 0.16), 8, 5), "lamp_gold")
        k.lamplit(0.0, 0.0, z + 0.3, 7.0, 0.9)
        k.put(shapes.lathe([(0.9, 0.0), (1.45, 0.0), (1.45, 0.22), (1.1, 0.5), (0.5, 1.2), (0.2, 2.0), (0.0, 2.3)], 8, (0.0, 0.0, z + 2.0), phase=turn, caps=(None, None)), B.colour("cupola", "copper_green"))
        k.snow(shapes.lathe([(1.46, 0.2), (1.36, 0.36), (1.02, 0.66), (0.52, 1.24)], 8, (0.0, 0.0, z + 2.0), phase=turn))
        k.put(shapes.cylinder((0.0, 0.0, z + 4.2), 0.03, 1.4, segments=5), "gold_trim")
        k.put(shapes.ellipsoid((0.0, 0.0, z + 4.9), (0.12, 0.12, 0.12), 6, 4), "gold_trim")
        k.put(parts.plate([(-0.6, z + 5.25), (0.35, z + 5.25), (0.62, z + 5.4), (0.35, z + 5.55), (-0.6, z + 5.55), (-0.45, z + 5.4)], -0.02, 0.02, back=True), "gold_trim")
    return B.finish()


def chapel(spec, palette):
    """A small white church of boards, with a louvred belfry and a slender spire."""
    B = Building(spec, palette)
    k = B.k
    k.pane = "glass_stained"
    w, d = spec["w"], spec["d"]
    wall, trim, roof = B.colour("wall", "siding_white"), B.colour("trim", "wood_white"), B.colour("roof", "shingle_grey")
    x0, x1, y0, y1 = -w / 2.0, w / 2.0, -d / 2.0, d / 2.0
    half, eave, foot = 2.1, 5.8, 0.7
    yn = y0 + 2.6  # the front of the nave; the tower stands half before it
    nave = B.block(x0, x1, yn, y1, 0.0, eave, wall)
    tower = B.block(-half, half, y0, yn + 1.6, 0.0, 12.6, wall)
    rects = []
    for side in ("left", "right"):
        u0, u1 = nave.span(side)
        for i in range(4):
            xc = u0 + (u1 - u0) * (i + 0.5) / 4
            rects.append((nave, side, (xc - 0.6, xc + 0.6, 1.7, 4.9)))
    for x in (x0 + 1.55, x1 - 1.55):
        rects.append((nave, "front", (x - 0.55, x + 0.55, 1.7, 4.7)))
        rects.append((nave, "back", (x - 0.55, x + 0.55, 1.7, 4.7)))
    rects.append((tower, "front", (-0.55, 0.55, 5.4, 7.6)))
    for block, side, rect in rects:
        block.hole(side, *rect)
    tower.hole("front", -0.95, 0.95, foot, foot + 3.2)
    B.walls(nave)
    B.walls(tower, (3.0, 6.5) if shapes.COARSE else ())  # the light of the windows beside it stays down there
    for block, side, rect in rects:
        with B.facade(block, side):
            parts.arched_window(k, *rect, B.window_seed(), recess=0.2, sash_swatch=trim, wall=wall, arch_swatch=trim, sill_swatch=trim)
    for block in (nave, tower):
        for side in block.sides:
            u0, u1 = block.span(side)
            with B.facade(block, side):
                parts.band(k, u0, u1, 0.0, 0.6, 0.06, "granite")
                for s, x in ((-1.0, u0), (1.0, u1)):
                    a, c = sorted((x, x - s * 0.28))
                    k.put(cube((a, -0.05, 0.6), (c, 0.0, block.z1 - 0.1), 0.0, ("+y", "-z")), trim)
    with B.facade(tower, "front"):
        parts.door(k, -0.95, 0.95, foot, foot + 3.2, colour=B.colour("door", "door_red"), wall=wall, recess=0.25, leaves=2, surround="pediment", surround_swatch=trim, wreath_on=True, step=False, lanterns=True)
    steps(k, -1.5, 1.5, y0, foot, "granite", B.iseed + 1)
    with B.b.at(m_rotate("z", 90.0)):
        roofs.gable_roof(k, yn, y1, -x1, -x0, eave, 46.0, swatch=roof, wall=wall, trim=trim, overhang=0.35, gable_over=0.25, seed=B.iseed + 2)
    yt = 0.5 * (y0 + yn + 1.6)
    with k.b.at(m_translate((0.0, yt, 0.0))):
        crown(k, [(-half, -half), (half, -half), (half, half), (-half, half)], 12.2, trim, B.iseed + 3, back=0.4)
        k.put(shapes.quad((-half, -half, 12.6), (half, -half, 12.6), (half, half, 12.6), (-half, half, 12.6)), trim)
        belfry = B.block(-1.6, 1.6, -1.6, 1.6, 12.6, 16.2, wall)
        for side in SIDES:
            belfry.hole(side, -0.7, 0.7, 13.3, 15.6)
        with k.floodlit(12.6, 5.0):
            B.walls(belfry)
            for side in SIDES:
                with B.facade(belfry, side):
                    k.put(shapes.reveal(-0.7, 0.7, 13.3, 15.6, 0.3, parts.WALL_FRAME, "lrtb"), trim)
                    k.put(cube((-0.7, 0.26, 13.3), (0.7, 0.3, 15.6), 0.0, ("+y",)), IRON)
                    for i in range(7):
                        k.put(cube((-0.7, 0.08, 13.4 + 0.31 * i), (0.7, 0.26, 13.5 + 0.31 * i), 0.0, ("+y", "-x", "+x")), trim)
        lamp_line(k, -1.6, 1.6, -1.6, 1.6, 12.75)
        crown(k, [(-1.6, -1.6), (1.6, -1.6), (1.6, 1.6), (-1.6, 1.6)], 15.8, trim, B.iseed + 4, back=0.25)
        k.put(shapes.quad((-1.6, -1.6, 16.2), (1.6, -1.6, 16.2), (1.6, 1.6, 16.2), (-1.6, 1.6, 16.2)), trim)
        turn = math.radians(22.5)
        with k.floodlit(16.2, 7.0):
            k.put(shapes.lathe([(1.45, 0.0), (1.4, 0.3), (0.0, 10.6)], 8, (0.0, 0.0, 16.2), phase=turn, smooth=False), B.colour("spire", "shingle_grey"))
        k.snow(shapes.lathe([(1.45, 0.3), (1.1, 2.6)], 8, (0.0, 0.0, 16.2), phase=turn, smooth=False))
        k.put(shapes.cylinder((0.0, 0.0, 26.6), 0.04, 1.1, segments=5), "gold_trim")
        with k.b.at(m_translate((0.0, 0.0, 28.0))):
            k.put(parts.plate(shapes.star_outline(5, 0.5, 0.21), -0.05, 0.05, back=True), "gold_trim")
    return B.finish()


def _marquee(B, points, z0, z1, text, board):
    """A canopy over the doors of a theatre: boards of light with letters between two rows of bulbs."""
    k = B.k
    edge = Outline(points)
    k.put(shapes.loft([[(x, y, z0) for x, y in points], [(x, y, z1) for x, y in points]], caps=("flat", "flat"), smooth=False), board)
    count = 0
    for side, words in zip(edge.sides, text):
        if not words:
            continue
        u0, u1 = edge.span(side)
        with B.facade(edge, side):
            k.put(cube((u0 + 0.2, -0.08, z0 + 0.2), (u1 - 0.2, 0.0, z1 - 0.2), 0.0, ("+y",)), "sign_lit")
            size = min(0.62, 7.0 * (u1 - u0 - 1.0) / (6 * len(words)))
            k.puts(letters.text_pieces(words, 0.0, 0.5 * (z0 + z1 - size), size, depth=0.03, y_face=-0.08), IRON)
            bulbs = int((u1 - u0) / 0.34)
            for i in range(bulbs):
                for z in (z0 + 0.09, z1 - 0.09):
                    count += 1
                    parts.bulb(k, u0 + (u1 - u0) * (i + 0.5) / bulbs, -0.05, z, count, (0.055, 0.055, 0.055), "bulb_warm")
    xs, ys = [x for x, _ in points], [y for _, y in points]
    k.snow(shapes.snow_field(min(xs) + 0.02, max(xs) - 0.02, min(ys) + 0.02, max(ys) - 0.02, z1, 0.14, cell=0.45, seed=B.iseed + 31, edges={"+y": "wall"},
                             skip=lambda x, y: any((bx - ax) * (y - ay) - (by - ay) * (x - ax) < 0.0 for (ax, ay), (bx, by) in zip(points, points[1:]))))


def playhouse(spec, palette):
    """A theatre of the twenties: three tall windows of the foyer over a marquee, its name on a tall blade of bulbs,
    and the high stage house behind it."""
    B = Building(spec, palette)
    k = B.k
    k.pane = "glass_hall"
    w, d = spec["w"], spec["d"]
    wall, stone, trim = B.colour("wall", "brick_brown"), B.colour("stone", "limestone"), B.colour("trim", "terracotta")
    accent, gold = B.colour("accent", "paint_barn"), B.colour("gold", "gold_trim")
    x0, x1, y0, y1 = -w / 2.0, w / 2.0, -d / 2.0, d / 2.0
    top, stage, ys = 15.0, 21.0, y1 - 8.6
    front = B.block(x0, x1, y0, y0 + 5.0, 0.0, top + 0.6, stone)
    house = B.block(x0 + 0.6, x1 - 0.6, y0 + 5.0, ys, 0.0, top - 1.6, wall, sides=("left", "right"))
    tower = B.block(x0 + 0.6, x1 - 0.6, ys, y1, 0.0, stage, wall)
    front.hole("front", x0 + 1.4, x1 - 1.4, 0.05, 3.5)
    arches = [(x - 1.35, x + 1.35, 6.4, 12.2) for x in (-0.31 * w, 0.0, 0.31 * w)]
    for rect in arches:
        front.hole("front", *rect)
    side_rows = []
    for side in ("left", "right"):
        side_rows.append(_rows(B, front, side, 1, [(1.2, 3.4), (6.6, 8.8), (10.2, 12.2)], 1.3, frame=trim, reveal=stone, sill=trim))
    side_rows.append(_rows(B, tower, "back", 4, [(6.2, 7.6), (15.8, 17.2)], 1.3, frame=trim, reveal=wall, sill=trim))
    tower.hole("back", -1.7, 1.7, 0.2, 4.4)
    for block in (front, house, tower):
        B.walls(block)
    for build in side_rows:
        build()
    with B.facade(front, "front"):
        parts.storefront(k, x0 + 1.4, x1 - 1.4, 0.05, 3.5, B.window_seed(), display="glass_hall", frame=accent, wall=stone, door_w=3.2, mullions=3, bulkhead=0.4, transom_h=0.5, sign=None)
        with k.floodlit(4.8, 11.0):
            for x in (x0 + 0.7, -0.155 * w, 0.155 * w, x1 - 0.7):  # half columns between the windows
                k.put(cube((x - 0.62, -0.3, 5.2), (x + 0.62, 0.0, 6.1), 0.02, ("+y",)), stone)
                k.put(shapes.lathe([(0.45, 0.0), (0.42, 3.0), (0.37, 6.6)], 12, (x, -0.02, 6.1), caps=(None, None)), stone)
                k.put(cube((x - 0.6, -0.55, 12.7), (x + 0.6, 0.0, 13.2), 0.03, ("+y",)), trim)
        for rect in arches:
            parts.arched_window(k, *rect, B.window_seed(), recess=0.4, sash_swatch=gold, wall=stone, arch_swatch=trim, sill_swatch=trim)
        parts.blade_sign(k, 0.0, 6.2, spec["sign"], board=accent, letters_swatch="bulb_warm", out=1.8, seed=B.iseed + 1, size=1.9)
        long = (0.42 * len(spec["sign"]) + 0.3) * 1.9
        for i in range(int(long / 0.3)):  # bulbs along the edges of the blade
            for s in (-1.0, 1.0):
                parts.bulb(k, s * 0.03, -1.96, 6.35 + 0.3 * i, i, (0.055, 0.055, 0.055), "bulb_gold")
    _marquee(B, [(x0 + 0.8, y0), (-0.3 * w, y0 - 4.0), (0.3 * w, y0 - 4.0), (x1 - 0.8, y0)], 3.8, 5.3, ("TONIGHT", spec["marquee"], "TONIGHT"), accent)
    crown(k, [(x0, y0), (x1, y0), (x1, y0 + 5.0), (x0, y0 + 5.0)], top - 0.5, trim, B.iseed + 2, scale=2.0, back=0.3)
    roofs.flat_roof(k, x0, x1, y0, y0 + 5.0, top - 0.1, top + 0.42, wall=stone, coping=trim, coping_sides="", seed=B.iseed + 3)
    # The hall has a low vault, the stage house a flat roof with its gear.
    zh = top - 1.6
    rise, yh0, yh1 = 2.2, y0 + 5.0, ys
    arc = [(x0 + 0.6 + (w - 1.2) * i / 8.0, zh + rise * math.sin(math.pi * i / 8.0)) for i in range(9)]
    k.put(shapes.loft([[(x, yh0, z) for x, z in arc], [(x, yh1, z) for x, z in arc]], closed=False), "tar_black")
    k.snow(shapes.loft([[(x, yh0 + 0.02, z + 0.14 * math.sin(math.pi * (0.1 + 0.8 * i / 8.0))) for i, (x, z) in enumerate(arc)], [(x, yh1 - 0.02, z + 0.14 * math.sin(math.pi * (0.1 + 0.8 * i / 8.0))) for i, (x, z) in enumerate(arc)]], closed=False))
    crown(k, [(tower.x0, ys), (tower.x1, ys), (tower.x1, y1), (tower.x0, y1)], stage - 0.7, trim, B.iseed + 4, scale=1.3)
    roofs.flat_roof(k, tower.x0, tower.x1, ys, y1, stage - 0.6, stage, wall=wall, coping=trim, coping_sides="", seed=B.iseed + 5,
                    blocks=[roofs.skylight(k, -2.6, 2.6, ys + 2.4, ys + 5.4, stage - 0.55, seed=B.iseed + 6), roofs.ac_unit(k, x1 - 3.4, y1 - 2.6, stage - 0.55, w=1.8, d=1.4, h=1.1, seed=B.iseed + 7)])
    with B.facade(tower, "back"):
        k.put(shapes.reveal(-1.7, 1.7, 0.2, 4.4, 0.3, parts.WALL_FRAME, "lrtb"), trim)
        k.put(cube((-1.7, 0.24, 0.2), (1.7, 0.3, 4.4), 0.0, ("+y",)), accent)
        k.put(cube((-0.03, 0.2, 0.2), (0.03, 0.24, 4.4), 0.0, ("+y",)), IRON)
        for s in (-1.0, 1.0):
            parts.wall_lantern(k, s * 2.2, 3.0)
    for side in ("left", "right"):
        with B.facade(tower, side):
            k.puts(letters.text_pieces(spec["sign"], 0.5 * sum(tower.span(side)), stage - 3.4, 7.0 * 7.0 / (6 * len(spec["sign"])), depth=0.02, y_face=-0.02), "awning_cream")
        with B.facade(house, side):
            u0, u1 = house.span(side)
            xc = 0.5 * (u0 + u1)
            k.put(cube((xc - 0.75, -0.06, 0.1), (xc + 0.75, 0.0, 2.5), 0.01, ("+y",)), accent)
            parts.wall_lantern(k, xc, 3.1)
            k.put(cube((xc - 0.95, -0.7, 2.6), (xc + 0.95, 0.0, 2.72), 0.0, ("+y",)), IRON)
            for x in (0.75 * u0 + 0.25 * u1, 0.25 * u0 + 0.75 * u1):
                k.put(cube((x - 0.35, -0.3, 0.0), (x + 0.35, 0.0, zh - 0.6), 0.02, ("+y", "-z")), wall)
    return B.finish()


def market_hall(spec, palette):
    """A market of iron and glass on brick arches: from above one looks through the roof into the lit hall."""
    B = Building(spec, palette)
    k = B.k
    k.pane = "glass_hall"
    w, d = spec["w"], spec["d"]
    wall, stone, iron = B.colour("wall", "brick_orange"), B.colour("stone", "limestone"), B.colour("iron", "pine_green")
    x0, x1, y0, y1 = -w / 2.0, w / 2.0, -d / 2.0, d / 2.0
    eave = 5.6
    main = B.block(x0, x1, y0, y1, 0.0, eave, wall)
    rects = []
    for side in SIDES:
        u0, u1 = main.span(side)
        count = int((u1 - u0) / 3.5)
        count += 1 - count % 2
        for c in range(count):
            xc = u0 + (u1 - u0) * (c + 0.5) / count
            if side == "front" and c == count // 2:
                continue
            rects.append((side, c == count // 2, (xc - 1.15, xc + 1.15, 0.1 if c == count // 2 else 0.9, 4.6)))
            main.hole(side, *rects[-1][2])
    main.hole("front", -1.6, 1.6, 0.0, 4.2)
    B.walls(main)
    for side, gate, rect in rects:
        with B.facade(main, side):
            parts.arched_window(k, *rect, B.window_seed(), recess=0.25, sash_swatch=iron, wall=wall, arch_swatch=stone, sill_swatch=stone, segments=4 if shapes.COARSE == 2 else 8)
            for x in (0.5 * (rect[0] + rect[1]) - 0.55, 0.5 * (rect[0] + rect[1]) + 0.55):
                k.put(cube((x - 0.03, 0.17, rect[2]), (x + 0.03, 0.25, rect[3] - 0.5), 0.0, ("+y", "-z", "+z")), iron)
    for side in SIDES:
        u0, u1 = main.span(side)
        with B.facade(main, side):
            for p, q in ((u0, -1.6), (1.6, u1)) if side == "front" else ((u0, u1),):
                parts.band(k, p, q, 0.0, 0.7, 0.1, stone)
    # The way in: a porch with its own gable and the name on it.
    with B.facade(main, "front"):
        k.put(shapes.reveal(-1.6, 1.6, 0.0, 4.2, 0.4, parts.WALL_FRAME, "lrt"), stone)
        parts.glazed_grid(k, -1.6, 1.6, 0.0, 4.2, 4, 3, 0.4, B.window_seed(), iron)
        for s in (-1.0, 1.0):
            k.put(cube((s * 2.35 - 0.4, -1.4, 0.0), (s * 2.35 + 0.4, 0.0, 4.6), 0.02, ("+y", "-z")), wall)
            parts.wall_lantern(k, s * 3.2, 2.7)
        size = 0.52
        half = max(3.0, letters.text_width(spec["sign"], size) / 2.0 + 0.4)
        k.put(cube((-half, -1.55, 4.6), (half, 0.1, 5.5), 0.02), iron)
        k.puts(letters.text_pieces(spec["sign"], 0.0, 4.8, size, depth=0.04, y_face=-1.55), "bulb_warm")
    with B.b.at(m_rotate("z", 90.0)):
        roofs.gable_roof(k, y0 - 1.4, y0 + 2.4, -half + 0.1, half - 0.1, 5.5, 30.0, swatch="shingle_grey", wall=iron, trim=iron, overhang=0.2, gable_over=0.12, seed=B.iseed + 1, gable_walls=(True, False))
    # Low roofs along both sides, a band of windows above them, and the vault of glass, which glows as one.
    nave, low, sill = 0.3 * d, 7.4, 8.8
    k.pane, glow = "glass_lantern", B.window_seed()
    for turn in (0.0, 180.0):
        with k.b.at(m_rotate("z", turn)):
            slope = [(-y1 - 0.4, eave - 0.05), (-nave, low), (-nave, low + 0.16), (-y1 - 0.4, eave + 0.11)]
            k.put(shapes.prism(slope, w + 0.7, ((0.0, 0.0, 0.0), (0.0, 1.0, 0.0), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0))), "shingle_grey")
            k.snow(shapes.loft([[(x0 - 0.33, y, z), (x1 + 0.33, y, z)] for y, z in ((-y1 - 0.44, eave + 0.06), (-y1 - 0.38, eave + 0.27), (-nave - 0.3, low + 0.24), (-nave, low + 0.34))], closed=False))
            with k.b.at(m_translate((0.0, -nave, 0.0))):
                parts.glazed_grid(k, x0, x1, low + 0.1, sill, int(w / 1.6), 1, 0.0, glow, iron, rooms=int(w / 4.8))
            strips = 4
            arc = [(-nave * math.cos(0.5 * math.pi * i / strips), sill + 0.82 * nave * math.sin(0.5 * math.pi * i / strips)) for i in range(strips + 1)]
            for (ya, za), (yb, zb) in zip(arc, arc[1:]):
                with k.b.at(m_translate((0.0, ya, za)), m_rotate("x", math.degrees(math.atan2(zb - za, yb - ya)) - 90.0)):
                    parts.glazed_grid(k, x0, x1, 0.0, math.hypot(yb - ya, zb - za), int(w / 1.6), 1, 0.0, glow, iron, bar=0.09, deep=0.1, rooms=int(w / 4.8))
            k.put(cube((x0 - 0.1, -nave - 0.16, sill - 0.08), (x1 + 0.1, -nave + 0.05, sill + 0.08), 0.0, ("+y",)), iron)
    ends = Outline([(x0, y0), (x1, y0), (x1, y1), (x0, y1)])
    for side in (1, 3):  # fans of glass in the two ends
        with B.facade(ends, side):
            tri = [(-y1 - 0.0, eave), (y1, eave), (nave, low + 0.1), (-nave, low + 0.1)]
            k.put(parts.flat(tri, 0.0), wall)
            fan = [(-nave, low + 0.1), (nave, low + 0.1)] + [(nave * math.cos(math.pi * i / 10), sill + 0.82 * nave * math.sin(math.pi * i / 10)) for i in range(11)]
            k.glass(-nave, nave, low + 0.1, sill + 0.82 * nave, 0.0, glow, outline=fan)
            for i in range(1, 6):
                a = math.pi * i / 6
                k.put(shapes.tube([(0.0, -0.05, sill), (nave * math.cos(a), -0.05, sill + 0.82 * nave * math.sin(a))], 0.06, segments=4), iron)
            k.put(shapes.tube([(x, -0.05, z) for x, z in fan[2:]], 0.12, segments=5), iron)
            k.put(cube((-nave, -0.1, sill - 0.07), (nave, 0.0, sill + 0.07), 0.0, ("+y",)), iron)
            dial(k, sill + 0.3 * nave, 0.85, iron, 7, 20)
    # The ridge: a long lantern that lets the steam out, with snow on it.
    zr = sill + 0.82 * nave
    k.put(cube((x0 + 1.0, -0.6, zr - 0.12), (x1 - 1.0, 0.6, zr + 0.55), 0.02, ("-z",)), iron)
    k.put(cube((x0 + 0.8, -0.8, zr + 0.55), (x1 - 0.8, 0.8, zr + 0.68), 0.02), iron)
    k.snow(shapes.snow_field(x0 + 0.8, x1 - 0.8, -0.8, 0.8, zr + 0.68, 0.18, cell=0.5, seed=B.iseed + 7))
    return B.finish()
