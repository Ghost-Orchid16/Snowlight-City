"""The tall towers in the middle of downtown, each with a top of its own: slabs of stone piers, a shaft under a
steep copper roof, a round glass tower with a lit crown, one that is cut off at a slant with a winter garden
under the glass, and boxes of glass piled up with roof gardens on their steps.

Their walls come from towers.py. At their foot people walk past shop windows and a lit portal.
"""

import math
from contextlib import nullcontext

from . import letters, parts, roofs, shapes, trees
from .building import SIDES, Building
from .mesh import m_rotate, m_translate
from .shapes import box_between as cube
from .towers import curtain, lamp_line, simple_window, slots

SHOPS = ("glass_cafe", "glass_books", "glass_flowers", "glass_jars", "glass_toys", "glass_cafe_blue")


class Outline:
    """Walls round any outline, as Block is for a box: its sides are the numbers of the outline's edges,
    counter-clockwise seen from above."""

    def __init__(self, points):
        self.points = points
        self.sides = range(len(points))

    def frame(self, side):
        (ax, ay), (bx, by) = self.points[side], self.points[(side + 1) % len(self.points)]
        half = 0.5 * math.hypot(bx - ax, by - ay)
        return (0.5 * (ax + bx), 0.5 * (ay + by), 0.0), math.degrees(math.atan2(by - ay, bx - ax)), (-half, half)

    def span(self, side):
        return self.frame(side)[2]


def portal(B, block, half, high, *, stone, gold, sign, letters_swatch="bulb_warm"):
    """The way in, in the middle of a front: a tall lit hall behind glass, and a canopy with the name on it.
    The wall needs a hole there."""
    k = B.k
    with B.facade(block, "front"):
        k.put(shapes.reveal(-half, half, 0.0, high, 0.7, parts.WALL_FRAME, "lrt"), stone)
        with k.panes("glass_hall"):
            parts.glazed_grid(k, -half, half, 0.0, high, max(4, int(half * 2.0)), 3, 0.7, B.window_seed(), gold, bar=0.09)
        wide = half + 0.6
        k.put(cube((-wide, -2.1, 3.3), (wide, 0.62, 3.75), 0.02, ("+y",)), gold)
        k.put(cube((-wide + 0.2, -1.9, 3.24), (wide - 0.2, 0.0, 3.3), 0.0, ("+y", "+z")), "sign_lamp")
        k.puts(letters.text_pieces(sign, 0.0, 3.8, 0.55, depth=0.06, y_face=-1.9, back=True), letters_swatch)
        k.snow(shapes.snow_field(-wide + 0.02, wide - 0.02, -1.8, -0.02, 3.75, 0.1, cell=0.4, seed=B.iseed + 3, edges={"+y": "wall"}))
        for s in (-1.0, 1.0):
            parts.wall_lantern(k, s * (half + 1.0), 2.5)


def foot(B, block, *, stone, trim, gold, sign, half=2.8, storeys=((5.9, 8.3),)):
    """The lowest floors of a tower: shop windows between stone piers, rows of windows above, and the portal."""
    k = B.k
    shops, windows = [], []
    for side in SIDES:
        u0, u1 = block.span(side)
        bays = max(2, int((u1 - u0) / 3.6))
        for c in range(bays):
            xc = u0 + (u1 - u0) * (c + 0.5) / bays
            if side == "front" and abs(xc) < half + 1.9:
                continue
            shops.append((side, (xc - 1.2, xc + 1.2, 0.5, 3.9)))
            windows += [(side, (xc + s * 0.75 - 0.5, xc + s * 0.75 + 0.5, z0, z1)) for z0, z1 in storeys for s in (-1.0, 1.0)]
    for side, rect in shops + windows:
        block.hole(side, *rect)
    block.hole("front", -half, half, 0.0, 6.4)
    B.walls(block)
    portal(B, block, half, 6.4, stone=stone, gold=gold, sign=sign)
    for n, (side, (a, c, z0, z1)) in enumerate(shops):
        with B.facade(block, side):
            k.put(shapes.reveal(a, c, z0, z1, 0.25, parts.WALL_FRAME, "lrtb"), stone)
            with k.panes(SHOPS[n % len(SHOPS)]):
                parts.glazed_grid(k, a, c, z0, z1, 2, 1, 0.25, B.window_seed(), gold)
            parts.sill(k, a - 0.1, c + 0.1, z0, 0.16, 0.1, stone, seed=B.iseed + n)
    for side, rect in windows:
        with B.facade(block, side):
            simple_window(k, *rect, B.window_seed(), recess=0.22, frame=gold, reveal=stone, sill=stone)
    for side in SIDES:
        u0, u1 = block.span(side)
        with B.facade(block, side):
            for z, high, out in ((4.5, 0.4, 0.12), (block.z1 - 1.0, 0.5, 0.2)):
                parts.band(k, u0 - out, u1 + out, z, high, out, trim)


