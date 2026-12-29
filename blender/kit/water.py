"""Waterside pieces, each its own asset for placing later: a quay wall, ice floes, snowy rocks and dry reeds.

Levels: the top of the quay is z = 0, level with the pavement behind it (+y). Its wall faces the water
(-y), which lies at WATER. The other pieces have their origin in the surface that they float or stand in,
and reach a little below it.
"""

import math

from . import parts, shapes
from .mesh import m_chain, m_rotate, m_translate
from .shapes import box_between as cube
from .street import Asset, _drift, bank

WATER = -0.9
ICE = "ice_pale"
ROCK = "rock_grey"
STRAW = "reed_straw"


def _blanket(t):
    """Cross-section of snow on the edge of the quay: rounded over the water, full depth at the pavement."""
    s = min(1.0, t / 0.55)
    return math.sqrt(s * s * (3.0 - 2.0 * s))


def quay_straight(spec, palette):
    """Four metres of granite quay with a snowed-up edge, icicles, a pier with a mooring ring at its left
    end and a collar of ice where the water touches it. Straight modules join up at both ends."""
    A = Asset(spec, palette)
    k = A.k
    L = spec.get("length", 4.0)
    x0, x1 = -L / 2.0, L / 2.0
    top = -0.15 if shapes.COARSE < 2 else 0.0  # the lightest version leaves out the thin stones along the edge
    k.put(cube((x0, 0.0, WATER - 0.7), (x1, 0.6, top), 0.0, ("-z", "+z")), "granite")
    k.put(cube((x0 - 0.27, -0.07, WATER - 0.7), (x0 + 0.27, 0.45, -0.15), 0.02, ("-z",)), "granite_kerb")
    stones = int(round(L / 1.33))
    for i in range(stones):
        a, b = x0 + L * i / stones, x0 + L * (i + 1) / stones
        k.put(cube((a, -0.1, -0.17), (b, 0.6, 0.0), 0.02), "granite_kerb")
    bank(k, x0, x1, -0.085, 0.6, 0.11, _blanket, A.seed, rows=7)
    k.icicles(x0 + 0.3, x1 - 0.32, -0.055, -0.165, 11, 0.26, A.seed)
    with k.b.at(m_translate((0.0, 0.0, WATER))):
        bank(k, x0, x1, -0.3, 0.0, 0.09, _drift, A.seed + 9, step=0.2, rows=4)
    k.put(shapes.cylinder((0.0, 0.0, 0.0), 0.06, 0.03, 8).transformed(_against(x0, -0.07, -0.5)), "iron_black")
    with k.b.at(m_translate((x0, -0.115, -0.6)), m_rotate("x", 78.0)):
        k.put(shapes.torus((0.0, 0.0, 0.0), 0.09, 0.015, segments=12, sides=5), "iron_black")
    return A.finish()


def _against(x, y, z):
    """Turns something that stands on the ground so that it sticks out of a wall facing -y."""
    return m_chain(m_translate((x, y, z)), m_rotate("x", 90.0))


def _plate(seed, corners, wide, deep):
    """The outline of a plate of broken ice: straight breaks between uneven corners that have worn a little."""
    points = []
    for i in range(corners):
        a = 2.0 * math.pi * (i + 0.7 * (parts.rand(seed, i) - 0.5)) / corners
        r = 0.74 + 0.26 * parts.rand(seed + 31, i)
        points.append((wide * r * math.cos(a), deep * r * math.sin(a)))
    worn = []
    for i, (x, y) in enumerate(points):
        for (ox, oy) in (points[i - 1], points[(i + 1) % corners]):
            worn.append((x + 0.16 * (ox - x), y + 0.16 * (oy - y)))
    return worn


