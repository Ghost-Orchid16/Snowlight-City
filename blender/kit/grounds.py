"""What stands in parks, gardens and by the lake: the playground, the carousel, a bandstand and a frozen fountain, what
people keep and light up in their gardens, and the log cabins, the pier and the boats at the water.
"""

import math

from . import letters, parts, roofs, shapes
from .bridges import beam
from .building import SIDES, Building
from .landmarks import dial
from .mesh import m_rotate, m_translate
from .shapes import box_between as cube
from .street import IRON, Asset

X, Y = (1.0, 0.0, 0.0), (0.0, 1.0, 0.0)


def _around(count, radius, turn=0.0):
    """Points on a circle: (x, y, angle in degrees)."""
    for i in range(count):
        a = turn + 360.0 * i / count
        yield radius * math.cos(math.radians(a)), radius * math.sin(math.radians(a)), a


# -- the playground --------------------------------------------------------------------------------

def swings(spec, palette):
    A = Asset(spec, palette)
    k = A.k
    paint, half, top = spec.get("colour", "paint_barn"), 2.7, 2.7
    for s in (-1.0, 1.0):
        for t in (-1.0, 1.0):
            k.put(shapes.tube([(s * half, 0.0, top), (s * (half + 0.15), t * 1.05, 0.0)], 0.05, segments=6, caps=(None, None)), paint, keep=True)
        k.put(shapes.tube([(s * (half + 0.08), -0.62, 1.1), (s * (half + 0.08), 0.62, 1.1)], 0.035, segments=5), paint)
    k.put(shapes.tube([(-half - 0.1, 0.0, top), (half + 0.1, 0.0, top)], 0.06, segments=6), paint, keep=True)
    k.snow(shapes.snow_sill(-half, half, 0.05, -0.05, top + 0.05, 0.05, droop=0.02, seed=A.seed, sides=4, step=0.5))
    for n, x in enumerate((-1.75, 0.0, 1.75)):
        lean = (0.0, 0.16, -0.1)[n]  # the wind moves them a little
        for s in (-0.23, 0.23):
            k.put(shapes.tube([(x + s, 0.0, top), (x + s, lean, 0.55)], 0.014, segments=3), "steel")
        k.put(cube((x - 0.27, lean - 0.1, 0.5), (x + 0.27, lean + 0.1, 0.55), 0.01), "paint_mustard")
        k.snow(shapes.snow_field(x - 0.25, x + 0.25, lean - 0.09, lean + 0.09, 0.55, 0.07, cell=0.12, seed=A.seed + n))
    return A.finish()


def slide(spec, palette):
    A = Asset(spec, palette)
    k = A.k
    paint, chute = spec.get("colour", "paint_teal"), spec.get("chute", "paint_mustard")
    for x in (-0.6, 0.6):
        for y in (0.3, 1.5):
            k.put(cube((x - 0.05, y - 0.05, 0.0), (x + 0.05, y + 0.05, 3.2), 0.0, ("-z",)), paint, keep=True)
    k.put(cube((-0.66, 0.24, 1.86), (0.66, 1.56, 1.96), 0.01), "wood_planks")
    k.snow(shapes.snow_field(-0.5, 0.5, 0.35, 1.45, 1.96, 0.07, cell=0.25, seed=A.seed))
    for x in (-0.6, 0.6):
        for z in (2.3, 2.7):
            k.put(cube((x - 0.025, 0.3, z - 0.025), (x + 0.025, 1.5, z + 0.025), 0.0), paint)
    k.put(shapes.pyramid((0.0, 0.9, 3.2), 1.7, 0.9), "paint_barn")
    k.snow(shapes.lathe([(1.22, 0.02), (1.2, 0.12), (0.5, 0.68), (0.0, 1.0)], 4, (0.0, 0.9, 3.2), phase=math.radians(45.0)))
    for x in (-0.28, 0.28):  # the ladder at the back
        k.put(shapes.tube([(x, 2.25, 0.0), (x, 1.52, 1.95), (x, 1.5, 2.6)], 0.03, segments=5), paint)
    for i in range(6):
        t = (i + 0.6) / 6.4
        k.put(cube((-0.28, 2.25 - 0.73 * t - 0.05, 1.95 * t - 0.02), (0.28, 2.25 - 0.73 * t + 0.05, 1.95 * t + 0.02), 0.0), paint)
    run = [(0.25, 1.93), (-0.15, 1.88), (-0.9, 1.35), (-1.7, 0.78), (-2.35, 0.42), (-2.95, 0.32)]
    k.put(shapes.loft([[(-0.33, y, z), (-0.33, y, z - 0.05), (0.33, y, z - 0.05), (0.33, y, z)] for y, z in run], caps=("flat", "flat"), smooth=False), chute, keep=True)
    for s in (-1.0, 1.0):
        k.put(shapes.loft([[(s * 0.33, y, z - 0.05), (s * 0.38, y, z - 0.05), (s * 0.38, y, z + 0.22), (s * 0.33, y, z + 0.22)] for y, z in run], caps=("flat", "flat"), smooth=False), chute)
    k.put(cube((-0.3, -2.7, 0.0), (0.3, -2.62, 0.34), 0.0, ("-z",)), paint)
    k.snow(shapes.loft([[(-0.31, y, z + 0.005), (-0.2, y, z + 0.06), (0.2, y, z + 0.06), (0.31, y, z + 0.005)] for y, z in run[3:]], closed=False))
    return A.finish()


def seesaw(spec, palette):
    A = Asset(spec, palette)
    k = A.k
    for n, (y, tilt, paint) in enumerate(((-0.75, 12.0, "paint_mustard"), (0.75, -12.0, "paint_coral"))):
        with k.b.at(m_translate((0.0, y, 0.0))):
            for s in (-1.0, 1.0):
                beam(k, (0.0, s * 0.22, 0.0), (0.0, s * 0.1, 0.58), X, 0.08, 0.08, "paint_teal")
            k.put(shapes.tube([(0.0, -0.24, 0.56), (0.0, 0.24, 0.56)], 0.05, segments=6), "steel")
            with k.b.at(m_translate((0.0, 0.0, 0.62)), m_rotate("y", tilt)):
                k.put(cube((-1.7, -0.13, -0.03), (1.7, 0.13, 0.03), 0.01), paint, keep=True)
                for s in (-1.0, 1.0):
                    k.put(shapes.tube([(s * 1.05, -0.13, 0.03), (s * 1.05, -0.1, 0.28), (s * 1.05, 0.1, 0.28), (s * 1.05, 0.13, 0.03)], 0.02, segments=5), "steel")
                k.snow(shapes.snow_sill(-1.66, 1.66, 0.12, -0.12, 0.03, 0.06, droop=0.02, seed=A.seed + n, sides=5, step=0.4))
    return A.finish()


def climber(spec, palette):
    """A dome of coloured pipes to climb on."""
    A = Asset(spec, palette)
    k = A.k
    r, colours = 1.8, ("paint_coral", "paint_mustard", "paint_teal", "paint_sky")
    levels = [math.radians(v) for v in (0.0, 30.0, 60.0)]
    for i in range(8):
        a = math.radians(45.0 * i)
        for lo, up in zip(levels, levels[1:] + [0.5 * math.pi]):
            points = [(r * math.cos(e) * math.cos(a), r * math.cos(e) * math.sin(a), r * math.sin(e)) for e in (lo, 0.5 * (lo + up), up)]
            k.put(shapes.tube(points, 0.035, segments=5, caps=(None, None)), colours[i % 4], keep=i % 2 == 0)
    for e in levels[1:]:
        k.put(shapes.torus((0.0, 0.0, r * math.sin(e)), r * math.cos(e), 0.035, segments=24, sides=5), "paint_mustard")
    k.snow(shapes.ellipsoid((0.0, 0.0, r + 0.04), (0.22, 0.22, 0.09), 8, 4))
    return A.finish()