def shaft(B, block, *, bay, slot, storey, z0, z1, stone, spandrel, pier=True):
    """The walls of a tower's shaft: windows in tall slots between piers, on all four sides."""
    counts = {side: max(2, int((block.span(side)[1] - block.span(side)[0]) / bay)) for side in SIDES}
    for side, bays in counts.items():
        u0, u1 = block.span(side)
        for c in range(bays):
            xc = u0 + (u1 - u0) * (c + 0.5) / bays
            block.hole(side, xc - slot / 2.0, xc + slot / 2.0, z0, z1)
    B.walls(block)
    for side, bays in counts.items():
        slots(B, block, side, z0, z1, bays, slot, storey, reveal=stone, spandrel=spandrel, pier=stone if pier else None)


def pier_tower(spec, palette):
    """Slabs of stone piers that grow out of each other, the middle one the highest. steps: for every slab how
    far its walls stand back (x, y) and how many floors it has."""
    B = Building(spec, palette)
    k = B.k
    k.pane = "glass_office"
    w, d = spec["w"], spec["d"]
    stone, trim, gold = B.colour("wall", "limestone"), B.colour("trim", "limestone_dark"), B.colour("gold", "gold_trim")
    storey, z = 3.5, 10.4
    base = B.block(-w / 2.0, w / 2.0, -d / 2.0, d / 2.0, 0.0, z, stone)
    foot(B, base, stone=stone, trim=trim, gold=gold, sign=spec["sign"])
    outer = (w / 2.0, d / 2.0)
    steps = spec["steps"]
    for n, (dx, dy, floors) in enumerate(steps):
        x, y = w / 2.0 - dx, d / 2.0 - dy
        back = (x, y) != outer
        if back:  # the roof that this slab stands on
            clutter = [(-x, x, -y, y)]
            if outer[0] - x > 2.6:
                clutter.append(roofs.ac_unit(k, -outer[0] + 1.4, 0.6, z - 0.6, w=1.2, d=1.6, seed=B.iseed + n))
                clutter.append(roofs.ac_unit(k, outer[0] - 1.4, -1.2, z - 0.6, w=1.2, d=1.6, seed=B.iseed + n + 9))
            roofs.flat_roof(k, -outer[0], outer[0], -outer[1], outer[1], z - 0.6, z, wall=stone, coping=trim, thick=0.3, blocks=clutter, seed=B.iseed + n)
        top = z + floors * storey + 1.5
        block = B.block(-x, x, -y, y, z - 0.6 if back else z, top, stone)
        with k.floodlit(z, 13.0) if back else nullcontext():
            shaft(B, block, bay=2.7, slot=1.4, storey=storey, z0=z + 0.4, z1=z + 0.4 + floors * storey, stone=stone, spandrel=B.colour("spandrel", "glass_spandrel"))
        if back:
            lamp_line(k, -x, x, -y, y, z - 0.3)
        for side in SIDES:
            u0, u1 = block.span(side)
            with B.facade(block, side):
                parts.band(k, u0 - 0.1, u1 + 0.1, top - 0.55, 0.45, 0.14, trim)
        outer, z = (x, y), top
    # The roof garden of the owners: a hall of glass, firs with lights, and a mast.
    x, y = outer
    roofs.flat_roof(k, -x, x, -y, y, z - 0.6, z, wall=stone, coping=trim, thick=0.3, blocks=[(-2.4, 2.4, -1.7, 1.7)], seed=B.iseed + 20)
    hall = B.block(-2.4, 2.4, -1.7, 1.7, z - 0.6, z + 2.6, gold)
    for side in SIDES:
        u0, u1 = hall.span(side)
        hall.hole(side, u0 + 0.2, u1 - 0.2, z + 0.1, z + 2.3)
    B.walls(hall)
    for side in SIDES:
        u0, u1 = hall.span(side)
        with B.facade(hall, side), k.panes("glass_hall"):
            parts.glazed_grid(k, u0 + 0.2, u1 - 0.2, z + 0.1, z + 2.3, 3, 1, 0.0, B.window_seed(), gold)
    k.put(cube((-2.7, -2.0, z + 2.6), (2.7, 2.0, z + 2.85), 0.02), gold)
    k.snow(shapes.snow_field(-2.68, 2.68, -1.98, 1.98, z + 2.85, 0.16, cell=0.45, seed=B.iseed + 21))
    k.put(shapes.lathe([(0.16, 0.0), (0.05, 9.0)], 6, (0.0, 0.0, z + 2.85), caps=(None, "flat")), "steel")
    roofs.beacon(k, 0.0, 0.0, z + 12.0)
    for s in (-1.0, 1.0):
        for t in (0.55, 0.85):
            fx = s * (2.4 + (x - 2.4) * t)
            if x > 4.0:
                rooftop_fir(k, fx, 0.0, z - 0.5, 2.2, B.iseed + int(10 * fx))
    return B.finish()


