"""Railings, a park gate, a picket fence and snowflake decorations (look step 4): fine shapes cut out of
flat cards (kit/masks.py) between real posts, rails, piers and lamps, so they stay light but never look
flat.

Fences run along x with their street side facing -y. A module carries the posts at its left end and in its
middle; a fence_post closes the row.
"""

import math

from . import masks, parts, shapes, trees
from .mesh import m_rotate, m_translate
from .shapes import box_between as cube
from .street import IRON, Asset, bank, classic_lamp, heap

PLINTH = 0.2  # height of the granite kerb that iron railings stand on
FLAKES = ("flake_star", "flake_plates", "flake_wheel", "flake_fern")


def _panel(k, x0, x1, z, texel, name, swatch, t0=0.0, t1=None):
    """An upright card facing -y with the foot of its tile at height z; t0, t1: the texels it shows."""
    top = z + masks.SHEET["tiles"][name]["at"][3] * texel
    masks.card(k, [[(x0, 0.0, z), (x1, 0.0, z)], [(x0, 0.0, top), (x1, 0.0, top)]], name, swatch, t0, t1)


def _bar(k, x0, x1, z, half, depth, hidden=("-x", "+x")):
    """A rail along x; hidden: the ends that stand inside something."""
    k.put(cube((x0, -depth, z - half), (x1, depth, z + half), 0.0, hidden), IRON)


# -- railings ------------------------------------------------------------------------------------

def _railing_post(k, x):
    """A square cast-iron post on a granite block, with a pointed cap, a ball and a cap of snow."""
    k.put(cube((x - 0.17, -0.17, 0.0), (x + 0.17, 0.17, PLINTH + 0.025), 0.02, ("-z",)), "granite_kerb")
    k.put(cube((x - 0.08, -0.08, PLINTH + 0.02), (x + 0.08, 0.08, PLINTH + 0.12), 0.01, ("-z",)), IRON)
    k.put(cube((x - 0.055, -0.055, PLINTH + 0.1), (x + 0.055, 0.055, PLINTH + 1.34), 0.008, ("-z", "+z")), IRON)
    k.put(cube((x - 0.08, -0.08, PLINTH + 1.34), (x + 0.08, 0.08, PLINTH + 1.39), 0.01), IRON)
    k.put(shapes.pyramid((x, 0.0, PLINTH + 1.39), 0.14, 0.07), IRON)
    k.put(shapes.ellipsoid((x, 0.0, PLINTH + 1.5), (0.045, 0.045, 0.045), 8, 5), IRON)
    k.snow(shapes.ellipsoid((x, 0.0, PLINTH + 1.53), (0.042, 0.042, 0.026), 8, 4))
    k.snow(shapes.lathe([(0.112, 0.0), (0.085, 0.03), (0.03, 0.055)], 4, (x, 0.0, PLINTH + 1.39), phase=math.radians(45.0), caps=(None, None)))


def fence_iron(spec, palette):
    """Iron railings on a granite plinth: spears and rings from a card, posts and rails in the round."""
    A = Asset(spec, palette)
    k = A.k
    L = spec.get("length", 4.0)
    stretch = L / 2.0
    texel = stretch / 384.0  # twelve bays of the pattern between two posts
    k.put(cube((-L / 2.0, -0.13, 0.0), (L / 2.0, 0.13, PLINTH), 0.015, ("-z",)), "granite_kerb")
    k.snow(shapes.snow_field(-L / 2.0, L / 2.0, -0.125, 0.125, PLINTH, 0.055, cell=0.125, seed=A.seed, noise=0.4))
    for i in range(2):
        x0 = -L / 2.0 + stretch * i
        _panel(k, x0, x0 + stretch, PLINTH, texel, "fence_iron", IRON, 0.0, 384.0)
        for y, r in ((16.0, 3.4), (160.0, 3.0), (192.0, 3.4)):
            _bar(k, x0 + 0.05, x0 + stretch - 0.05 * (1 - i), PLINTH + y * texel, r * texel, 0.017, ("-x", "+x")[:2 - i])
        k.snow(shapes.snow_sill(x0 + 0.05, x0 + stretch - 0.05, 0.02, -0.02, PLINTH + 195.4 * texel, 0.03, droop=0.012,
                                seed=A.seed + 7 * i, sides=4, step=0.2))
        _railing_post(k, x0)
    return A.finish()


