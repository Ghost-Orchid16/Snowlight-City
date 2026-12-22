"""Street pieces, each its own asset for placing on the map later: lamp posts, pavement and road
modules, street furniture, festive lights and a snowman.

Levels: the pavement top is z = 0 (buildings stand there); the road surface is z = -0.15, behind a
granite kerb. Pavement and road modules run along x; their road side faces -y. Lamps carry an
MK_bulb marker at each light (for light pools and glow). Roads carry no snow: the browser's
snow-depth system (SPEC 6) draws and clears it.
"""

import math

from . import letters, parts, shapes
from .mesh import Builder, Mesh, m_rotate, m_translate
from .shapes import box_between as cube

IRON = "iron_black"
ROAD = -0.15


class Asset:
    def __init__(self, spec, palette):
        self.spec = spec
        self.seed = int(float(spec.get("seed", 0.5)) * 10007)
        self.mesh = Mesh(spec["id"], ["M_Palette", "M_Snow"])
        self.b = Builder(self.mesh, palette)
        self.b.attribute("_WINDOW", "FLOAT2", (0.0, 0.0))
        self.b.uv_layer("UVWindow", (0.0, 0.0))
        self.b.paint("concrete")
        self.k = parts.Kit(self.b)
        self.markers = []

    def bulb(self, location):
        self.markers.append({"type": "bulb", "location": tuple(location)})

    def finish(self):
        self.mesh.check()
        return self.mesh, self.markers


# -- lamp posts ----------------------------------------------------------------------------------

def _post_base(k, swatch=IRON):
    base = [(0.21, 0.0), (0.21, 0.08), (0.17, 0.14), (0.15, 0.42), (0.12, 0.5), (0.1, 0.62), (0.085, 0.68)]
    k.put(shapes.lathe(base, 8, (0.0, 0.0, 0.0), phase=math.radians(22.5), caps=(None, None)), swatch)
    k.snow(shapes.lathe([(0.23, 0.1), (0.17, 0.17), (0.12, 0.19)], 8, (0.0, 0.0, 0.0), phase=math.radians(22.5), caps=(None, None)))


def streetlight_classic(spec, palette):
    A = Asset(spec, palette)
    k = A.k
    _post_base(k)
    k.put(shapes.lathe([(0.075, 0.0), (0.06, 2.75)], 10, (0.0, 0.0, 0.68), caps=(None, None)), IRON)
    for z in (1.4, 2.9):
        k.put(shapes.torus((0.0, 0.0, z), 0.07, 0.018, segments=10, sides=4), IRON)
    k.put(cube((-0.3, -0.025, 2.95), (0.3, 0.025, 3.0), 0.0), IRON)  # ladder rest
    k.put(shapes.lathe([(0.06, 0.0), (0.12, 0.12), (0.13, 0.18)], 10, (0.0, 0.0, 3.43), caps=(None, "flat")), IRON)
    globe = [(0.11, 0.0), (0.19, 0.12), (0.21, 0.28), (0.17, 0.46), (0.07, 0.6), (0.0, 0.63)]
    k.put(shapes.lathe(globe, 12, (0.0, 0.0, 3.61)), "lamp_gold")
    k.put(shapes.lathe([(0.09, 0.0), (0.1, 0.05), (0.03, 0.18), (0.0, 0.2)], 10, (0.0, 0.0, 4.2)), IRON)
    k.put(shapes.ellipsoid((0.0, 0.0, 4.43), (0.035, 0.035, 0.035), 6, 4), IRON)
    k.snow(shapes.lathe([(0.12, 0.0), (0.09, 0.04), (0.0, 0.07)], 10, (0.0, 0.0, 4.25), caps=(None, None)))
    k.snow(shapes.lathe([(0.15, 0.36), (0.08, 0.53), (0.0, 0.58)], 12, (0.0, 0.0, 3.61), caps=(None, None)))
    A.bulb((0.0, 0.0, 3.86))
    if spec.get("wreath"):
        parts.wreath(k, 0.0, -0.09, 2.45, 0.85)
    if spec.get("banner"):
        colour = spec["banner"]
        k.put(cube((0.06, -0.02, 2.0), (0.62, 0.02, 2.04), 0.0), IRON)
        k.put(cube((0.06, -0.02, 3.0), (0.62, 0.02, 3.04), 0.0), IRON)
        k.put(cube((0.08, -0.012, 2.04), (0.6, 0.012, 3.0), 0.0), colour)
        k.puts(letters.text_pieces("NOEL" if spec.get("seed", 0) > 0.5 else "JOY", 0.34, 2.4, 0.15, depth=0.01, y_face=-0.012), "paint_white")
    return A.finish()


