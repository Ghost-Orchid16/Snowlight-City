"""Cars, vans, a school bus and the snowplough: rounded, chunky and a little old-fashioned, like the
die-cast cars of a model railway.

Like every asset they look towards -Y, stand on z = 0 and carry snow on their roofs. A vehicle's right
hand side is -X. Each is one mesh whose moving parts the browser turns by itself (src/world/movers.ts):
`_PART` = (part id, its pivot in glTF space), as for people.
"""

import math
from contextlib import contextmanager

from . import letters, masks, parts, shapes
from .glb import to_gltf
from .mesh import Builder, Mesh, m_rotate, m_translate, newell_normal, v_add, v_lerp, v_norm, v_scale
from .shapes import box_between as cube

# Part ids. People have 0 to 5 (figure.py), signals 40 to 44 (street.py).
WHEELS = {"front_left": 10, "front_right": 11, "rear_left": 12, "rear_right": 13}  # the front ones also steer
HEADLAMP, TAILLAMP, BEACON = 20, 21, 22
BLADE, SPINNER, WAVE = 30, 31, 32
IRON, CHROME, RUBBER, GLASS = "iron_black", "chrome", "rubber", "car_glass"


class Vehicle:
    def __init__(self, spec, palette):
        self.spec = spec
        self.seed = int(float(spec.get("seed", 0.5)) * 10007)
        self.mesh = Mesh(spec["id"], ["M_Palette", "M_Snow", masks.MATERIAL])
        self.b = Builder(self.mesh, palette)
        self.b.attribute("_WINDOW", "FLOAT2", (0.0, 0.0))
        self.b.attribute("_PART", "FLOAT_COLOR", (0.0, 0.0, 0.0, 0.0))
        masks.add(self.b)
        self.k = parts.Kit(self.b)
        self.paint = spec.get("paint", "car_red")
        self.b.paint(self.paint)

    @contextmanager
    def part(self, part_id, pivot):
        with self.b.using(_PART=(float(part_id),) + to_gltf(pivot)):
            yield

    def finish(self):
        masks.tidy(self.mesh)
        self.mesh.check()
        return self.mesh


# -- shapes that cars are made of ----------------------------------------------------------------

def _power(value, power):
    return math.copysign(abs(value) ** (2.0 / power), value)


def _plain(stations, slack=0.1):
    """The sections of a hull that matter from far away: without the round lips at its ends, and only where its
    lines bend by more than `slack` metres."""
    s = stations[1:-1] if len(stations) > 4 else stations

    def bends(a, b):
        worst, at = slack, None
        for i in range(a + 1, b):
            t = (s[i][0] - s[a][0]) / (s[b][0] - s[a][0])
            off = max(abs(s[i][c] - s[a][c] - (s[b][c] - s[a][c]) * t) for c in (1, 3))
            if off > worst:
                worst, at = off, i
        return [] if at is None else bends(a, at) + [at] + bends(at, b)

    return [s[i] for i in [0] + bends(0, len(s) - 1) + [len(s) - 1]]


def hull(k, stations, swatch, power=3.6, segments=20):
    """A soft body along y. stations: (y, half width, foot, top) from the front to the back."""
    if shapes.COARSE == 2:
        rings = [[(0.96 * w, y, top), (-0.96 * w, y, top), (-0.96 * w, y, foot), (0.96 * w, y, foot)] for y, w, foot, top in _plain(stations)]
        k.put(shapes.loft(rings, caps=("flat", "flat")), swatch)
        return
    n = shapes.fewer(segments)
    rings = []
    for y, wide, foot, top in stations:
        middle, high = 0.5 * (foot + top), 0.5 * (top - foot)
        angles = [2.0 * math.pi * (i + 0.5) / n for i in range(n)]
        rings.append([(wide * _power(math.cos(a), power), y, middle + high * _power(math.sin(a), power)) for a in angles])
    k.put(shapes.loft(rings, caps=("flat", "flat")), swatch)


def _station(stations, y):
    """The section of a hull at y: (half width, foot, top)."""
    for a, b in zip(stations, stations[1:]):
        if a[0] <= y <= b[0]:
            t = (y - a[0]) / (b[0] - a[0])
            return tuple(p + (q - p) * t for p, q in zip(a[1:], b[1:]))
    return stations[0 if y < stations[0][0] else -1][1:]


def flank(stations, y, z, power=3.6):
    """How far out the side of a hull is at (y, z)."""
    wide, foot, top = _station(stations, y)
    t = min(1.0, abs(2.0 * z - foot - top) / (top - foot))
    return wide * (1.0 - t ** power) ** (1.0 / power)


def crown(stations, power=3.6):
    """The height of a hull's top at (x, y)."""
    def height(x, y):
        wide, foot, top = _station(stations, y)
        t = min(1.0, abs(x) / wide)
        return 0.5 * (foot + top) + 0.5 * (top - foot) * (1.0 - t ** power) ** (1.0 / power)
    return height


def cover(levels):
    """The height of a cabin's roof at (x, y)."""
    def inside(x, y, t):
        i = min(int(t), len(levels) - 2)
        a, b, f = levels[i], levels[i + 1], t - i
        _, wide, y0, y1, _ = (p + (q - p) * f for p, q in zip(a, b))
        return abs(x) <= wide and y0 <= y <= y1

    def height(x, y):
        low, high = 0.0, float(len(levels) - 1)
        if inside(x, y, high):
            return levels[-1][0]
        for _ in range(18):
            middle = 0.5 * (low + high)
            low, high = (middle, high) if inside(x, y, middle) else (low, middle)
        i = min(int(low), len(levels) - 2)
        return levels[i][0] + (levels[i + 1][0] - levels[i][0]) * (low - i)
    return height


def drape(k, surface, x, y0, y1, deep, seed, corner=4.0, rim=0.12):
    """Snow that has settled on a rounded part of a car: it follows the metal, swells up from it and ends in
    a soft line. surface: its height at (x, y). x: half its width. rim: how far in it reaches its full depth."""
    around, middle, half = shapes.fewer(30, 10), 0.5 * (y0 + y1), 0.5 * (y1 - y0)
    if shapes.COARSE == 2:
        k.snow(shapes.quad(*((sx * 0.94 * x, middle + sy * 0.96 * half, surface(0.0, middle + sy * 0.96 * half) + deep) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1)))))
        return
    phase = 6.28 * parts.rand(seed, 0)
    rings = []
    inner = [1.0, 1.0 - 0.4 * rim / x, 1.0 - rim / x, 0.5 * (1.0 - rim / x) + 0.12] if not shapes.COARSE else [1.0, 1.0 - 0.7 * rim / x]
    for share, high in zip(inner, (-0.02, 0.62, 1.0, 1.06) if not shapes.COARSE else (-0.02, 0.9)):
        row = []
        for i in range(around):
            a = 2.0 * math.pi * i / around
            wave = 1.0 + 0.035 * math.sin(3.0 * a + phase) + 0.025 * math.sin(5.0 * a + 2.0 * phase)  # nothing settles along a ruler
            px, py = share * wave * x * _power(math.cos(a), corner), middle + share * wave * half * _power(math.sin(a), corner)
            lump = 1.0 + 0.16 * shapes.noise2(seed, px / 0.35, py / 0.35)
            row.append((px, py, surface(px, py) + (high if high < 0.0 else high * deep * lump)))
        rings.append(row)
    k.snow(shapes.loft(rings, caps=(None, (0.0, middle, surface(0.0, middle) + 1.08 * deep))))


