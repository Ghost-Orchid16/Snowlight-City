"""The streets of the city (the older, narrower pieces are in street.py): two lanes of 3.3 metres and a
strip to park in on either side, 12 metres from kerb to kerb, with a pavement of 3.6 metres beyond it.

Where two streets cross lies a square of asphalt, 12 by 12 metres. On each side of it follows an arm of
5.6 metres: the crosswalk, just as long as the pavement corner beside it, and the stop line. Between the
arms the road goes on in pieces of 8 and 4 metres. At the corners of the town a street bends into the next.

Levels as in street.py: the pavement is z = 0, the road z = -0.15. Asphalt carries no snow: the browser
draws it, since it comes and goes (src/world/roads.ts, src/world/snowMap.ts).
"""

import math

from . import ironwork, masks, parts, shapes
from .mesh import m_rotate, m_translate
from .shapes import box_between as cube
from .street import FLAG, IRON, JOINT, ROAD, Asset, _drift, _post_base, _spill, bank, garland, heap

HALF = 6.0  # the middle of the road to the kerb
LANE = 3.3
PAVED = 3.6
BARS = 3.6  # a crosswalk is as long as the pavement is wide


def _asphalt(k, x0, x1, y0, y1, swatch="asphalt"):
    k.put(cube((x0, y0, ROAD - 0.15), (x1, y1, ROAD), 0.0, ("-z", "-x", "+x", "-y", "+y")), swatch)


def _line(k, x0, x1, y0, y1, colour):
    k.put(cube((x0, y0, ROAD), (x1, y1, ROAD + 0.004), 0.0, ("-z",)), colour)


def _lines(k, x0, x1):
    """The double yellow line in the middle, and the white ones that part the lanes from the parked cars."""
    if shapes.COARSE == 2:
        k.put(shapes.quad((x0, -0.12, ROAD + 0.004), (x1, -0.12, ROAD + 0.004), (x1, 0.12, ROAD + 0.004), (x0, 0.12, ROAD + 0.004)), "road_line_yellow", keep=True)
        return
    for y in (-0.12, 0.12):
        _line(k, x0, x1, y - 0.055, y + 0.055, "road_line_yellow")
    for y in (-LANE, LANE):
        _line(k, x0, x1, y - 0.05, y + 0.05, "road_line_white")


def avenue_straight(spec, palette):
    A = Asset(spec, palette)
    half = 0.5 * spec["length"]
    _asphalt(A.k, -half, half, -HALF, HALF)
    _lines(A.k, -half, half)
    return A.finish()


def avenue_crosswalk(spec, palette):
    """The arm of a crossing, which lies at -x: white bars for those who walk, then the stop line of the lane
    that drives towards it (cars keep to the right: that one is at +y)."""
    A = Asset(spec, palette)
    k = A.k
    half = 0.5 * spec["length"]
    _asphalt(k, -half, half, -HALF, HALF)
    count = 12
    for i in range(count):
        y = -HALF + 2.0 * HALF * (i + 0.5) / count
        _line(k, -half + 0.35, -half + BARS - 0.35, y - 0.27, y + 0.27, "road_line_white")
    stop = -half + BARS + 0.7
    _line(k, stop, stop + 0.4, 0.3, LANE + 0.05, "road_line_white")
    _lines(k, stop + 0.4, half)
    return A.finish()


def avenue_crossing(spec, palette):
    """The square where two streets meet."""
    A = Asset(spec, palette)
    _asphalt(A.k, -HALF, HALF, -HALF, HALF, "asphalt_crossing")
    for x, y in ((1.1, -0.9), (-3.4, 2.6)):
        A.k.put(shapes.cylinder((x, y, ROAD), 0.34, 0.012, segments=14, caps=(None, "flat")), IRON)
    return A.finish()