def rooftop_fir(k, x, y, z, high, seed):
    """A small fir in a tub, with a few lights."""
    k.put(cube((x - 0.32, y - 0.32, z), (x + 0.32, y + 0.32, z + 0.5), 0.02, ("-z",)), "wood_brown")
    with k.b.at(m_translate((x, y, z + 0.45))):
        trees.light_fir(k, high, [(0.06 * high, 0.34 * high), (0.33 * high, 0.26 * high), (0.62 * high, 0.17 * high), (0.9 * high, 0.05 * high)], 4,
                        ("fir_green", "fir_light"), seed)
        for i in range(10):
            t = (i + 0.5) / 10.0
            a, r = 2.4 * i, (0.34 * (1.0 - 0.85 * t) + 0.02) * high
            parts.bulb(k, r * math.cos(a), r * math.sin(a), (0.12 + 0.78 * t) * high, i, (0.05, 0.05, 0.05), ("bulb_warm", "bulb_gold")[i % 2])


def _dormer(k, seed, wide, high, wall, roof):
    """A window with a little roof of its own, standing on a steep roof: x along the eaves, its face at y = 0."""
    half = 0.5 * wide
    k.put(cube((-half, 0.0, 0.0), (half, 2.6, high), 0.0, ("-z", "+y")), wall)
    k.glass(-half + 0.2, half - 0.2, 0.25, high - 0.12, -0.02, seed)
    k.put(cube((-half - 0.08, -0.12, 0.05), (half + 0.08, 0.0, 0.22), 0.0, ("+y",)), wall)
    gable = [(-half - 0.14, high), (half + 0.14, high), (0.0, high + 0.62 * wide)]
    k.put(shapes.prism(gable, 2.8, ((0.0, -0.14, 0.0), (1.0, 0.0, 0.0), (0.0, 0.0, 1.0), (0.0, 1.0, 0.0)), centered=False, caps=(True, False)), roof)
    k.snow(shapes.snow_ridge([(0.0, -0.12, high + 0.6 * wide), (0.0, 1.6, high + 0.6 * wide)], (1.0, 0.0, 0.0), 0.3 * wide, 0.3 * wide, 0.1, droop=0.16 * wide, seed=int(seed * 997)))