def streetlight_twin(spec, palette):
    A = Asset(spec, palette)
    k = A.k
    _post_base(k)
    k.put(shapes.lathe([(0.08, 0.0), (0.06, 3.3)], 10, (0.0, 0.0, 0.68), caps=(None, None)), IRON)
    k.put(shapes.ellipsoid((0.0, 0.0, 4.05), (0.07, 0.07, 0.09), 8, 5), IRON)
    for s in (-1.0, 1.0):
        arm = [(0.0, 0.0, 3.75)] + [(s * (0.45 - 0.45 * math.cos(a)), 0.0, 3.75 + 0.45 * math.sin(a)) for a in [math.pi * i / 6 for i in range(1, 7)]]
        k.put(shapes.tube(arm, 0.028, segments=5), IRON)
        lx = s * 0.9
        k.put(shapes.tube([(lx, 0.0, 3.76), (lx, 0.0, 3.7)], 0.015, segments=4), IRON)
        k.put(cube((lx - 0.13, -0.13, 3.25), (lx + 0.13, 0.13, 3.62), 0.0), "lamp_gold")
        for cx in (-0.12, 0.12):
            for cy in (-0.12, 0.12):
                k.put(cube((lx + cx - 0.015, cy - 0.015, 3.25), (lx + cx + 0.015, cy + 0.015, 3.62), 0.0, ("-z", "+z")), IRON)
        k.put(cube((lx - 0.15, -0.15, 3.2), (lx + 0.15, 0.15, 3.25), 0.0), IRON)
        k.put(shapes.pyramid((lx, 0.0, 3.62), 0.42, 0.16), IRON)
        k.snow(shapes.lathe([(0.16, 0.02), (0.0, 0.12)], 4, (lx, 0.0, 3.66), phase=math.radians(45.0)))
        A.bulb((lx, 0.0, 3.43))
    return A.finish()


def streetlight_cobra(spec, palette):
    A = Asset(spec, palette)
    k = A.k
    k.put(cube((-0.2, -0.2, 0.0), (0.2, 0.2, 0.3), 0.02, ("-z",)), "concrete_light")
    k.put(shapes.lathe([(0.11, 0.0), (0.06, 7.6)], 10, (0.0, 0.0, 0.3), caps=(None, "flat")), "steel")
    arm = [(0.0, 0.0, 7.2), (0.0, -0.6, 7.55), (0.0, -1.6, 7.75), (0.0, -2.3, 7.75)]
    k.put(shapes.tube(arm, 0.045, segments=6), "steel")
    k.put(shapes.ellipsoid((0.0, -2.65, 7.72), (0.24, 0.48, 0.13), 10, 6), "steel")
    k.put(shapes.ellipsoid((0.0, -2.68, 7.63), (0.17, 0.34, 0.05), 10, 4), "lamp_gold")
    k.snow(shapes.ellipsoid((0.0, -2.62, 7.82), (0.18, 0.38, 0.05), 8, 4))
    A.bulb((0.0, -2.68, 7.6))
    return A.finish()


# -- pavement and road ---------------------------------------------------------------------------

def _kerb(k, x0, x1, y, seed):
    k.put(cube((x0, y - 0.15, ROAD - 0.02), (x1, y + 0.15, 0.0), 0.025, ("-z",)), "granite")


