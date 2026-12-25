"""Civic landmarks: neoclassical banks, a firehouse with a hose tower, a stone church with a
steeple and a rose window, a domed public library and a cinema with a bulb-lit marquee.
Generic names only.
"""

import math

from . import letters, parts, roofs, shapes
from .building import Building
from .mesh import m_rotate, m_translate
from .rears import Rear, painted_sign
from .shade import is_lit
from .shapes import box_between as cube

IRON = "iron_black"


def column(k, x, y, z0, height, radius, swatch, seed=1):
    """A Doric-ish column: square plinth, torus base, gently tapered shaft, echinus and abacus."""
    k.put(cube((x - radius * 1.35, y - radius * 1.35, z0), (x + radius * 1.35, y + radius * 1.35, z0 + 0.18), 0.015, ("-z",)), swatch)
    k.put(shapes.torus((x, y, z0 + 0.26), radius * 1.05, radius * 0.18, segments=14, sides=5), swatch)
    shaft = [(radius, 0.0), (radius * 0.97, height * 0.45), (radius * 0.86, height - 0.5)]
    k.put(shapes.lathe(shaft, 14, (x, y, z0 + 0.3), caps=(None, None)), swatch)
    k.put(shapes.lathe([(radius * 0.86, 0.0), (radius * 1.2, 0.18), (radius * 1.2, 0.22)], 14, (x, y, z0 + height - 0.2), caps=(None, None)), swatch)
    k.put(cube((x - radius * 1.35, y - radius * 1.35, z0 + height + 0.02), (x + radius * 1.35, y + radius * 1.35, z0 + height + 0.2), 0.015), swatch)


def portico(B, x0, x1, y_front, y_back, z_floor, col_h, count, *, stone, text, letters_swatch, pediment=True, pitch=17.0,
            roof_back=None):
    """Columns across (x0, x1) at y_front + 0.8, an entablature with lettering and a pediment
    (or a flat attic). Returns the top of the entablature."""
    k = B.k
    r = 0.42
    xs = [x0 + 0.9 + (x1 - x0 - 1.8) * i / (count - 1) for i in range(count)]
    for x in xs:
        column(k, x, y_front + 0.8, z_floor, col_h, r, stone, B.iseed)
    z_e = z_floor + col_h + 0.2
    k.put(cube((x0, y_front, z_e), (x1, y_back, z_e + 0.5), 0.02), stone)
    k.put(cube((x0 - 0.05, y_front - 0.05, z_e + 0.5), (x1 + 0.05, y_back, z_e + 1.25), 0.02), stone)
    height = 0.42
    k.puts(letters.text_pieces(text, (x0 + x1) / 2.0, z_e + 0.67, height, depth=0.04, y_face=y_front - 0.05), letters_swatch)
    crown = [(0.0, 0.0), (0.3, 0.0), (0.3, 0.08), (0.42, 0.18), (0.5, 0.3), (0.5, 0.38), (0.0, 0.38)]
    path = [(x0, y_back, z_e + 1.25), (x0, y_front, z_e + 1.25), (x1, y_front, z_e + 1.25), (x1, y_back, z_e + 1.25)]
    outs = [(-1.0, 0.0, 0.0), (0.0, -1.0, 0.0), (1.0, 0.0, 0.0)]
    k.put(shapes.sweep(crown, path, outs, skip_edges=(6,)), stone)
    top = z_e + 1.63
    if pediment:
        half = (x1 - x0) / 2.0 + 0.4
        rise = half * math.tan(math.radians(pitch))
        xc = (x0 + x1) / 2.0
        tri = [(-half + 0.45, 0.0), (half - 0.45, 0.0), (0.0, rise - 0.3)]
        k.put(shapes.prism(tri, 0.4, ((xc, y_front + 0.2, top), (1.0, 0.0, 0.0), (0.0, 0.0, 1.0), (0.0, 1.0, 0.0)), centered=False, caps=(True, False)), stone)
        # Raking cornices and their snow.
        for s in (-1.0, 1.0):
            a = (xc + s * half, y_front - 0.3, top)
            b = (xc, y_front - 0.3, top + rise)
            k.put(shapes.tube([a, b], 0.16, segments=5), stone)
            path = [a, b] if s < 0 else [b, a]
            k.snow(shapes.snow_ridge([(p[0], p[1] + 0.1, p[2] + 0.14) for p in path], (0.0, -1.0, 0.0), 0.3, 0.22, 0.09,
                                     droop=0.03, seed=B.iseed + int(s * 5), ends=(s < 0, s > 0), step=0.45, sides=5))
        with B.b.at(m_rotate("z", 90.0)):
            roofs.gable_roof(B.k, y_front + 0.25, roof_back if roof_back is not None else y_back + 6.0, -x1 - 0.2, -x0 + 0.2, top,
                             pitch, swatch="roof_slate", wall=stone,
                             trim=stone, overhang=0.2, gable_over=0.05, seed=B.iseed + 3, icicles=False)
    else:
        k.put(cube((x0 + 0.1, y_front + 0.1, top), (x1 - 0.1, y_back, top + 1.1), 0.02), stone)
        k.snow(shapes.snow_field(x0 + 0.1, x1 - 0.1, y_front + 0.1, y_back, top + 1.1, 0.14, cell=0.5, seed=B.iseed + 3))
    k.snow(shapes.snow_sill(x0 - 0.2, x1 + 0.2, y_front + 0.4, y_front - 0.5, top, 0.1, droop=0.05, seed=B.iseed + 9, sides=5, step=0.45))
    return top


