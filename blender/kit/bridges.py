"""The three kinds of bridge over the river, each one model that reaches from quay to quay: balustrades and lamps
of stone, a truss of painted steel, and stone gates with cables full of bulbs.

They stand across the road: x runs over the deck, y along it. The street pieces of the map lie on them (z = 0 is
their pavement), with two lanes, two strips and two pavements between the railings.
"""

import math

from . import letters, parts, shapes
from .mesh import m_rotate, m_translate, v_add, v_cross, v_norm, v_scale, v_sub
from .shapes import box_between as cube
from .street import IRON, Asset
from .water import WATER

HALF = 27.6  # the middle of the river to a quay
DECK = 9.6  # the middle of the road to the outside of a pavement
PIERS = (-13.8, 0.0, 13.8)
FOOT = WATER - 0.7


def beam(k, a, b, side, wide, high, swatch, keep=False):
    """A straight bar from a to b, `wide` metres across in the direction `side` and `high` the other way."""
    along = v_norm(v_sub(b, a))
    across = v_scale(side, 0.5 * wide)
    up = v_scale(v_norm(v_cross(along, side)), 0.5 * high)
    rings = [[v_add(p, v_add(v_scale(across, s), v_scale(up, t))) for s, t in ((1.0, 1.0), (-1.0, 1.0), (-1.0, -1.0), (1.0, -1.0))] for p in (a, b)]
    k.put(shapes.loft(rings, caps=("flat", "flat"), smooth=False), swatch, keep=keep)


def sides(k, out):
    """Both long sides of a bridge, one after the other, each as a wall that faces the river: x runs along the bridge, and y = 0
    lies `out` metres from the middle of the road."""
    for s in (1.0, -1.0):
        with k.b.at(m_rotate("z", 90.0 * s), m_translate((0.0, -out, 0.0))):
            yield s


def _deck(k, stone, wide):
    """The slab under the street, and the piers that carry it, with round ends that part the ice."""
    k.put(cube((-DECK - 0.3, -HALF, -0.8), (DECK + 0.3, HALF, -0.32), 0.0, ("-y", "+y")), stone)
    for y in PIERS:
        k.put(cube((-DECK - 0.5, y - wide, FOOT), (DECK + 0.5, y + wide, -0.8), 0.0, ("-z", "+z")), stone)
        for s in (-1.0, 1.0):
            k.put(shapes.lathe([(wide, FOOT), (wide, -0.72), (0.8 * wide, -0.5)], 12, (s * (DECK + 0.5), y, 0.0), caps=(None, "flat")), stone)
            k.snow(shapes.lathe([(1.02 * wide, -0.7), (0.8 * wide, -0.42), (0.0, -0.36)], 12, (s * (DECK + 0.5), y, 0.0)))


def _pipes(k, swatch):
    """Railings of three pipes between posts, on the side that faces the river."""
    count = 24
    for i in range(count + 1):
        x = -HALF + 0.1 + (2.0 * HALF - 0.2) * i / count
        k.put(cube((x - 0.045, -0.045, 0.0), (x + 0.045, 0.045, 1.12), 0.0, ("-z",)), swatch)
    for z in (0.42, 0.76, 1.1):
        k.put(cube((-HALF, -0.035, z - 0.035), (HALF, 0.035, z + 0.035), 0.0, ("-x", "+x")), swatch)
    k.snow(shapes.snow_sill(-HALF + 0.05, HALF - 0.05, 0.06, -0.06, 1.13, 0.05, droop=0.02, seed=5, sides=4, step=0.9))