def pavement_straight(spec, palette):
    A = Asset(spec, palette)
    k = A.k
    L, D = spec.get("length", 4.0), spec.get("depth", 3.6)
    x0, x1, y0, y1 = -L / 2.0, L / 2.0, -D / 2.0, D / 2.0
    k.put(cube((x0, y0 + 0.3, ROAD), (x1, y1, -0.02), 0.0, ("-z", "-x", "+x")), "concrete")
    cols, rows = 2, 2
    for i in range(cols):
        for j in range(rows):
            a = x0 + L * i / cols
            c = y0 + 0.3 + (D - 0.3) * j / rows
            k.put(cube((a + 0.008, c + 0.008, -0.03), (a + L / cols - 0.008, c + (D - 0.3) / rows - 0.008, 0.0), 0.01, ("-z",)), "concrete_light")
    _kerb(k, x0, x1, y0 + 0.15, A.seed)

    def shovelled(x, y):
        t = (y - y0) / D
        return 0.12 + 0.88 * (math.exp(-((t - 0.1) / 0.1) ** 2) + math.exp(-((t - 0.97) / 0.06) ** 2))

    k.snow(shapes.snow_field(x0, x1, y0 + 0.02, y1, 0.0, 0.16, cell=0.35, seed=A.seed, noise=0.4, shape=shovelled,
                             edges={"-x": "open", "+x": "open", "-y": "soft", "+y": "open"}, edge_width=0.15))
    return A.finish()


def pavement_corner(spec, palette):
    A = Asset(spec, palette)
    k = A.k
    S = spec.get("size", 3.6)
    R = 1.6
    h = S / 2.0
    cx, cy = -h + R, -h + R
    arc_pts = [(cx + R * math.cos(a), cy + R * math.sin(a)) for a in [math.pi + (math.pi / 2) * i / 8 for i in range(9)]]
    outline = [(h, h), (-h, h)] + arc_pts + [(h, -h)]
    frame = ((0.0, 0.0, ROAD), (1.0, 0.0, 0.0), (0.0, 1.0, 0.0), (0.0, 0.0, 1.0))
    k.put(shapes.prism(outline, -ROAD, frame, centered=False, caps=(False, True)), "concrete_light")
    # Kerb stones round the arc and along both straight edges.
    for (ax, ay), (bx, by) in zip(arc_pts[:-1], arc_pts[1:]):
        mx, my = (ax + bx) / 2.0, (ay + by) / 2.0
        ang = math.degrees(math.atan2(by - ay, bx - ax))
        length = math.hypot(bx - ax, by - ay)
        with k.b.at(m_translate((mx, my, 0.0)), m_rotate("z", ang)):
            k.put(cube((-length / 2.0 - 0.01, -0.15, ROAD - 0.02), (length / 2.0 + 0.01, 0.15, 0.0), 0.02, ("-z",)), "granite")
    k.put(cube((-h + R, -h, ROAD - 0.02), (h, -h + 0.3, 0.0), 0.02, ("-z",)), "granite")
    k.put(cube((-h, -h + R, ROAD - 0.02), (-h + 0.3, h, 0.0), 0.02, ("-z",)), "granite")
    k.snow(shapes.snow_field(-h + 0.3, h, -h + 0.3, h, 0.0, 0.1, cell=0.35, seed=A.seed, noise=0.45,
                             shape=lambda x, y: 1.0 if math.hypot(x - cx, y - cy) < R - 0.15 or (x > cx or y > cy) else 0.0,
                             skip=lambda x, y: x < cx and y < cy and math.hypot(x - cx, y - cy) > R - 0.2))
    return A.finish()


def road(spec, palette):
    """A road module along x: asphalt at z = -0.15, a double yellow centre line, and optionally a
    crosswalk (white bars) or a plain intersection square."""
    A = Asset(spec, palette)
    k = A.k
    L, W = spec.get("length", 8.0), spec.get("width", 7.2)
    kind = spec.get("kind", "straight")
    x0, x1, y0, y1 = -L / 2.0, L / 2.0, -W / 2.0, W / 2.0
    k.put(cube((x0, y0, ROAD - 0.15), (x1, y1, ROAD), 0.0, ("-z", "-x", "+x", "-y", "+y")), "asphalt")
    if kind == "straight":
        for yl in (-0.1, 0.1):
            k.put(cube((x0, yl - 0.05, ROAD), (x1, yl + 0.05, ROAD + 0.004), 0.0, ("-z", "-x", "+x")), "road_line_yellow")
    elif kind == "crosswalk":
        n = int(W / 1.0)
        for i in range(n):
            yc = y0 + W * (i + 0.5) / n
            k.put(cube((x0 + 0.5, yc - 0.28, ROAD), (x1 - 0.5, yc + 0.28, ROAD + 0.004), 0.0, ("-z",)), "road_line_white")
    else:
        k.put(shapes.cylinder((0.0, 0.0, ROAD), 0.32, 0.012, segments=12), IRON)
        for xs in (x0 + 0.3, x1 - 0.6):
            k.put(cube((xs, y0 + 0.2, ROAD), (xs + 0.3, -0.25, ROAD + 0.004), 0.0, ("-z",)), "road_line_white")
    return A.finish()