def steps(k, x0, x1, y_front, z_top, swatch, seed, depth=0.36):
    risers = max(2, int(round(z_top / 0.17)))
    rise = z_top / risers
    for r in range(risers):
        y = y_front - (risers - r) * depth
        k.put(cube((x0, y, 0.0), (x1, y + depth + (0.0 if r + 1 < risers else 0.02), (r + 1) * rise), 0.015, ("+y", "-z")), swatch)
        k.snow(shapes.snow_sill(x0 + 0.05, x0 + 0.9, y + depth, y - 0.02, (r + 1) * rise, 0.05, droop=0.02, seed=seed + r, sides=4, step=0.4))
        k.snow(shapes.snow_sill(x1 - 0.9, x1 - 0.05, y + depth, y - 0.02, (r + 1) * rise, 0.05, droop=0.02, seed=seed + 40 + r, sides=4, step=0.4))


def bank(spec, palette):
    B = Building(spec, palette)
    k = B.k
    k.pane = "glass_hall"
    w, d = spec["w"], spec["d"]
    stone = B.colour("stone", "limestone")
    base_c = B.colour("base", "limestone_dark")
    door_c = B.colour("door", "bronze")
    x0, x1, y0, y1 = -w / 2.0, w / 2.0, -d / 2.0, d / 2.0
    podium = 1.3
    col_h = spec.get("column_h", 7.0)
    porch_d = 3.2
    cella_y0 = y0 + porch_d
    z_top = podium + col_h + 0.2 + 1.63
    pod = B.block(x0, x1, y0, y1, 0.0, podium, base_c)
    cella = B.block(x0 + 0.3, x1 - 0.3, cella_y0, y1, podium, z_top, stone)
    cella.hole("front", -1.3, 1.3, podium, podium + 5.2)
    side_rects = []
    for side in ("left", "right"):
        u0, u1 = cella.span(side)
        for i in range(3):
            xc = u0 + (u1 - u0) * (i + 0.5) / 3
            rect = (xc - 0.8, xc + 0.8, podium + 1.2, podium + 5.6)
            cella.hole(side, *rect)
            side_rects.append((side, rect))
    for xc in (x0 + 3.0, x1 - 3.0):
        cella.hole("front", xc - 0.75, xc + 0.75, podium + 1.4, podium + 5.0)
    rear = Rear(B, (cella,), [podium], 3, width=1.3, low=1.4, high=5.0)
    B.walls(pod)
    B.walls(cella)
    with B.facade(cella, "front"):
        parts.door(k, -1.3, 1.3, podium, podium + 5.2, colour=door_c, wall=stone, recess=0.45, leaves=2, transom=B.window_seed(),
                   transom_h=1.4, surround="casing", surround_swatch=stone, knob="gold_trim", wreath_on=True, step=False)
        for xc in (x0 + 3.0, x1 - 3.0):
            parts.window(k, xc - 0.75, xc + 0.75, podium + 1.4, podium + 5.0, B.window_seed(), recess=0.3, bars="6/6",
                         sash_swatch=door_c, reveal=stone, sill_swatch=stone, lintel="keystone", lintel_swatch=stone)
    for side, rect in side_rects:
        with B.facade(cella, side):
            parts.arched_window(k, rect[0], rect[1], rect[2], rect[3], B.window_seed(), recess=0.3, sash_swatch=door_c, wall=stone,
                                arch_swatch=stone)
    k.put(shapes.quad((x0, y0, podium), (x1, y0, podium), (x1, y1, podium), (x0, y1, podium)), base_c)
    k.snow(shapes.snow_field(x0 + 0.05, x1 - 0.05, y0 + 0.05, cella_y0 - 0.05, podium, 0.06, cell=0.6, seed=B.iseed + 1,
                             shape=lambda x, y: 0.4 if abs(x) < 1.6 else 1.0, edges={"+y": "wall"}))
    for s in (-1.0, 1.0):  # and along the ledge either side of the hall
        path = [(s * (x1 - 0.15), cella_y0, podium), (s * (x1 - 0.15), y1 - 0.05, podium)]
        k.snow(shapes.snow_ridge(path if s > 0 else path[::-1], (s, 0.0, 0.0), 0.15, 0.16, 0.07, droop=0.03, seed=B.iseed + 50 + int(s),
                                 sides=5, step=0.6))
    portico(B, x0, x1, y0 + 0.1, cella_y0 + 0.4, podium, col_h, spec.get("columns", 4), stone=stone, text=spec.get("sign", "SAVINGS BANK"),
            letters_swatch=B.colour("letters", "bronze"), pediment=spec.get("pediment", True), roof_back=y1)
    steps(k, x0 + 1.0, x1 - 1.0, y0, podium, base_c, B.iseed + 20)
    for xc in (x0 + 0.55, x1 - 0.55):
        k.put(shapes.cylinder((xc, y0 - 0.3, podium), 0.06, 2.6, segments=8), IRON)
        k.put(cube((xc - 0.16, y0 - 0.46, podium + 2.6), (xc + 0.16, y0 - 0.14, podium + 3.0), 0.0), "lamp_gold")
        k.put(shapes.pyramid((xc, y0 - 0.3, podium + 3.0), 0.42, 0.18), IRON)
        k.snow(shapes.ellipsoid((xc, y0 - 0.3, podium + 3.2), (0.12, 0.12, 0.04), 6, 3))
    if not spec.get("pediment", True):
        roofs.flat_roof(k, x0 + 0.3, x1 - 0.3, cella_y0, y1, z_top - 0.1, z_top, wall=stone, coping=stone, thick=0.2,
                        snow_t=0.1, seed=B.iseed + 5, sides="blr", coping_sides="blr")
    rear.build(wall=stone, frame=door_c, sill=stone, pipe=False)
    return B.finish()