def seam(k, stations, y, z0, z1, wide=0.008, power=3.6):
    """The gap round a door: a dark line that follows the side of the body, on both sides."""
    steps = 5 if not shapes.COARSE else 1
    for s in (-1.0, 1.0):
        rows = [[(s * (flank(stations, y, z, power) + 0.003), y + d, z) for z in (z0 + (z1 - z0) * i / steps for i in range(steps + 1))] for d in (-wide, wide)]
        for i in range(steps):
            face = (rows[0][i], rows[1][i], rows[1][i + 1], rows[0][i + 1])
            k.put(shapes.quad(*(face if s > 0 else face[::-1])), RUBBER)


def _slab(x, y0, y1, r, z, steps=3):
    """A rectangle with round corners at height z, counter-clockwise."""
    steps = max(1, shapes.fewer(steps))
    out = []
    for cx, cy, a0 in ((x - r, y1 - r, 0.0), (-x + r, y1 - r, 90.0), (-x + r, y0 + r, 180.0), (x - r, y0 + r, 270.0)):
        for i in range(steps + 1):
            a = math.radians(a0 + 90.0 * i / steps)
            out.append((cx + r * math.cos(a), cy + r * math.sin(a), z))
    return out


def cabin(k, levels, swatch):
    """The upper part of a car. levels: (z, half width, front y, rear y, corner radius) from the foot to the roof."""
    if shapes.COARSE == 2:
        rings = [[(x, y1, z), (-x, y1, z), (-x, y0, z), (x, y0, z)] for z, x, y0, y1, _ in (levels[0], levels[-2])]
        k.put(shapes.loft(rings, caps=(None, "flat")), swatch)
        return
    k.put(shapes.loft([_slab(x, y0, y1, r, z) for z, x, y0, y1, r in levels], caps=(None, "flat")), swatch)


def _edge(level, side, t):
    """A point on the straight part of one side of a cabin level; t from 0 to 1, left to right seen from outside."""
    z, x, y0, y1, r = level
    if side == "front":
        return (-(x - r) + 2.0 * (x - r) * t, y0, z)
    if side == "back":
        return ((x - r) - 2.0 * (x - r) * t, y1, z)
    if side == "right":  # +x, seen from outside: from the front to the back
        return (x, y0 + r + (y1 - y0 - 2.0 * r) * t, z)
    return (-x, y1 - r - (y1 - y0 - 2.0 * r) * t, z)


def pane(k, low, high, side, t0=0.0, t1=1.0, s0=0.1, s1=0.92, out=0.008, swatch=GLASS):
    """Glass on one side of a cabin, between two of its levels. s0, s1: from how far up to how far up."""
    corners = [v_lerp(_edge(low, side, t), _edge(high, side, t), s) for t, s in ((t0, s0), (t1, s0), (t1, s1), (t0, s1))]
    n = v_norm(newell_normal(corners))
    k.put(shapes.quad(*(v_add(p, v_scale(n, out)) for p in corners)), swatch)


def screen(k, surface, xs, y0, y1, out=0.02):
    """Glass that lies on a rounded slope, between the places `xs` across the car and from y0 up to y1. surface: the
    height of the body at (x, y)."""
    xs = xs if not shapes.COARSE else (xs[0], xs[-1])
    out = out if shapes.COARSE != 2 else 0.14  # the body is a little fuller than it should be
    for a, b in zip(xs[:-1], xs[1:]):
        k.put(shapes.quad(*((x, y, surface(x, y) + out) for x, y in ((a, y0), (b, y0), (b, y1), (a, y1)))), GLASS)


def _outward(k, x, y, z):
    """Things on the side of a car: local z looks outwards, to the side that x lies on."""
    return k.b.at(m_translate((x, y, z)), m_rotate("y", math.copysign(90.0, x)))


def _band(r0, r1, z, segments=20):
    """A flat ring at height z, looking up."""
    n, piece = shapes.fewer(segments), shapes.Piece()
    ids = [[piece.add_point((r * math.cos(2.0 * math.pi * i / n), r * math.sin(2.0 * math.pi * i / n), z)) for i in range(n)] for r in (r0, r1)]
    for i in range(n):
        j = (i + 1) % n
        piece.add_face([ids[0][i], ids[1][i], ids[1][j], ids[0][j]], [(0.0, 0.0, 1.0)] * 4)
    return piece


def wheel(v, name, x, y, r, wide=0.22, hub=CHROME, white=True):
    """A wheel whose outer side is at x."""
    k = v.k
    with v.part(WHEELS[name], (x - math.copysign(0.5 * wide, x), y, r)), _outward(k, x, y, r):
        if shapes.COARSE == 2:
            k.put(shapes.lathe([(r, 0.0), (0.0, 0.01)], 4, phase=0.25 * math.pi), RUBBER)
            return
        k.put(shapes.lathe([(0.66 * r, 0.0), (0.93 * r, 0.0), (r, -0.03), (r, -wide)], 20, caps=(None, None if shapes.COARSE else "flat")), RUBBER)
        if white:
            k.put(_band(0.7 * r, 0.84 * r, 0.004), "paint_white")
        k.put(shapes.lathe([(0.7 * r, -0.004), (0.55 * r, 0.018), (0.3 * r, 0.02), (0.24 * r, 0.05), (0.0, 0.06)], 14), hub)
        for i in range(5):  # so that one can see it turn
            a = 2.0 * math.pi * i / 5
            k.put(shapes.cylinder((0.42 * r * math.cos(a), 0.42 * r * math.sin(a), 0.012), 0.07 * r, 0.014, segments=6, caps=(None, "flat")), IRON)


def arch(k, x, y, r, foot, swatch=RUBBER):
    """The dark opening over a wheel, on the side of the body at x."""
    if shapes.COARSE == 2:
        return
    a = math.asin(max(-1.0, min(1.0, (foot - r) / (1.2 * r))))
    outline = parts.arc(0.0, 0.0, 1.2 * r, a, math.pi - a, shapes.fewer(12))
    with k.b.at(m_translate((x, y, r)), m_rotate("z", math.copysign(90.0, x))):
        k.put(parts.flat(outline, -0.003), swatch)


