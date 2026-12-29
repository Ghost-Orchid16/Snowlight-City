"""Houses that fill whole districts: blocks of flats round a front court, walk-ups with bay windows, old brick
warehouses with factory windows by the river, and office houses with wide windows and a heavy cornice.
Generic names only.
"""

import math

from . import decks, letters, parts, roofs, shapes, trees
from .building import PROFILES, SIDES, Building
from .mesh import m_translate
from .shapes import box_between as cube
from .skyline import SHOPS, portal, way_round
from .towers import simple_window

IRON = "iron_black"


def _openings(block, side, count, floors, wide, low, high, skip=()):
    """Holes for `count` windows on every floor of a side, `low` to `high` metres above it. skip: (column, floor)."""
    u0, u1 = block.span(side)
    out = []
    for c in range(count):
        xc = u0 + (u1 - u0) * (c + 0.5) / count
        for f, z in enumerate(floors):
            if (c, f) not in skip:
                out.append((xc - wide / 2.0, xc + wide / 2.0, z + low, z + high))
                block.hole(side, *out[-1])
    return out


def crown(k, points, z, swatch, seed, scale=1.0, profile="crown", back=0.28):
    """A cornice with its snow right round an outline. Returns how high it is."""
    path, outs = way_round(points, z)
    outline = [(u * scale, v * scale) for u, v in PROFILES[profile]]
    deep, high = max(u for u, _ in outline), max(v for _, v in outline)
    if shapes.COARSE == 2:
        outline = [(0.0, 0.0), (deep, 0.0), (deep, high), (0.0, high)]
    k.put(shapes.sweep(outline, path, outs, caps=(False, False), skip_edges=(len(outline) - 1,)), swatch)
    k.snow(shapes.snow_ridge([(x, y, z + high) for x, y, _ in path], outs, back, 0.9 * deep, 0.1 * max(1.0, scale), droop=0.05, seed=seed, ends=(False, False), sides=5, step=0.6))
    return high