def pyramid_tower(spec, palette):
    """A shaft of brick or stone under a steep, floodlit copper roof with dormers, and a turret at every corner."""
    B = Building(spec, palette)
    k = B.k
    k.pane = "glass_office"
    w, floors = spec["w"], spec["floors"]
    wall, stone, trim = B.colour("wall", "brick_brown"), B.colour("base", "limestone"), B.colour("trim", "limestone")
    copper, gold = B.colour("crown", "copper_green"), B.colour("gold", "gold_trim")
    storey, z = 3.5, 14.0
    base = B.block(-w / 2.0, w / 2.0, -w / 2.0, w / 2.0, 0.0, z, stone)
    foot(B, base, stone=stone, trim=trim, gold=gold, sign=spec["sign"], storeys=((5.9, 8.0), (9.5, 11.6)))
    half = w / 2.0 - 1.1
    roofs.flat_roof(k, -w / 2.0, w / 2.0, -w / 2.0, w / 2.0, z - 0.6, z, wall=stone, coping=trim, thick=0.3, blocks=[(-half, half, -half, half)], seed=B.iseed)
    top = z + floors * storey + 1.3
    main = B.block(-half, half, -half, half, z - 0.6, top, wall)
    shaft(B, main, bay=3.1, slot=1.7, storey=storey, z0=z + 0.4, z1=z + 0.4 + floors * storey, stone=wall, spandrel=trim)
    B.cornice(main, top - 0.46 * 1.6, sides="all", profile="crown", scale=1.6, swatch=trim, snow_back=0.45)
    k.put(shapes.quad((-half, -half, top), (half, -half, top), (half, half, top), (-half, half, top)), trim)
    # One more floor of tall round windows, set back a little, with lamps along its foot.
    inner = half - 0.5
    attic = B.block(-inner, inner, -inner, inner, top, top + 5.4, trim)
    count = max(3, int(2.0 * inner / 2.6))
    rects = {side: [(-inner + 2.0 * inner * (c + 0.5) / count - 0.65, -inner + 2.0 * inner * (c + 0.5) / count + 0.65, top + 0.9, top + 4.3) for c in range(count)] for side in SIDES}
    for side in SIDES:
        for rect in rects[side]:
            attic.hole(side, *rect)
    with k.floodlit(top, 6.0):
        B.walls(attic)
        for side in SIDES:
            with B.facade(attic, side), k.panes("glass_hall"):
                for rect in rects[side]:
                    parts.arched_window(k, *rect, B.window_seed(), recess=0.25, sash_swatch=gold, wall=trim, arch_swatch=trim, sill_swatch=trim, snow=False)
    lamp_line(k, -inner, inner, -inner, inner, top + 0.25)
    eave = top + 5.4
    k.put(cube((-inner - 0.35, -inner - 0.35, eave), (inner + 0.35, inner + 0.35, eave + 0.45), 0.02), trim)
    roofs.snow_ring(k, -inner - 0.35, inner + 0.35, -inner - 0.35, inner + 0.35, eave + 0.45, 0.6, B.iseed + 4)
    high = spec.get("roof", 1.5) * inner
    around = math.radians(45.0)
    slope = [(1.0, 0.0), (0.8, 0.27), (0.13, 1.0)]  # flared at its foot
    with k.floodlit(eave, 1.15 * high):
        k.put(shapes.lathe([(r * inner * math.sqrt(2.0), z_ * high) for r, z_ in slope], 4, (0.0, 0.0, eave + 0.45), phase=around, caps=(None, "flat"), smooth=False), copper)
    lamp_line(k, -inner - 0.1, inner + 0.1, -inner - 0.1, inner + 0.1, eave + 0.46)
    for q in range(4):
        with k.b.at(m_rotate("z", 90.0 * q)):
            for n, (x, t, size) in enumerate(((-0.42, 0.1, 1.5), (0.0, 0.1, 1.5), (0.42, 0.1, 1.5), (0.0, 0.42, 1.2))):
                r = (1.0 - 0.2 * t / 0.27 if t < 0.27 else 0.8 - 0.67 * (t - 0.27) / 0.73) * inner
                with k.b.at(m_translate((x * inner, -r - 0.25, eave + 0.45 + t * high))), k.panes("glass_plain"):
                    _dormer(k, B.window_seed(), size, 1.25 * size, trim, copper)
    for sx in (-1.0, 1.0):
        for sy in (-1.0, 1.0):
            cx, cy, r = sx * (inner - 0.1), sy * (inner - 0.1), 1.15
            with k.floodlit(top, 9.0):
                k.put(shapes.lathe([(r, 0.0), (r, 7.6), (r + 0.18, 7.8), (r + 0.18, 8.2)], 8, (cx, cy, top + 0.3), phase=math.radians(22.5), smooth=False), trim)
            k.put(shapes.lathe([(r + 0.25, 0.0), (0.0, 3.6)], 8, (cx, cy, top + 8.5), phase=math.radians(22.5), caps=("flat", None), smooth=False), copper)
            k.snow(shapes.lathe([(r + 0.28, 0.02), (r + 0.22, 0.14), (0.75, 1.5)], 8, (cx, cy, top + 8.5), phase=math.radians(22.5)))
            k.put(shapes.ellipsoid((cx, cy, top + 12.15), (0.16, 0.16, 0.22), 6, 4), gold)
    # The lantern at the tip: a lamp behind gold bars, and a spire.
    tip = eave + 0.45 + high
    r = 0.13 * inner + 0.45
    k.put(shapes.lathe([(r, 0.0), (r, 0.4)], 8, (0.0, 0.0, tip), caps=(None, "flat"), smooth=False), gold)
    k.put(shapes.lathe([(0.62 * r, 0.0), (0.62 * r, 1.9)], 8, (0.0, 0.0, tip + 0.4), caps=(None, None)), "lamp_gold")
    for i in range(8):
        a = 2.0 * math.pi * i / 8
        k.put(shapes.cylinder((0.86 * r * math.cos(a), 0.86 * r * math.sin(a), tip + 0.4), 0.09, 1.9, segments=5, caps=(None, None)), gold)
    k.put(shapes.lathe([(r + 0.1, 0.0), (r + 0.1, 0.25), (0.3, 1.7), (0.07, 7.0), (0.0, 7.1)], 8, (0.0, 0.0, tip + 2.3), caps=("flat", None), smooth=False), gold)
    k.snow(shapes.lathe([(r + 0.12, 0.27), (r + 0.02, 0.4), (0.45, 1.35)], 8, (0.0, 0.0, tip + 2.3)))
    roofs.beacon(k, 0.0, 0.0, tip + 9.6)
    return B.finish()