def bridge_stone(spec, palette):
    """Flat arches of granite, balustrades, and a globe of light over every pier."""
    A = Asset(spec, palette)
    k = A.k
    stone, body = spec.get("stone", "limestone"), "granite"
    _deck(k, body, 1.15)
    for s in sides(k, DECK + 0.2):
        ends = (-HALF,) + PIERS + (HALF,)
        for a, c in zip(ends, ends[1:]):  # the arches: as flat as the low river wants them
            arc = [(c - (c - a) * i / 10.0, -0.98 + 0.55 * math.sin(math.pi * i / 10.0)) for i in range(11)]
            for (p, zp), (q, zq) in zip(arc, arc[1:]):
                k.put(parts.plate([(q, zq), (p, zp), (p, -0.12), (q, -0.12)], -0.26, 0.2, back=False), body)
        k.put(cube((-HALF, -0.32, -0.12), (HALF, 0.22, 0.02), 0.015, ("-x", "+x")), stone)
        k.put(cube((-HALF, -0.17, 0.02), (HALF, 0.17, 0.2), 0.015, ("-z", "-x", "+x")), stone)
        k.put(cube((-HALF, -0.2, 0.92), (HALF, 0.2, 1.08), 0.02, ("-x", "+x")), stone)
        k.snow(shapes.snow_sill(-HALF + 0.02, HALF - 0.02, 0.18, -0.19, 1.08, 0.09, droop=0.05, seed=A.seed + int(s), sides=5, step=0.5))
        posts = list(ends) + [0.5 * (a + c) for a, c in zip(ends, ends[1:])]
        if shapes.COARSE == 2:
            k.put(cube((-HALF, -0.06, 0.2), (HALF, 0.06, 0.92), 0.0, ("-z", "+z", "-x", "+x")), stone)
        for i in range(int(2.0 * HALF / 0.46) if shapes.COARSE != 2 else 0):
            x = -HALF + 0.46 * (i + 0.5)
            if all(abs(x - p) > 0.5 for p in posts):
                k.put(shapes.lathe([(0.06, 0.0), (0.1, 0.2), (0.05, 0.46), (0.085, 0.72)], 4 if shapes.COARSE else 5, (x, 0.0, 0.2), caps=(None, None)), stone)
        for x in posts:
            x = max(-HALF + 0.36, min(HALF - 0.36, x))
            k.put(cube((x - 0.36, -0.34, 0.02), (x + 0.36, 0.34, 1.24), 0.02, ("-z",)), stone)
            k.put(cube((x - 0.44, -0.42, 1.24), (x + 0.44, 0.42, 1.38), 0.02), stone)
            k.snow(shapes.snow_field(x - 0.43, x + 0.43, -0.41, 0.41, 1.38, 0.1, cell=0.22, seed=A.seed + int(10 * x)))
        for x in ends:  # lamps over the piers, and at both ends
            x = max(-HALF + 0.36, min(HALF - 0.36, x))
            k.put(shapes.lathe([(0.2, 0.0), (0.16, 0.12), (0.075, 0.3), (0.06, 1.9), (0.14, 2.05)], 8, (x, 0.0, 1.38), caps=(None, "flat")), IRON)
            k.put(shapes.ellipsoid((x, 0.0, 3.76), (0.3, 0.3, 0.35), 12, 7), "lamp_gold")
            k.put(shapes.lathe([(0.12, 0.0), (0.04, 0.16), (0.0, 0.2)], 8, (x, 0.0, 4.08)), IRON)
            k.snow(shapes.lathe([(0.24, 0.0), (0.14, 0.1), (0.0, 0.13)], 8, (x, 0.0, 3.97)))
            with k.b.at(m_translate((x, -0.34, 0.0))):
                parts.wreath(k, 0.0, -0.06, 0.72, 0.9)
    return A.finish()