def roundabout(spec, palette):
    A = Asset(spec, palette)
    k = A.k
    k.put(shapes.lathe([(0.16, 0.0), (0.16, 0.24), (1.3, 0.26), (1.34, 0.3), (1.34, 0.36), (0.0, 0.36)], 20, (0.0, 0.0, 0.0)), "paint_teal")
    k.snow(shapes.lathe([(1.3, 0.36), (1.2, 0.42), (0.6, 0.45), (0.0, 0.44)], 20, (0.0, 0.0, 0.0)))
    for n, (x, y, a) in enumerate(_around(6, 1.0)):
        u, v = math.cos(math.radians(a)), math.sin(math.radians(a))
        k.put(shapes.tube([(r * u, r * v, z) for r, z in ((0.28, 0.36), (0.3, 0.92), (0.42, 1.04), (0.98, 1.04), (1.12, 0.92), (1.18, 0.36))], 0.03, segments=5), ("paint_barn", "paint_mustard")[n % 2], keep=n % 2 == 0)
    return A.finish()


def snow_fort(spec, palette):
    """What children have built for their snowball fight: a wall of snow blocks with a flag, and a heap of balls."""
    A = Asset(spec, palette)
    k = A.k
    r, count = 3.0, 9
    with k.b.at(m_translate((0.0, 1.9, 0.0))):
        for i in range(count):
            a = 20.0 + 140.0 * i / (count - 1)
            for tier in range(3 if i % 2 == 0 else 2):
                j = 10 * i + tier
                with k.b.at(m_rotate("z", a + 180.0), m_translate((r, 0.0, 0.42 * tier - 0.05)), m_rotate("z", 5.0 * (parts.rand(A.seed, j) - 0.5))):
                    k.snow(cube((-0.26, -0.44, 0.0), (0.26, 0.44, 0.41), 0.09))
        k.put(shapes.cylinder((-2.1, -2.0, 0.6), 0.03, 1.9, segments=5), "wood_brown")
        k.put(parts.plate([(-2.08, 2.0), (-1.3, 2.18), (-2.08, 2.42)], -2.01, -1.99, back=True), "paint_barn")
        for i, (x, y, z) in enumerate(((0.0, 0.0, 0.1), (0.24, 0.02, 0.1), (0.12, 0.21, 0.1), (-0.22, 0.05, 0.1), (-0.1, 0.22, 0.1), (0.04, 0.1, 0.28), (-0.1, 0.08, 0.28), (0.0, 0.11, 0.44))):
            k.snow(shapes.ellipsoid((0.6 + x, -0.9 + y, z), (0.125, 0.125, 0.12), 7, 5))
    return A.finish()


def sledge(spec, palette):
    A = Asset(spec, palette)
    k = A.k
    for y in (-0.2, 0.2):
        k.put(shapes.tube([(-0.62, y, 0.03), (0.4, y, 0.03), (0.6, y, 0.12), (0.66, y, 0.28)], 0.02, segments=5), "steel")
        for x in (-0.45, 0.0, 0.42):
            k.put(cube((x - 0.02, y - 0.02, 0.03), (x + 0.02, y + 0.02, 0.24), 0.0), spec.get("colour", "paint_barn"))
    for y in (-0.21, -0.07, 0.07, 0.21):
        k.put(cube((-0.6, y - 0.055, 0.24), (0.62, y + 0.055, 0.27), 0.005), spec.get("colour", "paint_barn"), keep=True)
    k.put(shapes.tube([(0.64, -0.2, 0.27), (0.88, -0.12, 0.14), (0.95, 0.0, 0.1), (0.88, 0.12, 0.14), (0.64, 0.2, 0.27)], 0.01, segments=3), "knit_red")
    k.snow(shapes.snow_field(-0.55, 0.3, -0.24, 0.24, 0.27, 0.04, cell=0.15, seed=A.seed))
    return A.finish()


def picnic_table(spec, palette):
    A = Asset(spec, palette)
    k = A.k
    for x in (-0.65, 0.65):
        for s in (-1.0, 1.0):
            beam(k, (x, s * 0.62, 0.0), (x, s * 0.22, 0.72), X, 0.07, 0.09, "wood_brown")
        k.put(cube((x - 0.035, -0.72, 0.38), (x + 0.035, 0.72, 0.44), 0.0), "wood_brown")
    k.put(cube((-0.95, -0.38, 0.72), (0.95, 0.38, 0.77), 0.01), "wood_planks", keep=True)
    k.snow(shapes.snow_field(-0.93, 0.93, -0.36, 0.36, 0.77, 0.12, cell=0.2, seed=A.seed))
    for s in (-1.0, 1.0):
        a, c = sorted((s * 0.58, s * 0.82))
        k.put(cube((-0.95, a, 0.44), (0.95, c, 0.48), 0.01), "wood_planks", keep=True)
        k.snow(shapes.snow_field(-0.93, 0.93, a + 0.01, c - 0.01, 0.48, 0.08, cell=0.12, seed=A.seed + int(s)))
    return A.finish()


# -- squares and greens ----------------------------------------------------------------------------

def cocoa_kiosk(spec, palette):
    """A hut that sells hot chocolate, with a steaming mug on its roof."""
    B = Building(spec, palette)
    k = B.k
    k.pane = "glass_cafe"
    w, d, high = 3.6, 2.6, 2.7
    wall, trim = B.colour("wall", "paint_barn"), B.colour("trim", "wood_white")
    hut = B.block(-w / 2.0, w / 2.0, -d / 2.0, d / 2.0, 0.0, high, wall)
    holes = {"front": (-1.4, 1.4, 1.05, 2.25), "left": (-0.7, 0.7, 1.05, 2.25), "right": (-0.7, 0.7, 1.05, 2.25), "back": (-0.45, 0.45, 0.05, 2.15)}
    for side, rect in holes.items():
        hut.hole(side, *rect)
    B.walls(hut)
    for side in SIDES:
        a, c, z0, z1 = holes[side]
        with B.facade(hut, side):
            if side == "back":
                parts.door(k, a, c, z0, z1, colour=trim, wall=wall, recess=0.08, step=False)
                continue
            parts.glazed_grid(k, a, c, z0, z1, 4 if side == "front" else 2, 1, 0.06, B.window_seed(), trim)
            k.put(shapes.reveal(a, c, z0, z1, 0.06, parts.WALL_FRAME, "lrtb"), trim)
            k.put(cube((a - 0.15, -0.34, z0 - 0.09), (c + 0.15, 0.0, z0), 0.01, ("+y",)), trim)
            if side == "front":
                parts.awning(k, a - 0.2, c + 0.2, high - 0.12, 0.95, 0.5, ["awning_red", "awning_cream"], seed=B.iseed)
    for x in (-w / 2.0, w / 2.0):
        for y in (-d / 2.0, d / 2.0):
            k.put(cube((x - 0.07, y - 0.07, 0.0), (x + 0.07, y + 0.07, high), 0.0, ("-z",)), trim)
    over = 0.35
    corners = [(-w / 2.0 - over, -d / 2.0 - over), (w / 2.0 + over, -d / 2.0 - over), (w / 2.0 + over, d / 2.0 + over), (-w / 2.0 - over, d / 2.0 + over)]
    k.put(shapes.loft([[(x, y, high) for x, y in corners], [(x, y, high + 0.12) for x, y in corners], [(0.42 * x, 0.42 * y, high + 0.75) for x, y in corners]], caps=("flat", "flat"), smooth=False), trim)
    k.snow(shapes.loft([[(1.01 * x, 1.01 * y, high + 0.11) for x, y in corners], [(0.99 * x, 0.99 * y, high + 0.25) for x, y in corners], [(0.42 * x, 0.42 * y, high + 0.87) for x, y in corners],
                        [(0.3 * x, 0.3 * y, high + 0.88) for x, y in corners]], caps=(None, "flat")))
    path = [(x, y, high + 0.05) for x, y in corners]
    parts.string_lights(k, path + path[:1], ["bulb_warm", "bulb_red", "bulb_gold", "bulb_green"], sag=0.14, spacing=0.24, seed=B.iseed)
    z = high + 0.85  # the mug
    k.put(shapes.lathe([(0.34, 0.0), (0.42, 0.1), (0.44, 0.75), (0.38, 0.75), (0.36, 0.62), (0.0, 0.62)], 14, (0.0, 0.0, z)), "awning_red")
    k.put(shapes.lathe([(0.37, 0.66), (0.0, 0.67)], 14, (0.0, 0.0, z)), "wood_brown")
    k.put(shapes.tube([(0.42, 0.0, z + 0.6), (0.68, 0.0, z + 0.55), (0.7, 0.0, z + 0.3), (0.42, 0.0, z + 0.18)], 0.06, segments=6), "awning_red")
    k.b.mesh.extras.setdefault("smoke", []).append([0.0, 0.0, round(z + 0.8, 3)])
    half = letters.text_width(spec["sign"], 0.34) / 2.0 + 0.2
    k.put(cube((-half, -d / 2.0 - 0.62, high + 0.12), (half, -d / 2.0 - 0.54, high + 0.68), 0.01), trim)
    k.puts(letters.text_pieces(spec["sign"], 0.0, high + 0.23, 0.34, depth=0.03, y_face=-d / 2.0 - 0.62), "bulb_red")
    return B.finish()


