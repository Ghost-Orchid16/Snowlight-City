"""What stands on the roofs of tall buildings. The city is seen from above, so its roofs are what one sees first:
machine houses, cooling towers that steam, winter gardens that are lit from inside, firs and bare trees with
fairy lights, strings of bulbs, a landing pad.

Building space, as in roofs.py. What stands on a roof gives back its footprint (x0, x1, y0, y1), so that the
snow of roofs.flat_roof() drifts round it and leaves it out.
"""

import math

from . import ironwork, parts, roofs, shapes, trees
from .building import SIDES, Block
from .mesh import m_rotate, m_translate
from .shapes import box_between as cube

IRON = "iron_black"
LIGHTS = ("bulb_warm", "bulb_gold", "bulb_warm", "bulb_red", "bulb_warm", "bulb_green")


def _disc(k, x, y, z, radius, swatch, sides=12):
    """A flat round plate that looks up."""
    ring = [(x + radius * math.cos(2.0 * math.pi * i / sides), y + radius * math.sin(2.0 * math.pi * i / sides), z) for i in range(sides)]
    piece = shapes.Piece([(x, y, z)] + ring)
    for i in range(sides):
        piece.add_face([0, 1 + i, 1 + (i + 1) % sides], [(0.0, 0.0, 1.0)] * 3)
    k.put(piece, swatch, keep=True)


def _spark(k, x, y, z, radius, swatch):
    """A bulb that shows from afar."""
    k.put(shapes.lathe([(radius, 0.0), (0.0, 1.3 * radius)] if shapes.COARSE else [(0.0, -radius), (radius, 0.0), (0.0, 1.3 * radius)], 4, (x, y, z), smooth=False), swatch)


def plant_room(B, x0, x1, y0, y1, z, high, *, wall="concrete", trim="steel", door="front"):
    """A house for the machines of a building: louvres right round it, and a door with a lamp."""
    k, room = B.k, Block(x0, x1, y0, y1, z, z + high, wall)
    k.put(cube((x0, y0, z), (x1, y1, z + high), 0.03, ("-z",)), wall)
    for side in SIDES:
        u0, u1 = room.span(side)
        with B.facade(room, side):
            a, b = u0 + 0.45, u1 - 0.45
            if side == door:
                k.put(cube((a, -0.05, z + 0.1), (a + 0.95, 0.0, z + 2.1), 0.01, ("+y",)), IRON)
                parts.wall_lantern(k, a + 0.48, z + 2.35)
                k.lamplit(a + 0.48, -0.4, z + 2.3, 4.0, 0.8)
                a += 1.5
            if b - a > 0.8:
                k.put(shapes.quad((a, -0.02, z + 0.5), (b, -0.02, z + 0.5), (b, -0.02, z + high - 0.4), (a, -0.02, z + high - 0.4)), "roof_slate")
                for i in range(int((high - 0.9) / 0.3)):
                    k.put(cube((a, -0.09, z + 0.62 + 0.3 * i), (b, -0.02, z + 0.68 + 0.3 * i), 0.0, ("+y",)), trim)
    top = z + high
    k.put(cube((x0 - 0.12, y0 - 0.12, top), (x1 + 0.12, y1 + 0.12, top + 0.16), 0.02, ("-z",)), trim)
    k.snow(shapes.snow_field(x0 - 0.1, x1 + 0.1, y0 - 0.1, y1 + 0.1, top + 0.16, 0.16, cell=0.5, seed=B.iseed + int(7 * x0 + 3 * y0)))
    return (x0, x1, y0, y1)