def avenue_bend(spec, palette):
    """A street that turns a corner of the town, from +x to +y, with the pavement on the outside of the bend.
    (The one on the inside is a pavement_corner.) It fills a square of 19.2 metres."""
    A = Asset(spec, palette)
    k = A.k
    size = HALF + PAVED
    c, run = HALF + 1.6, size - HALF - 1.6  # both kerbs bend about (c, c); the ends go straight for `run` metres
    outer = c + HALF

    def lay(radius):
        """Along the outer side of the bend, from the end at +x to the one at +y; y is the distance outwards."""
        turn = 0.5 * math.pi * radius

        def at(s, d):
            if s < run:
                return (size - s, c - radius - d), (-1.0, 0.0)
            if s > run + turn:
                return (c - radius - d, c + s - run - turn), (0.0, 1.0)
            a = 1.5 * math.pi - (s - run) / radius
            return (c + (radius + d) * math.cos(a), c + (radius + d) * math.sin(a)), (math.sin(a), -math.cos(a))
        return at, turn + 2.0 * run

    along, whole = lay(outer)
    steps = (22, 8, 5)[shapes.COARSE]
    flat_up = lambda z: ((0.0, 0.0, z), (1.0, 0.0, 0.0), (0.0, 1.0, 0.0), (0.0, 0.0, 1.0))

    def strip(near, far, z, n=steps):
        """Flat ground beside the kerb, from `near` to `far` metres out."""
        piece = shapes.Piece()
        rows = [[piece.add_point(along(whole * i / n, d)[0] + (z,)) for d in (near, far)] for i in range(n + 1)]
        for a, b in zip(rows[:-1], rows[1:]):
            piece.add_face([a[0], b[0], b[1], a[1]], [(0.0, 0.0, 1.0)] * 4)
        return piece

    road = [along(whole * i / steps, 0.12)[0] for i in range(steps + 1)]
    k.put(shapes.prism([(size, size)] + [(road[-1][0], size)] + road[::-1][1:-1] + [(size, road[0][1])], 0.15, flat_up(ROAD - 0.15), centered=False,
                       caps=(False, True), skip_edges=range(steps + 3)), "asphalt_crossing")
    middle, length = lay(c)
    for off in (-0.12, 0.12):
        piece = shapes.Piece()
        rows = [[piece.add_point(middle(length * i / steps, off + d)[0] + (ROAD + 0.004,)) for d in (-0.055, 0.055)] for i in range(steps + 1)]
        for a, b in zip(rows[:-1], rows[1:]):
            piece.add_face([a[0], b[0], b[1], a[1]], [(0.0, 0.0, 1.0)] * 4)
        k.put(piece, "road_line_yellow")

    # The pavement: a bed with snow in the joints, two rows of flags, the kerb and the snow that was shovelled up.
    back = shapes.Piece()
    rows = [[back.add_point(along(whole * i / steps, PAVED)[0] + (z,)) for z in (ROAD, -0.02)] for i in range(steps + 1)]
    outward = [(-w[1], w[0], 0.0) for w in (along(whole * i / steps, PAVED)[1] for i in range(steps + 1))]
    for i in range(steps):
        back.add_face([rows[i + 1][0], rows[i][0], rows[i][1], rows[i + 1][1]], [outward[i + 1], outward[i], outward[i], outward[i + 1]])
    k.put(back, "concrete")
    if shapes.COARSE == 2:
        k.put(strip(0.15, PAVED, 0.0), "concrete_light")
        bank(k, 0.0, whole, 0.05, 0.85, 0.27, heap, A.seed, lay=along)
        return A.finish()
    k.snow(strip(0.15, PAVED, -0.012))
    count = int(round(whole / (0.8 * FLAG)))
    for i in range(count):
        for j in range(2):
            near, far = 0.3 + FLAG * j + JOINT, 0.3 + FLAG * (j + 1) - JOINT
            s0, s1 = whole * i / count, whole * (i + 1) / count
            gap = JOINT * outer / (outer + 0.5 * (near + far))
            corners = [along(s, d)[0] for s, d in ((s0 + gap, near), (s1 - gap, near), (s1 - gap, far), (0.5 * (s0 + s1), far), (s0 + gap, far))]
            k.put(shapes.prism(corners, 0.04, flat_up(-0.04), centered=False, caps=(False, True)), "concrete_light")
    stones = int(round(whole / 1.3))
    for i in range(stones):
        (ax, ay), (bx, by) = along(whole * i / stones, 0.15)[0], along(whole * (i + 1) / stones, 0.15)[0]
        long = 0.5 * math.hypot(bx - ax, by - ay)
        with k.b.at(m_translate((0.5 * (ax + bx), 0.5 * (ay + by), 0.0)), m_rotate("z", math.degrees(math.atan2(by - ay, bx - ax)))):
            k.put(cube((-long - 0.006, -0.15, ROAD - 0.02), (long + 0.006, 0.15, 0.0), 0.02, ("-z",)), "granite_kerb")
    bank(k, 0.0, whole, 0.05, 0.85, 0.27, heap, A.seed, step=0.2, lay=along)
    bank(k, 0.0, whole, PAVED - 0.34, PAVED, 0.11, _drift, A.seed + 3, step=0.32, rows=3, lay=along)
    return A.finish()