def lamp(v, x, y, z, r, swatch, part_id, front=True, ring=True):
    """A round lamp on the front (or back) of a car."""
    k = v.k
    with k.b.at(m_translate((x, y, z)), m_rotate("x", 90.0 if front else -90.0)):
        if shapes.COARSE == 2:
            with v.part(part_id, (x, y, z)):
                k.put(shapes.quad((-r, -r, 0.04), (r, -r, 0.04), (r, r, 0.04), (-r, r, 0.04)), swatch)
            return
        if ring:
            k.put(shapes.lathe([(1.0 * r, -0.05), (1.22 * r, -0.02), (1.18 * r, 0.03), (0.95 * r, 0.03)], 14), CHROME)
        with v.part(part_id, (x, y, z)):
            k.put(shapes.lathe([(r, 0.02), (0.75 * r, 0.05), (0.0, 0.07)], 12), swatch)


def bumper(k, wide, y, z, back=1.0, r=0.06, swatch=CHROME):
    """A chrome bar round the front (back = 1) or rear (-1), bent round the corners."""
    points = [(-wide, y + 0.3 * back, z), (-wide + 0.05, y + 0.1 * back, z), (-wide + 0.24, y, z), (wide - 0.24, y, z), (wide - 0.05, y + 0.1 * back, z), (wide, y + 0.3 * back, z)]
    k.put(shapes.tube(points, r, segments=7), swatch)


# -- passenger cars ------------------------------------------------------------------------------

LOW = ((-2.34, 0.66, 0.42, 0.74), (-2.28, 0.80, 0.34, 0.84), (-2.05, 0.88, 0.28, 0.93), (-1.3, 0.92, 0.25, 0.99), (-0.7, 0.93, 0.24, 1.01),
       (0.7, 0.93, 0.24, 1.01), (1.4, 0.92, 0.25, 0.99), (2.05, 0.87, 0.30, 0.94), (2.28, 0.78, 0.36, 0.85), (2.34, 0.64, 0.44, 0.75))
SEDAN = ((0.95, 0.84, -0.86, 1.52, 0.16), (1.46, 0.67, -0.34, 1.02, 0.16), (1.55, 0.56, -0.18, 0.84, 0.16), (1.575, 0.4, 0.0, 0.66, 0.14))
WAGON = ((0.95, 0.85, -0.82, 2.2, 0.14), (1.5, 0.7, -0.34, 2.06, 0.14), (1.6, 0.6, -0.2, 1.94, 0.14), (1.625, 0.45, 0.0, 1.76, 0.12))


def _car(v, levels, glass):
    """What all passenger cars share. glass: where the side windows begin and end along the cabin."""
    k = v.k
    spec = v.spec
    hull(k, LOW, v.paint)
    cabin(k, levels, spec.get("roof", v.paint))
    pane(k, levels[0], levels[1], "front", 0.02, 0.98)
    pane(k, levels[0], levels[1], "back", 0.04, 0.96)
    for a, b in glass:
        pane(k, levels[0], levels[1], "right", a, b, 0.14, 0.9)
        pane(k, levels[0], levels[1], "left", 1.0 - b, 1.0 - a, 0.14, 0.9)
    for s in (-1.0, 1.0):
        for y in (-1.42, 1.4):  # swelling wings over the wheels
            if shapes.COARSE != 2:
                k.put(shapes.ellipsoid((s * 0.84, y, 0.6), (0.15, 0.66, 0.36), 14, 7), v.paint)
            arch(k, s * 0.985, y, 0.35, 0.26)
        side = "left" if s > 0 else "right"
        wheel(v, "front_" + side, s * 1.0, -1.42, 0.35)
        wheel(v, "rear_" + side, s * 1.0, 1.4, 0.35)
        if spec.get("wood"):  # a wagon with wooden sides
            k.put(cube((s * 0.925, -0.74, 0.5), (s * 0.945, 0.74, 0.92), 0.0), "wood_planks")
            for y0, y1 in ((-0.78, -0.7), (-0.04, 0.04), (0.7, 0.78)):
                k.put(cube((s * 0.93, y0, 0.46), (s * 0.965, y1, 0.96), 0.008), "sandstone")
            for z in (0.46, 0.92):
                k.put(cube((s * 0.93, -0.78, z), (s * 0.965, 0.78, z + 0.05), 0.008), "sandstone")
        else:
            k.put(cube((s * 0.9, -0.74, 0.74), (s * 0.94, 0.78, 0.77), 0.0), CHROME)
        k.put(cube((s * 0.92, 0.1, 0.85), (s * 0.965, 0.24, 0.88), 0.008), CHROME)
        k.put(shapes.ellipsoid((s * 0.96, -0.62, 1.04), (0.06, 0.035, 0.05), 8, 5), CHROME)
        lamp(v, s * 0.62, -2.31, 0.7, 0.12, "headlight", HEADLAMP)
        lamp(v, s * 0.62, 2.3, 0.7, 0.085, "taillight", TAILLAMP, front=False)
    if not spec.get("wood"):
        for y in (-0.74, 0.27, 0.78) if len(glass) == 2 else (-0.74, 0.0, 0.76):
            seam(k, LOW, y, 0.34, 0.97)
    bumper(k, 0.88, -2.46, 0.42)
    bumper(k, 0.86, 2.46, 0.44, back=-1.0)
    k.put(cube((-0.42, -2.37, 0.54), (0.42, -2.3, 0.78), 0.02), RUBBER)  # the grille
    for z in (0.58, 0.64, 0.70):
        k.put(cube((-0.45, -2.395, z), (0.45, -2.36, z + 0.03), 0.008), CHROME)
    for y in (-2.525, 2.525):
        k.put(cube((-0.17, y - 0.008, 0.36), (0.17, y + 0.008, 0.48), 0.0), "paint_white")
        k.put(cube((-0.12, y - 0.012, 0.4), (0.12, y + 0.012, 0.44), 0.0), "paint_navy")