def courtyard(spec, palette):
    """Flats in the shape of a U: two wings with bay windows, and between them a court with firs and the way in."""
    B = Building(spec, palette)
    k = B.k
    w, d, floors = spec["w"], spec["d"], spec["floors"]
    wall, stone, sash = B.colour("wall", "brick_red"), B.colour("stone", "limestone"), B.colour("sash", "wood_white")
    x0, x1, y0, y1 = -w / 2.0, w / 2.0, -d / 2.0, d / 2.0
    wide, deep = spec.get("wing", 7.6), spec.get("court", 7.4)
    a, c, yc = x0 + wide, x1 - wide, y0 + deep  # the court lies between a and c, in front of yc
    storey, levels = 3.1, [0.9 + 3.1 * f for f in range(floors)]
    top = 0.9 + storey * floors + 0.3
    high = top + 0.46
    rear = B.block(x0, x1, yc, y1, 0.0, high, wall)
    left = B.block(x0, a, y0, yc, 0.0, high, wall, sides=("front", "right", "left"))
    right = B.block(c, x1, y0, yc, 0.0, high, wall, sides=("front", "right", "left"))
    plain = [(rear, "back", _openings(rear, "back", max(5, int(w / 3.4)), levels, 1.1, 0.8, 2.5))]
    for side in ("left", "right"):
        plain.append((rear, side, _openings(rear, side, 3, levels, 1.0, 0.8, 2.5)))
    for wing in (left, right):
        for side in ("left", "right"):
            plain.append((wing, side, _openings(wing, side, 2, levels, 1.1, 0.8, 2.5)))
    count = max(3, 2 * int((c - a) / 5.4) + 1)
    court = []
    for n in range(count):
        xc = a + (c - a) * (n + 0.5) / count
        for f, z in enumerate(levels):
            if f or n != count // 2:
                court.append((xc - 0.55, xc + 0.55, z + 0.8, z + 2.5))
                rear.hole("front", *court[-1])
    rear.hole("front", -0.95, 0.95, 0.0, 3.3)
    for block in (rear, left, right):
        for side in block.sides:
            u0, u1 = block.span(side)
            parts_of = [(u0, u1)] if (block, side) != (rear, "front") else [(a, c)]
            with B.facade(block, side):
                k.put(shapes.wall(*parts_of[0], block.z0, block.z1, parts.WALL_FRAME, block.openings[side]), wall)
                for lo, up, out in ((0.0, 0.75, 0.08), (0.9 + storey - 0.2, 0.22, 0.07)):
                    if (block, side) == (rear, "front"):
                        for p, q in ((a, -0.95), (0.95, c)) if lo == 0.0 else ((a, c),):
                            parts.band(k, p, q, lo, up, out, stone)
                    else:
                        parts.band(k, u0 - (0.0 if block is not rear and side != "front" else out), u1 + (0.0 if block is not rear and side != "front" else out), lo, up, out, stone)
    for block, side, rects in plain:
        with B.facade(block, side):
            for rect in rects:
                simple_window(k, *rect, B.window_seed(), recess=0.17, frame=sash, reveal=wall, sill=stone)
    with B.facade(rear, "front"):
        for rect in court:
            parts.window(k, *rect, B.window_seed(), recess=0.18, bars="2/2", sash_swatch=sash, reveal=wall, sill_swatch=stone, lintel="flat", lintel_swatch=stone)
        parts.door(k, -0.95, 0.95, 0.0, 3.3, colour=B.colour("door", "bronze"), wall=stone, recess=0.3, leaves=2, glazed=True, seeds=(B.window_seed(), B.window_seed()),
                   transom=B.window_seed(), transom_h=0.6, surround="pediment", surround_swatch=stone, step=True, step_swatch=stone, lanterns=True, wreath_on=True)
    for wing in (left, right):
        mid = 0.5 * (wing.x0 + wing.x1)
        with B.facade(wing, "front"):
            parts.bay_window(k, mid, 2.2, 0.9, 0.9, top - 0.25, [(z + 0.7, z + 2.5) for z in levels], B.window_seed(), wall=stone, trim=stone, sash_swatch=sash)
    # The gate of the court: two piers with globes, the name between them, and firs along the path.
    for x in (a + 0.45, c - 0.45):
        k.put(cube((x - 0.42, y0 + 0.1, 0.0), (x + 0.42, y0 + 0.94, 2.3), 0.02, ("-z",)), stone)
        k.put(cube((x - 0.52, y0, 2.3), (x + 0.52, y0 + 1.04, 2.48), 0.02), stone)
        k.put(shapes.ellipsoid((x, y0 + 0.52, 2.78), (0.27, 0.27, 0.3), 10, 6), "lamp_gold")
        k.snow(shapes.lathe([(0.2, 3.0), (0.1, 3.08), (0.0, 3.1)], 8, (x, y0 + 0.52, 0.0)))
    long = c - a - 1.8
    k.put(shapes.tube([(a + 0.9, y0 + 0.52, 2.35), (0.0, y0 + 0.52, 3.6), (c - 0.9, y0 + 0.52, 2.35)], 0.06, segments=6), IRON)
    text = spec["sign"]
    tall = min(0.42, 7.0 * (long - 1.2) / (6 * len(text)))
    k.put(cube((-letters.text_width(text, tall) / 2.0 - 0.2, y0 + 0.44, 2.62), (letters.text_width(text, tall) / 2.0 + 0.2, y0 + 0.6, 2.62 + 1.6 * tall), 0.01), B.colour("board", "pine_green"))
    k.puts(letters.text_pieces(text, 0.0, 2.62 + 0.3 * tall, tall, depth=0.03, y_face=y0 + 0.44), "bulb_warm")
    for i, (x, y) in enumerate(((a + 1.5, y0 + 2.6), (c - 1.5, y0 + 2.6), (a + 1.7, y0 + 5.2), (c - 1.7, y0 + 5.2))):
        with k.b.at(m_translate((x, y, 0.0))):
            trees.light_fir(k, 2.5, [(0.1, 0.95), (0.8, 0.72), (1.55, 0.44), (2.25, 0.14)], 4, ("fir_green", "fir_light"), B.iseed + i)
            for n in range(14):
                t = (n + 0.5) / 14.0
                r = 0.95 * (1.0 - 0.88 * t) + 0.04
                parts.bulb(k, r * math.cos(2.4 * n), r * math.sin(2.4 * n), 0.25 + 2.05 * t, n, (0.05, 0.05, 0.05), ("bulb_warm", "bulb_red", "bulb_gold", "bulb_green")[n % 4])
    k.snow(shapes.snow_field(a, c, y0 + 1.0, yc, 0.0, 0.16, cell=0.45, seed=B.iseed + 3, edges={"-x": "wall", "+x": "wall", "+y": "wall"}, shape=lambda x, y: 0.12 if abs(x) < 1.0 else 1.0))
    # The roof: one deck over all three parts.
    outline = [(x0, y0), (a, y0), (a, yc), (c, yc), (c, y0), (x1, y0), (x1, y1), (x0, y1)]
    crown(k, outline, top, B.colour("cornice", stone), B.iseed + 5)
    t = 0.25
    k.put(shapes.wall(-c - t, -a + t, top - 0.05, high, ((0.0, yc + t, 0.0), (-1.0, 0.0, 0.0), (0.0, 0.0, 1.0))), wall)
    k.put(shapes.quad((a - t, yc, high), (c + t, yc, high), (c + t, yc + t, high), (a - t, yc + t, high)), stone)
    blocks = [roofs.bulkhead(k, -1.4, 1.4, y1 - 5.4, y1 - 2.6, top - 0.05, 2.5, swatch=wall, seed=B.iseed + 6),
              roofs.chimney(k, x0 + 2.2, y1 - 1.6, 0.8, 1.3, top - 0.1, high + 1.3, swatch=wall, cap=stone, seed=B.iseed + 7),
              roofs.chimney(k, x1 - 2.2, y1 - 1.6, 0.8, 1.3, top - 0.1, high + 1.3, swatch=wall, cap=stone, seed=B.iseed + 8)]
    if spec.get("water_tower"):
        blocks.append(roofs.water_tower(k, x1 - 4.4, yc + 3.4, top, seed=B.iseed + 9))
    roofs.flat_roof(k, x0, x1, yc + t, y1, top - 0.05, high, wall=wall, coping=stone, thick=t, blocks=blocks, seed=B.iseed + 10, sides="blr", coping_sides="")
    for wing, stands in ((left, roofs.vent(k, 0.5 * (left.x0 + left.x1), y0 + 3.0, top)), (right, decks.garden(k, right.x0 + 1.1, right.x1 - 1.1, y0 + 1.4, y0 + 6.2, top - 0.05, B.iseed + 41, firs=3))):
        roofs.flat_roof(k, wing.x0, wing.x1, wing.y0, yc + t, top - 0.05, high, wall=wall, coping=stone, thick=t, blocks=[stands], seed=B.iseed + 11, sides="flr", coping_sides="")
    return B.finish()