# -- street furniture ----------------------------------------------------------------------------

def hydrant(spec, palette):
    A = Asset(spec, palette)
    k = A.k
    red = spec.get("colour", "fire_red")
    k.put(shapes.lathe([(0.16, 0.0), (0.16, 0.06), (0.12, 0.09), (0.12, 0.52), (0.14, 0.56), (0.14, 0.6), (0.12, 0.62)], 12), red)
    k.put(shapes.lathe([(0.12, 0.0), (0.1, 0.1), (0.05, 0.16), (0.0, 0.18)], 12, (0.0, 0.0, 0.62)), red)
    k.put(shapes.lathe([(0.03, 0.0), (0.03, 0.06), (0.0, 0.07)], 6, (0.0, 0.0, 0.79)), "steel")
    for ax, ay, r in ((-1.0, 0.0, 0.05), (1.0, 0.0, 0.05), (0.0, -1.0, 0.065)):
        with k.b.at(m_translate((ax * 0.12, ay * 0.12, 0.42)), m_rotate("y" if ax else "x", 90.0 * (ax if ax else -ay))):
            k.put(shapes.cylinder((0.0, 0.0, 0.0), r, 0.1, segments=8), red)
            k.put(shapes.cylinder((0.0, 0.0, 0.1), r + 0.012, 0.03, segments=6), "steel")
    k.snow(shapes.lathe([(0.12, 0.0), (0.08, 0.06), (0.0, 0.09)], 12, (0.0, 0.0, 0.76), caps=(None, None)))
    return A.finish()


def mailbox(spec, palette):
    A = Asset(spec, palette)
    k = A.k
    blue = spec.get("colour", "mailbox_blue")
    for sx in (-0.22, 0.22):
        for sy in (-0.2, 0.2):
            k.put(cube((sx - 0.03, sy - 0.03, 0.0), (sx + 0.03, sy + 0.03, 0.3), 0.0, ("-z",)), blue)
    k.put(cube((-0.27, -0.25, 0.3), (0.27, 0.25, 1.0), 0.02), blue)
    top = [(-0.25, 0.0)] + [(0.25 * math.cos(math.pi - math.pi * i / 8), 0.18 * math.sin(math.pi * i / 8)) for i in range(1, 8)] + [(0.25, 0.0)]
    k.put(shapes.prism(top, 0.54, ((0.0, 0.0, 1.0), (0.0, 1.0, 0.0), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0)), smooth_angle=40.0), blue)
    k.put(cube((-0.16, -0.27, 0.9), (0.16, -0.25, 0.96), 0.0, ("+y",)), IRON)
    k.put(cube((-0.12, -0.26, 0.55), (0.12, -0.25, 0.7), 0.0, ("+y",)), "paint_white")
    snow = [(-0.24, 0.01)] + [(0.24 * math.cos(math.pi - math.pi * i / 8), 0.18 * math.sin(math.pi * i / 8) + 0.01 + 0.07 * math.sin(math.pi * i / 8) ** 2) for i in range(1, 8)] + [(0.24, 0.01)]
    k.snow(shapes.prism(snow, 0.52, ((0.0, 0.0, 1.0), (0.0, 1.0, 0.0), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0)), smooth_angle=50.0))
    return A.finish()