def _snowed_in(v, levels):
    """Snow that nobody has cleared for days: thick on everything flat, and drifted round the wheels."""
    k = v.k
    body = crown(LOW)
    drape(k, body, 0.84, -2.26, -0.78, 0.24, v.seed + 1, corner=3.4, rim=0.3)
    drape(k, body, 0.8, 1.02, 2.27, 0.22, v.seed + 2, corner=3.4, rim=0.28)
    drape(k, cover(levels), 0.68, -0.4, 1.06, 0.27, v.seed + 3, corner=3.4, rim=0.26)

    def drift(x, y):
        across, along = max(0.0, abs(x) - 0.8), max(0.0, abs(y) - 2.2)
        off = math.hypot(across, along) * (1.0 + 0.22 * math.sin(1.3 * y + 0.6 * x + v.seed))
        high = 0.74 if x < 0.0 else 0.5  # the wind came from one side
        return max(0.0, (high + 0.1 * math.sin(1.7 * y + 0.8)) * (1.0 - shapes._smoothstep(0.0, 1.2, off)))

    k.snow(shapes.snow_field(-2.2, 2.2, -3.6, 3.6, -0.03, 1.0, cell=0.2, seed=v.seed + 5, noise=0.1, edge_width=0.4, shape=drift,
                             skip=lambda x, y: abs(x) < 0.7 and abs(y) < 2.1 or max(drift(x + a, y + b) for a in (-0.1, 0.1) for b in (-0.1, 0.1)) < 0.004))