def _picket_post(k, x, swatch):
    k.put(cube((x - 0.065, -0.05, 0.0), (x + 0.065, 0.08, 1.24), 0.01, ("-z",)), swatch)
    k.put(cube((x - 0.09, -0.075, 1.24), (x + 0.09, 0.105, 1.28), 0.008), swatch)
    k.put(shapes.pyramid((x, 0.015, 1.28), 0.15, 0.09), swatch)
    k.snow(shapes.lathe([(0.118, 0.0), (0.09, 0.045), (0.03, 0.1), (0.0, 0.115)], 4, (x, 0.015, 1.28), phase=math.radians(45.0), caps=(None, None)))


def fence_picket(spec, palette):
    """A painted picket fence: the pickets are cards in front of real rails, standing in a low drift."""
    A = Asset(spec, palette)
    k = A.k
    L, paint = spec.get("length", 4.0), spec.get("colour", "paint_white")
    count = int(round(L / 1.34))
    wide = L / count
    texel = wide / 128.0
    for i in range(count):
        _panel(k, -L / 2.0 + wide * i, -L / 2.0 + wide * (i + 1), 0.0, texel, "fence_picket", paint)
    for y in (34.0, 90.0):
        z = y * texel
        k.put(cube((-L / 2.0, 0.008, z - 0.04), (L / 2.0, 0.04, z + 0.04), 0.0), paint)
    k.snow(shapes.snow_sill(-L / 2.0 + 0.05, L / 2.0 - 0.02, 0.05, 0.0, 0.04 + 90.0 * texel, 0.032, droop=0.012, seed=A.seed, sides=4, step=0.22))
    bank(k, -L / 2.0, L / 2.0, -0.34, 0.42, 0.13, heap, A.seed + 3, step=0.25, rows=5)
    for x in (-L / 2.0, 0.0):
        _picket_post(k, x, paint)
    return A.finish()


def fence_post(spec, palette):
    """Closes a row of railings or of pickets."""
    A = Asset(spec, palette)
    if spec["style"] == "iron":
        _railing_post(A.k, 0.0)
    else:
        _picket_post(A.k, 0.0, spec.get("colour", "paint_white"))
    return A.finish()


# -- a park gate ---------------------------------------------------------------------------------

LEAF = 1.35  # hinge to meeting stile
HINGE, MEET = 10.0, 246.0  # their texels on the gate's tile (maskShapes.ts ironGate)


def _arch(t):
    """The height of the gate's top rail in texels, t = 0 at the hinge to 1 where the leaves meet."""
    return 372.0 + 92.0 * math.sin(0.5 * math.pi * t) ** 1.1