def bridge_truss(spec, palette):
    """Two walls of steel triangles with the road between them, tied together overhead."""
    A = Asset(spec, palette)
    k = A.k
    steel = spec.get("colour", "pine_green")
    _deck(k, "concrete", 0.8)
    out, panels = DECK + 0.35, 12
    wide = 2.0 * HALF / panels
    top = [5.4 + 2.4 * math.sin(math.pi * (i - 1) / (panels - 2)) for i in range(panels + 1)]
    node = [(-HALF + wide * i, 0.3 if i in (0, panels) else top[i]) for i in range(panels + 1)]
    lay = (0.0, 1.0, 0.0)
    for s in sides(k, out):
        k.put(cube((-HALF, -0.24, 0.08), (HALF, 0.24, 0.52), 0.0), steel)
        k.put(cube((-HALF, -0.3, -0.8), (HALF, 0.1, 0.08), 0.0, ("+z", "-x", "+x")), steel)
        for n, ((xa, za), (xb, zb)) in enumerate(zip(node, node[1:])):
            beam(k, (xa, 0.0, za), (xb, 0.0, zb), lay, 0.44, 0.4, steel, keep=True)
            if 0 < n < panels - 1:
                k.snow(shapes.loft([[(xa, -0.22, za + 0.2), (xa, -0.14, za + 0.31), (xa, 0.14, za + 0.31), (xa, 0.22, za + 0.2)],
                                    [(xb, -0.22, zb + 0.2), (xb, -0.14, zb + 0.31), (xb, 0.14, zb + 0.31), (xb, 0.22, zb + 0.2)]], closed=False))
        for i in range(1, panels):
            x, z = node[i]
            k.put(cube((x - 0.13, -0.15, 0.5), (x + 0.13, 0.15, z), 0.0, ("-z", "+z")), steel, keep=True)
            if i != panels // 2:
                to = i + (1 if i < panels // 2 else -1)
                beam(k, (x, 0.0, z), (node[to][0], 0.0, 0.4), lay, 0.18, 0.2, steel)
            k.put(cube((x - 0.42, -0.26, z - 0.5), (x + 0.42, 0.26, z + 0.22), 0.0), steel)
        bulbs = 78
        for i in range(bulbs):  # a line of bulbs along the top
            x = node[1][0] + (node[-2][0] - node[1][0]) * i / (bulbs - 1)
            t = (x - node[1][0]) / wide
            n = min(panels - 2, 1 + int(t))
            z = node[n][1] + (node[n + 1][1] - node[n][1]) * (t - (n - 1))
            parts.bulb(k, x, -0.26, z, i, (0.07, 0.07, 0.07), "bulb_warm")
        with k.b.at(m_translate((0.0, 0.42, 0.0))):
            _pipes(k, steel)
    for i in range(1, panels):  # overhead, from one wall to the other
        y, z = node[i]
        beam(k, (-out, y, z), (out, y, z), lay, 0.26, 0.34, steel, keep=True)
        k.snow(shapes.snow_sill(-out + 0.3, out - 0.3, y + 0.12, y - 0.12, z + 0.17, 0.08, droop=0.03, seed=A.seed + i, sides=4, step=1.1))
        if i < panels - 1:
            for s in (-1.0, 1.0):
                beam(k, (-s * out, y, z), (s * out, node[i + 1][0], node[i + 1][1]), (0.0, 0.0, 1.0), 0.12, 0.16, steel)
        if i in (2, 5, 7, 10):  # lamps over the road
            k.put(cube((-0.03, y - 0.03, z - 0.75), (0.03, y + 0.03, z - 0.17), 0.0, ("-z", "+z")), IRON)
            k.put(shapes.lathe([(0.42, 0.0), (0.36, 0.16), (0.1, 0.34), (0.06, 0.42)], 10, (0.0, y, z - 1.1), caps=(None, "flat")), steel)
            k.put(shapes.ellipsoid((0.0, y, z - 1.08), (0.24, 0.24, 0.17), 10, 6), "lamp_gold")
    for end, turn in ((1, 0.0), (panels - 1, 180.0)):  # the gates: braces at the corners, and the name
        y, z = node[end]
        with k.b.at(m_translate((0.0, y, 0.0)), m_rotate("z", turn)):
            for s in (-1.0, 1.0):
                beam(k, (s * out, 0.0, z - 2.2), (s * (out - 2.6), 0.0, z - 0.1), lay, 0.2, 0.24, steel)
            long = letters.text_width(spec["sign"], 0.6) / 2.0 + 0.5
            k.put(cube((-long, -0.3, z - 0.5), (long, -0.13, z + 0.62), 0.015), steel)
            k.puts(letters.text_pieces(spec["sign"], 0.0, z - 0.24, 0.6, depth=0.04, y_face=-0.3), "bulb_warm")
            k.snow(shapes.snow_sill(-long, long, -0.12, -0.31, z + 0.62, 0.09, droop=0.04, seed=A.seed + end, sides=4, step=0.5))
    return A.finish()


def _gate(k, half, stone, trim, seed):
    """A tower of the suspension bridge: two legs and a pointed arch between them, high over the road."""
    leg, deep, high = 2.3, 1.45, 18.6
    spring, peak = 8.2, 14.6
    curve = [(-half * math.cos(0.5 * math.pi * i / 8), spring + (peak - spring) * math.sin(0.5 * math.pi * i / 8) ** 0.86) for i in range(9)]
    with k.floodlit(0.0, 21.0):
        for s in (-1.0, 1.0):
            a, c = sorted((s * half, s * (half + leg)))
            k.put(cube((a, -deep, FOOT), (c, deep, high), 0.03, ("-z",)), stone)
            arc = [(s * abs(x), z) for x, z in curve]
            for (xa, za), (xb, zb) in zip(arc, arc[1:]):
                p = [(xa, za), (xb, zb), (xb, high), (xa, high)]
                k.put(parts.plate(p[::-1] if s < 0 else p, -deep + 0.25, deep - 0.25, back=True), stone)
            for z in (spring - 0.2, 0.55):  # bands of a lighter stone
                k.put(cube((a - 0.14, -deep - 0.14, z), (c + 0.14, deep + 0.14, z + 0.45), 0.02), trim)
    wide = half + leg + 0.3
    k.put(cube((-wide, -deep - 0.3, high), (wide, deep + 0.3, high + 0.7), 0.04), trim)
    k.put(cube((-wide + 0.5, -deep, high + 0.7), (wide - 0.5, deep, high + 1.3), 0.03, ("-z",)), stone)
    k.snow(shapes.snow_field(-wide + 0.5, wide - 0.5, -deep, deep, high + 1.3, 0.2, cell=0.6, seed=seed))
    k.snow(shapes.snow_sill(-wide, wide, -deep, -deep - 0.29, high + 0.7, 0.1, droop=0.05, seed=seed + 1, sides=4, step=0.7))
    for s in (-1.0, 1.0):
        x = s * (half + 0.5 * leg)
        k.put(shapes.lathe([(0.34, 0.0), (0.3, 0.3), (0.1, 0.5), (0.08, 0.9)], 8, (x, 0.0, high + 1.3), caps=(None, "flat")), IRON)
        k.put(shapes.ellipsoid((x, 0.0, high + 2.55), (0.42, 0.42, 0.46), 12, 7), "lamp_gold")
        k.lamplit(x, 0.0, high + 2.55, 7.0, 1.0)
        for f in (-1.0, 1.0):
            k.put(cube((s * (half + 0.5 * leg) - 0.16, f * (deep + 0.02), 3.3), (s * (half + 0.5 * leg) + 0.16, f * (deep + 0.34), 3.42), 0.0), IRON)
            k.put(shapes.ellipsoid((x, f * (deep + 0.22), 3.68), (0.2, 0.2, 0.26), 10, 6), "lamp_gold")


def bridge_cables(spec, palette):
    """Two stone gates, and from top to top long cables with a string of bulbs on each."""
    A = Asset(spec, palette)
    k = A.k
    stone, trim, steel = spec.get("stone", "brownstone"), spec.get("trim", "limestone"), spec.get("colour", "paint_navy")
    _deck(k, "granite", 1.3)
    at = 13.8
    for y in (-at, at):
        with k.b.at(m_translate((0.0, y, 0.0))):
            _gate(k, DECK + 0.45, stone, trim, A.seed + int(y))
    out, high, low = DECK + 1.6, 18.3, 3.0
    for s in sides(k, out):
        def hang(x):
            """How high the cable is over a point of the bridge."""
            if abs(x) <= at:
                return low + (high - low) * (x / at) ** 2
            t = (abs(x) - at) / (HALF - 0.6 - at)
            return high + (0.9 - high) * t - 2.6 * t * (1.0 - t)
        count = 48
        xs = [(-HALF + 0.6) + (2.0 * HALF - 1.2) * i / count for i in range(count + 1)]
        k.put(shapes.tube([(x, 0.0, hang(x)) for x in xs], 0.15, segments=6), steel)
        for i, x in enumerate(xs):
            if 1.7 < abs(abs(x) - at) and abs(x) < HALF - 2.0:
                k.put(shapes.tube([(x, 0.0, hang(x)), (x, 0.0, 0.0)], 0.035, segments=4), IRON)
        path, bulbs = [(x, hang(x)) for x in xs], 0
        for (xa, za), (xb, zb) in zip(path, path[1:]):  # bulbs, close together all along the cable
            n = max(1, int(math.hypot(xb - xa, zb - za) / 0.62))
            for i in range(n):
                t = (i + 0.5) / n
                parts.bulb(k, xa + t * (xb - xa), -0.02, za + t * (zb - za) - 0.21, bulbs, (0.085, 0.085, 0.085), "bulb_warm")
                bulbs += 1
        for e in (-1.0, 1.0):  # where the cables go into the ground
            a, c = sorted((e * (HALF - 1.7), e * (HALF + 0.3)))
            k.put(cube((a, -0.7, -0.8), (c, 0.7, 1.5), 0.03, ("-z",)), stone)
            k.snow(shapes.snow_field(a + 0.03, c - 0.03, -0.67, 0.67, 1.5, 0.16, cell=0.35, seed=A.seed + int(3 * e)))
        k.put(cube((-HALF, 0.2, -0.75), (HALF, 1.4, -0.05), 0.0, ("+y", "-x", "+x")), steel)
        k.snow(shapes.snow_field(-HALF, HALF, 0.22, 1.36, -0.05, 0.08, cell=0.6, seed=A.seed + 7))
        with k.b.at(m_translate((0.0, 1.45, 0.0))):
            _pipes(k, steel)
    return A.finish()