def bench(spec, palette):
    A = Asset(spec, palette)
    k = A.k
    L = spec.get("length", 1.8)
    for x in (-L / 2.0 + 0.1, L / 2.0 - 0.1):
        k.put(cube((x - 0.03, -0.25, 0.0), (x + 0.03, -0.19, 0.45), 0.0, ("-z",)), IRON)
        k.put(cube((x - 0.03, 0.17, 0.0), (x + 0.03, 0.23, 0.9), 0.0, ("-z",)), IRON)
        k.put(cube((x - 0.03, -0.27, 0.4), (x + 0.03, 0.2, 0.45), 0.0), IRON)
        k.put(cube((x - 0.03, -0.3, 0.6), (x + 0.03, -0.24, 0.64), 0.0), IRON)
    for i, yc in enumerate((-0.2, -0.07, 0.06)):
        k.put(cube((-L / 2.0, yc - 0.055, 0.45), (L / 2.0, yc + 0.055, 0.49), 0.006), "wood_brown")
    for zc in (0.62, 0.78):
        k.put(cube((-L / 2.0, 0.16, zc - 0.05), (L / 2.0, 0.2, zc + 0.05), 0.006), "wood_brown")
    k.snow(shapes.snow_field(-L / 2.0 + 0.02, L / 2.0 - 0.02, -0.25, 0.11, 0.49, 0.07, cell=0.15, seed=A.seed))
    k.snow(shapes.snow_sill(-L / 2.0 + 0.02, L / 2.0 - 0.02, 0.2, 0.16, 0.83, 0.04, droop=0.01, seed=A.seed + 1, sides=4, step=0.4))
    return A.finish()


def traffic_light(spec, palette):
    A = Asset(spec, palette)
    k = A.k
    pole = spec.get("colour", "steel")
    k.put(cube((-0.22, -0.22, 0.0), (0.22, 0.22, 0.25), 0.02, ("-z",)), "concrete_light")
    k.put(shapes.lathe([(0.13, 0.0), (0.09, 6.2)], 10, (0.0, 0.0, 0.25), caps=(None, "flat")), pole)
    reach = spec.get("reach", 5.0)
    k.put(shapes.tube([(0.0, 0.0, 5.9), (0.0, -reach, 6.0)], 0.06, segments=6), pole)
    k.put(shapes.tube([(0.0, 0.0, 5.2), (0.0, -1.6, 5.95)], 0.03, segments=4), pole)
    for yh in (-reach + 0.4, -reach * 0.55):
        k.put(cube((-0.17, yh - 0.15, 4.75), (0.17, yh + 0.15, 5.9), 0.025), IRON)
        for i, colour in enumerate(("bulb_red", "bulb_gold", "bulb_green")):
            zc = 5.65 - i * 0.37
            with k.b.at(m_translate((0.0, yh - 0.15, zc)), m_rotate("x", 90.0)):
                k.put(shapes.cylinder((0.0, 0.0, 0.0), 0.12, 0.02, segments=10), colour)
            k.put(cube((-0.14, yh - 0.36, zc + 0.1), (0.14, yh - 0.15, zc + 0.14), 0.0, ("+y",)), IRON)
        k.snow(shapes.snow_field(-0.16, 0.16, yh - 0.14, yh + 0.14, 5.9, 0.07, cell=0.15, seed=A.seed + int(yh * 10)))
    k.put(cube((-0.02, -2.6, 6.08), (0.02, -1.2, 6.42), 0.0), "sign_green")
    with k.b.at(m_translate((-0.02, -1.9, 0.0)), m_rotate("z", -90.0)):
        k.puts(letters.text_pieces(spec.get("sign", "MAPLE ST"), 0.0, 6.16, 0.17, depth=0.006, y_face=0.0), "paint_white")
    with k.b.at(m_translate((0.02, -1.9, 0.0)), m_rotate("z", 90.0)):
        k.puts(letters.text_pieces(spec.get("sign", "MAPLE ST"), 0.0, 6.16, 0.17, depth=0.006, y_face=0.0), "paint_white")
    k.put(cube((0.09, -0.16, 2.4), (0.33, 0.16, 2.85), 0.015), IRON)
    k.put(cube((0.33, -0.12, 2.45), (0.34, 0.12, 2.8), 0.0), "bulb_warm")
    return A.finish()