def sedan(spec, palette):
    v = Vehicle(spec, palette)
    k = v.k
    _car(v, SEDAN, ((0.04, 0.46), (0.52, 0.93)))
    if spec.get("taxi"):
        k.put(cube((-0.3, 0.2, 1.57), (0.3, 0.42, 1.6), 0.0, ("-z",)), IRON)
        k.put(cube((-0.27, 0.23, 1.6), (0.27, 0.39, 1.78), 0.02, ("-z",)), "sign_lit")
        for s in (-1.0, 1.0):
            with k.b.at(m_translate((0.0, 0.31, 0.0)), m_rotate("z", 0.0 if s < 0 else 180.0)):
                k.puts(letters.text_pieces("TAXI", 0.0, 1.63, 0.12, depth=0.006, y_face=-0.08), IRON)
            for i in range(40):  # a chequered band along the doors
                a = -0.7 + 1.4 * (i // 2) / 20.0
                if (i // 2 + i) % 2:
                    continue
                k.put(cube((s * 0.925, a, 0.62 + 0.07 * (i % 2)), (s * 0.942, a + 0.07, 0.69 + 0.07 * (i % 2)), 0.0), IRON)
    elif spec.get("tree"):
        _tree_on_roof(v, 1.575, 0.0, 0.7)
    if spec.get("snowed_in"):
        _snowed_in(v, SEDAN)
    else:
        if not spec.get("taxi") and not spec.get("tree"):
            drape(k, cover(SEDAN), 0.6, -0.26, 0.92, 0.075, v.seed)
        drape(k, crown(LOW), 0.7, 1.2, 2.12, 0.04, v.seed + 1, rim=0.16)
    return v.finish()


def _tree_on_roof(v, z, y0, y1):
    """The Christmas tree on its way home, tied to the roof."""
    k = v.k
    if shapes.COARSE == 2:
        ends = [(r, 0.5 * (y0 + y1) + y) for r, y in ((0.34, -1.1), (0.4, -0.6), (0.06, 1.3))]
        k.put(shapes.loft([[(r, y, z), (0.0, y, z + 1.1 * r), (-r, y, z)] for r, y in ends], closed=False), "fir_light")
        return
    for y in (y0, y1):
        k.put(cube((-0.62, y - 0.02, z), (0.62, y + 0.02, z + 0.035), 0.0), CHROME)
    middle = 0.5 * (y0 + y1)
    k.put(shapes.tube([(0.0, middle - 1.35, z + 0.2), (0.0, middle + 1.2, z + 0.13)], 0.04, segments=5), "bark_brown")
    core = [(0.04, -1.15), (0.12, -0.9), (0.15, -0.5), (0.1, 0.4), (0.03, 1.1)]
    k.put(shapes.loft([[(r * 1.15 * math.cos(a), middle + y, z + 0.18 + 0.8 * r * math.sin(a)) for a in [2 * math.pi * i / 8 for i in range(8)]] for r, y in core], caps=("flat", "flat")), "fir_core")
    count = 60 if not shapes.COARSE else 18
    for i in range(count):
        t = (i + 0.5) / count
        a = 2.4 * i
        r = 0.16 * (1.0 - 0.75 * t) * min(1.0, 0.5 + 3.0 * t)
        foot = (r * math.cos(a), middle - 1.12 + 2.1 * t, z + 0.18 + 0.7 * r * math.sin(a))
        heading = (0.5 * math.cos(a), 1.0, 0.4 * math.sin(a))
        masks.folded(k, foot, heading, 0.5, 0.34 if not shapes.COARSE else 0.5, "needles", "fir_light" if i % 3 == 0 else "fir_green", roll=a, fold=24.0, bend=0.6)
    for y in (middle - 0.5, middle + 0.35):
        k.put(shapes.tube([(-0.6, y, z + 0.02), (-0.24, y, z + 0.34), (0.0, y, z + 0.4), (0.24, y, z + 0.34), (0.6, y, z + 0.02)], 0.012, segments=4), "awning_red")


def wagon(spec, palette):
    v = Vehicle(spec, palette)
    _car(v, WAGON, ((0.03, 0.3), (0.35, 0.63), (0.68, 0.96)))
    if spec.get("tree"):
        _tree_on_roof(v, 1.625, 0.25, 1.35)
    else:
        drape(v.k, cover(WAGON), 0.62, -0.24, 2.0, 0.085, v.seed)
    return v.finish()


def pickup(spec, palette):
    """An old pick-up with an open bed and somebody's presents in it."""
    v = Vehicle(spec, palette)
    k = v.k
    hull(k, [(y, w, foot, top) for y, w, foot, top in LOW if y < 0.6] + [(0.66, 0.92, 0.25, 1.0), (0.7, 0.85, 0.3, 0.95)], v.paint)
    levels = ((0.95, 0.84, -0.84, 0.66, 0.15), (1.48, 0.68, -0.34, 0.46, 0.14), (1.57, 0.58, -0.2, 0.34, 0.12), (1.59, 0.44, -0.08, 0.22, 0.1))
    cabin(k, levels, v.paint)
    pane(k, levels[0], levels[1], "front", 0.02, 0.98)
    pane(k, levels[0], levels[1], "back", 0.08, 0.92, 0.2, 0.85)
    pane(k, levels[0], levels[1], "right", 0.05, 0.9, 0.14, 0.9)
    pane(k, levels[0], levels[1], "left", 0.1, 0.95, 0.14, 0.9)
    # The bed: a floor of planks between low walls.
    k.put(cube((-0.8, 0.72, 0.3), (0.8, 2.4, 0.6), 0.02), RUBBER)
    k.put(cube((-0.76, 0.74, 0.6), (0.76, 2.38, 0.64), 0.0), "wood_planks")
    for s in (-1.0, 1.0):
        k.put(cube((s * 0.76, 0.72, 0.56), (s * 0.84, 2.42, 1.02), 0.02), v.paint)
        k.put(cube((s * 0.73, 0.7, 1.0), (s * 0.87, 2.44, 1.05), 0.015), v.paint)
        for y in (-1.42, 1.5):
            if shapes.COARSE != 2:
                k.put(shapes.ellipsoid((s * 0.86, y, 0.6), (0.15, 0.6, 0.36), 14, 7), v.paint)
            arch(k, s * 1.005, y, 0.36, 0.26)
        side = "left" if s > 0 else "right"
        wheel(v, "front_" + side, s * 1.02, -1.42, 0.36, hub="trim_cream")
        wheel(v, "rear_" + side, s * 1.02, 1.5, 0.36, hub="trim_cream")
        k.put(cube((s * 0.92, 0.3, 0.85), (s * 0.965, 0.44, 0.88), 0.008), CHROME)
        k.put(shapes.ellipsoid((s * 0.98, -0.6, 1.06), (0.07, 0.035, 0.06), 8, 5), CHROME)
        lamp(v, s * 0.62, -2.31, 0.72, 0.13, "headlight", HEADLAMP)
        lamp(v, s * 0.68, 2.46, 0.74, 0.07, "taillight", TAILLAMP, front=False)
    for y in (-0.7, 0.5):
        seam(k, LOW, y, 0.34, 0.97)
    k.put(cube((-0.84, 2.36, 0.56), (0.84, 2.44, 1.02), 0.02), v.paint)
    bumper(k, 0.88, -2.46, 0.42)
    k.put(cube((-0.85, 2.44, 0.38), (0.85, 2.54, 0.5), 0.02), CHROME)
    k.put(cube((-0.42, -2.37, 0.5), (0.42, -2.3, 0.82), 0.02), RUBBER)
    for x in (-0.3, -0.15, 0.0, 0.15, 0.3):
        k.put(cube((x - 0.025, -2.395, 0.5), (x + 0.025, -2.36, 0.82), 0.006), CHROME)
    # Presents, and the snow that has fallen on them.
    for x, y, w, d, h, colour, ribbon in ((-0.4, 1.15, 0.52, 0.5, 0.46, "awning_red", "gold_trim"), (0.3, 1.05, 0.44, 0.44, 0.34, "paint_mint", "awning_red"),
                                          (0.34, 1.62, 0.56, 0.42, 0.5, "paint_navy", "paint_white"), (-0.36, 1.78, 0.4, 0.44, 0.3, "paint_butter", "awning_green"), (-0.32, 1.12, 0.32, 0.3, 0.72, "paint_mint", "awning_red")):
        k.put(cube((x - w / 2, y - d / 2, 0.64), (x + w / 2, y + d / 2, 0.64 + h), 0.015, ("-z",)), colour)
        k.put(cube((x - 0.03, y - d / 2 - 0.006, 0.64), (x + 0.03, y + d / 2 + 0.006, 0.646 + h), 0.0, ("-z",)), ribbon)
        k.put(cube((x - w / 2 - 0.006, y - 0.03, 0.64), (x + w / 2 + 0.006, y + 0.03, 0.646 + h), 0.0, ("-z",)), ribbon)
        for s in (-1.0, 1.0):
            k.put(shapes.ellipsoid((x + s * 0.06, y, 0.67 + h), (0.07, 0.035, 0.035), 6, 4), ribbon)
    drape(k, cover(levels), 0.6, -0.26, 0.42, 0.075, v.seed)
    k.snow(shapes.snow_field(-0.74, 0.74, 0.76, 2.34, 0.64, 0.05, cell=0.22, seed=v.seed + 2, edge_width=0.08))
    return v.finish()


def van(spec, palette):
    """A delivery van with a round nose. The city's shops share a few of them."""
    v = Vehicle(spec, palette)
    k = v.k
    trim = spec.get("trim", "paint_white")
    body = [(-2.5, 0.72, 0.44, 0.9), (-2.44, 0.88, 0.36, 1.05), (-2.2, 0.98, 0.3, 1.2), (-1.7, 1.0, 0.28, 1.5), (-1.25, 1.0, 0.27, 1.98), (-0.9, 1.0, 0.27, 2.14),
             (0.0, 1.0, 0.27, 2.2), (1.8, 1.0, 0.27, 2.2), (2.3, 0.98, 0.29, 2.17), (2.46, 0.9, 0.34, 2.06), (2.5, 0.78, 0.44, 1.9)]
    hull(k, body, v.paint, power=5.0)
    for y, top in ((-1.32, 1.6), (-0.51, 1.95)):
        seam(k, body, y, 0.4, top, power=5.0)
    # The windscreen lies on the slope between bonnet and roof.
    for xs in ((-0.86, -0.74, -0.5, -0.03), (0.03, 0.5, 0.74, 0.86)):
        screen(k, crown(body, 5.0), xs, -1.69, -1.26)
    for s in (-1.0, 1.0):
        x = s * 1.004
        rows = ((-1.3, 1.28), (-1.17, 1.63), (-1.08, 1.86)) if not shapes.COARSE else ((-1.3, 1.28), (-1.08, 1.86))
        for (y0, z0), (y1, z1) in zip(rows[:-1], rows[1:]):
            window = [(s * (flank(body, y, z, 5.0) + 0.008), y, z) for y, z in ((y0, z0), (-0.62, z0), (-0.62, z1), (y1, z1))]
            k.put(shapes.quad(*(window if s > 0 else window[::-1])), GLASS)
        k.put(cube((s * 0.99, -0.52, 0.9), (s * 1.012, 2.3, 0.98), 0.0), trim)
        with _outward(k, x, 0.95, 1.46):  # a star in a ring, for no company in particular
            if shapes.COARSE != 2:
                k.put(shapes.lathe([(0.42, 0.0), (0.42, 0.01), (0.35, 0.01), (0.35, 0.0)], 24), trim)
            star = shapes.star_outline(6, 0.32, 0.12)
            k.put(shapes.prism(star, 0.012, ((0.0, 0.0, 0.0), (1.0, 0.0, 0.0), (0.0, 1.0, 0.0), (0.0, 0.0, 1.0)), centered=False, caps=(False, True)), trim)
        for y in (-1.55, 1.5):
            arch(k, s * 1.004, y, 0.37, 0.28)
        side = "left" if s > 0 else "right"
        wheel(v, "front_" + side, s * 1.03, -1.55, 0.37, hub=trim)
        wheel(v, "rear_" + side, s * 1.03, 1.5, 0.37, hub=trim)
        k.put(cube((s * 1.0, -0.72, 1.06), (s * 1.03, -0.58, 1.1), 0.008), CHROME)
        k.put(shapes.tube([(s * 0.98, -1.4, 1.3), (s * 1.14, -1.46, 1.36)], 0.014, segments=4), IRON)
        k.put(cube((s * 1.09, -1.5, 1.32), (s * 1.19, -1.46, 1.56), 0.012), IRON)
        lamp(v, s * 0.68, -2.47, 0.76, 0.125, "headlight", HEADLAMP)
        k.put(cube((s * 0.8, 2.49, 1.2), (s * 0.68, 2.515, 1.44), 0.0), "paint_white")
        with v.part(TAILLAMP, (s * 0.74, 2.5, 0.96)):
            k.put(cube((s * 0.8, 2.48, 0.84), (s * 0.68, 2.52, 1.08), 0.01, ("-y",)), "taillight")
        k.put(cube((s * 0.06, 2.49, 1.34), (s * 0.6, 2.51, 1.82), 0.0), GLASS)
    k.put(cube((-0.008, 2.48, 0.5), (0.008, 2.512, 1.95), 0.0), RUBBER)
    bumper(k, 0.96, -2.62, 0.44)
    bumper(k, 0.94, 2.62, 0.44, back=-1.0)
    k.put(cube((-0.4, -2.53, 0.56), (0.4, -2.46, 0.86), 0.02), RUBBER)
    for z in (0.6, 0.68, 0.76):
        k.put(cube((-0.43, -2.555, z), (0.43, -2.52, z + 0.035), 0.008), CHROME)
    parts.wreath(k, 0.0, -2.565, 0.95, 0.4)
    drape(k, crown(body, 5.0), 0.86, -0.92, 2.36, 0.1, v.seed, corner=5.0, rim=0.16)
    return v.finish()


def school_bus(spec, palette):
    """The yellow school bus, parked for the holidays."""
    v = Vehicle(spec, palette)
    k = v.k
    wide = 1.18
    nose = [(-4.62, 0.7, 0.55, 1.1), (-4.55, 0.86, 0.48, 1.3), (-4.2, 0.94, 0.45, 1.42), (-3.2, 0.98, 0.45, 1.5), (-3.1, 0.98, 0.45, 1.5)]
    body = [(-3.2, 1.0, 0.45, 2.6), (-3.12, wide, 0.42, 2.78), (-2.9, wide, 0.4, 2.85), (4.3, wide, 0.4, 2.85), (4.52, wide, 0.42, 2.8), (4.62, 1.05, 0.48, 2.66)]
    hull(k, nose, v.paint, power=4.0)
    hull(k, body, v.paint, power=7.0, segments=24)
    k.put(cube((-1.0, -3.225, 1.62), (-0.03, -3.2, 2.36), 0.0), GLASS)
    k.put(cube((0.03, -3.225, 1.62), (1.0, -3.2, 2.36), 0.0), GLASS)
    for s in (-1.0, 1.0):
        x = s * (wide + 0.004)
        for i in range(8):
            y = -2.55 + 0.87 * i
            if s < 0 and i == 0:  # the door
                k.put(cube((x, y - 0.32, 0.6), (x + 0.02, y + 0.32, 2.35), 0.0), RUBBER)
                for a, b in ((-0.28, -0.03), (0.03, 0.28)):
                    k.put(cube((x - 0.012, y + a, 0.75), (x, y + b, 2.28), 0.0), GLASS)
                continue
            k.put(cube((min(x, x + s * 0.012), y - 0.36, 1.62), (max(x, x + s * 0.012), y + 0.36, 2.24), 0.0), GLASS)
        for z, thick in ((0.72, 0.05), (1.12, 0.05), (1.46, 0.06)):
            k.put(cube((s * wide - 0.01, -2.1, z), (s * wide + 0.022 * s, 4.45, z + thick), 0.0), RUBBER)
        with k.b.at(m_translate((s * (wide + 0.012), 1.2, 0.0)), m_rotate("z", 90.0 * s)):
            k.puts(letters.text_pieces("SCHOOL BUS", 0.0, 1.22, 0.18, depth=0.006, y_face=-0.004), RUBBER)
        side = "left" if s > 0 else "right"
        arch(k, s * 0.985, -3.75, 0.48, 0.45)
        arch(k, s * (wide + 0.003), 2.3, 0.48, 0.42)
        wheel(v, "front_" + side, s * 1.06, -3.75, 0.48, wide=0.26, hub="paint_white", white=False)
        wheel(v, "rear_" + side, s * (wide + 0.03), 2.3, 0.48, wide=0.3, hub="paint_white", white=False)
        lamp(v, s * 0.62, -4.61, 0.86, 0.13, "headlight", HEADLAMP)
        for xl in (0.68, 0.86):  # the warning lamps over the windscreen
            k.put(shapes.cylinder((0.0, 0.0, 0.0), 0.07, 0.03, segments=10, caps=(None, "flat")).transformed(((1.0, 0.0, 0.0, s * xl), (0.0, 0.0, -1.0, -3.19), (0.0, 1.0, 0.0, 2.5))), "awning_red" if xl > 0.8 else "paint_mustard")
        with v.part(TAILLAMP, (s * 0.9, 4.63, 1.2)):
            k.put(cube((s * 0.98, 4.6, 1.12), (s * 0.82, 4.65, 1.28), 0.01, ("-y",)), "taillight")
        k.put(shapes.tube([(s * 0.95, -3.2, 1.7), (s * 1.3, -3.5, 1.75), (s * 1.3, -3.5, 2.1)], 0.016, segments=4), IRON)
        k.put(cube((s * 1.2, -3.53, 1.8), (s * 1.4, -3.49, 2.16), 0.012), IRON)
    k.puts(letters.text_pieces("SCHOOL BUS", 0.0, 2.44, 0.12, depth=0.006, y_face=-3.2), RUBBER)
    with k.b.at(m_rotate("z", 180.0)):
        k.puts(letters.text_pieces("SCHOOL BUS", 0.0, 2.35, 0.17, depth=0.006, y_face=-4.625), RUBBER)
        k.put(cube((-0.5, -4.64, 1.1), (0.5, -4.61, 2.2), 0.0), RUBBER)
        k.put(cube((-0.42, -4.65, 1.5), (0.42, -4.64, 2.12), 0.0), GLASS)
    k.put(cube((-0.95, -4.78, 0.42), (0.95, -4.66, 0.62), 0.03), RUBBER)
    k.put(cube((-1.05, 4.62, 0.42), (1.05, 4.76, 0.62), 0.03), RUBBER)
    k.put(cube((-0.45, -4.66, 0.68), (0.45, -4.6, 1.02), 0.02), RUBBER)
    for z in (0.72, 0.8, 0.88, 0.96):
        k.put(cube((-0.42, -4.68, z), (0.42, -4.65, z + 0.03), 0.0), CHROME)
    drape(k, crown(body, 7.0), 1.08, -3.0, 4.48, 0.2, v.seed, corner=6.0, rim=0.3)
    drape(k, crown(nose, 4.0), 0.8, -4.5, -3.24, 0.13, v.seed + 1, rim=0.24)
    return v.finish()


# -- the snowplough ------------------------------------------------------------------------------

BLADE_AT = (0.0, -4.05, 0.0)  # the middle of its blade, on the road
BLADE_TURN = -28.0  # degrees: its right end trails, so the snow goes to the kerb
BLADE_WIDE = 3.5


def snowplough(spec, palette):
    """The city's orange plough: a lorry with an angled blade, amber beacons and a salt spreader."""
    v = Vehicle(spec, palette)
    k = v.k
    orange, cream = v.paint, "trim_cream"
    # The frame, a short bonnet and the driver's cab.
    k.put(cube((-0.5, -3.0, 0.55), (0.5, 3.3, 0.85), 0.02), RUBBER)
    hull(k, [(-3.22, 0.62, 0.72, 1.3), (-3.14, 0.8, 0.66, 1.5), (-2.8, 0.88, 0.62, 1.62), (-2.0, 0.92, 0.62, 1.7), (-1.9, 0.92, 0.62, 1.7)], orange, power=4.6)
    cab = [(-2.06, 1.0, 0.62, 1.8), (-2.0, 1.12, 0.6, 1.95), (-1.75, 1.14, 0.58, 2.5), (-1.55, 1.14, 0.58, 2.68), (-0.75, 1.14, 0.58, 2.7), (-0.6, 1.1, 0.6, 2.62), (-0.55, 1.0, 0.66, 2.5)]
    hull(k, cab, orange, power=6.0)
    for xs in ((-0.98, -0.86, -0.66, -0.02), (0.02, 0.66, 0.86, 0.98)):
        screen(k, crown(cab, 6.0), xs, -1.985, -1.77, out=0.03)
    k.put(cube((-0.99, -2.06, 1.82), (0.99, -1.98, 1.88), 0.01), RUBBER)
    for s in (-1.0, 1.0):
        x = s * 1.144
        window = [(x, -1.72, 1.7), (x, -0.86, 1.7), (x, -0.86, 2.36), (x, -1.52, 2.36)]
        k.put(shapes.quad(*(window if s > 0 else window[::-1])), GLASS)
        k.put(cube((s * 1.13, -1.9, 1.22), (s * 1.155, -0.6, 1.34), 0.0), cream)
        k.put(cube((s * 1.14, -1.0, 1.46), (s * 1.18, -0.86, 1.5), 0.008), CHROME)
        k.put(shapes.tube([(s * 1.1, -1.85, 1.75), (s * 1.42, -2.0, 1.8), (s * 1.42, -2.0, 2.2)], 0.018, segments=4), IRON)
        k.put(cube((s * 1.32, -2.03, 1.82), (s * 1.52, -1.98, 2.3), 0.014), IRON)
        k.put(cube((s * 0.86, -3.1, 0.62), (s * 1.06, -1.98, 1.12), 0.05), orange)  # wings over the front wheels
        k.put(cube((s * 0.86, -1.95, 0.5), (s * 1.12, -1.2, 0.58), 0.01), "steel")  # a step
        arch(k, s * 1.064, -2.52, 0.5, 0.6)
        side = "left" if s > 0 else "right"
        wheel(v, "front_" + side, s * 1.12, -2.52, 0.5, wide=0.3, hub=cream, white=False)
        for y in (1.2, 2.35):
            wheel(v, "rear_" + side, s * 1.16, y, 0.5, wide=0.44, hub=cream, white=False)
        k.put(cube((s * 0.7, 0.6, 1.02), (s * 1.18, 2.95, 1.08), 0.01), RUBBER)  # mudguard
        k.put(cube((s * 0.74, 3.0, 0.22), (s * 1.16, 3.03, 1.05), 0.0), RUBBER)  # mud flap
        lamp(v, s * 0.6, -3.2, 1.0, 0.11, "headlight", HEADLAMP)
        # Lamps on stalks, because the blade hides the lower ones.
        k.put(shapes.tube([(s * 0.84, -2.9, 1.55), (s * 0.95, -3.0, 1.92)], 0.022, segments=4), IRON)
        k.put(cube((s * 0.82, -3.05, 1.9), (s * 1.08, -2.93, 2.08), 0.02), IRON)
        with v.part(HEADLAMP, (s * 0.95, -3.05, 1.99)):
            k.put(cube((s * 0.85, -3.068, 1.925), (s * 1.05, -3.05, 2.055), 0.0, ("+y",)), "headlight")
        with v.part(TAILLAMP, (s * 0.92, 3.36, 0.95)):
            k.put(cube((s * 0.8, 3.3, 0.86), (s * 1.04, 3.37, 1.0), 0.01, ("-y",)), "taillight")
    seam(k, cab, -0.79, 0.7, 2.45, power=6.0)
    seam(k, cab, -1.78, 0.7, 1.68, power=6.0)
    k.put(cube((-0.62, -3.27, 0.76), (0.62, -3.18, 1.3), 0.03), RUBBER)
    for i in range(4):
        k.put(cube((-0.52, -3.29, 0.84 + 0.11 * i), (0.52, -3.26, 0.89 + 0.11 * i), 0.0), CHROME)
    # The hopper with its salt.
    low, high = (0.72, -0.32, 2.98, 1.08), (1.16, -0.44, 3.24, 2.28)
    slab = lambda half, y0, y1, z: [(half, y0, z), (half, y1, z), (-half, y1, z), (-half, y0, z)]
    ring_a, ring_b = slab(*low), slab(*high)
    inner_a, inner_b = (slab(half - 0.03, y0 + 0.03, y1 - 0.03, z) for half, y0, y1, z in (low, high))
    for i in range(4):
        j = (i + 1) % 4
        k.put(shapes.quad(ring_a[i], ring_a[j], ring_b[j], ring_b[i]), orange)
        k.put(shapes.quad(inner_b[i], inner_b[j], inner_a[j], inner_a[i]), RUBBER)
    k.put(cube((-0.72, -0.32, 0.86), (0.72, 2.98, 1.1), 0.02), RUBBER)
    rim = [(1.16, 3.24), (-1.16, 3.24), (-1.16, -0.44), (1.16, -0.44)]
    for (ax, ay), (bx, by) in zip(rim, rim[1:] + rim[:1]):
        k.put(cube((min(ax, bx) - 0.05, min(ay, by) - 0.05, 2.24), (max(ax, bx) + 0.05, max(ay, by) + 0.05, 2.34), 0.02), cream)
    for s in (-1.0, 1.0):
        for y in (0.2, 1.1, 2.0, 2.8):  # ribs
            foot, top = 0.72 + 0.03, 1.16 + 0.03
            k.put(shapes.tube([(s * foot, y, 1.1), (s * top, y, 2.26)], 0.045, segments=4), orange)
    k.put(shapes.snow_field(-1.06, 1.06, -0.34, 3.14, 1.95, 0.42, cell=0.3, seed=v.seed + 3, noise=0.3, edge_width=0.7), "sandstone")
    k.snow(shapes.snow_field(-0.8, 0.8, 0.0, 2.8, 2.2, 0.2, cell=0.3, seed=v.seed + 4, noise=0.5, edge_width=0.6))
    # The spreader at the back, with a board of stripes over it.
    k.put(shapes.prism([(-0.34, 1.15), (0.34, 1.15), (0.16, 0.66), (-0.16, 0.66)], 0.5, ((0.0, 3.42, 0.0), (1.0, 0.0, 0.0), (0.0, 0.0, 1.0), (0.0, 1.0, 0.0))), "steel")
    with v.part(SPINNER, (0.0, 3.5, 0.5)):
        k.put(shapes.cylinder((0.0, 3.5, 0.47), 0.32, 0.05, segments=12), "steel")
        for i in range(4):
            with k.b.at(m_translate((0.0, 3.5, 0.52)), m_rotate("z", 90.0 * i)):
                k.put(cube((0.05, -0.012, 0.0), (0.3, 0.012, 0.07), 0.0, ("-z",)), IRON)
    k.put(cube((-1.0, 3.29, 1.2), (1.0, 3.33, 1.6), 0.0), "paint_white")
    for i in range(5):
        a = -0.98 + 0.4 * i
        stripe = [(-a - 0.18, 1.2), (-a, 1.2), (-a - 0.18, 1.6), (-a - 0.36, 1.6)]
        with k.b.at(m_rotate("z", 180.0)):
            clipped = [(max(-1.0, min(1.0, x)), z) for x, z in stripe]
            k.put(parts.flat(clipped, -3.334), "fire_red")
    # Beacons: one on the cab, two at the back of the hopper.
    k.put(cube((-0.7, -1.5, 2.69), (0.7, -1.2, 2.76), 0.02), IRON)
    for x, y, z in ((-0.5, -1.35, 2.76), (0.5, -1.35, 2.76), (-1.1, 3.2, 2.34), (1.1, 3.2, 2.34)):
        k.put(shapes.cylinder((x, y, z), 0.1, 0.05, segments=10, caps=(None, None)), IRON)
        with v.part(BEACON, (x, y, z + 0.13)):
            k.put(shapes.lathe([(0.095, 0.05), (0.095, 0.16), (0.07, 0.23), (0.0, 0.25)], 10, (x, y, z)), "beacon_amber")
    drape(k, crown(cab, 6.0), 1.0, -1.12, -0.6, 0.07, v.seed + 5, corner=5.0)
    _blade(v)
    return v.finish()


def _blade(v):
    """The blade on its frame. Its whole front end moves (part BLADE), and the snow that it pushes along is a
    part of its own (WAVE), which the browser lets grow and shrink."""
    k = v.k
    with v.part(BLADE, (0.0, -3.1, 0.75)):
        for s in (-1.0, 1.0):
            k.put(shapes.tube([(s * 0.42, -3.05, 0.62), (s * 0.3, -3.75, 0.42)], 0.06, segments=6), "steel")
        k.put(shapes.tube([(0.0, -3.05, 1.0), (0.0, -3.6, 0.72)], 0.05, segments=6), CHROME)
        with k.b.at(m_translate(BLADE_AT), m_rotate("z", BLADE_TURN)):
            half = 0.5 * BLADE_WIDE
            # Seen from the side: hollow, leaning back at the foot and curling forward at the top.
            curve = [(0.10, 0.03), (0.02, 0.2), (0.0, 0.45), (0.04, 0.75), (0.15, 0.98), (0.26, 1.08)]
            section = [(-u - 0.0, z) for u, z in curve] + [(-u + 0.05, z + 0.012) for u, z in curve[::-1]]
            k.put(shapes.prism(section, BLADE_WIDE, ((0.0, 0.0, 0.0), (0.0, 1.0, 0.0), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0)), smooth_angle=40.0), v.spec.get("blade", "taxi_yellow"))
            k.put(cube((-half, -0.13, 0.0), (half, -0.04, 0.12), 0.01), "steel")  # the cutting edge
            for x in (-1.2, -0.4, 0.4, 1.2):  # ribs on its back
                k.put(cube((x - 0.03, 0.02, 0.1), (x + 0.03, 0.16, 0.95), 0.01), v.paint)
            k.put(cube((-1.3, 0.1, 0.36), (1.3, 0.22, 0.5), 0.02), "steel")
            for s in (-1.0, 1.0):  # flags that show the driver where it ends
                k.put(shapes.tube([(s * (half - 0.06), -0.05, 0.95), (s * (half - 0.06), 0.0, 1.75)], 0.014, segments=4), IRON)
                k.put(cube((s * (half - 0.06) - 0.012, 0.0, 1.5), (s * (half - 0.06) + 0.012, 0.22, 1.74), 0.0), "fire_red")
            k.snow(shapes.snow_sill(-half + 0.1, half - 0.1, 0.04, -0.2, 1.08, 0.05, droop=0.03, seed=v.seed + 7, sides=4, step=0.3))
    with v.part(WAVE, (0.0, -4.2, 0.0)), k.b.at(m_translate(BLADE_AT), m_rotate("z", BLADE_TURN)):
        # A curl of snow in front of it, higher towards the right end where it runs off.
        n, m = (18, 10) if not shapes.COARSE else (6, 4)
        rings = []
        for i in range(n + 1):
            t = i / float(n)
            x = 1.6 - 3.8 * t
            swell = shapes._smoothstep(0.0, 0.2, t) * (1.0 - 0.8 * shapes._smoothstep(0.84, 1.0, t))
            high = 0.03 + (0.2 + 0.56 * t) * swell
            deep = 0.16 + (0.3 + 0.75 * t) * (0.25 + 0.75 * swell)
            row = []
            for j in range(m + 1):
                a = math.pi * j / m
                lump = 1.0 + 0.1 * shapes.noise2(v.seed + 9, 3.4 * t, 1.6 * j / m) + 0.05 * shapes.noise2(v.seed + 11, 9.0 * t, 4.0 * j / m)
                row.append((x, -0.05 - 0.5 * deep + 0.5 * deep * math.cos(a) * lump, high * math.sin(a) ** 0.75 * lump if 0 < j < m else -0.012))
            rings.append(row)
        k.snow(shapes.loft(rings, closed=False, caps=((1.68, -0.16, -0.012), (-2.42, -0.5, -0.012))))