def firehouse(spec, palette):
    B = Building(spec, palette)
    k = B.k
    w, d = spec["w"], spec["d"]
    wall = B.colour("wall", "brick_red")
    stone = B.colour("stone", "limestone")
    red = B.colour("door", "fire_red")
    x0, x1, y0, y1 = -w / 2.0, w / 2.0, -d / 2.0, d / 2.0
    z_top = 9.4
    z_par = z_top + 0.55
    main = B.block(x0, x1, y0, y1, 0.0, z_par, wall)
    bays = [x0 + w * 0.3, x0 + w * 0.68]
    for xc in bays:
        main.hole("front", xc - 1.75, xc + 1.75, 0.05, 4.3)
    main.hole("front", x1 - 1.0, x1 - 0.2, 0.05, 2.5)
    ups = []
    for i in range(3):
        xc = x0 + w * (i + 0.5) / 3.0
        ups.append((xc - 0.6, xc + 0.6, 5.9, 8.2))
        main.hole("front", *ups[-1])
    side = []
    for s in ("left", "right"):
        u0, u1 = main.span(s)
        for i in range(4):
            xc = u0 + (u1 - u0) * (i + 0.5) / 4
            for z0, z1 in ((1.4, 3.6), (5.9, 8.0)):
                side.append((s, (xc - 0.5, xc + 0.5, z0, z1)))
                main.hole(s, xc - 0.5, xc + 0.5, z0, z1)
    rear = Rear(B, (main,), [0.65, 5.15], 3, door=1, width=1.0, high=2.75)
    B.walls(main)
    with B.facade(main, "front"):
        for n, xc in enumerate(bays):
            a, c = xc - 1.75, xc + 1.75
            k.put(shapes.reveal(a, c, 0.05, 4.3, 0.3, parts.WALL_FRAME, "lrt"), stone)
            k.put(shapes.quad((a, 0.3, 0.05), (c, 0.3, 0.05), (c, 0.3, 4.3), (a, 0.3, 4.3)), "iron_black")  # behind the panel joints
            for row in range(4):
                z0 = 0.1 + row * 1.03
                k.put(cube((a, 0.25, z0), (c, 0.3, z0 + 1.0), 0.0, ("+y",)), red)
                if row == 2:
                    panes = 4
                    for p in range(panes):
                        pa = a + 0.15 + (c - a - 0.3) * p / panes
                        pc = a + 0.15 + (c - a - 0.3) * (p + 1) / panes
                        with k.panes("glass_plain"):
                            k.glass(pa + 0.04, pc - 0.04, z0 + 0.2, z0 + 0.82, 0.245, B.window_seed())
                else:
                    for p in range(4):
                        pa = a + 0.15 + (c - a - 0.3) * p / 4
                        pc = a + 0.15 + (c - a - 0.3) * (p + 1) / 4
                        k.put(cube((pa + 0.06, 0.22, z0 + 0.18), (pc - 0.06, 0.25, z0 + 0.82), 0.01, ("+y",)), red)
            parts.wreath(k, xc, 0.18, 3.6, 1.3)
            k.put(cube((a - 0.25, -0.12, 4.3), (c + 0.25, 0.0, 4.6), 0.015, ("+y",)), stone)
            k.put(shapes.prism([(-0.16, 0.0), (0.16, 0.0), (0.2, 0.42), (-0.2, 0.42)], 0.14, ((xc, -0.14, 4.3), (1.0, 0.0, 0.0), (0.0, 0.0, 1.0), (0.0, 1.0, 0.0)), centered=False, caps=(True, False)), stone)
            k.snow(shapes.snow_sill(a - 0.24, c + 0.24, 0.0, -0.13, 4.6, 0.06, droop=0.03, seed=B.iseed + n, sides=4, step=0.42))
        parts.door(k, x1 - 1.0, x1 - 0.2, 0.05, 2.5, colour=red, wall=wall, recess=0.2, transom=B.window_seed(), transom_h=0.3,
                   surround="casing", surround_swatch=stone, step=True, step_swatch=stone)
        parts.sign_board(k, x0 + 0.8, x1 - 1.3, 4.75, 5.45, spec.get("sign", "ENGINE 7"), board=red, letters_swatch="gold_trim",
                         depth=0.1, seed=B.iseed + 3)
        for a, c, z0, z1 in ups:
            parts.window(k, a, c, z0, z1, B.window_seed(), recess=0.2, bars="2/2", sash_swatch="paint_white", reveal=stone,
                         sill_swatch=stone, lintel="keystone", lintel_swatch=stone, box=True)
        for xc in (x0 + 0.35, x1 - 1.4):
            parts.wall_lantern(k, xc, 3.2)
    for s, rect in side:
        with B.facade(main, s):
            parts.window(k, *rect, B.window_seed(), recess=0.18, bars="2/2", sash_swatch="paint_white", reveal=wall,
                         sill_swatch=stone, lintel="flat", lintel_swatch=stone)
    B.cornice(main, z_top, sides=("front",), profile="crown", swatch=stone, returns=0.6, brackets=1.1, icicles=6)
    # Hose-drying tower at the back left: brick shaft, arched louvres, a pyramid roof and a flagpole.
    tx0, tx1, ty0, ty1 = x0, x0 + 3.2, y1 - 3.2, y1
    tower = B.block(tx0, tx1, ty0, ty1, z_par - 0.5, 17.5, wall)
    for s in ("front", "right", "back", "left"):
        u0, u1 = tower.span(s)
        xc = (u0 + u1) / 2.0
        tower.hole(s, xc - 0.55, xc + 0.55, 14.6, 16.8)
    B.walls(tower)
    for s in ("front", "right", "back", "left"):
        u0, u1 = tower.span(s)
        xc = (u0 + u1) / 2.0
        with B.facade(tower, s):
            k.put(shapes.reveal(xc - 0.55, xc + 0.55, 14.6, 16.8, 0.35, parts.WALL_FRAME, "lrtb"), stone)
            k.put(cube((xc - 0.55, 0.3, 14.6), (xc + 0.55, 0.35, 16.8), 0.0, ("+y",)), "iron_black")
            for z in (14.9, 15.3, 15.7, 16.1, 16.5):
                k.put(cube((xc - 0.55, 0.1, z), (xc + 0.55, 0.3, z + 0.06), 0.0, ("+y", "-x", "+x")), "wood_brown")
            parts.sill(k, xc - 0.65, xc + 0.65, 14.6, 0.12, 0.1, stone, seed=B.iseed + 30 + len(s))
            parts.band(k, u0 - 0.05, u1 + 0.05, 13.8, 0.2, 0.08, stone)
    tc = ((tx0 + tx1) / 2.0, (ty0 + ty1) / 2.0)
    k.put(cube((tx0 - 0.25, ty0 - 0.25, 17.5), (tx1 + 0.25, ty1 + 0.25, 17.75), 0.02), stone)
    k.put(shapes.pyramid((tc[0], tc[1], 17.75), 3.6, 2.2), "roof_slate")
    k.snow(shapes.lathe([(2.48, 0.04), (2.52, 0.14), (1.42, 1.1), (0.2, 2.16), (0.0, 2.3)], 4, (tc[0], tc[1], 17.75), phase=math.radians(45.0)))
    k.put(shapes.cylinder((tc[0], tc[1], 19.9), 0.04, 3.2, segments=5), "steel")
    k.put(shapes.ellipsoid((tc[0], tc[1], 23.15), (0.08, 0.08, 0.08), 6, 4), "gold_trim")
    blocks = [(tx0, tx1, ty0, ty1), roofs.ac_unit(k, 2.0, 1.0, z_top - 0.1, seed=B.iseed + 4)]
    roofs.flat_roof(k, x0, x1, y0, y1, z_top - 0.1, z_par, wall=wall, coping=stone, blocks=blocks, seed=B.iseed, coping_sides="blr")
    rear.build(wall=wall, frame="paint_white", sill=stone, colour=red)
    return B.finish()