def bandstand(spec, palette):
    """An open pavilion on a green: eight slender posts, a bell-shaped roof edged with bulbs."""
    A = Asset(spec, palette)
    k = A.k
    r, floor, high = 3.5, 0.75, 3.3
    paint, roof, turn = spec.get("colour", "wood_white"), spec.get("roof", "copper_green"), math.radians(22.5)
    k.put(shapes.lathe([(r + 0.25, 0.0), (r + 0.25, floor - 0.12), (r + 0.38, floor - 0.12), (r + 0.38, floor), (0.0, floor)], 8, (0.0, 0.0, 0.0), phase=turn, smooth=False), "limestone_dark")
    for i in range(4):
        k.put(cube((-1.2, -r - 1.25 + 0.3 * i, 0.0), (1.2, -r + 0.1, floor * (i + 1) / 4.6), 0.01, ("-z", "+y")), "limestone_dark")
    k.snow(shapes.snow_field(-1.2, -0.75, -r - 1.2, -r - 0.3, floor * 0.5, 0.05, cell=0.2, seed=A.seed))
    posts = list(_around(8, r, 22.5))
    for n, (x, y, a) in enumerate(posts):
        k.put(shapes.lathe([(0.16, 0.0), (0.13, 0.25), (0.085, 0.4), (0.075, high - 0.4), (0.15, high - 0.1), (0.15, high)], 8, (x, y, floor), caps=(None, None)), paint, keep=True)
        x2, y2, _ = posts[(n + 1) % 8]
        if n == 5:  # the way in, at the front
            continue
        for z in (0.95, 0.25):
            beam(k, (x, y, floor + z), (x2, y2, floor + z), (0.0, 0.0, 1.0), 0.07, 0.07, paint)
        for i in range(1, 8):
            t = i / 8.0
            k.put(cube((x + (x2 - x) * t - 0.02, y + (y2 - y) * t - 0.02, floor + 0.25), (x + (x2 - x) * t + 0.02, y + (y2 - y) * t + 0.02, floor + 0.95), 0.0, ("-z", "+z")), paint)
    z = floor + high
    k.put(shapes.lathe([(r - 0.2, 0.0), (r + 0.5, 0.0), (r + 0.5, 0.28), (r + 0.35, 0.34)], 8, (0.0, 0.0, z), phase=turn, caps=(None, None), smooth=False), paint)
    bell = [(r + 0.4, 0.3), (0.72 * r, 0.85), (0.4 * r, 1.35), (0.2 * r, 1.95), (0.16 * r, 2.2)]
    k.put(shapes.lathe(bell, 8, (0.0, 0.0, z), phase=turn, caps=(None, "flat")), roof)
    k.snow(shapes.lathe([(r + 0.46, 0.29), (r + 0.36, 0.45), (0.72 * r, 0.99), (0.42 * r, 1.44), (0.27 * r, 1.78)], 8, (0.0, 0.0, z), phase=turn))
    k.put(shapes.lathe([(0.5, 0.0), (0.5, 0.5)], 8, (0.0, 0.0, z + 2.2), phase=turn, caps=(None, None), smooth=False), "lamp_gold")
    k.put(shapes.lathe([(0.75, 0.0), (0.2, 0.55), (0.05, 1.3), (0.0, 1.35)], 8, (0.0, 0.0, z + 2.7), phase=turn, caps=("flat", None), smooth=False), roof)
    k.snow(shapes.lathe([(0.76, 0.02), (0.6, 0.18), (0.28, 0.52)], 8, (0.0, 0.0, z + 2.7), phase=turn))
    ring = [(x, y, z - 0.04) for x, y, _ in _around(8, r + 0.52, 22.5)]
    parts.string_lights(k, ring + ring[:1], ["bulb_warm"], sag=0.12, spacing=0.26, seed=A.seed)
    k.put(shapes.cylinder((0.0, 0.0, z - 0.5), 0.02, 0.6, segments=4), IRON)
    k.put(shapes.ellipsoid((0.0, 0.0, z - 0.62), (0.24, 0.24, 0.26), 10, 6), "lamp_gold")
    k.put(shapes.lathe([(0.0, 0.05), (r, 0.05)], 8, (0.0, 0.0, z), phase=turn, caps=(None, None)), "wood_planks")
    return A.finish()