def _leaf(k, x, turn, d):
    """One leaf hung at x and turned open; d = 1 reaches to the right, -1 (a mirror image) to the left."""
    s = LEAF / (MEET - HINGE)
    foot = 0.05
    ends = ((-HINGE * s, 0.0), ((256.0 - HINGE) * s, 256.0))
    if d < 0:
        ends = tuple((-place, texel) for place, texel in reversed(ends))
    with k.b.at(m_translate((x, 0.0, 0.0)), m_rotate("z", turn)):
        _panel(k, ends[0][0], ends[1][0], foot, s, "gate_iron", IRON, ends[0][1], ends[1][1])
        for at, half, top in ((0.0, 0.028, _arch(0.0) + 12.0), (LEAF, 0.024, _arch(1.0) + 7.0)):
            k.put(cube((d * at - half, -half, foot), (d * at + half, half, foot + top * s), 0.0), IRON)
        for y in (12.0, 132.0, 156.0):
            _bar(k, *sorted((0.0, d * LEAF)), foot + y * s, 3.6 * s, 0.018)
        curve = [(d * LEAF * i / 8.0, 0.0, foot + _arch(i / 8.0) * s) for i in range(9)]
        k.put(shapes.tube(curve, 0.021, segments=4, caps=(None, None)), IRON)
        k.snow(shapes.tube([(px, py, pz + 0.02) for px, py, pz in curve], 0.017, segments=5))
        lo, hi = sorted((0.03 * d, d * (LEAF - 0.03)))
        k.snow(shapes.snow_sill(lo, hi, 0.02, -0.02, foot + 159.6 * s, 0.028, droop=0.01, seed=int(31 * x) + 5, sides=4, step=0.2))


def _pier(A, x, brick, stone):
    k = A.k
    k.put(cube((x - 0.4, -0.4, 0.0), (x + 0.4, 0.4, 0.3), 0.025, ("-z",)), stone)
    k.put(cube((x - 0.31, -0.31, 0.3), (x + 0.31, 0.31, 2.2), 0.012, ("-z", "+z")), brick)
    k.put(cube((x - 0.36, -0.36, 2.0), (x + 0.36, 0.36, 2.08), 0.012), stone)
    k.put(cube((x - 0.42, -0.42, 2.2), (x + 0.42, 0.42, 2.34), 0.025), stone)
    k.put(cube((x - 0.13, -0.13, 2.34), (x + 0.13, 0.13, 2.46), 0.01, ("-z",)), IRON)
    k.put(cube((x - 0.125, -0.125, 2.46), (x + 0.125, 0.125, 2.84), 0.0, ("-z", "+z")), "lamp_gold")
    for a in (-0.12, 0.12):
        for b in (-0.12, 0.12):
            k.put(cube((x + a - 0.015, b - 0.015, 2.46), (x + a + 0.015, b + 0.015, 2.84), 0.0, ("-z", "+z")), IRON)
    k.put(cube((x - 0.15, -0.15, 2.84), (x + 0.15, 0.15, 2.88), 0.0), IRON)
    k.put(shapes.pyramid((x, 0.0, 2.88), 0.4, 0.2), IRON)
    k.put(shapes.ellipsoid((x, 0.0, 3.11), (0.035, 0.035, 0.05), 6, 4), IRON)
    k.snow(shapes.lathe([(0.27, 0.0), (0.2, 0.06), (0.05, 0.17)], 4, (x, 0.0, 2.9), phase=math.radians(45.0), caps=(None, None)))
    k.snow(shapes.snow_field(x - 0.41, x + 0.41, -0.41, 0.41, 2.34, 0.08, cell=0.21, seed=A.seed + int(x)))
    with k.b.at(m_translate((x, 0.0, 0.0))):
        trees.drift(k, 0.86, 0.26, A.seed + 5 + int(x), segments=18)
    parts.wreath(k, x, -0.33, 1.42, 0.92)
    A.bulb((x, 0.0, 2.65))


def gate_iron(spec, palette):
    """The park gate: two brick piers with lanterns and wreaths, and two iron leaves standing ajar."""
    A = Asset(spec, palette)
    left, right = spec.get("open", (20.0, 76.0))
    hinge = LEAF + 0.03
    _leaf(A.k, -hinge, left, 1.0)
    _leaf(A.k, hinge, -right, -1.0)
    for x in (-(hinge + 0.36), hinge + 0.36):
        _pier(A, x, spec.get("brick", "brick_red"), spec.get("stone", "limestone"))
    return A.finish()


# -- snowflakes in the street --------------------------------------------------------------------