def stop_sign(spec, palette):
    A = Asset(spec, palette)
    k = A.k
    k.put(cube((-0.03, -0.03, 0.0), (0.03, 0.03, 2.2), 0.0, ("-z",)), "steel")
    oct8 = [(0.38 * math.cos(math.radians(22.5 + 45 * i)), 2.45 + 0.38 * math.sin(math.radians(22.5 + 45 * i))) for i in range(8)]
    k.put(parts.plate(oct8, -0.06, -0.03, back=True), "paint_white")
    inner = [(0.34 * math.cos(math.radians(22.5 + 45 * i)), 2.45 + 0.34 * math.sin(math.radians(22.5 + 45 * i))) for i in range(8)]
    k.put(parts.plate(inner, -0.065, -0.06), "fire_red")
    k.puts(letters.text_pieces("STOP", 0.0, 2.37, 0.16, depth=0.006, y_face=-0.065), "paint_white")
    k.snow(shapes.snow_sill(-0.15, 0.15, -0.03, -0.07, 2.8, 0.04, droop=0.01, seed=A.seed, sides=4, step=0.3))
    return A.finish()


def street_sign(spec, palette):
    A = Asset(spec, palette)
    k = A.k
    k.put(cube((-0.03, -0.03, 0.0), (0.03, 0.03, 3.1), 0.0, ("-z",)), "steel")
    names = spec.get("names", ["MAPLE ST", "PINE AVE"])
    for i, name in enumerate(names[:2]):
        z = 2.65 + i * 0.26
        with k.b.at(m_translate((0.0, 0.0, 0.0)), m_rotate("z", 90.0 * i)):
            k.put(cube((-0.75, -0.012, z), (0.75, 0.012, z + 0.2), 0.0), "sign_green")
            for side in (-1.0, 1.0):
                with k.b.at(m_rotate("z", 0.0 if side < 0 else 180.0)):
                    k.puts(letters.text_pieces(name, 0.0, z + 0.04, 0.12, depth=0.004, y_face=-0.012), "paint_white")
            k.snow(shapes.snow_sill(-0.74, 0.74, 0.012, -0.012, z + 0.2, 0.025, droop=0.0, seed=A.seed + i, sides=4, step=0.4))
    k.snow(shapes.ellipsoid((0.0, 0.0, 3.13), (0.05, 0.05, 0.03), 6, 3))
    return A.finish()


def trash_can(spec, palette):
    A = Asset(spec, palette)
    k = A.k
    green = spec.get("colour", "sign_green")
    k.put(shapes.lathe([(0.24, 0.0), (0.27, 0.85), (0.28, 0.88)], 12, caps=("flat", None)), green)
    k.put(shapes.lathe([(0.29, 0.0), (0.27, 0.05), (0.12, 0.12), (0.0, 0.14)], 12, (0.0, 0.0, 0.88)), green)
    for z in (0.15, 0.7):
        k.put(shapes.torus((0.0, 0.0, z), 0.25, 0.015, segments=12, sides=4), IRON)
    k.snow(shapes.lathe([(0.27, 0.0), (0.14, 0.09), (0.0, 0.12)], 12, (0.0, 0.0, 0.98), caps=(None, None)))
    return A.finish()


def snowman(spec, palette):
    A = Asset(spec, palette)
    k = A.k
    lumpy = lambda i, j: 1.0 + 0.04 * shapes.noise2(A.seed, i * 1.3, j * 1.1)
    for z, r in ((0.38, 0.42), (0.98, 0.31), (1.44, 0.22)):
        k.snow(shapes.ellipsoid((0.0, 0.0, z), (r, r, r * 0.95), 14, 9, bump=lumpy))
    for x in (-0.07, 0.07):
        k.put(shapes.ellipsoid((x, -0.19, 1.5), (0.025, 0.02, 0.025), 6, 4), IRON)
    k.put(shapes.lathe([(0.03, 0.0), (0.0, 0.18)], 8, (0.0, 0.0, 0.0)).transformed(((1.0, 0.0, 0.0, 0.0), (0.0, 0.0, -1.0, -0.2), (0.0, 1.0, 0.0, 1.44))), "plough_orange")
    for z in (0.82, 0.98, 1.14):
        k.put(shapes.ellipsoid((0.0, -0.3 + 0.02 * (z - 0.98) ** 2, z), (0.025, 0.02, 0.025), 6, 4), IRON)
    k.put(shapes.torus((0.0, 0.0, 1.24), 0.18, 0.05, segments=14, sides=6), spec.get("scarf", "awning_red"))
    k.put(shapes.tube([(0.1, -0.12, 1.22), (0.14, -0.2, 1.05), (0.15, -0.22, 0.92)], 0.045, segments=5), spec.get("scarf", "awning_red"))
    for s in (-1.0, 1.0):
        k.put(shapes.tube([(s * 0.28, 0.0, 1.0), (s * 0.55, 0.0, 1.2), (s * 0.68, -0.02, 1.36)], 0.018, segments=4), "bark_brown")
        k.put(shapes.tube([(s * 0.55, 0.0, 1.2), (s * 0.66, 0.02, 1.16)], 0.012, segments=4), "bark_brown")
    k.put(shapes.cylinder((0.0, 0.0, 1.6), 0.21, 0.03, segments=12), IRON)
    k.put(shapes.cylinder((0.0, 0.0, 1.63), 0.14, 0.24, segments=12), IRON)
    k.put(shapes.cylinder((0.0, 0.0, 1.66), 0.145, 0.05, segments=12, caps=(None, None)), "awning_red")
    k.snow(shapes.ellipsoid((0.0, 0.0, 1.88), (0.12, 0.12, 0.03), 8, 3))
    return A.finish()