def church(spec, palette):
    B = Building(spec, palette)
    k = B.k
    k.pane = "glass_stained"
    w, d = spec["w"], spec["d"]
    stone = B.colour("wall", "granite")
    trim = B.colour("trim", "limestone")
    door_c = B.colour("door", "door_red")
    spire_c = B.colour("spire", "copper_green")
    x0, x1, y0, y1 = -w / 2.0, w / 2.0, -d / 2.0, d / 2.0
    eave = 8.0
    nave = B.block(x0, x1, y0, y1, 0.0, eave, stone)
    tw = 4.6
    ty0, ty1 = y0 - 3.0, y0 + 0.6
    tower = B.block(-tw / 2.0, tw / 2.0, ty0, ty1, 0.0, 19.0, stone)
    tower.hole("front", -1.1, 1.1, 0.05, 4.4)
    side = []
    for s in ("left", "right"):
        u0, u1 = nave.span(s)
        for i in range(5):
            xc = u0 + (u1 - u0) * (i + 0.5) / 5
            side.append((s, (xc - 0.75, xc + 0.75, 1.6, 6.6)))
            nave.hole(s, xc - 0.75, xc + 0.75, 1.6, 6.6)
    for xc in (x0 + 1.6, x1 - 1.6):
        nave.hole("front", xc - 0.7, xc + 0.7, 2.0, 6.5)
    nave.hole("back", -1.5, 1.5, 1.9, 7.2)
    for s in ("front", "right", "back", "left"):
        u0, u1 = tower.span(s)
        tower.hole(s, (u0 + u1) / 2.0 - 0.7, (u0 + u1) / 2.0 + 0.7, 14.6, 17.6)
    B.walls(nave)
    B.walls(tower)
    with B.facade(nave, "front"):
        for xc in (x0 + 1.6, x1 - 1.6):
            parts.arched_window(k, xc - 0.7, xc + 0.7, 2.0, 6.5, B.window_seed(), recess=0.35, sash_swatch="iron_black", wall=stone,
                                arch_swatch=trim)
    for s, rect in side:
        with B.facade(nave, s):
            parts.arched_window(k, *rect, B.window_seed(), recess=0.35, sash_swatch="iron_black", wall=stone, arch_swatch=trim)
            # A buttress between windows.
            xb = rect[1] + 0.45
            u0, u1 = nave.span(s)
            if xb < u1 - 0.5:
                k.put(cube((xb - 0.25, -0.6, 0.0), (xb + 0.25, 0.0, 4.5), 0.02, ("+y", "-z")), stone)
                k.put(shapes.prism([(0.0, 0.0), (0.6, 0.0), (0.0, 1.2)], 0.5, ((xb, 0.0, 4.5), (0.0, -1.0, 0.0), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0)), skip_edges=(2,)), trim)
    with B.facade(nave, "back"):  # over the altar
        parts.arched_window(k, -1.5, 1.5, 1.9, 7.2, B.window_seed(), recess=0.35, sash_swatch="iron_black", wall=stone, arch_swatch=trim)
    with B.facade(tower, "front"):
        parts.door(k, -1.1, 1.1, 0.05, 4.4, colour=door_c, wall=stone, recess=0.45, leaves=2, surround="pediment", surround_swatch=trim,
                   wreath_on=True, step=True, step_swatch=trim, lanterns=True)
        # Rose window: a round pane in a stone ring with tracery.
        zc, r = 9.4, 1.25
        disc = [(math.cos(2 * math.pi * i / 20) * r, zc + math.sin(2 * math.pi * i / 20) * r) for i in range(20)]
        k.glass(-r, r, zc - r, zc + r, -0.06, B.window_seed(), outline=disc)
        for i in range(10):  # the stone ring, in ten wedges
            a0, a1 = 2 * math.pi * i / 10 + 0.01, 2 * math.pi * (i + 1) / 10 - 0.01
            outer = parts.arc(0.0, zc, r + 0.28, a0, a1, 3)
            inner = list(reversed(parts.arc(0.0, zc, r, a0, a1, 3)))
            k.put(parts.plate(outer + inner, -0.16, 0.0), trim)
        for i in range(4):
            a = math.pi * i / 4
            dx, dz = math.cos(a) * r, math.sin(a) * r
            k.put(shapes.tube([(-dx, -0.1, zc - dz), (dx, -0.1, zc + dz)], 0.05, segments=4), trim)
        k.put(shapes.ellipsoid((0.0, -0.12, zc), (0.22, 0.06, 0.22), 8, 4), trim)
        for z in (5.2, 12.0, 13.9):
            u0, u1 = tower.span("front")
            parts.band(k, u0 - 0.05, u1 + 0.05, z, 0.22, 0.1, trim)
    for s in ("front", "right", "back", "left"):
        u0, u1 = tower.span(s)
        xc = (u0 + u1) / 2.0
        with B.facade(tower, s):
            k.put(shapes.reveal(xc - 0.7, xc + 0.7, 14.6, 17.6, 0.4, parts.WALL_FRAME, "lrtb"), trim)
            k.put(cube((xc - 0.7, 0.35, 14.6), (xc + 0.7, 0.4, 17.6), 0.0, ("+y",)), "iron_black")
            for z in (14.9, 15.35, 15.8, 16.25, 16.7, 17.15):
                k.put(cube((xc - 0.7, 0.12, z), (xc + 0.7, 0.35, z + 0.07), 0.0, ("+y", "-x", "+x")), "wood_brown")
            parts.sill(k, xc - 0.8, xc + 0.8, 14.6, 0.14, 0.1, trim, seed=B.iseed + 50 + len(s))
    # Nave roof, tower top and spire.
    with B.b.at(m_rotate("z", 90.0)):
        roofs.gable_roof(k, y0, y1, -x1, -x0, eave, 48.0, swatch=B.colour("roof", "roof_slate"), wall=stone, trim=trim,
                         overhang=0.35, gable_over=0.25, seed=B.iseed)
    k.put(cube((-tw / 2.0 - 0.25, ty0 - 0.25, 19.0), (tw / 2.0 + 0.25, ty1 + 0.25, 19.4), 0.02), trim)
    for sx in (-1.0, 1.0):
        for sy in (ty0, ty1):
            px, py = sx * (tw / 2.0), sy
            k.put(shapes.pyramid((px, py, 19.4), 0.55, 1.3), trim)
            k.snow(shapes.lathe([(0.24, 0.52), (0.27, 0.57), (0.04, 1.33), (0.0, 1.38)], 4, (px, py, 19.4), phase=math.radians(45.0)))
    tcy = (ty0 + ty1) / 2.0
    k.put(shapes.lathe([(1.9, 0.0), (1.9, 0.25), (0.0, 10.5)], 8, (0.0, tcy, 19.4), phase=math.radians(22.5), smooth=False), spire_c)
    k.snow(shapes.lathe([(1.96, 0.28), (1.5, 2.6)], 8, (0.0, tcy, 19.4), phase=math.radians(22.5), smooth=False))
    k.put(shapes.cylinder((0.0, tcy, 29.8), 0.05, 1.2, segments=5), "gold_trim")
    k.put(shapes.ellipsoid((0.0, tcy, 31.05), (0.16, 0.16, 0.16), 8, 5), "gold_trim")
    k.snow(shapes.snow_field(-tw / 2.0 - 0.2, tw / 2.0 + 0.2, ty0 - 0.2, ty1 + 0.2, 19.4, 0.12, cell=0.4, seed=B.iseed + 9,
                             skip=lambda x, y: math.hypot(x, y - tcy) < 1.6))
    return B.finish()