def walkup(spec, palette):
    """Four floors without a lift: a stoop in the middle, and a stack of bay windows on either side of it."""
    B = Building(spec, palette)
    k = B.k
    w, d, floors = spec["w"], spec["d"], spec.get("floors", 4)
    wall, stone, sash = B.colour("wall", "brick_brown"), B.colour("stone", "sandstone"), B.colour("sash", "wood_white")
    trim = B.colour("trim", stone)
    x0, x1, y0, y1 = -w / 2.0, w / 2.0, -d / 2.0, d / 2.0
    ground = 1.15
    levels = [ground + 3.2 * f for f in range(floors)]
    top = ground + 3.2 * floors + 0.35
    high = top + 0.46
    main = B.block(x0, x1, y0, y1, 0.0, high, wall)
    main.hole("front", -0.85, 0.85, ground, ground + 2.9)
    middle = [(s - 0.5, s + 0.5, z + 0.85, z + 2.6) for z in levels[1:] for s in ((-0.75, 0.75) if w > 14 else (0.0,))]
    outer = [(s * (x1 - 0.95) - 0.42, s * (x1 - 0.95) + 0.42, z + 0.85, z + 2.6) for z in levels for s in (-1.0, 1.0)] if w > 15.5 else []
    for rect in middle + outer:
        main.hole("front", *rect)
    plain = [("back", _openings(main, "back", 5, levels, 1.0, 0.8, 2.45))] + [(side, _openings(main, side, 3, levels, 0.95, 0.8, 2.45)) for side in ("left", "right")]
    B.walls(main)
    with B.facade(main, "front"):
        parts.band(k, x0 - 0.06, x1 + 0.06, 0.0, ground - 0.1, 0.08, stone)
        parts.stoop(k, -1.2, 1.2, ground, swatch=stone, seed=B.iseed)
        parts.door(k, -0.85, 0.85, ground, ground + 2.9, colour=B.colour("door", "door_green"), wall=wall, recess=0.3, leaves=2, transom=B.window_seed(), transom_h=0.5,
                   surround="hood", surround_swatch=stone, step=False, wreath_on=True, lanterns=True)
        for rect in middle + outer:
            parts.window(k, *rect, B.window_seed(), recess=0.18, bars="2/2", sash_swatch=sash, reveal=wall, sill_swatch=stone, lintel=spec.get("lintel", "keystone"), lintel_swatch=stone)
        for s in (-1.0, 1.0):
            parts.bay_window(k, s * spec.get("bays_at", 0.27) * w, 2.0, 0.95, 0.35, top - 0.5, [(z + 0.7, z + 2.6) for z in levels], B.window_seed(), wall=trim, trim=trim, sash_swatch=sash)
        if spec.get("sign"):
            k.puts(letters.text_pieces(spec["sign"], 0.0, levels[1] + 0.15, 0.34, depth=0.03, y_face=-0.02), "gold_trim")
    for side, rects in plain:
        with B.facade(main, side):
            for rect in rects:
                simple_window(k, *rect, B.window_seed(), recess=0.16, frame=sash, reveal=wall, sill=stone)
    with B.facade(main, "back"):
        parts.fire_escape(k, -1.5, 1.5, [z + 0.55 for z in levels[1:]], B.iseed + 4, depth=0.9)
    B.cornice(main, top, sides="all", profile="crown", swatch=B.colour("cornice", stone), brackets=1.2, icicles=6, snow_back=0.2)
    blocks = [roofs.chimney(k, s * (x1 - 0.7), 1.5, 0.7, 1.4, top - 0.1, high + 1.2, swatch=wall, cap=stone, seed=B.iseed + 5 + int(s)) for s in (-1.0, 1.0)]
    blocks.append(roofs.skylight(k, -1.1, 1.1, -1.6, 0.6, top, seed=B.iseed + 8))
    roofs.flat_roof(k, x0, x1, y0, y1, top - 0.05, high, wall=wall, coping=stone, blocks=blocks, seed=B.iseed + 9, coping_sides="")
    return B.finish()