def cooling_tower(k, x, y, z, w=2.4, seed=1):
    """A steel box with a big fan on top, that steams."""
    h, r, top = 0.5 * w, 0.4 * w, z + 2.0
    k.put(cube((x - h, y - h, z), (x + h, y + h, top), 0.03, ("-z",)), "steel")
    for i in range(4):
        zz = z + 0.35 + 0.32 * i
        k.put(cube((x - h - 0.04, y - h - 0.04, zz), (x + h + 0.04, y + h + 0.04, zz + 0.12), 0.0, ("-z", "+z")), "roof_slate")
    k.snow(shapes.snow_field(x - h, x + h, y - h, y + h, top, 0.09, cell=0.3, seed=seed, skip=lambda a, b: math.hypot(a - x, b - y) < 0.85 * r))
    k.put(shapes.lathe([(r + 0.07, 0.0), (r + 0.07, 0.42), (r - 0.02, 0.42), (r - 0.02, 0.1)], 14, (x, y, top)), "steel")
    _disc(k, x, y, top + 0.2, r, IRON, 14 if not shapes.COARSE else 8)
    for i in range(3):
        with k.b.at(m_translate((x, y, top + 0.27)), m_rotate("z", 60.0 * i + 20.0)):
            k.put(cube((-0.92 * r, -0.13, 0.0), (0.92 * r, 0.13, 0.03), 0.0, ("-z",)), "steel")
    k.b.mesh.extras.setdefault("smoke", []).append([round(x, 3), round(y, 3), round(top + 0.6, 3)])
    return (x - h, x + h, y - h, y + h)


def glasshouse(B, x0, x1, y0, y1, z, eave, rise, *, frame, foot):
    """A winter garden under a gabled roof of glass, lit from inside. `eave`: how high its walls are, `rise`: how
    much higher the ridge, which runs along the longer way."""
    k = B.k
    if y1 - y0 > x1 - x0:
        with k.b.at(m_rotate("z", 90.0)):
            glasshouse(B, y0, y1, -x1, -x0, z, eave, rise, frame=frame, foot=foot)
        return (x0, x1, y0, y1)
    house, low, top = Block(x0, x1, y0, y1, z, z + eave, foot), 0.3, z + eave
    k.put(cube((x0 - 0.08, y0 - 0.08, z), (x1 + 0.08, y1 + 0.08, z + low), 0.02, ("-z",)), foot)
    half = 0.5 * (y1 - y0)
    pitch, long = math.degrees(math.atan2(rise, half)), math.hypot(rise, half)
    with k.panes("glass_garden"):
        for side in SIDES:
            u0, u1 = house.span(side)
            with B.facade(house, side):
                if eave - low > 0.3:
                    parts.glazed_grid(k, u0, u1, z + low, top, max(2, int((u1 - u0) / 1.1)), 2 if eave > 2.0 else 1, 0.0, B.window_seed(), frame, bar=0.08)
                if side in ("right", "left"):  # the gable
                    middle = 0.5 * (u0 + u1)
                    k.glass(u0 - half, u1 + half, top - 2.0 * rise, top + rise, 0.0, B.window_seed(), outline=[(u0, top), (u1, top), (middle, top + rise)])
                    k.put(cube((middle - 0.05, -0.08, top), (middle + 0.05, 0.0, top + rise), 0.0, ("+y",)), frame)
        for turn, y, a, b in ((0.0, y0, x0, x1), (180.0, y1, -x1, -x0)):
            with k.b.at(m_translate((0.0, y, top)), m_rotate("z", turn), m_rotate("x", pitch - 90.0)):
                parts.glazed_grid(k, a, b, 0.0, long, max(2, int((b - a) / 1.1)), 2, 0.0, B.window_seed(), frame, bar=0.08)
    mid = 0.5 * (y0 + y1)
    k.put(cube((x0 - 0.1, mid - 0.08, top + rise - 0.03), (x1 + 0.1, mid + 0.08, top + rise + 0.09), 0.0, ("-z",)), frame)
    k.snow(shapes.snow_ridge([(x0 - 0.05, mid, top + rise + 0.08), (x1 + 0.05, mid, top + rise + 0.08)], (0.0, -1.0, 0.0), 0.16, 0.16, 0.12, droop=0.08, seed=B.iseed + 5))
    for s, y in ((-1.0, y0), (1.0, y1)):  # snow that has slid down to the gutters
        path = [(x0 - 0.05, y + s * 0.02, top + 0.02), (x1 + 0.05, y + s * 0.02, top + 0.02)][::int(-s)]
        k.snow(shapes.snow_ridge(path, (0.0, s, 0.0), 0.3, 0.12, 0.16, droop=0.06, seed=B.iseed + 6))
    return (x0, x1, y0, y1)