# -- lights over the street ----------------------------------------------------------------------

def street_arch(spec, palette):
    """A garland or a row of snowflakes across the street between two slim posts at the kerbs."""
    A = Asset(spec, palette)
    k = A.k
    L, h = spec.get("length", 13.5), spec.get("height", 6.4)
    for x in (-0.5 * L, 0.5 * L):
        with k.b.at(m_translate((x, 0.0, 0.0))):
            _post_base(k)
            k.put(shapes.lathe([(0.07, 0.0), (0.05, h - 0.45)], 8, (0.0, 0.0, 0.68), caps=(None, None)), IRON)
            k.put(shapes.lathe([(0.05, 0.0), (0.09, 0.05), (0.09, 0.1), (0.04, 0.16), (0.0, 0.17)], 8, (0.0, 0.0, h + 0.2)), IRON)
            k.put(shapes.ellipsoid((0.0, 0.0, h + 0.48), (0.13, 0.13, 0.14), 10, 6), "gold_trim")
            k.snow(shapes.ellipsoid((0.0, 0.0, h + 0.57), (0.1, 0.1, 0.05), 8, 4))
            way = 1.0 if x < 0.0 else -1.0  # a little bracket, out over the road
            k.put(shapes.tube([(0.0, 0.0, h - 0.5), (0.2 * way, 0.0, h - 0.12), (0.45 * way, 0.0, h)], 0.02, segments=5), IRON)
            k.put(shapes.tube([(0.0, 0.0, h), (0.5 * way, 0.0, h)], 0.022, segments=5), IRON)
            parts.wreath(k, 0.0, -0.1, 3.1, 1.0)
            for i in range(9 if shapes.COARSE else 26):  # greenery wound round the post
                t = i / (9.0 if shapes.COARSE else 26.0)
                a, z = 14.0 * t, 0.75 + 1.75 * t
                foot = (0.075 * math.cos(a), 0.075 * math.sin(a), z)
                masks.folded(k, foot, (0.5 * math.cos(a) - math.sin(a), 0.5 * math.sin(a) + math.cos(a), 0.35), 0.34, 0.3, "needles", "fir_light" if i % 3 == 0 else "fir_green", roll=a, fold=24.0, mirror=i % 2 == 1, bend=0.6)
    inner = L - 1.0
    if spec["dress"] == "garland":
        garland(A, inner, h, sag=0.75)
    else:
        ironwork.snowflakes(A, inner, h, sag=0.45)
    return A.finish()


def festoon_post(spec, palette):
    """A timber post that carries strings of bulbs over a square, with a star on its top."""
    A = Asset(spec, palette)
    k = A.k
    h = spec.get("height", 4.2)
    k.put(shapes.lathe([(0.085, 0.0), (0.06, h)], 9, caps=(None, "flat")), "wood_brown")
    k.put(cube((-0.03, -0.09, h - 0.24), (0.03, 0.09, h - 0.16), 0.0), IRON)
    star = shapes.star_outline(5, 0.23, 0.1)
    k.put(parts.plate([(x, h + 0.26 + z) for x, z in star], -0.02, 0.02, back=True), "bulb_gold")
    k.put(shapes.tube([(0.0, 0.0, h), (0.0, 0.0, h + 0.1)], 0.02, segments=5), IRON)
    k.snow(shapes.ellipsoid((0.0, 0.0, h), (0.062, 0.062, 0.03), 8, 3))
    k.snow(shapes.lathe([(0.34, -0.01), (0.22, 0.07), (0.09, 0.15)], shapes.fewer(12), caps=(None, None)))
    _spill(k, [(0.18, -0.3, 0.2)], A.seed)
    return A.finish()