def _factory_window(k, x0, x1, z0, z1, seed, *, wall, frame, stone, recess=0.24, columns=4, rows=3):
    """A wide window of many small panes under a flat arch of bricks."""
    k.put(shapes.reveal(x0, x1, z0, z1, recess, parts.WALL_FRAME, "lrtb"), wall)
    parts.glazed_grid(k, x0, x1, z0, z1, columns, rows, recess, seed, frame, bar=0.06, deep=0.06)
    k.put(cube((x0 - 0.1, -0.1, z0 - 0.13), (x1 + 0.1, 0.0, z0), 0.0, ("+y",)), stone)
    k.snow(shapes.snow_sill(x0 - 0.08, x1 + 0.08, 0.0, -0.12, z0, 0.06, droop=0.02, seed=int(seed * 997), sides=4, step=0.7))
    k.put(shapes.prism([(x0 - 0.2, z1), (x1 + 0.2, z1), (x1 + 0.12, z1 + 0.34), (0.5 * (x0 + x1), z1 + 0.44), (x0 - 0.12, z1 + 0.34)], 0.06,
                       ((0.0, -0.06, 0.0), (1.0, 0.0, 0.0), (0.0, 0.0, 1.0), (0.0, 1.0, 0.0)), centered=False, caps=(True, False)), stone)