def _flake(k, centre, size, name, swatch, turn=0.0):
    half = 0.5 * size
    with k.b.at(m_translate(centre), m_rotate("z", turn)):
        _panel(k, -half, half, -half, size / 128.0, name, swatch)


def streetlight_snowflake(spec, palette):
    """The classic lamp post in its December dress: a big snowflake with bulbs on a bracket."""
    A = Asset(spec, palette)
    k = A.k
    classic_lamp(A)
    size = spec.get("size", 1.5)
    x, z = 0.1 + 0.5 * size, 2.86 - 0.47 * size
    k.put(shapes.tube([(0.0, 0.0, 2.9), (x + 0.12, 0.0, 2.9)], 0.018, segments=5), IRON)
    k.put(shapes.tube([(0.0, 0.0, 2.55), (0.12, 0.0, 2.72), (0.32, 0.0, 2.88)], 0.014, segments=4), IRON)
    k.put(shapes.torus((x, 0.0, 2.88), 0.02, 0.006, segments=6, sides=3), IRON)
    _flake(k, (x, 0.0, z), size, spec.get("flake", "flake_star"), "bulb_ice")
    if shapes.COARSE == 2:
        return A.finish()
    reach = 58.0 / 128.0 * size
    for i in range(6):
        a = math.pi * i / 3.0
        for t in (0.52, 0.98):
            k.put(shapes.ellipsoid((x + t * reach * math.sin(a), -0.012, z + t * reach * math.cos(a)), (0.024, 0.024, 0.024), 5, 4), "bulb_warm")
    k.put(shapes.ellipsoid((x, -0.012, z), (0.035, 0.03, 0.035), 6, 4), "bulb_warm")
    k.snow(shapes.tube([(0.1, 0.0, 2.922), (x + 0.08, 0.0, 2.922)], 0.014, segments=5))
    return A.finish()


def snowflakes(A, L, h, sag=0.5):
    """Snowflakes of every kind on a wire of warm bulbs, from (-L/2, 0, h) to (L/2, 0, h)."""
    k = A.k
    height = lambda x: h - sag * (1.0 - (2.0 * x / L) ** 2)
    n = int(round(2.0 * L))
    wire = [(-L / 2.0 + L * i / n, 0.0, height(-L / 2.0 + L * i / n)) for i in range(n + 1)]
    k.put(shapes.tube(wire, 0.01, segments=3, caps=(None, None)), IRON)
    for i in range(2 * n - 1):  # a bulb at every point of the wire and half way between
        x = -L / 2.0 + L * (i + 1) / (2.0 * n)
        parts.bulb(k, x, 0.0, height(x) - 0.045, i, (0.024, 0.024, 0.038), "bulb_warm")
    count = int(L / 1.55)
    for i in range(count):
        x = L * ((i + 0.5) / count - 0.5) + 0.12 * (parts.rand(A.seed, i) - 0.5)
        size = 0.72 + 0.5 * parts.rand(A.seed + 1, i) + (0.18 if i % 2 else 0.0)
        drop = 0.2 + 0.55 * parts.rand(A.seed + 2, i)
        top = height(x) - drop
        k.put(shapes.tube([(x, 0.0, height(x)), (x, 0.0, top)], 0.006, segments=3, caps=(None, None)), IRON)
        _flake(k, (x, 0.0, top - 0.47 * size), size, FLAKES[(i + A.seed) % 4], "bulb_ice", 34.0 * (parts.rand(A.seed + 3, i) - 0.5))


def snowflake_span(spec, palette):
    """Snowflakes across a street, for facing buildings."""
    A = Asset(spec, palette)
    L, h = spec.get("length", 12.0), spec.get("height", 5.8)
    snowflakes(A, L, h)
    for x in (-L / 2.0, L / 2.0):
        A.k.put(cube((x - 0.045, -0.045, h - 0.09), (x + 0.045, 0.045, h + 0.09), 0.0), IRON)
    return A.finish()