def way_round(points, z):
    """The path right round an outline (counter-clockwise from above), and the way out from each of its parts, for
    shapes.sweep() and shapes.snow_ridge(). It begins in the middle of a side, where its ends meet without a seam."""
    outs = []
    for (ax, ay), (bx, by) in zip(points, points[1:] + points[:1]):
        long = math.hypot(bx - ax, by - ay)
        outs.append(((by - ay) / long, (ax - bx) / long, 0.0))
    middle = (0.5 * (points[0][0] + points[1][0]), 0.5 * (points[0][1] + points[1][1]), z)
    return [middle] + [(x, y, z) for x, y in points[1:] + points[:1]] + [middle], outs + outs[:1]


def _belt(k, points, z, high, swatch, out=0.18):
    """A band right round an outline, with a line of lamps under it."""
    path, outs = way_round(points, z)
    k.put(shapes.sweep([(0.0, 0.0), (out, 0.0), (out, high), (0.0, high)], path, outs, caps=(False, False), skip_edges=(3,)), swatch)
    k.put(shapes.sweep([(0.0, -0.14), (0.6 * out, -0.14), (0.6 * out, 0.0), (0.0, 0.0)], path, outs, caps=(False, False), skip_edges=(2, 3)), "flood_lamp")


def _rings(outline, levels):
    """The outline of a tower again and again, as rings for shapes.loft(). levels: (its size, its height)."""
    return [[(x * s, y * s, z) for x, y in outline] for s, z in levels]