def _stack(k, x, y, z, high, radius, swatch, seed):
    """A tall round factory chimney with an iron band at every few metres."""
    k.put(shapes.lathe([(1.25 * radius, 0.0), (1.2 * radius, 1.6), (radius, 1.9), (0.72 * radius, high - 0.8), (0.9 * radius, high - 0.5), (0.9 * radius, high), (0.55 * radius, high), (0.55 * radius, high - 0.7)], 14, (x, y, z)), swatch)
    for i in range(3):
        t = 0.35 + 0.2 * i
        k.put(shapes.torus((x, y, z + t * high), (1.0 - 0.28 * t) * radius + 0.03, 0.05, segments=14, sides=4), IRON)
    k.put(shapes.lathe([(0.56 * radius, high - 0.6), (0.0, high - 0.6)], 14, (x, y, z)), "tar_black")  # soot
    k.snow(shapes.torus((x, y, z + high), 0.74 * radius, 0.13 * radius, segments=14, sides=5, scale=(1.0, 1.0, 0.7)))
    k.b.mesh.extras.setdefault("smoke", []).append([round(x, 3), round(y, 3), round(z + high + 0.4, 3)])
    return (x - 1.2 * radius, x + 1.2 * radius, y - 1.2 * radius, y + 1.2 * radius)