def library(spec, palette):
    B = Building(spec, palette)
    k = B.k
    k.pane = "glass_hall"
    w, d = spec["w"], spec["d"]
    stone = B.colour("stone", "limestone")
    base_c = B.colour("base", "limestone_dark")
    dome_c = B.colour("dome", "copper_green")
    x0, x1, y0, y1 = -w / 2.0, w / 2.0, -d / 2.0, d / 2.0
    podium = 1.0
    z_top = 10.2
    main = B.block(x0, x1, y0 + 2.6, y1, podium, z_top + 0.46, stone)
    pod = B.block(x0, x1, y0, y1, 0.0, podium, base_c)
    wings = []
    for xc in (x0 + 2.0, x0 + 4.2, x1 - 4.2, x1 - 2.0):
        for z0, z1 in ((podium + 0.9, podium + 4.0), (podium + 5.0, podium + 7.6)):
            main.hole("front", xc - 0.7, xc + 0.7, z0, z1)
            wings.append((xc, z0, z1))
    main.hole("front", -1.2, 1.2, podium, podium + 4.2)
    rears = [Rear(B, (main,), [podium, podium + 4.1], count, side=side, width=1.4, low=0.9, high=3.5) for side, count in (("left", 4), ("back", 6), ("right", 4))]
    B.walls(pod)
    B.walls(main)
    with B.facade(main, "front"):
        for xc, z0, z1 in wings:
            if z0 < podium + 2:
                parts.arched_window(k, xc - 0.7, xc + 0.7, z0, z1, B.window_seed(), recess=0.3, sash_swatch="bronze", wall=stone, arch_swatch=stone)
            else:
                parts.window(k, xc - 0.7, xc + 0.7, z0, z1, B.window_seed(), recess=0.28, bars="6/6", sash_swatch="bronze", reveal=stone,
                             sill_swatch=stone, lintel="hood", lintel_swatch=stone)
        parts.door(k, -1.2, 1.2, podium, podium + 4.2, colour="bronze", wall=stone, recess=0.4, leaves=2, transom=B.window_seed(),
                   transom_h=1.0, wreath_on=True, step=False)
        u0, u1 = main.span("front")
        parts.band(k, u0 - 0.05, u1 + 0.05, podium + 4.3, 0.3, 0.1, stone)
    portico(B, -3.6, 3.6, y0 + 0.1, y0 + 3.0, podium, 6.6, 4, stone=stone, text=spec.get("sign", "PUBLIC LIBRARY"),
            letters_swatch=B.colour("letters", "bronze"), pediment=True, pitch=20.0)
    B.cornice(main, z_top, sides="all", profile="crown", swatch=stone, brackets=0.0, dentils=True, icicles=0, snow_back=0.18)
    # The terrace in front: paving, with snow either side of the way in.
    k.put(shapes.quad((x0, y0, podium), (x1, y0, podium), (x1, y0 + 2.6, podium), (x0, y0 + 2.6, podium)), base_c)
    k.snow(shapes.snow_field(x0 + 0.05, x1 - 0.05, y0 + 0.05, y0 + 2.55, podium, 0.08, cell=0.6, seed=B.iseed + 1,
                             shape=lambda x, y: 0.4 if abs(x) < 1.6 else 1.0, edges={"+y": "wall"}))
    steps(k, -3.4, 3.4, y0, podium, base_c, B.iseed + 30)
    # Drum and dome with a lantern.
    cy = 2.0
    roofs.flat_roof(k, x0, x1, y0 + 2.6, y1, z_top + 0.2, z_top + 0.46, wall=stone, coping=stone, thick=0.15,
                    blocks=[(-2.1, 2.1, cy - 2.1, cy + 2.1)], seed=B.iseed + 5, coping_sides="", coping_snow=False, brimful=True)  # inside the round drum
    k.put(shapes.cylinder((0.0, cy, z_top + 0.2), 3.0, 2.2, segments=20), stone)
    k.put(shapes.torus((0.0, cy, z_top + 2.4), 3.05, 0.12, segments=20, sides=5), stone)
    dome = [(3.0, 0.0)] + [(3.0 * math.cos(a), 3.0 * math.sin(a) * 0.9) for a in [math.pi / 2 * i / 8 for i in range(1, 8)]] + [(0.0, 2.7)]
    k.put(shapes.lathe(dome, 20, (0.0, cy, z_top + 2.4)), dome_c)
    roofs.dome_snow(k, (0.0, cy, z_top + 2.4), 3.0, 2.7, seed=B.iseed + 8)
    k.put(shapes.cylinder((0.0, cy, z_top + 5.0), 0.55, 1.0, segments=10), stone)
    k.put(shapes.cone((0.0, cy, z_top + 6.0), 0.7, 0.9, segments=10), dome_c)
    k.put(shapes.ellipsoid((0.0, cy, z_top + 7.0), (0.12, 0.12, 0.12), 6, 4), "gold_trim")
    k.snow(shapes.lathe([(0.52, 0.2), (0.57, 0.24), (0.3, 0.6), (0.05, 0.95)], 10, (0.0, cy, z_top + 6.0)))
    for rear in rears:
        rear.build(wall=stone, frame="bronze", sill=stone, pipe=False)
    return B.finish()