def fir(k, x, y, z, high, seed, tiers=3):
    """A small fir in a tub, with coloured lights. tiers: how many its light version has."""
    k.put(cube((x - 0.42, y - 0.42, z), (x + 0.42, y + 0.42, z + 0.55), 0.02, ("-z",)), "wood_brown")
    with k.b.at(m_translate((x, y, z + 0.5))):
        if shapes.COARSE == 2:
            trees._least_fir(k, high, 0.36 * high, 0.05 * high, "fir_green", seed)
        else:
            trees.light_fir(k, high, [(0.06 * high, 0.36 * high), (0.33 * high, 0.28 * high), (0.62 * high, 0.18 * high), (0.9 * high, 0.05 * high)], tiers if shapes.COARSE else 4, ("fir_green", "fir_light"), seed, full=shapes.COARSE)
        count, size = (18, 0.055) if not shapes.COARSE else ((3 * tiers + 2, 0.08) if shapes.COARSE == 1 else (8, 0.15))
        for i in range(count):
            t = (i + 0.5) / count
            a, r = 2.4 * i, (0.36 * (1.0 - 0.88 * t) + 0.03) * high
            _spark(k, r * math.cos(a), r * math.sin(a), (0.1 + 0.8 * t) * high, size, LIGHTS[(i + seed) % len(LIGHTS)])
        _spark(k, 0.0, 0.0, high, 0.1 if not shapes.COARSE else 0.2, "star_gold")
    return (x - 0.42, x + 0.42, y - 0.42, y + 0.42)


def bare_tree(k, x, y, z, scale, seed):
    """A small leafless tree that splits into ever finer branches, with snow on them and fairy lights round its limbs."""
    k.put(cube((x - 0.5, y - 0.5, z), (x + 0.5, y + 0.5, z + 0.5), 0.02, ("-z",)), "limestone")
    k.snow(shapes.snow_field(x - 0.46, x + 0.46, y - 0.46, y + 0.46, z + 0.48, 0.08, cell=0.3, seed=seed))
    skeleton = trees.grow("sapling", seed, scale)
    with k.b.at(m_translate((x, y, z + 0.5))):
        trees._far_tree(k, {}, skeleton, scale, seed)
        trees._wound_lights(k, skeleton, ["bulb_warm"], scale, True, few=True)
    return (x - 0.5, x + 0.5, y - 0.5, y + 0.5)


def _festoon(k, corners, z):
    """Strings of bulbs from pole to pole, over a terrace."""
    high = 2.7
    step, size = ((0.6, 0.055), (1.0, 0.075), (1.6, 0.14))[shapes.COARSE]
    for x, y in corners:
        k.put(shapes.cylinder((x, y, z), 0.05, high, segments=5), IRON)
    for (ax, ay), (bx, by) in zip(corners, corners[1:] + corners[:1]):
        n = max(2, int(math.dist((ax, ay), (bx, by)) / step))
        line = [(ax + (bx - ax) * i / n, ay + (by - ay) * i / n, z + high - 1.6 * i / n * (1.0 - i / n)) for i in range(n + 1)]
        k.put(shapes.tube(line, 0.012, segments=3, caps=(None, None)), IRON)
        for px, py, pz in line[:-1]:
            _spark(k, px, py, pz - 0.06, size, "bulb_warm")


def garden(k, x0, x1, y0, y1, z, seed, firs=4):
    """A terrace that is cleared of snow: planks, firs in its corners, and strings of bulbs round it. The snow of the roof
    needs to leave it out."""
    k.put(cube((x0, y0, z - 0.05), (x1, y1, z + 0.1), 0.0, ("-z", "+z")), "wood_planks")
    xs, ys = ([lo + (hi - lo) * i / 5.0 for i in range(6)] for lo, hi in ((x0, x1), (y0, y1)))
    k.put(shapes.sheet(xs, ys, z + 0.1), "wood_planks", keep=True)
    k.lamplit(0.5 * (x0 + x1), 0.5 * (y0 + y1), z + 2.2, 0.5 * max(x1 - x0, y1 - y0) + 3.0, 1.3)
    a, b, c, d = x0 + 0.15, x1 - 0.15, y0 + 0.15, y1 - 0.15
    _festoon(k, [(a, c), (b, c), (b, d), (a, d)], z)
    for i, (x, y) in enumerate(((x0 + 0.8, y1 - 0.8), (x1 - 0.8, y0 + 0.8), (x0 + 0.8, y0 + 0.8), (x1 - 0.8, y1 - 0.8))[:firs]):
        fir(k, x, y, z + 0.1, 2.3 + 0.7 * parts.rand(seed, i), seed + i)
    return (x0, x1, y0, y1)