def ice_floe(spec, palette):
    """A plate of drifting ice with a blanket of snow that leaves its edge bare. z = 0 is the water."""
    A = Asset(spec, palette)
    k = A.k
    wide, deep = 0.5 * spec["size"][0], 0.5 * spec["size"][1]
    outline = _plate(A.seed, spec.get("corners", 7), wide, deep)
    up = ((0.0, 0.0, -0.13), (1.0, 0.0, 0.0), (0.0, 1.0, 0.0), (0.0, 0.0, 1.0))
    k.put(shapes.prism(outline, 0.175, up, smooth_angle=20.0, centered=False, caps=(False, False)), ICE)
    k.put(shapes.loft([[(x * s, y * s, z) for x, y in outline] for s, z in ((1.0, 0.045), (0.965, 0.065))], caps=(None, "flat"), smooth=False), ICE)
    # The snow, in rings from under its edge to the middle: it lies thicker on one side.
    lean = 2.0 * math.pi * parts.rand(A.seed, 77)
    rings = []
    for share, height in ((0.9, 0.055), (0.87, 0.085), (0.76, 0.115), (0.5, 0.14), (0.24, 0.15), (0.0, 0.152)):
        row = []
        for i, (x, y) in enumerate(outline):
            a = math.atan2(y, x)
            reach = share * (1.0 - 0.09 * parts.rand(A.seed + 5, i // 2) - 0.05 * parts.rand(A.seed + 6, i))
            lump = 1.0 + 0.32 * share * math.cos(a - lean) + 0.3 * share * shapes.noise2(A.seed, 2.3 * x, 2.3 * y)
            row.append((x * reach, y * reach, 0.055 + (height - 0.055) * lump))
        rings.append(row)
    k.snow(shapes.loft(rings, caps=(None, None)))
    return A.finish()


def _boulder(k, centre, radii, seed, turn=0.0):
    """A lumpy boulder, sunk by a third, with a cap of snow on whatever of it looks up."""
    def reach(a, rise):
        x, y, z = math.cos(rise) * math.cos(a), math.cos(rise) * math.sin(a), math.sin(rise)
        lumps = 0.2 * shapes.noise2(seed, 1.5 * x + 3.0 * z, 1.5 * y - 2.0 * z) + 0.1 * shapes.noise2(seed + 3, 3.7 * x - z, 3.7 * y + 2.0 * z)
        return 1.0 + lumps

    def point(a, rise, more=0.0):
        r = reach(a, rise)
        return (centre[0] + (radii[0] * r + more) * math.cos(rise) * math.cos(a + turn),
                centre[1] + (radii[1] * r + more) * math.cos(rise) * math.sin(a + turn),
                centre[2] + (radii[2] * r + more) * math.sin(rise))

    around = [2.0 * math.pi * i / 14 for i in range(14)]
    k.put(shapes.loft([[point(a, math.radians(t)) for a in around] for t in (-38, -16, 4, 22, 40, 58, 76, 90)]), ROCK)
    rings = []
    for step, more in ((0.0, -0.035), (0.06, 0.03), (0.25, 0.062), (0.55, 0.085), (1.0, 0.095)):
        row = []
        for i, a in enumerate(around):
            foot = 33.0 + 11.0 * shapes.noise2(seed + 8, 1.1 * math.cos(a) + 5.0, 1.1 * math.sin(a))
            rise = math.radians(foot + (90.0 - foot) * step)
            row.append(point(a, rise, more * (1.0 + 0.25 * shapes.noise2(seed + 9, 1.7 * math.cos(a), 1.7 * math.sin(a) + step))) if step < 1.0
                       else point(0.0, math.radians(90.0), more))
        rings.append(row)
    k.snow(shapes.loft(rings))


def rocks(spec, palette):
    """One or a few boulders in the snow or in the water."""
    A = Asset(spec, palette)
    for i, (x, y, z, rx, ry, rz) in enumerate(spec["stones"]):
        _boulder(A.k, (x, y, z), (rx, ry, rz), A.seed + 13 * i, 6.28 * parts.rand(A.seed, i))
    return A.finish()


def reeds(spec, palette):
    """A tuft of dry reeds and bulrushes, bent by the wind, with snow on their heads and at their foot."""
    A = Asset(spec, palette)
    k = A.k
    spread = spec.get("spread", 0.45)
    for i in range(spec.get("stems", 15)):
        r = [parts.rand(A.seed + 17 * j, i) for j in range(6)]
        a, d = 6.28 * r[0], spread * math.sqrt(r[1])
        x, y = d * math.cos(a), 0.7 * d * math.sin(a)
        high = 0.75 + 0.75 * r[2]
        lean = 0.1 + 0.28 * r[3]
        way = 0.4 + 1.3 * (r[4] - 0.5) + 0.5 * a / 6.28
        path = [(x + lean * high * t * t * math.cos(way), y + lean * high * t * t * math.sin(way), -0.12 + (high + 0.12) * t) for t in (0.0, 0.4, 0.75, 1.0)]
        k.put(shapes.tube(path, 0.011, segments=4, radii=[0.013, 0.011, 0.009, 0.006]), STRAW)
        top = path[-1]
        if r[5] > 0.45:  # a bulrush: a brown head with a cap of snow
            k.put(shapes.ellipsoid((top[0], top[1], top[2] - 0.07), (0.026, 0.026, 0.1), 6, 4), "bark_brown")
            k.snow(shapes.ellipsoid((top[0], top[1], top[2] + 0.022), (0.024, 0.024, 0.016), 5, 3))
        else:  # a blade that has folded over
            tip = (top[0] + 0.2 * math.cos(way), top[1] + 0.2 * math.sin(way), top[2] - 0.12 - 0.1 * r[0])
            k.put(shapes.tube([top, tip], 0.008, segments=3, radii=[0.008, 0.002]), STRAW)
    k.snow(shapes.ellipsoid((0.0, 0.0, -0.05), (1.25 * spread, 0.95 * spread, 0.13), 12, 6,
                            bump=None if shapes.COARSE else lambda i, j: 0.88 + 0.24 * parts.rand(A.seed + 3, 12 * j + i)))
    return A.finish()