def round_tower(spec, palette):
    """A round tower of glass: bands with lamps every few floors, and a crown of tall fins lit from inside."""
    B = Building(spec, palette)
    k = B.k
    k.pane = "glass_office"
    r, count = spec["w"] / 2.0, spec.get("corners", 16)
    mullion, spandrel, stone = B.colour("mullion", "chrome"), B.colour("spandrel", "glass_spandrel"), B.colour("base", "granite")
    storey, z = 3.6, 7.4

    def outline(radius):
        turn = -0.5 * math.pi - math.pi / count  # so that the middle of a side looks to the front
        return [(radius * math.cos(turn + 2.0 * math.pi * i / count), radius * math.sin(turn + 2.0 * math.pi * i / count)) for i in range(count)]

    reach = r / math.cos(math.pi / count)
    # The hall at the bottom: glass all round, under the rim of the tower on round pillars.
    hall, rim = Outline(outline(0.84 * reach)), outline(reach)
    for side in hall.sides:
        u0, u1 = hall.span(side)
        with B.facade(hall, side), k.panes("glass_hall"):
            k.put(shapes.wall(u0, u1, 0.0, z, parts.WALL_FRAME, [(u0 + 0.12, u1 - 0.12, 0.3, z - 0.5)]), stone)
            parts.glazed_grid(k, u0 + 0.12, u1 - 0.12, 0.3, z - 0.5, 2, 2, 0.0, B.window_seed(), mullion)
    k.put(shapes.loft(_rings(rim, ((0.84, z), (1.0, z)))), stone)  # what one sees from below
    for i in range(0, count, 2):
        x, y = rim[i]
        k.put(shapes.cylinder((0.95 * x, 0.95 * y, 0.0), 0.42, z, segments=10, caps=(None, None)), stone)
    front = hall.frame(0)[0][1]
    k.put(cube((-3.4, front - 4.4, 3.5), (3.4, front, 3.85), 0.02, ("+y",)), mullion)
    k.put(cube((-3.2, front - 4.2, 3.44), (3.2, front, 3.5), 0.0, ("+y", "+z")), "sign_lamp")
    k.puts(letters.text_pieces(spec["sign"], 0.0, 3.9, 0.6, depth=0.06, y_face=front - 4.2, back=True), "bulb_warm")
    k.snow(shapes.snow_field(-3.38, 3.38, front - 4.1, front - 0.05, 3.85, 0.1, cell=0.45, seed=B.iseed + 3, edges={"+y": "wall"}))
    # The shaft in lengths of a few floors.
    walls = Outline(rim)
    for n, floors in enumerate(spec["lengths"]):
        top = z + floors * storey
        for side in walls.sides:
            curtain(B, walls, side, z, top, storey, 1.9, spandrel=spandrel, band=spec.get("band", 0.9), mullion=mullion, parapet=0.0)
        for side in walls.sides:
            u0, u1 = walls.span(side)
            with B.facade(walls, side):
                k.put(shapes.quad((u0, 0.0, top), (u1, 0.0, top), (u1, 0.0, top + 1.3), (u0, 0.0, top + 1.3)), mullion)
        _belt(k, rim, top + 0.75, 0.55, mullion)
        z = top + 1.3
    # The crown: fins round a lower drum, and lamps between them.
    k.snow(shapes.loft(_rings(rim, ((1.0, z), (0.97, z + 0.2), (0.8, z + 0.3)))))
    with k.floodlit(z, 6.5):
        k.put(shapes.loft(_rings(rim, ((0.8, z), (0.8, z + 4.2))), smooth=False), spandrel)
        fins = 2 * count
        for i in range(fins):
            a = 2.0 * math.pi * (i + 0.5) / fins
            with k.b.at(m_rotate("z", math.degrees(a)), m_translate((0.88 * reach, 0.0, z))):
                k.put(cube((-0.55, -0.09, 0.0), (0.55, 0.09, 5.2 + 1.2 * math.cos(2.0 * a) ** 2), 0.0, ("-z",)), mullion, keep=True)
    k.put(shapes.loft(_rings(rim, ((0.815, z + 0.2), (0.815, z + 0.5)))), "flood_lamp")
    k.snow(shapes.loft(_rings(rim, ((0.8, z + 4.2), (0.74, z + 4.4), (0.4, z + 4.5), (0.0, z + 4.5)))))
    k.put(shapes.lathe([(0.9, 0.0), (0.7, 2.2), (0.22, 2.6), (0.08, 15.0)], 8, (0.0, 0.0, z + 4.2), caps=(None, "flat"), smooth=False), "steel")
    for h in (6.0, 9.5):
        k.put(shapes.torus((0.0, 0.0, z + 4.2 + h), 0.36, 0.07, segments=8, sides=4), "bulb_red")
    roofs.beacon(k, 0.0, 0.0, z + 19.4)
    return B.finish()