# -- festive lights ------------------------------------------------------------------------------

def garland_span(spec, palette):
    """A garland across a street, between two anchors (x = -L/2 and L/2, at height h): evergreen
    swags with bows and warm bulbs. Hang it from facing buildings on the map."""
    A = Asset(spec, palette)
    k = A.k
    L, h = spec.get("length", 12.0), spec.get("height", 5.5)
    sag = 0.9
    n = 28
    pts = []
    for i in range(n + 1):
        t = i / float(n)
        pts.append((-L / 2.0 + L * t, 0.0, h - sag * 4.0 * t * (1.0 - t)))
    radii = [0.09 + 0.025 * shapes.noise1(A.seed, i * 0.9) for i in range(n + 1)]
    k.put(shapes.tube(pts, 0.09, segments=6, radii=radii), "garland_green")
    for i in range(3, n - 1, 5):
        x, y, z = pts[i]
        with k.b.using(swatch="awning_red"):
            for s in (-1.0, 1.0):
                k.b.add(shapes.ellipsoid((x + s * 0.09, -0.1, z - 0.03), (0.09, 0.03, 0.06), 6, 4))
            k.b.add(shapes.tube([(x, -0.1, z - 0.05), (x - 0.05, -0.1, z - 0.3)], 0.02, segments=4))
            k.b.add(shapes.tube([(x, -0.1, z - 0.05), (x + 0.06, -0.1, z - 0.28)], 0.02, segments=4))
    for i in range(1, n):
        if i % 5 == 3:
            continue
        x, y, z = pts[i]
        k.put(shapes.ellipsoid((x, 0.0, z - 0.13), (0.035, 0.035, 0.05), 4, 3), spec.get("bulb", "bulb_warm"))
    k.snow(shapes.tube([(p[0], p[1], p[2] + 0.08) for p in pts[1:-1]], 0.05, segments=5))
    for x in (-L / 2.0, L / 2.0):
        k.put(cube((x - 0.05, -0.05, h - 0.1), (x + 0.05, 0.05, h + 0.1), 0.0), IRON)
    return A.finish()


def string_lights_span(spec, palette):
    A = Asset(spec, palette)
    k = A.k
    L, h = spec.get("length", 10.0), spec.get("height", 4.0)
    count = parts.string_lights(k, [(-L / 2.0, 0.0, h), (L / 2.0, 0.0, h)], spec.get("bulbs", ["bulb_red", "bulb_green", "bulb_gold", "bulb_blue"]),
                                sag=0.6, spacing=0.3, seed=A.seed)
    for x in (-L / 2.0, L / 2.0):
        k.put(cube((x - 0.04, -0.04, h - 0.08), (x + 0.04, 0.04, h + 0.08), 0.0), IRON)
    return A.finish()


def wall_lantern(spec, palette):
    A = Asset(spec, palette)
    parts.wall_lantern(A.k, 0.0, 0.0)
    A.bulb((0.0, -0.165, 0.0))
    return A.finish()