def fountain_frozen(spec, palette):
    """A fountain of three bowls in the grip of the frost: icicles all round, and lamps under the ice."""
    A = Asset(spec, palette)
    k = A.k
    stone = spec.get("stone", "limestone")
    r = 3.4
    k.put(shapes.lathe([(r, 0.0), (r, 0.5), (r + 0.12, 0.55), (r + 0.12, 0.72), (r - 0.38, 0.72), (r - 0.38, 0.4)], 24, (0.0, 0.0, 0.0), caps=(None, None), sharp=(1, 2, 3, 4)), stone)
    k.put(shapes.lathe([(r - 0.36, 0.46), (0.0, 0.46)], 24, (0.0, 0.0, 0.0), caps=(None, None)), "ice_pale")
    k.snow(shapes.lathe([(r + 0.13, 0.7), (r + 0.06, 0.82), (r - 0.24, 0.84), (r - 0.4, 0.72)], 24, (0.0, 0.0, 0.0)))
    k.snow(shapes.lathe([(r - 0.36, 0.45), (r - 0.5, 0.56), (r - 1.2, 0.52), (r - 1.7, 0.46)], 24, (0.0, 0.0, 0.0)))
    k.put(shapes.lathe([(1.05, 0.0), (1.05, 0.22), (0.7, 0.22)], 16, (0.0, 0.0, 0.42), caps=(None, None), sharp=(1,)), "flood_lamp")
    with k.floodlit(0.5, 4.2):
        k.put(shapes.lathe([(0.75, 0.42), (0.6, 0.7), (0.34, 0.9), (0.3, 1.6), (0.5, 1.9), (1.5, 2.2), (1.62, 2.34), (1.5, 2.36), (0.3, 2.2)], 16, (0.0, 0.0, 0.0), caps=(None, None)), stone)
        k.put(shapes.lathe([(0.28, 2.2), (0.2, 2.5), (0.2, 2.9), (0.3, 3.1), (0.85, 3.3), (0.92, 3.4), (0.84, 3.42), (0.2, 3.3)], 14, (0.0, 0.0, 0.0), caps=(None, None)), stone)
        k.put(shapes.lathe([(0.16, 3.3), (0.12, 3.6), (0.24, 3.85), (0.16, 4.1), (0.0, 4.3)], 10, (0.0, 0.0, 0.0), caps=(None, None)), stone)
    k.snow(shapes.lathe([(1.56, 2.34), (1.4, 2.46), (0.6, 2.5), (0.2, 2.46)], 16, (0.0, 0.0, 0.0)))
    k.snow(shapes.lathe([(0.88, 3.4), (0.76, 3.5), (0.35, 3.54), (0.14, 3.5)], 14, (0.0, 0.0, 0.0)))
    k.snow(shapes.ellipsoid((0.0, 0.0, 4.28), (0.13, 0.13, 0.08), 8, 4))
    if shapes.COARSE != 2:
        for count, radius, z, long in ((28, 1.58, 2.3, 0.7), (18, 0.9, 3.36, 0.5)):
            for n, (x, y, a) in enumerate(_around(count if shapes.COARSE == 0 else count // 2, radius)):
                k.put(shapes.cone((x, y, z), 0.05, -long * (0.45 + 0.55 * parts.rand(A.seed, n)), segments=4), "ice_pale")
    return A.finish()


def street_clock(spec, palette):
    """A clock on an iron post, with a face to either side."""
    A = Asset(spec, palette)
    k = A.k
    iron = spec.get("colour", "pine_green")
    k.put(shapes.lathe([(0.34, 0.0), (0.34, 0.12), (0.24, 0.3), (0.2, 0.9), (0.12, 1.05), (0.09, 1.3), (0.075, 3.0), (0.16, 3.2)], 10, (0.0, 0.0, 0.0), caps=(None, None)), iron, keep=True)
    k.snow(shapes.lathe([(0.35, 0.1), (0.26, 0.24), (0.22, 0.27)], 10, (0.0, 0.0, 0.0)))
    with k.b.at(m_translate((0.0, 0.0, 3.85)), m_rotate("x", 90.0)):
        k.put(shapes.lathe([(0.66, -0.2), (0.72, -0.14), (0.72, 0.14), (0.66, 0.2)], 20, (0.0, 0.0, 0.0), caps=("flat", "flat"), sharp=(1, 2)), iron)
    for turn in (0.0, 180.0):
        with k.b.at(m_rotate("z", turn), m_translate((0.0, -0.2, 0.0))):
            dial(k, 3.85, 0.56, "gold_trim")
    k.put(shapes.lathe([(0.2, 0.0), (0.1, 0.12), (0.04, 0.4), (0.0, 0.45)], 8, (0.0, 0.0, 4.55)), "gold_trim")
    k.snow(shapes.snow_sill(-0.4, 0.4, 0.17, -0.17, 4.5, 0.07, droop=0.05, seed=A.seed, sides=5, step=0.16))
    parts.wreath(k, 0.0, -0.13, 2.4, 0.9)
    return A.finish()


def _horse(k, coat, saddle):
    """A carousel horse in full gallop, its nose to +x, its back at z = 1."""
    k.put(shapes.ellipsoid((0.0, 0.0, 0.92), (0.42, 0.17, 0.2), 8, 5), coat)
    k.put(shapes.tube([(0.28, 0.0, 1.0), (0.46, 0.0, 1.24), (0.52, 0.0, 1.4)], 0.1, segments=6, radii=[0.15, 0.11, 0.08]), coat)
    k.put(shapes.ellipsoid((0.62, 0.0, 1.38), (0.17, 0.07, 0.08), 6, 4), coat)
    for x, y, fx in ((0.28, 0.1, 0.62), (0.26, -0.1, 0.5), (-0.3, 0.1, -0.6), (-0.28, -0.1, -0.48)):
        k.put(shapes.tube([(x, y, 0.84), (0.5 * (x + fx), y, 0.6), (fx, y, 0.45)], 0.05, segments=4, radii=[0.07, 0.045, 0.035]), coat)
    k.put(shapes.tube([(-0.4, 0.0, 1.0), (-0.6, 0.0, 0.95), (-0.68, 0.0, 0.7)], 0.05, segments=4), "wood_brown")
    k.put(shapes.ellipsoid((-0.02, 0.0, 1.06), (0.2, 0.185, 0.1), 7, 4), saddle)


def carousel(spec, palette):
    """Ten horses under a striped top with hundreds of bulbs."""
    A = Asset(spec, palette)
    k = A.k
    r, floor, eave = 4.0, 0.42, 3.7
    k.put(shapes.lathe([(r + 0.35, 0.0), (r + 0.35, 0.2), (r, 0.2), (r, floor), (0.0, floor)], 24, (0.0, 0.0, 0.0), sharp=(1, 2, 3)), "wood_planks")
    k.put(shapes.lathe([(r + 0.02, 0.26), (r + 0.02, 0.36)], 24, (0.0, 0.0, 0.0), caps=(None, None)), "bulb_warm")
    k.snow(shapes.lathe([(r + 0.36, 0.18), (r + 0.3, 0.27), (r + 0.02, 0.25)], 24, (0.0, 0.0, 0.0)))
    k.put(shapes.lathe([(1.15, 0.0), (1.15, 0.7), (1.0, 0.8), (1.0, 2.5), (1.25, 2.9), (1.25, eave - floor)], 10, (0.0, 0.0, floor), caps=(None, None), smooth=False), "awning_cream")
    for n, (x, y, a) in enumerate(_around(10, 0.985 * math.cos(math.pi / 10.0), 18.0)):  # panels of light round the middle
        with k.b.at(m_rotate("z", a + 90.0)):
            k.put(cube((-0.22, -0.985, floor + 0.95), (0.22, -0.93, floor + 2.35), 0.01, ("+y",)), "sign_lit")
            k.put(cube((-0.27, -0.96, floor + 0.88), (0.27, -0.94, floor + 2.42), 0.0, ("+y",)), "gold_trim")
    coats = ("fleece_cream", "paint_white", "wood_brown", "paint_butter", "awning_cream")
    saddles = ("paint_barn", "paint_teal", "paint_navy", "paint_plum", "pine_green")
    for n, (x, y, a) in enumerate(_around(10, 2.75)):
        lift = 0.2 * math.sin(2.1 * n)
        k.put(shapes.cylinder((x, y, floor), 0.035, eave - floor, segments=5, caps=(None, None)), "gold_trim")
        with k.b.at(m_translate((x, y, floor + lift - 0.1)), m_rotate("z", a + 90.0)):
            _horse(k, coats[n % 5], saddles[(n * 3) % 5])
    stripes = 20
    turn = math.radians(-90.0)
    for i in range(stripes):
        bow = [turn + 2.0 * math.pi * (i + t) / stripes for t in (0.0, 0.5, 1.0)]
        colour = ("awning_red", "awning_cream")[i % 2]

        def at(radius, z, a):
            return (radius * math.cos(a), radius * math.sin(a), z)
        k.put(shapes.loft([[at(radius, z, a) for a in bow] for radius, z in ((r + 0.45, eave), (2.6, eave + 0.75), (1.1, eave + 1.55), (0.4, eave + 2.35))], closed=False), colour, keep=True)
        k.put(shapes.loft([[at(r + 0.45, z, a) for a in bow] for z in (eave - 0.45 + 0.12 * (i % 2), eave)], closed=False), ("paint_barn", "gold_trim")[i % 2], keep=True)
    k.put(shapes.lathe([(0.0, eave - 0.02), (r + 0.44, eave - 0.02)], 20, (0.0, 0.0, 0.0), phase=turn, caps=(None, None)), "wood_planks")
    bulbs = 30 if shapes.COARSE else 60
    for i, (x, y, a) in enumerate(_around(bulbs, r + 0.5)):
        parts.bulb(k, x, y, eave + 0.05, i, (0.07, 0.07, 0.07), "bulb_warm")
    for i in range(0, stripes, 2):  # and down the ribs of the top
        a = turn + 2.0 * math.pi * i / stripes
        for j, (radius, z) in enumerate(((3.6, eave + 0.36), (2.9, eave + 0.68), (2.2, eave + 1.02), (1.5, eave + 1.4), (0.9, eave + 1.82))):
            parts.bulb(k, radius * math.cos(a), radius * math.sin(a), z, i + j, (0.055, 0.055, 0.055), "bulb_gold")
    k.put(shapes.lathe([(0.42, 0.0), (0.5, 0.12), (0.2, 0.4), (0.05, 0.6), (0.04, 1.6), (0.0, 1.65)], 10, (0.0, 0.0, eave + 2.3)), "gold_trim")
    k.put(parts.plate([(0.04, eave + 3.4), (0.75, eave + 3.55), (0.04, eave + 3.8)], -0.01, 0.01, back=True), "awning_red")
    k.snow(shapes.lathe([(0.52, 0.12), (0.3, 0.36), (0.16, 0.44)], 10, (0.0, 0.0, eave + 2.3)))
    return A.finish()


def rink(spec, palette):
    """A rink on a square: smooth ice between white boards, with a way in on both long sides."""
    A = Asset(spec, palette)
    k = A.k
    w, d, r, steps = 0.5 * spec["w"], 0.5 * spec["d"], 3.4, 5 if shapes.COARSE < 2 else 2
    corner = [math.radians(90.0 * i / steps) for i in range(steps + 1)]
    outline = [(sx * (w - r + r * math.cos(a)), sy * (d - r + r * math.sin(a))) for sx, sy, turns in ((1, 1, corner), (-1, 1, corner[::-1]), (-1, -1, corner), (1, -1, corner[::-1])) for a in turns]
    k.put(shapes.loft([[(x, y, 0.0) for x, y in outline], [(x, y, 0.06) for x, y in outline]], caps=(None, "flat"), smooth=False), "ice_pale", keep=True)
    gate = 1.3
    for (ax, ay), (bx, by) in zip(outline, outline[1:] + outline[:1]):
        boards = [((ax, ay), (bx, by))]
        if ay == by:  # a long side
            s = 1.0 if bx > ax else -1.0
            boards = [((ax, ay), (-s * gate, ay)), ((s * gate, ay), (bx, by))]
        for (px, py), (qx, qy) in boards:
            long = math.hypot(qx - px, qy - py)
            with k.b.at(m_translate((px, py, 0.0)), m_rotate("z", math.degrees(math.atan2(qy - py, qx - px)))):
                k.put(cube((0.0, -0.06, 0.0), (long, 0.06, 1.02), 0.0), "paint_white")
                k.put(cube((-0.02, -0.075, 0.06), (long + 0.02, 0.075, 0.22), 0.0), "paint_tomato", keep=False)
                k.put(cube((-0.03, -0.09, 1.0), (long + 0.03, 0.09, 1.08), 0.0), "paint_navy", keep=True)
                k.snow(cube((0.0, -0.08, 1.07), (long, 0.08, 1.13), 0.02))
    return A.finish()


# -- gardens ---------------------------------------------------------------------------------------

def hoop(spec, palette):
    """A basketball hoop at the end of a drive."""
    A = Asset(spec, palette)
    k = A.k
    k.put(shapes.tube([(0.0, 0.55, 0.0), (0.0, 0.55, 2.7), (0.0, 0.08, 3.3)], 0.055, segments=6), "steel", keep=True)
    k.put(cube((-0.9, 0.0, 2.95), (0.9, 0.05, 4.05), 0.01), "paint_white")
    for a, c, z0, z1 in ((-0.32, 0.32, 3.62, 3.67), (-0.32, 0.32, 3.17, 3.22), (-0.32, -0.27, 3.17, 3.67), (0.27, 0.32, 3.17, 3.67)):
        k.put(cube((a, -0.01, z0), (c, 0.0, z1), 0.0, ("+y",)), "paint_barn")
    k.put(shapes.torus((0.0, -0.3, 3.05), 0.23, 0.02, segments=14, sides=5), "plough_orange")
    for x, y, a in _around(8, 0.23):
        k.put(shapes.tube([(x, y - 0.3, 3.04), (0.62 * x, 0.62 * y - 0.3, 2.62)], 0.008, segments=3), "paint_white")
    k.snow(shapes.snow_sill(-0.88, 0.88, 0.06, -0.01, 4.05, 0.07, droop=0.03, seed=A.seed, sides=4, step=0.3))
    return A.finish()


def shed(spec, palette):
    B = Building(spec, palette)
    k = B.k
    k.pane = "glass_plain"
    w, d, eave = spec.get("w", 2.6), spec.get("d", 2.2), 1.95
    wall, trim = B.colour("wall", "siding_barn"), B.colour("trim", "wood_white")
    hut = B.block(-w / 2.0, w / 2.0, -d / 2.0, d / 2.0, 0.0, eave, wall)
    hut.hole("right", -0.35, 0.35, 0.95, 1.65)
    B.walls(hut)
    with B.facade(hut, "front"):
        k.put(cube((-0.62, -0.05, 0.08), (0.62, 0.0, 1.8), 0.0, ("+y",)), trim)
        for s in (-1.0, 1.0):
            a, c = sorted((s * 0.03, s * 0.55))
            k.put(cube((a, -0.09, 0.14), (c, -0.05, 1.74), 0.0, ("+y",)), wall)
            beam(k, (s * 0.06, -0.1, 0.2), (s * 0.52, -0.1, 1.68), Y, 0.02, 0.09, trim)
    with B.facade(hut, "right"):
        simple = B.window_seed()
        k.put(shapes.reveal(-0.35, 0.35, 0.95, 1.65, 0.08, parts.WALL_FRAME, "lrtb"), trim)
        k.glass(-0.35, 0.35, 0.95, 1.65, 0.08, simple)
        k.put(cube((-0.02, 0.03, 0.95), (0.02, 0.08, 1.65), 0.0, ("+y",)), trim)
    roofs.gable_roof(k, -w / 2.0, w / 2.0, -d / 2.0, d / 2.0, eave, 32.0, swatch="shingle_grey", wall=wall, trim=trim, overhang=0.2, gable_over=0.16, thick=0.08, seed=B.iseed)
    return B.finish()


def fence_board(spec, palette):
    """Four metres of a tall fence of boards, with its posts and a cap of snow."""
    A = Asset(spec, palette)
    k = A.k
    half, wood = 0.5 * spec.get("length", 4.0), spec.get("colour", "wood_brown")
    k.put(cube((-half, -0.025, 0.06), (half, 0.025, 1.76), 0.0), wood, keep=True)
    boards = 14
    for i in range(boards):
        x = -half + 2.0 * half * (i + 0.5) / boards
        k.put(cube((x - 0.125, -0.045, 0.05), (x + 0.125, -0.02, 1.76), 0.004, ("+y",)), wood)
    for z in (0.35, 1.4):
        k.put(cube((-half, 0.02, z), (half, 0.08, z + 0.09), 0.0), wood)
    for x in (-half, 0.0):
        k.put(cube((x - 0.06, 0.0, 0.0), (x + 0.06, 0.12, 1.86), 0.005, ("-z",)), wood)
    k.snow(shapes.snow_sill(-half, half, 0.06, -0.06, 1.75, 0.09, droop=0.03, seed=A.seed, sides=5, step=0.35))
    return A.finish()


def air_snowman(spec, palette):
    """A big inflatable snowman, lit from inside."""
    A = Asset(spec, palette)
    k = A.k
    k.put(shapes.lathe([(0.8, 0.0), (0.7, 0.1), (0.0, 0.1)], 12, (0.0, 0.0, 0.0)), IRON)
    for z, r in ((0.75, 0.78), (1.75, 0.58), (2.5, 0.42)):
        k.put(shapes.ellipsoid((0.0, 0.0, z), (r, r, 0.92 * r), 14, 9), "sign_lit")
    k.put(shapes.torus((0.0, 0.0, 2.17), 0.4, 0.1, segments=14, sides=6), "awning_red")
    k.put(shapes.tube([(0.22, -0.4, 2.15), (0.3, -0.62, 1.8), (0.3, -0.62, 1.45)], 0.1, segments=6), "awning_red")
    k.put(shapes.lathe([(0.5, 0.0), (0.5, 0.06), (0.32, 0.08), (0.34, 0.55), (0.0, 0.58)], 14, (0.0, 0.0, 2.78), sharp=(1, 2, 3)), IRON)
    k.put(shapes.lathe([(0.335, 0.1), (0.345, 0.24)], 14, (0.0, 0.0, 2.78), caps=(None, None)), "awning_red")
    k.put(shapes.tube([(0.0, -0.4, 2.5), (0.0, -0.78, 2.46)], 0.06, segments=6, radii=[0.07, 0.015]), "plough_orange")
    for x, z in ((-0.15, 2.64), (0.15, 2.64)):
        k.put(shapes.ellipsoid((x, -0.37, z), (0.05, 0.03, 0.05), 6, 4), IRON)
    for z in (1.55, 1.85):
        k.put(shapes.ellipsoid((0.0, -0.57, z), (0.06, 0.04, 0.06), 6, 4), IRON)
    k.snow(shapes.ellipsoid((0.0, 0.0, 3.36), (0.3, 0.3, 0.07), 10, 4))
    return A.finish()


def air_penguin(spec, palette):
    """An inflatable penguin with a bobble hat; its white front is lit."""
    A = Asset(spec, palette)
    k = A.k
    k.put(shapes.ellipsoid((0.0, 0.0, 1.0), (0.62, 0.56, 0.95), 14, 9), "paint_navy")
    k.put(shapes.ellipsoid((0.0, -0.17, 0.92), (0.48, 0.46, 0.76), 14, 9), "sign_lit")
    k.put(shapes.ellipsoid((0.0, 0.0, 2.02), (0.45, 0.43, 0.42), 14, 8), "paint_navy")
    for s in (-1.0, 1.0):
        k.put(shapes.ellipsoid((0.17 * s, -0.26, 2.02), (0.18, 0.2, 0.22), 9, 6), "sign_lit")
        k.put(shapes.ellipsoid((0.16 * s, -0.45, 2.06), (0.045, 0.03, 0.06), 6, 4), IRON)
        k.put(shapes.tube([(0.55 * s, 0.0, 1.45), (0.86 * s, -0.08, 0.95)], 0.12, segments=7, radii=[0.15, 0.07]), "paint_navy")
        k.put(shapes.ellipsoid((0.26 * s, -0.42, 0.08), (0.24, 0.34, 0.09), 8, 4), "plough_orange")
    k.put(shapes.tube([(0.0, -0.4, 1.94), (0.0, -0.72, 1.88)], 0.08, segments=6, radii=[0.11, 0.02]), "plough_orange")
    k.put(shapes.lathe([(0.47, 0.0), (0.5, 0.08), (0.47, 0.18), (0.4, 0.34), (0.22, 0.5), (0.0, 0.56)], 14, (0.0, 0.0, 2.14)), "awning_red")
    k.put(shapes.torus((0.0, 0.0, 2.2), 0.46, 0.07, segments=14, sides=5), "paint_white")
    k.put(shapes.ellipsoid((0.0, 0.0, 2.76), (0.13, 0.13, 0.13), 8, 6), "paint_white")
    k.put(shapes.torus((0.0, 0.0, 1.66), 0.42, 0.09, segments=14, sides=6), "awning_green")
    return A.finish()


def deer_lights(spec, palette):
    """A deer drawn with lines of light."""
    A = Asset(spec, palette)
    k = A.k
    glow = spec.get("colour", "bulb_warm")
    grazing = spec.get("grazing", False)

    def line(points, r=0.022):
        k.put(shapes.tube(points, r, segments=4), glow)
    for y in (-0.13, 0.13):
        line([(-0.55, y, 1.02), (-0.2, y, 0.96), (0.2, y, 0.98), (0.46, y, 1.1)])
        line([(-0.55, y, 1.02), (-0.62, y, 0.75), (-0.5, y, 0.45), (-0.56, y, 0.0)])
        line([(0.4, y, 1.08), (0.42, y, 0.6), (0.38, y, 0.0)] if y < 0 else [(0.4, y, 1.08), (0.56, y, 0.62), (0.52, y, 0.0)])
        line([(-0.55, y, 0.8), (-0.1, y, 0.68), (0.4, y, 0.72)])
        for x, lo, up in ((-0.35, 0.74, 0.98), (-0.1, 0.69, 0.96), (0.15, 0.7, 0.98)):
            line([(x, y, lo), (x, y, up)], 0.014)
    head = [(0.46, 0.0, 1.1), (0.78, 0.0, 0.8), (0.88, 0.0, 0.42)] if grazing else [(0.46, 0.0, 1.1), (0.68, 0.0, 1.45), (0.72, 0.0, 1.66)]
    line(head, 0.03)
    hx, _, hz = head[-1]
    nose = (hx + 0.12, 0.0, hz - 0.26) if grazing else (hx + 0.3, 0.0, hz - 0.1)
    line([(hx, 0.0, hz), nose], 0.03)
    if shapes.COARSE != 2:  # from far away nothing is left of a deer, so its nose goes too
        k.put(shapes.ellipsoid(nose, (0.05, 0.05, 0.05), 6, 4), "bulb_red")
    if not grazing:
        for s in (-1.0, 1.0):
            line([(hx, 0.03 * s, hz), (hx - 0.12, 0.2 * s, hz + 0.3), (hx - 0.02, 0.34 * s, hz + 0.56)])
            line([(hx - 0.1, 0.16 * s, hz + 0.24), (hx + 0.14, 0.24 * s, hz + 0.4)], 0.016)
            line([(hx - 0.08, 0.25 * s, hz + 0.4), (hx - 0.26, 0.33 * s, hz + 0.56)], 0.016)
    line([(-0.55, 0.0, 1.02), (-0.68, 0.0, 1.1)], 0.03)
    return A.finish()


def candy_canes(spec, palette):
    """Three candy canes of light beside a garden path."""
    A = Asset(spec, palette)
    k = A.k
    for x in (-1.1, 0.0, 1.1):
        path = [(x, 0.0, 0.12 * i) for i in range(9)] + [(x + 0.2 - 0.2 * math.cos(math.radians(a)), 0.0, 0.96 + 0.2 * math.sin(math.radians(a))) for a in (30.0, 60.0, 90.0, 120.0, 150.0, 180.0, 205.0)]
        for i, (a, c) in enumerate(zip(path, path[1:])):
            k.put(shapes.tube([a, c], 0.055, segments=6), ("bulb_red", "sign_lit")[i % 2])
        k.snow(shapes.ellipsoid((x, 0.0, 0.0), (0.2, 0.2, 0.09), 8, 4))
    return A.finish()


def woodpile(spec, palette):
    A = Asset(spec, palette)
    k = A.k
    r, long = 0.13, 0.9
    for row in range(5):
        for i in range(9 - row % 2):
            x = -1.04 + 0.26 * i + 0.13 * (row % 2)
            with k.b.at(m_translate((x, -0.5 * long + 0.06 * parts.rand(A.seed, 9 * row + i), r + 0.225 * row)), m_rotate("x", -90.0)):
                k.put(shapes.cylinder((0.0, 0.0, 0.0), r, long, segments=7), ("bark_brown", "bark_grey")[(row + 2 * i) % 3 == 0])
                k.put(shapes.lathe([(0.0, -0.014), (0.8 * r, -0.004)], 7, (0.0, 0.0, 0.0), caps=(None, None)), "wood_planks")
    for x in (-1.24, 1.24):
        k.put(cube((x - 0.05, -0.32, 0.0), (x + 0.05, -0.22, 1.35), 0.0, ("-z",)), "wood_brown")
        k.put(cube((x - 0.05, 0.22, 0.0), (x + 0.05, 0.32, 1.35), 0.0, ("-z",)), "wood_brown")
    k.snow(shapes.snow_field(-1.14, 1.14, -0.46, 0.46, 1.14, 0.17, cell=0.25, seed=A.seed))
    return A.finish()


# -- the lake --------------------------------------------------------------------------------------

def _logs(k, block, side, wood):
    """Round logs along a wall, broken off where a door or a window is, their ends crossing at the corners."""
    u0, u1 = block.span(side)
    r, step = 0.13, 0.25
    row = 0
    while (z := r + step * row) < block.z1:
        cuts = sorted((a, c) for a, c, lo, up in block.openings[side] if lo - 0.05 < z < up + 0.05)
        x = u0 - 0.25
        for a, c in cuts + [(u1 + 0.25, None)]:
            if a - x > 0.1:
                with k.b.at(m_translate((x, 0.0, z)), m_rotate("y", 90.0)):
                    k.put(shapes.cylinder((0.0, 0.0, 0.0), r, a - x, segments=7), wood)
            x = c
        row += 1


def cabin(spec, palette):
    """A log cabin with a porch, a stone chimney and warm windows."""
    B = Building(spec, palette)
    k = B.k
    w, d, eave = spec.get("w", 6.4), spec.get("d", 5.0), 2.6
    wood, trim, door = B.colour("wall", "wood_brown"), B.colour("trim", "trim_cream"), B.colour("door", "door_red")
    yf = -d / 2.0 + 1.2  # the porch lies before the front wall
    hut = B.block(-w / 2.0, w / 2.0, yf, d / 2.0 + 0.6, 0.0, eave, wood)
    windows = {"front": [(-2.45, -1.15, 0.85, 2.05), (1.15, 2.45, 0.85, 2.05)], "right": [(-0.65, 0.65, 0.85, 2.05)], "left": [], "back": [(-1.75, -0.55, 0.85, 2.05), (0.55, 1.75, 0.85, 2.05)]}
    for side, rects in windows.items():
        for rect in rects:
            hut.hole(side, *rect)
    hut.hole("front", -0.5, 0.5, 0.05, 2.15)
    B.walls(hut)
    for side in SIDES:
        with B.facade(hut, side):
            _logs(k, hut, side, wood)
            for rect in windows[side]:
                parts.window(k, *rect, B.window_seed(), recess=0.08, bars="cross", sash_swatch=trim, reveal=wood, sill_swatch=trim, lintel="flat", lintel_swatch=trim)
    with B.facade(hut, "front"):
        parts.door(k, -0.5, 0.5, 0.05, 2.15, colour=door, wall=wood, recess=0.08, surround="casing", surround_swatch=trim, wreath_on=True, step=False)
        parts.wall_lantern(k, 0.82, 1.75)
        k.put(cube((-w / 2.0 - 0.1, -1.7, 0.0), (w / 2.0 + 0.1, 0.0, 0.12), 0.01, ("-z", "+y")), "wood_planks")
        k.snow(shapes.snow_field(-w / 2.0, -0.7, -1.68, -0.5, 0.12, 0.08, cell=0.35, seed=B.iseed))
        k.snow(shapes.snow_field(0.7, w / 2.0, -1.68, -0.5, 0.12, 0.08, cell=0.35, seed=B.iseed + 1))
        for x in (-w / 2.0 + 0.1, -1.0, 1.0, w / 2.0 - 0.1):
            k.put(shapes.cylinder((x, -1.55, 0.12), 0.09, eave - 0.45, segments=7, caps=(None, None)), wood)
        for a, c in ((-w / 2.0 + 0.1, -1.0), (1.0, w / 2.0 - 0.1)):
            for z in (0.5, 0.9):
                k.put(shapes.tube([(a, -1.55, z), (c, -1.55, z)], 0.045, segments=5), wood)
        if spec.get("sign"):
            half = letters.text_width(spec["sign"], 0.4) / 2.0 + 0.25
            k.put(cube((-half, -1.86, eave - 0.42), (half, -1.78, eave + 0.24), 0.015), trim)
            k.puts(letters.text_pieces(spec["sign"], 0.0, eave - 0.29, 0.4, depth=0.03, y_face=-1.86), "bulb_red")
    roofs.gable_roof(k, -w / 2.0, w / 2.0, yf - 1.35, d / 2.0 + 0.6, eave - 0.3, 34.0, swatch="shingle_brown", wall=wood, trim=trim, overhang=0.3, gable_over=0.45, seed=B.iseed + 2, lights=["bulb_warm"])
    roofs.chimney(k, w / 2.0 + 0.35, 0.9, 0.8, 0.9, 0.0, 5.4, swatch="granite", cap="limestone", pots=1, seed=B.iseed + 3)
    return B.finish()


def pier_wood(spec, palette):
    """A pier of planks that reaches out over the ice (to -y), with lanterns on its posts."""
    A = Asset(spec, palette)
    k = A.k
    long, half, top = spec.get("length", 15.0), 1.3, 0.12
    y0, y1 = -long / 2.0, long / 2.0
    k.put(cube((-half, y0, top - 0.1), (half, y1, top - 0.02), 0.0), "wood_brown", keep=True)
    planks = int(long / 0.3)
    for i in range(planks):
        y = y0 + long * (i + 0.5) / planks
        k.put(cube((-half - 0.04 * parts.rand(A.seed, i), y - 0.13, top - 0.03), (half + 0.04 * parts.rand(A.seed, i + 99), y + 0.13, top + 0.02), 0.0, ("-z",)), "wood_planks")
    for s in (-1.0, 1.0):
        k.snow(shapes.snow_field(min(s * half, s * 0.62), max(s * half, s * 0.62), y0 + 0.1, y1 - 0.1, top + 0.02, 0.09, cell=0.3, seed=A.seed + int(s)))
    count = int(long / 2.5)
    for i in range(count + 1):
        y = y0 + 0.2 + (long - 0.4) * i / count
        for s in (-1.0, 1.0):
            tall = 2.5 if i % 2 == 0 and s > 0 else 0.85
            k.put(shapes.cylinder((s * (half + 0.05), y, -1.3), 0.09, tall + 1.3, segments=7), "bark_brown")
            k.snow(shapes.ellipsoid((s * (half + 0.05), y, tall), (0.1, 0.1, 0.06), 6, 4))
            if tall > 1.0:
                k.put(shapes.tube([(half + 0.05, y, 2.3), (half - 0.35, y, 2.36)], 0.025, segments=4), IRON)
                k.put(cube((half - 0.45, y - 0.09, 1.95), (half - 0.27, y + 0.09, 2.2), 0.0), "lamp_gold")
                k.put(shapes.pyramid((half - 0.36, y, 2.2), 0.24, 0.13), IRON)
                A.bulb((half - 0.36, y, 2.07))
    for i in range(count):  # a rope from post to post on the side without lanterns
        a, c = y0 + 0.2 + (long - 0.4) * i / count, y0 + 0.2 + (long - 0.4) * (i + 1) / count
        k.put(shapes.tube([(-half - 0.05, a, 0.75), (-half - 0.05, 0.5 * (a + c), 0.55), (-half - 0.05, c, 0.75)], 0.02, segments=4), "paper_brown")
    return A.finish()


def ice_hut(spec, palette):
    """A hut on runners for those who fish through the ice, with a lit window and a stovepipe."""
    B = Building(spec, palette)
    k = B.k
    k.pane = "glass_plain"
    wall, trim = B.colour("wall", "paint_teal"), B.colour("trim", "wood_white")
    hut = B.block(-1.05, 1.05, -0.95, 0.95, 0.16, 2.1, wall)
    hut.hole("right", -0.4, 0.4, 0.95, 1.65)
    B.walls(hut)
    for x in (-0.7, 0.7):
        k.put(cube((x - 0.07, -1.25, 0.0), (x + 0.07, 1.25, 0.16), 0.0, ("-z",)), "wood_brown")
    with B.facade(hut, "front"):
        k.put(cube((-0.4, -0.04, 0.22), (0.4, 0.0, 1.9), 0.0, ("+y",)), trim)
        k.put(cube((-0.34, -0.06, 0.28), (0.34, -0.04, 1.84), 0.0, ("+y",)), B.colour("door", "paint_barn"))
    with B.facade(hut, "right"):
        k.put(shapes.reveal(-0.4, 0.4, 0.95, 1.65, 0.07, parts.WALL_FRAME, "lrtb"), trim)
        k.glass(-0.4, 0.4, 0.95, 1.65, 0.07, B.window_seed())
        k.put(cube((-0.02, 0.02, 0.95), (0.02, 0.07, 1.65), 0.0, ("+y",)), trim)
    under = ((0.0, 0.0, 0.0), (1.0, 0.0, 0.0), (0.0, 0.0, 1.0), (0.0, 1.0, 0.0))
    k.put(shapes.prism([(-1.05, 2.0), (1.05, 2.0), (1.05, 2.29)], 1.9, under), wall)  # the walls go up to the slope of the roof
    roof = [(-1.25, 2.02), (1.25, 2.3), (1.25, 2.4), (-1.25, 2.12)]
    k.put(shapes.prism(roof, 2.2, ((0.0, -1.1, 0.0), (1.0, 0.0, 0.0), (0.0, 0.0, 1.0), (0.0, 1.0, 0.0)), centered=False), trim)
    k.snow(shapes.loft([[(-1.27, y, 2.1) if x < 0 else (1.27, y, 2.38) for x, y in ((-1, -1.12), (1, -1.12), (1, 1.12), (-1, 1.12))],
                        [(-1.2, y, 2.28) if x < 0 else (1.2, y, 2.55) for x, y in ((-1, -1.05), (1, -1.05), (1, 1.05), (-1, 1.05))]], caps=(None, "flat")))
    k.put(shapes.cylinder((0.6, 0.4, 2.3), 0.07, 0.9, segments=7), IRON)
    k.put(shapes.cone((0.6, 0.4, 3.22), 0.13, 0.12, segments=7), IRON)
    k.b.mesh.extras.setdefault("smoke", []).append([0.6, 0.4, 3.4])
    k.put(shapes.lathe([(0.0, 0.012), (0.26, 0.012)], 12, (1.9, -0.6, 0.0), caps=(None, None)), "midnight_navy")  # the hole, a stool and a rod beside it
    k.snow(shapes.torus((1.9, -0.6, 0.02), 0.32, 0.07, segments=12, sides=5))
    k.put(shapes.cylinder((1.9, 0.25, 0.3), 0.18, 0.05, segments=9), "wood_planks")
    for x, y, _ in _around(3, 0.12, 30.0):
        k.put(shapes.tube([(1.9 + x, 0.25 + y, 0.3), (1.9 + 1.5 * x, 0.25 + 1.5 * y, 0.0)], 0.018, segments=4), "wood_brown")
    k.put(shapes.tube([(1.75, 0.05, 0.02), (1.9, -0.3, 0.55), (1.92, -0.58, 0.7)], 0.012, segments=3), "wood_brown")
    return B.finish()


def boat(spec, palette):
    """A rowing boat, turned over for the winter and covered with snow."""
    A = Asset(spec, palette)
    k = A.k
    rings, snow = [], []
    for i in range(9):
        t = -1.0 + 0.25 * i
        wide, high = 0.68 * max(0.06, 1.0 - abs(t) ** 2.6), 0.55 * max(0.3, 1.0 - 0.5 * abs(t) ** 3)
        arc = [(math.cos(a), math.sin(a)) for a in (math.pi * j / 8 for j in range(9))]
        rings.append([(1.75 * t, wide * c, 0.12 + high * s) for c, s in arc])
        snow.append([(1.75 * t * 0.96, 0.8 * wide * c, 0.12 + high * (0.28 + 0.82 * s) + 0.02) for c, s in arc])
    k.put(shapes.loft(rings, closed=False), spec.get("colour", "paint_sky"), keep=True)
    k.snow(shapes.loft(snow, closed=False))
    for s in (-1.0, 1.0):
        k.put(shapes.tube([(p[0], s * abs(p[1]) + 0.01 * s, p[2]) for p in (ring[0] for ring in rings)], 0.035, segments=5), "wood_white")
        k.put(cube((1.73 * s - 0.04, -0.05, 0.1), (1.73 * s + 0.04, 0.05, 0.4), 0.0), "wood_white")  # stem and stern
    for x in (-0.8, 0.8):
        k.put(cube((x - 0.08, -0.55, 0.0), (x + 0.08, 0.55, 0.14), 0.0, ("-z",)), "bark_brown")
    return A.finish()


def lantern_post(spec, palette):
    """A lantern on a wooden post, for the path round the lake."""
    A = Asset(spec, palette)
    k = A.k
    k.put(cube((-0.07, -0.07, 0.0), (0.07, 0.07, 2.35), 0.01, ("-z",)), "wood_brown", keep=True)
    k.put(cube((-0.05, -0.62, 2.1), (0.05, 0.07, 2.2), 0.0), "wood_brown")
    beam(k, (0.0, -0.04, 1.75), (0.0, -0.38, 2.12), X, 0.06, 0.06, "wood_brown")
    k.snow(shapes.ellipsoid((0.0, 0.0, 2.35), (0.1, 0.1, 0.07), 7, 4))
    k.put(cube((-0.11, -0.63, 1.62), (0.11, -0.41, 1.94), 0.0), "lamp_gold", keep=True)
    for x in (-0.11, 0.11):
        for y in (-0.63, -0.41):
            k.put(cube((x - 0.015, y - 0.015, 1.6), (x + 0.015, y + 0.015, 1.95), 0.0), IRON)
    k.put(shapes.pyramid((0.0, -0.52, 1.94), 0.32, 0.17), IRON)
    k.put(cube((-0.13, -0.65, 1.58), (0.13, -0.39, 1.62), 0.0), IRON)
    k.snow(shapes.lathe([(0.21, 0.0), (0.18, 0.05), (0.0, 0.2)], 4, (0.0, -0.52, 1.96), phase=math.radians(45.0)))
    A.bulb((0.0, -0.52, 1.78))
    return A.finish()