def slant_tower(spec, palette):
    """A glass tower cut off at a slant: under the sloping glass lies a winter garden that one sees from far away."""
    B = Building(spec, palette)
    k = B.k
    k.pane = "glass_office"
    w, d, floors = spec["w"], spec["d"], spec["floors"]
    mullion, spandrel, stone = B.colour("mullion", "steel"), B.colour("spandrel", "glass_spandrel"), B.colour("base", "limestone")
    storey, z = 3.6, 10.0
    x, y = w / 2.0, d / 2.0
    base = B.block(-x - 1.2, x + 1.2, -y - 1.2, y + 1.2, 0.0, z, stone)
    foot(B, base, stone=stone, trim=stone, gold=mullion, sign=spec["sign"], storeys=((5.9, 8.2),))
    roofs.flat_roof(k, -x - 1.2, x + 1.2, -y - 1.2, y + 1.2, z - 0.6, z, wall=stone, coping=stone, thick=0.3, blocks=[(-x, x, -y, y)], seed=B.iseed + 1)
    tower = B.block(-x, x, -y, y, z - 0.6, z + floors * storey, spandrel)
    low = z - 0.6 + floors * storey
    more = spec.get("more", 5)  # floors that the back is higher than the front
    high = low + more * storey
    curtain(B, tower, "front", z - 0.6, low, storey, 1.8, spandrel=spandrel, mullion=mullion, parapet=0.0)
    curtain(B, tower, "back", z - 0.6, high, storey, 1.8, spandrel=spandrel, mullion=mullion, parapet=0.0)
    for side in ("right", "left"):
        curtain(B, tower, side, z - 0.6, low, storey, 1.8, spandrel=spandrel, mullion=mullion, parapet=0.0)
        with B.facade(tower, side), k.panes("glass_hall"):  # the glass gable beside the garden
            s = 1.0 if side == "right" else -1.0
            corners = [(-s * y, low), (s * y, low), (s * y, high)][::int(s)]
            k.glass(min(-y, 6.0 * s - y), max(y, 6.0 * s + y), low - 6.0, high, 0.0, B.window_seed(), outline=corners)  # its middle lies inside the gable
            for i in range(1, 6):
                t = i / 6.0
                k.put(cube((s * y * (2.0 * t - 1.0) - 0.05, -0.1, low), (s * y * (2.0 * t - 1.0) + 0.05, 0.0, low + t * (high - low)), 0.0, ("+y", "-z")), mullion)
            for i in range(1, more):
                a, c = sorted((s * y * (2.0 * i / more - 1.0), s * y))
                k.put(cube((a, -0.07, low + i * storey - 0.05), (c, 0.0, low + i * storey + 0.05), 0.0, ("+y",)), mullion)
    rise = math.degrees(math.atan2(high - low, d))
    length = math.hypot(high - low, d)
    with k.b.at(m_translate((0.0, -y, low)), m_rotate("x", rise - 90.0)), k.panes("glass_hall"):
        parts.glazed_grid(k, -x, x, 0.0, length, int(w / 1.8), 2 * more, 0.0, B.window_seed(), mullion, bar=0.12, deep=0.14)
    # A frame of steel along its edges, lamps under the ridge, and snow that has slid down to the foot.
    for s in (-1.0, 1.0):
        k.put(shapes.tube([(s * x, -y, low), (s * x, y, high)], 0.28, segments=6), mullion)
    k.put(cube((-x - 0.25, y - 0.5, high - 0.3), (x + 0.25, y + 0.25, high + 0.5), 0.02), mullion)
    k.put(cube((-x, y - 0.62, high - 0.25), (x, y - 0.5, high - 0.05), 0.0, ("+y",)), "flood_lamp")
    k.snow(shapes.snow_sill(-x - 0.2, x + 0.2, y + 0.22, y - 0.48, high + 0.5, 0.14, droop=0.05, seed=B.iseed + 5, step=0.7))
    k.put(cube((-x - 0.25, -y - 0.45, low - 0.5), (x + 0.25, -y + 0.12, low + 0.12), 0.02), mullion)
    k.snow(shapes.snow_sill(-x - 0.2, x + 0.2, -y + 0.5, -y - 0.42, low + 0.12, 0.32, droop=0.08, seed=B.iseed + 6, step=0.7))
    for s, tall in ((-1.0, 11.0), (1.0, 7.0)):
        k.put(shapes.lathe([(0.2, 0.0), (0.06, tall)], 6, (s * 0.7 * x, y - 0.1, high + 0.45), caps=(None, "flat")), "steel")
        roofs.beacon(k, s * 0.7 * x, y - 0.1, high + 0.6 + tall)
    return B.finish()