def cinema(spec, palette):
    B = Building(spec, palette)
    k = B.k
    k.pane = "glass_hall"
    w, d = spec["w"], spec["d"]
    wall = B.colour("wall", "brick_buff")
    trim = B.colour("trim", "terracotta")
    accent = B.colour("accent", "awning_red")
    x0, x1, y0, y1 = -w / 2.0, w / 2.0, -d / 2.0, d / 2.0
    z_top = 11.0
    main = B.block(x0, x1, y0, y1, 0.0, z_top + 0.6, wall)
    main.hole("front", x0 + 1.0, x1 - 1.0, 0.05, 3.4)
    for xc in (x0 + 2.2, x1 - 2.2):
        for z0, z1 in ((5.6, 7.6), (8.4, 10.2)):
            main.hole("front", xc - 0.7, xc + 0.7, z0, z1)
    rears = [Rear(B, (main,), [0.35, 6.6], 4, door=2), Rear(B, (main,), [], 5, side="left", door=0), Rear(B, (main,), [], 5, side="right", door=4)]
    B.walls(main)
    with B.facade(main, "front"):
        parts.storefront(k, x0 + 1.0, x1 - 1.0, 0.05, 3.4, B.window_seed(), display="glass_hall", frame=accent, wall=wall, door_w=2.2, mullions=2,
                         bulkhead=0.5, transom_h=0.4, sign=None)
        for xc in (x0 + 2.2, x1 - 2.2):
            for z0, z1 in ((5.6, 7.6), (8.4, 10.2)):
                parts.window(k, xc - 0.7, xc + 0.7, z0, z1, B.window_seed(), recess=0.2, bars="cross", sash_swatch=trim, reveal=trim,
                             sill_swatch=trim, lintel="flat", lintel_swatch=trim)
        # Vertical piers and a stepped deco top.
        for xp in (x0 + 0.5, -1.2, 1.2, x1 - 0.5):
            k.put(cube((xp - 0.22, -0.18, 3.9), (xp + 0.22, 0.0, z_top + 1.4), 0.015), trim)
            k.put(shapes.pyramid((xp, -0.09, z_top + 1.4), 0.5, 0.5), trim)
        # The marquee: a deep canopy with bulb-lit edges and letter boards.
        mz0, mz1 = 3.7, 4.9
        my = -3.4
        k.put(cube((x0 + 0.6, my, mz0), (x1 - 0.6, 0.0, mz1), 0.03, ("+y",)), accent)
        for side_x in (x0 + 0.6, x1 - 0.6):
            k.put(shapes.tube([(side_x, my + 0.2, mz1), (side_x, -0.05, mz1 + 2.2)], 0.03, segments=4), IRON)
        # Boards lit from inside, on all three sides, between two rows of bulbs.
        for turn, place, half, text in ((0.0, (0.0, my, 0.0), w / 2.0 - 0.6, spec.get("marquee", "HOLIDAY CLASSICS")),
                                        (-90.0, (x0 + 0.6, my / 2.0, 0.0), -my / 2.0, "TONIGHT"), (90.0, (x1 - 0.6, my / 2.0, 0.0), -my / 2.0, "TONIGHT")):
            with k.b.at(m_translate(place), m_rotate("z", turn)):
                k.put(cube((-half + 0.3, -0.08, mz0 + 0.18), (half - 0.3, 0.0, mz1 - 0.18), 0.0, ("+y",)), "sign_lit")
                k.puts(letters.text_pieces(text, 0.0, mz0 + 0.38, 0.4, depth=0.03, y_face=-0.08), "iron_black")
                bulbs = int(2.0 * half / 0.32)
                for i in range(bulbs + 1) if turn == 0.0 else range(1, bulbs):  # the corners belong to the front
                    for bz in (mz0 + 0.07, mz1 - 0.07):
                        k.put(shapes.ellipsoid((-half + 2.0 * half * i / bulbs, -0.05, bz), (0.05, 0.05, 0.05), 4, 3), "bulb_warm")
        k.snow(shapes.snow_field(x0 + 0.63, x1 - 0.63, my + 0.03, -0.03, mz1, 0.12, cell=0.4, seed=B.iseed + 3, edges={"+y": "wall"}))
        k.icicles(x0 + 0.8, x1 - 0.8, my + 0.02, mz0, 10, 0.3, B.iseed + 4)
        # Vertical blade sign over the marquee.
        parts.blade_sign(k, 0.0, mz1 + 0.6, spec.get("sign", "STARLIGHT"), board=accent, letters_swatch="bulb_warm", out=1.1,
                         seed=B.iseed + 7)
        # Ticket booth under the marquee.
        k.put(shapes.cylinder((0.0, -1.5, 0.0), 0.75, 0.9, segments=12), accent)
        booth = B.window_seed()
        while not is_lit(palette.surfaces, "glass_plain", booth):  # someone sells the tickets
            booth = B.window_seed()
        for i in range(8):  # glazed all round, lit as one
            with k.b.at(m_translate((0.0, -1.5, 0.0)), m_rotate("z", 45.0 * i)):
                with k.panes("glass_plain"):
                    k.glass(-0.29, 0.29, 0.9, 2.3, -0.7, booth)
        k.put(shapes.cylinder((0.0, -1.5, 2.3), 0.8, 0.25, segments=12), accent)
        k.put(shapes.cone((0.0, -1.5, 2.55), 0.82, 0.4, segments=12), "gold_trim")
        for i in range(8):
            a = math.pi * (0.125 + 0.25 * i)
            k.put(cube((math.cos(a) * 0.72 - 0.04, -1.5 + math.sin(a) * 0.72 - 0.04, 0.9), (math.cos(a) * 0.72 + 0.04, -1.5 + math.sin(a) * 0.72 + 0.04, 2.3), 0.0), "gold_trim")
        # Poster cases either side of the entrance.
        for xc in (x0 + 0.5, x1 - 0.5):
            k.put(cube((xc - 0.42, -0.12, 0.6), (xc + 0.42, 0.0, 2.6), 0.015), "gold_trim")
            k.put(cube((xc - 0.34, -0.14, 0.7), (xc + 0.34, -0.12, 2.5), 0.0, ("+y",)), "paint_coral" if xc < 0 else "paint_teal")
    B.cornice(main, z_top, sides=("front",), profile="deco", swatch=trim, returns=0.5, icicles=6)
    blocks = [roofs.ac_unit(k, x0 + 2.0, 3.0, z_top + 0.1, seed=B.iseed + 1), roofs.ac_unit(k, x1 - 2.0, 5.0, z_top + 0.1, seed=B.iseed + 2)]
    roofs.flat_roof(k, x0, x1, y0, y1, z_top + 0.1, z_top + 0.6 + 0.0, wall=wall, coping=trim, blocks=blocks, seed=B.iseed, coping_sides="blr")
    for rear in rears:  # the hall itself has no windows: two ways out, and its name on the wall
        rear.build(wall=wall, frame=trim, sill=trim, colour=accent)
        if rear.side != "back":
            with B.facade(main, rear.side):
                painted_sign(k, spec.get("sign", "STARLIGHT"), 0.0, 7.0, 1.7, "awning_cream")
                painted_sign(k, "MOTION PICTURES", 0.0, 5.7, 0.62, "awning_cream")
    return B.finish()