def landing_pad(k, x, y, z, radius):
    """Where a helicopter can land: a round deck without snow, a ring and an H on it, and lamps along its rim."""
    k.put(shapes.cylinder((x, y, z), radius, 0.7, segments=24, caps=(None, None)), "concrete")
    _disc(k, x, y, z + 0.7, radius, "asphalt", 24 if not shapes.COARSE else 16)
    sides = 24 if not shapes.COARSE else 16
    ring = [[(x + r * math.cos(2.0 * math.pi * i / sides), y + r * math.sin(2.0 * math.pi * i / sides), z + 0.72) for i in range(sides)] for r in (0.8 * radius, 0.72 * radius)]
    k.put(shapes.loft(ring, smooth=False), "road_line_yellow", keep=True)
    w, h, t = 0.24 * radius, 0.36 * radius, 0.09 * radius
    for a, b, c, d in ((-w - t, -w + t, -h, h), (w - t, w + t, -h, h), (-w + t, w - t, -t, t)):
        k.put(shapes.quad((x + a, y + c, z + 0.73), (x + b, y + c, z + 0.73), (x + b, y + d, z + 0.73), (x + a, y + d, z + 0.73)), "road_line_white", keep=True)
    for i in range(12):
        a = 2.0 * math.pi * i / 12
        _spark(k, x + 0.94 * radius * math.cos(a), y + 0.94 * radius * math.sin(a), z + 0.76, 0.1 if not shapes.COARSE else 0.17, ("bulb_green", "bulb_gold")[i % 2])
    return (x - 0.8 * radius, x + 0.8 * radius, y - 0.8 * radius, y + 0.8 * radius)


def terrace(B, outer, inner, z):
    """Furnish the step round a part of a tower that stands back; outer and inner are (x0, x1, y0, y1). In front
    and on the right, firs with lights; behind and on the left, the machines. Gives back the footprints."""
    k, found = B.k, [inner]
    (x0, x1, y0, y1), (a0, a1, b0, b1) = outer, inner
    for n, (deep, along, place) in enumerate(((b0 - y0, (x0, x1), lambda t, d: (t, y0 + d)), (x1 - a1, (y0, y1), lambda t, d: (x1 - d, t)),
                                              (y1 - b1, (x0, x1), lambda t, d: (t, y1 - d)), (a0 - x0, (y0, y1), lambda t, d: (x0 + d, t)))):
        if deep < 1.7:
            continue
        lo, hi = along[0] + 0.5 * deep, along[1] - 0.5 * deep
        count = max(2, int((hi - lo) / 3.1))
        for i in range(count):  # every side leaves its last corner to the next one
            x, y = place(lo + (hi - lo) * i / count if n in (0, 3) else hi - (hi - lo) * i / count, 0.5 * deep + 0.1)
            seed = B.iseed + int(10 * z) + 17 * n + i
            if n < 2:
                found.append(fir(k, x, y, z, min(3.2, 1.25 * deep + 0.2) * (1.1 if i == 0 else 0.82 + 0.2 * parts.rand(seed, 1)), seed, tiers=2))
            elif i % 2:
                found.append(_unit(k, x, y, z, min(1.5, deep - 0.9), seed))
    return found


def _unit(k, x, y, z, size, seed):
    """An air conditioner with a fan on top."""
    h = 0.5 * size
    k.put(cube((x - h, y - h, z), (x + h, y + h, z + 0.95), 0.03, ("-z",)), "steel")
    k.snow(shapes.snow_field(x - h, x + h, y - h, y + h, z + 0.95, 0.06, cell=0.3, seed=seed, skip=lambda a, b: math.hypot(a - x, b - y) < 0.7 * h))
    _disc(k, x, y, z + 1.0, 0.8 * h, IRON, 10 if not shapes.COARSE else 6)
    return (x - h, x + h, y - h, y + h)


def snow_star(k, x, y, z, size):
    """Two great snowflakes of light that cross each other on a mast, so that they shine every way."""
    k.put(shapes.lathe([(0.18, 0.0), (0.05, size + 3.0)], 6, (x, y, z), caps=(None, "flat")), "steel")
    for turn in (45.0, 135.0):
        ironwork._flake(k, (x, y, z + 1.0 + 0.5 * size), size, "flake_star", "bulb_ice", turn)
    roofs.beacon(k, x, y, z + size + 3.15)