def terrace_tower(spec, palette):
    """Boxes of glass piled up, each a little aside from the one below it, with firs and lights on the steps.
    boxes: (x, y, width, depth, floors) from the ground up."""
    B = Building(spec, palette)
    k = B.k
    k.pane = "glass_office"
    mullion, spandrel, wood = B.colour("mullion", "steel"), B.colour("spandrel", "limestone"), "wood_planks"
    storey, z = 3.6, 0.0
    boxes = spec["boxes"]
    for n, (cx, cy, w, d, floors) in enumerate(boxes):
        x0, x1, y0, y1 = cx - w / 2.0, cx + w / 2.0, cy - d / 2.0, cy + d / 2.0
        if n == 0:  # shops and the portal below
            z = 9.4
            foot(B, B.block(x0, x1, y0, y1, 0.0, z, B.colour("base", "granite")), stone=B.colour("base", "granite"), trim=mullion, gold=mullion, sign=spec["sign"])
        top = z + floors * storey
        block = B.block(x0, x1, y0, y1, z, top, spandrel)
        for side in SIDES:
            curtain(B, block, side, z, top, storey, 1.9, spandrel=spandrel, band=1.05, mullion=mullion, parapet=1.0)
        above = boxes[n + 1] if n + 1 < len(boxes) else None
        inside = (above[0] - above[2] / 2.0, above[0] + above[2] / 2.0, above[1] - above[3] / 2.0, above[1] + above[3] / 2.0) if above else (cx - 0.22 * w, cx + 0.22 * w, cy - 0.2 * d, cy + 0.2 * d)
        spots = []
        for i in range(12):  # firs where the step is wide enough
            t = (i + 0.5) / 12.0
            for fx, fy in ((x0 + 1.3, y0 + d * t), (x1 - 1.3, y0 + d * t), (x0 + w * t, y0 + 1.3), (x0 + w * t, y1 - 1.3)):
                if inside[0] - 0.9 < fx < inside[1] + 0.9 and inside[2] - 0.9 < fy < inside[3] + 0.9:
                    continue
                if fx < x0 + 1.0 or fx > x1 - 1.0 or fy < y0 + 1.0 or fy > y1 - 1.0 or any(math.hypot(fx - a, fy - b) < 3.4 for a, b in spots):
                    continue
                spots.append((fx, fy))
        for i, (fx, fy) in enumerate(spots[:7]):
            rooftop_fir(k, fx, fy, top + 0.05, 2.0 + 0.5 * parts.rand(B.iseed, 10 * n + i), B.iseed + 10 * n + i)
        if above:
            poles = [(x0 + 0.5, y0 + 0.5), (x1 - 0.5, y0 + 0.5), (x1 - 0.5, y1 - 0.5), (x0 + 0.5, y1 - 0.5)]
            for px, py in poles:
                k.put(shapes.cylinder((px, py, top), 0.05, 3.4, segments=5), mullion)
            path = [(px, py, top + 3.3) for px, py in poles]
            parts.string_lights(k, path + path[:1], ["bulb_warm"], sag=0.5, spacing=0.8, seed=B.iseed + n)
        else:
            ix0, ix1, iy0, iy1 = inside
            k.put(cube((ix0, iy0, top), (ix1, iy1, top + 3.4), 0.03, ("-z",)), wood)
            k.snow(shapes.snow_field(ix0, ix1, iy0, iy1, top + 3.4, 0.18, cell=0.5, seed=B.iseed + 7))
            k.put(shapes.lathe([(0.12, 0.0), (0.05, 6.0)], 6, (cx, cy, top + 3.4), caps=(None, "flat")), "steel")
            roofs.beacon(k, cx, cy, top + 9.5)
        roofs.flat_roof(k, x0, x1, y0, y1, top + 0.05, top + 1.0, wall=mullion, coping=mullion, thick=0.2, blocks=[inside], seed=B.iseed + 11 * n)
        z = top
    return B.finish()