def loft(spec, palette):
    """A brick warehouse by the river that people live and work in now: factory windows between piers, a loading
    dock under an iron roof, its old name in tall letters on the walls and on the roof."""
    B = Building(spec, palette)
    k = B.k
    k.pane = "glass_office"
    w, d, floors = spec["w"], spec["d"], spec["floors"]
    wall, stone, frame = B.colour("wall", "brick_red"), B.colour("stone", "limestone_dark"), B.colour("frame", "iron_black")
    x0, x1, y0, y1 = -w / 2.0, w / 2.0, -d / 2.0, d / 2.0
    storey, saw = 3.9, spec.get("sawtooth", False)
    levels = [1.1 + storey * f for f in range(floors)]
    top = 1.1 + storey * floors + 0.2
    high = top + 0.75
    main = B.block(x0, x1, y0, y1, 0.0, high, wall)
    bays = spec.get("bays", 5)
    dock = spec.get("dock", 1)  # the bay with the loading dock
    counts = {"front": bays, "back": bays, "left": spec.get("deep", 4), "right": spec.get("deep", 4)}
    rects = {side: _openings(main, side, counts[side], levels, min(2.9, 0.72 * (main.span(side)[1] - main.span(side)[0]) / counts[side]), 0.55, 3.0,
                             skip=((dock, 0), (bays // 2 + 1, 0)) if side == "front" else ()) for side in SIDES}
    bay = w / bays
    gate, door = x0 + (dock + 0.5) * bay, x0 + (bays // 2 + 1.5) * bay
    leaf = B.colour("gate", "paint_teal")
    main.hole("front", gate - 1.5, gate + 1.5, 1.1, 4.3)
    main.hole("front", door - 0.8, door + 0.8, 0.1, 3.5)
    B.walls(main)
    for side in SIDES:
        u0, u1 = main.span(side)
        with B.facade(main, side):
            for rect in rects[side]:
                _factory_window(k, *rect, B.window_seed(), wall=wall, frame=frame, stone=stone)
            for n in range(counts[side] + 1):  # piers from the ground to the parapet
                x = u0 + (u1 - u0) * n / counts[side]
                a, c = max(u0, x - 0.42), min(u1, x + 0.42)
                k.put(cube((a, -0.16, 0.0), (c, 0.0, top - 0.2), 0.015, ("+y", "-z")), wall)
            parts.band(k, u0 - 0.16, u1 + 0.16, top - 0.2, 0.4, 0.22, stone)
            parts.band(k, u0 - 0.16, u1 + 0.16, 0.0, 0.7, 0.2, stone)
    with B.facade(main, "front"):
        k.put(shapes.reveal(gate - 1.5, gate + 1.5, 1.1, 4.3, 0.3, parts.WALL_FRAME, "lrtb"), stone)
        k.put(cube((gate - 1.5, 0.24, 1.1), (gate + 1.5, 0.3, 4.3), 0.0, ("+y",)), leaf)
        for i in range(4):
            a = gate - 1.5 + 0.75 * i
            k.put(cube((a + 0.05, 0.19, 1.2), (a + 0.7, 0.24, 2.7), 0.01, ("+y",)), leaf)
            with k.panes("glass_plain"):
                k.glass(a + 0.12, a + 0.63, 2.9, 4.0, 0.232, B.window_seed())
        k.put(cube((gate - 2.6, -2.0, 0.0), (gate + 2.6, 0.0, 1.05), 0.02, ("+y", "-z")), "concrete")
        k.snow(shapes.snow_field(gate - 2.55, gate + 2.55, -1.95, 0.0, 1.05, 0.09, cell=0.45, seed=B.iseed + 1, edges={"+y": "wall"}, shape=lambda x, y: 0.3 if abs(x - gate) < 1.4 else 1.0))
        roof = [(0.0, 4.95), (-2.6, 4.6), (-2.6, 4.72), (0.0, 5.07)]
        k.put(shapes.prism(roof, 5.6, ((gate, 0.0, 0.0), (0.0, 1.0, 0.0), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0)), skip_edges=(3,)), IRON)
        k.snow(shapes.quad((gate - 2.75, -2.5, 4.84), (gate + 2.75, -2.5, 4.84), (gate + 2.75, -0.02, 5.17), (gate - 2.75, -0.02, 5.17)))
        for s in (-1.0, 1.0):
            k.put(shapes.tube([(gate + s * 2.5, -2.4, 4.7), (gate + s * 2.5, -0.05, 6.4)], 0.045, segments=5), IRON)
            parts.wall_lantern(k, gate + s * 1.85, 3.4)
        parts.door(k, door - 0.8, door + 0.8, 0.1, 3.5, colour=leaf, wall=wall, recess=0.3, leaves=2, glazed=True, seeds=(B.window_seed(), B.window_seed()), transom=B.window_seed(),
                   transom_h=0.6, surround="casing", surround_swatch=stone, step=True, step_swatch=stone, wreath_on=True, lanterns=True)
    tall = min(1.1, 7.0 * (w - 4.0) / (6 * len(spec["sign"])))
    for side in ("front", "left", "right"):  # the old name on a painted board across the piers
        text = spec["sign"] if side == "front" else spec["sign"].split()[0]
        size = min(0.62, 7.0 * (main.span(side)[1] - main.span(side)[0] - 3.0) / (6 * len(text)))
        half = letters.text_width(text, size) / 2.0 + 0.35
        mid = door if side == "front" and floors == 2 else 0.0  # so low that the iron roof would hide it: over the door
        with B.facade(main, side):
            k.put(cube((mid - half, -0.22, levels[-1] - 0.42), (mid + half, 0.0, levels[-1] + 0.36), 0.015, ("+y",)), leaf)
            k.puts(letters.text_pieces(text, mid, levels[-1] - 0.34 + 0.5 * (0.62 - size), size, depth=0.03, y_face=-0.22), "paint_white")
    blocks = []
    if saw:  # a row of north lights, as on factories
        teeth = spec.get("teeth", 4)
        run = (y1 - y0 - 1.6) / teeth
        for n in range(teeth):
            a = y0 + 0.8 + n * run
            c = a + run
            profile = [(a, top), (c, top), (c, top + 0.16), (a + 0.1, top + 2.78), (a, top + 2.6)]  # up to the snow on it
            k.put(shapes.prism(profile, w - 1.6, ((0.0, 0.0, 0.0), (0.0, 1.0, 0.0), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0)), skip_edges=(0, 1, 2, 3, 4)), wall)
            with k.b.at(m_translate((0.0, a, 0.0))), k.panes("glass_hall"):
                parts.glazed_grid(k, x0 + 0.8, x1 - 0.8, top + 0.35, top + 2.42, int(w / 1.3), 2, 0.0, B.window_seed(), frame, bar=0.07)
            k.put(shapes.quad((x0 + 0.8, a, top - 0.05), (x1 - 0.8, a, top - 0.05), (x1 - 0.8, a, top + 0.36), (x0 + 0.8, a, top + 0.36)), wall)
            k.put(cube((x0 + 0.7, a - 0.16, top + 2.4), (x1 - 0.7, a + 0.1, top + 2.6), 0.0), frame)
            k.snow(shapes.loft([[(x0 + 0.8, a - 0.16, top + 2.6), (x1 - 0.8, a - 0.16, top + 2.6)], [(x0 + 0.8, a + 0.1, top + 2.78), (x1 - 0.8, a + 0.1, top + 2.78)],
                                [(x0 + 0.8, c, top + 0.16), (x1 - 0.8, c, top + 0.16)]], closed=False))
        blocks = [(x0 + 0.8, x1 - 0.8, y0 + 0.8, y1 - 0.8)]
    else:
        blocks = [roofs.water_tower(k, x1 - 4.0, y1 - 4.0, top, radius=1.6, height=2.9, legs=2.8, seed=B.iseed + 2),
                  roofs.bulkhead(k, x0 + 2.2, x0 + 5.4, 0.8, 4.0, top - 0.05, 3.0, swatch=wall, door=leaf, seed=B.iseed + 3),
                  roofs.skylight(k, -2.0, 1.2, 0.2, 4.6, top, seed=B.iseed + 4), decks.garden(k, 2.4, 8.2, -4.2, 0.4, top - 0.05, B.iseed + 5, firs=3),
                  roofs.vent(k, -5.0, -3.0, top, 0.9)]
        text, yy = spec["sign"], y0 + 1.3  # the name on the roof, in letters of light
        wide = letters.text_width(text, tall)
        for i in range(3):
            px = (0.5 * wide - 0.3) * (i - 1)
            k.put(cube((px - 0.05, yy + 0.02, top - 0.05), (px + 0.05, yy + 0.12, top + 1.55), 0.0), IRON)
            k.put(shapes.tube([(px, yy + 0.07, top + 1.4), (px, yy + 1.4, top)], 0.04, segments=4), IRON)
            k.lamplit(px, yy, top + 1.9, 6.0, 0.7)
        k.put(cube((-wide / 2.0 - 0.3, yy, top + 1.45), (wide / 2.0 + 0.3, yy + 0.14, top + 1.55), 0.0), IRON)
        k.puts(letters.text_pieces(text, 0.0, top + 1.55, tall, depth=0.09, y_face=yy + 0.1, back=True), B.colour("letters", "bulb_warm"))
    if spec.get("stack"):
        blocks.append(_stack(k, x0 + 2.4, y1 - 2.4, top - 0.1, spec["stack"], 1.0, wall, B.iseed + 6)) if not saw else _stack(k, x0 - 1.9, y1 - 2.4, 0.0, spec["stack"], 1.15, wall, B.iseed + 6)
    roofs.flat_roof(k, x0, x1, y0, y1, top - 0.05, high, wall=wall, coping=stone, thick=0.32, blocks=blocks, seed=B.iseed + 7)
    return B.finish()


def office_house(spec, palette):
    """An office house of about 1900: shops in the stone foot, brick piers with wide windows in threes, panels of
    terracotta between them, and a cornice that throws a shadow on the street."""
    B = Building(spec, palette)
    k = B.k
    k.pane = "glass_office"
    w, d, floors = spec["w"], spec["d"], spec["floors"]
    wall, stone, trim = B.colour("wall", "brick_buff"), B.colour("base", "limestone"), B.colour("trim", "terracotta")
    frame = B.colour("frame", "bronze")
    x0, x1, y0, y1 = -w / 2.0, w / 2.0, -d / 2.0, d / 2.0
    storey, z = 3.6, 5.6
    base = B.block(x0, x1, y0, y1, 0.0, z, stone)
    counts = {side: max(3, int(round((base.span(side)[1] - base.span(side)[0]) / 4.1))) for side in SIDES}
    counts["front"] += 1 - counts["front"] % 2  # the way in is in the middle
    shops = []
    for side in SIDES:
        u0, u1 = base.span(side)
        step = (u1 - u0) / counts[side]
        for c in range(counts[side]):
            if side != "front" or c != counts[side] // 2:
                shops.append((side, (u0 + c * step + 0.45, u0 + (c + 1) * step - 0.45, 0.5, 4.0)))
                base.hole(side, *shops[-1][1])
    half = 0.5 * w / counts["front"] - 0.45
    base.hole("front", -half, half, 0.0, 4.9)
    B.walls(base)
    portal(B, base, half, 4.9, stone=stone, gold=frame, sign=spec["sign"], letters_swatch="gold_trim")
    for n, (side, (a, c, lo, hi)) in enumerate(shops):
        with B.facade(base, side):
            k.put(shapes.reveal(a, c, lo, hi, 0.25, parts.WALL_FRAME, "lrtb"), stone)
            with k.panes(SHOPS[(n + B.iseed) % len(SHOPS)]):
                parts.glazed_grid(k, a, c, lo, hi, 3, 1, 0.25, B.window_seed(), frame)
            if side == "front":
                parts.awning(k, a - 0.1, c + 0.1, hi + 0.3, 1.1, 0.7, spec.get("awning", ["awning_green", "awning_cream"]), seed=B.iseed + n)
    top = z + storey * floors + 0.5
    high = top + 0.46 * 1.9
    main = B.block(x0, x1, y0, y1, z, high, wall)
    rects = []
    for side in SIDES:
        u0, u1 = main.span(side)
        step = (u1 - u0) / counts[side]
        for c in range(counts[side]):
            a, b = u0 + c * step + 0.5, u0 + (c + 1) * step - 0.5
            for f in range(floors):
                rects.append((side, (a, b, z + f * storey + 1.05, z + f * storey + 3.15)))
                main.hole(side, *rects[-1][1])
    B.walls(main)
    for side, (a, b, lo, hi) in rects:
        with B.facade(main, side):
            k.put(shapes.reveal(a, b, lo, hi, 0.22, parts.WALL_FRAME, "lrtb"), wall)
            k.glass(a, b, lo, hi, 0.22, B.window_seed())
            for t, half_bar in ((0.0, 0.06), (0.26, 0.05), (0.74, 0.05), (1.0, 0.06)):  # one wide pane between two narrow ones
                x = a + half_bar + t * (b - a - 2.0 * half_bar)
                k.put(cube((x - half_bar, 0.14, lo), (x + half_bar, 0.22, hi), 0.0, ("+y", "-z", "+z")), frame)
            k.put(cube((a, 0.15, hi - 0.62), (b, 0.22, hi - 0.54), 0.0, ("+y", "-x", "+x")), frame)
            k.put(cube((a - 0.1, -0.12, lo - 0.14), (b + 0.1, 0.0, lo), 0.0, ("+y",)), trim)
            k.put(cube((a + 0.1, -0.05, lo - 0.95), (b - 0.1, 0.0, lo - 0.3), 0.0, ("+y",)), trim)
    for side in SIDES:
        u0, u1 = base.span(side)
        with B.facade(base, side):
            parts.band(k, u0 - 0.15, u1 + 0.15, z - 0.45, 0.5, 0.2, trim)
            parts.band(k, u0 - 0.1, u1 + 0.1, top - 0.75, 0.3, 0.14, trim)
    crown(k, [(x0, y0), (x1, y0), (x1, y1), (x0, y1)], top, trim, B.iseed + 5, scale=1.9, back=0.2)
    blocks = [roofs.bulkhead(k, x0 + 2.0, x0 + 5.6, 0.0, 3.6, top - 0.05, 3.2, swatch=wall, seed=B.iseed + 6),
              roofs.ac_unit(k, x1 - 3.0, 0.2, top, w=1.8, d=1.3, h=1.1, seed=B.iseed + 8), decks.cooling_tower(k, x1 - 3.0, -3.4, top, seed=B.iseed + 7),
              decks.glasshouse(B, -0.2 * w, 0.2 * w, y0 + 1.8, y0 + 5.8, top - 0.05, 1.0, 1.7, frame=frame, foot=trim)]
    if spec.get("water_tower", True):
        blocks.append(roofs.water_tower(k, x1 - 3.4, y1 - 3.4, top, radius=1.5, height=2.7, legs=2.6, seed=B.iseed + 9))
    roofs.flat_roof(k, x0, x1, y0, y1, top - 0.05, high, wall=wall, coping=trim, blocks=blocks, seed=B.iseed + 10, coping_sides="")
    return B.finish()
