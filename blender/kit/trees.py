"""Fractal trees for streets and parks: one rule, applied again and again, splits every branch into
smaller branches (trunk, limbs, branches, twigs), each thinner and shorter than its parent.

- grow(species, seed) makes only the skeleton: a list of Branch objects. Tests check it on its own.
- tree() turns a skeleton into geometry: tapered bark with roots at the foot, snow lying along the
  upper side of every branch (thicker where the branch lies flatter) and a drift round its foot; the
  bark shader adds snow blown onto one side of the trunk (src/world/surfaces.ts). Options: an iron
  tree guard, a stake, or lights wound round trunk and limbs.
- fir() uses the same idea for conifers: tiers of boughs, each bough split into fingers of needles
  under a quilt of snow, over ragged dark inner foliage; options for coloured lights and a star.
- shrub() is a many-stemmed little fractal holding cushions of snow.

Blender space, standing at the origin. Everything is seeded, so the cloud and Blender agree.
"""

import math

from . import parts, shapes
from .mesh import Builder, Mesh, Piece, newell_normal, v_add, v_cross, v_len, v_norm, v_scale, v_sub
from .shapes import box_between as cube

UP = (0.0, 0.0, 1.0)
GOLDEN = math.pi * (3.0 - math.sqrt(5.0))

# trunk, radius: clear trunk height and its radius. limb, limbs, limb_angle: length, number and angle
# from the trunk (degrees) of the first limbs; first: how far up the trunk they start; lead: length of
# the topmost one against the others. levels: how many times the rule is applied. split, angle, ratio:
# how many children a tip gets, their angle and their length against the parent. leader: how much of
# that angle the first child keeps (it carries on almost straight). shoots: extra side branches per
# level. thin: how much thinner side branches are. wobble: how crooked. lift: + reaches up, - weeps.
# spread: how strongly branches turn away from the middle of the crown, towards the light.
SPECIES = {
    "street": dict(trunk=1.95, radius=0.09, limb=1.16, limbs=6, limb_angle=(24, 42), levels=6, split=(2, 3), angle=(22, 36),
                   ratio=0.76, leader=0.4, shoots=(0, 1, 1, 0, 0), wobble=0.075, lift=0.06, spread=0.08, thin=0.68, first=0.84, lead=1.04),
    "plane": dict(trunk=2.6, radius=0.15, limb=1.7, limbs=6, limb_angle=(30, 50), levels=6, split=(2, 3), angle=(24, 40),
                  ratio=0.76, leader=0.45, shoots=(0, 1, 1, 0, 0), wobble=0.09, lift=0.05, spread=0.09, thin=0.66, first=0.82, lead=1.0),
    "oak": dict(trunk=1.8, radius=0.3, limb=2.15, limbs=7, limb_angle=(42, 66), levels=6, split=(2, 3), angle=(28, 46),
                ratio=0.73, leader=0.5, shoots=(0, 1, 1, 0, 0), wobble=0.13, lift=0.08, spread=0.1, thin=0.56, first=0.76, lead=0.78),
    "maple": dict(trunk=1.6, radius=0.17, limb=1.62, limbs=8, limb_angle=(24, 52), levels=6, split=(2, 3), angle=(22, 38),
                  ratio=0.75, leader=0.4, shoots=(0, 1, 0, 0, 0), wobble=0.075, lift=0.05, spread=0.09, thin=0.62, first=0.76, lead=1.0),
    "birch": dict(trunk=4.5, radius=0.085, limb=0.9, limbs=7, limb_angle=(26, 42), levels=5, split=(2, 2), angle=(18, 32),
                  ratio=0.76, leader=0.4, shoots=(0, 1, 0, 0, 0), wobble=0.06, lift=-0.04, spread=0.05, thin=0.5, first=0.46, lead=1.1),
    "sapling": dict(trunk=1.35, radius=0.034, limb=0.7, limbs=5, limb_angle=(26, 44), levels=5, split=(2, 2), angle=(22, 36),
                    ratio=0.72, leader=0.35, shoots=(0, 1, 0, 0), wobble=0.07, lift=0.07, spread=0.1, thin=0.74, first=0.7, lead=1.1),
    "shrub": dict(trunk=0.0, radius=0.022, limb=0.5, limbs=11, limb_angle=(12, 64), levels=5, split=(2, 2), angle=(22, 40),
                  ratio=0.7, leader=0.35, shoots=(0, 0, 0, 0), wobble=0.11, lift=0.05, spread=0.1, thin=0.76, first=1.0, lead=1.0),
}
THINNEST = 0.011  # twigs start no thinner than this, or they would vanish at miniature scale


class Dice:
    """A deterministic stream of random numbers."""

    def __init__(self, seed):
        self.seed, self.count = int(seed), 0

    def __call__(self, lo=0.0, hi=1.0):
        self.count += 1
        return lo + (hi - lo) * (0.5 + 0.5 * shapes._hash(self.seed, self.count))


class Branch:
    """One branch of the skeleton: its path and radii, its level (0 = trunk) and its parent's index.
    tip: it does not split any further."""
    __slots__ = ("level", "parent", "points", "radii", "tip")

    def __init__(self, level, parent, points, radii, tip=False):
        self.level, self.parent, self.points, self.radii, self.tip = level, parent, points, radii, tip

    @property
    def length(self):
        return sum(v_len(v_sub(b, a)) for a, b in zip(self.points[:-1], self.points[1:]))

    def at(self, t):
        """(point, radius) at a fraction t of the path."""
        x = min(1.0, max(0.0, t)) * (len(self.points) - 1)
        i = min(int(x), len(self.points) - 2)
        f = x - i
        a, b = self.points[i], self.points[i + 1]
        return tuple(p + (q - p) * f for p, q in zip(a, b)), self.radii[i] + (self.radii[i + 1] - self.radii[i]) * f

    def heading(self, t):
        """The direction of the path at t, smoothed across its bends."""
        e = 0.3 / (len(self.points) - 1)
        return v_norm(v_sub(self.at(t + e)[0], self.at(t - e)[0]))


def _turned(direction, angle, azimuth):
    """`direction` tilted by `angle` towards `azimuth` (both radians) round itself."""
    helper = UP if abs(direction[2]) < 0.95 else (1.0, 0.0, 0.0)
    a = v_norm(v_cross(direction, helper))
    b = v_cross(direction, a)
    side = v_add(v_scale(a, math.cos(azimuth)), v_scale(b, math.sin(azimuth)))
    return v_norm(v_add(v_scale(direction, math.cos(angle)), v_scale(side, math.sin(angle))))


def grow(species, seed, scale=1.0, lean=(0.0, 0.0), start=(0.0, 0.0, 0.0)):
    """The branching skeleton: every tip above the last level splits by the same rule."""
    s = SPECIES[species]
    dice = Dice(seed)
    out = []
    last = s["levels"] - 1

    def path(origin, direction, length, r0, level):
        segments = 4 if level == 1 else (3 if level == 2 else (2 if level == 3 and level < last else 1))
        points, radii, d = [origin], [r0], direction
        bend = s["wobble"] * (1.0 + 0.3 * level)
        curl = [dice(-bend, bend) for _ in range(3)]  # a steady curve, with a little jitter on top
        r1 = 0.0 if level == last else max(THINNEST * scale, r0 * 0.8)
        for i in range(1, segments + 1):
            push = [c + dice(-bend, bend) * 0.7 for c in curl]
            d = v_norm((d[0] + push[0], d[1] + push[1], d[2] + push[2] + s["lift"]))
            if s["lift"] > 0.0 and d[2] < -0.2:
                d = v_norm((d[0], d[1], -0.2))
            points.append(v_add(points[-1], v_scale(d, length / segments)))
            radii.append(r0 + (r1 - r0) * i / segments)
        return points, radii, d

    def outward(p, direction):
        """Branches grow away from the middle of the crown, where there is light."""
        x, y = p[0] - start[0], p[1] - start[1]
        d = math.hypot(x, y)
        if d < 1e-6:
            return direction
        return v_norm((direction[0] + s["spread"] * x / d, direction[1] + s["spread"] * y / d, direction[2]))

    def split(parent, origin, direction, length, radius, level):
        """The fractal rule: one tip becomes two or three smaller branches."""
        count = int(round(dice(s["split"][0] - 0.49, s["split"][1] + 0.49)))
        turn = dice(0.0, 2.0 * math.pi)
        root = v_sub(origin, v_scale(direction, 0.6 * radius))  # start inside the parent, so no gap opens
        for n in range(count):
            leads = n == 0
            angle = math.radians(dice(*s["angle"])) * (s["leader"] if leads else 1.0)
            azimuth = turn + 2.0 * math.pi * n / count + dice(-0.4, 0.4)
            child = outward(origin, _turned(direction, angle, azimuth))
            branch(parent, root, child, length * s["ratio"] * dice(0.84, 1.12) * (1.06 if leads else 0.96),
                   radius * (0.94 if leads else s["thin"] + 0.12), level)

    def branch(parent, origin, direction, length, radius, level):
        radius = max(THINNEST * scale, radius)
        points, radii, end = path(origin, direction, length, radius, level)
        me = Branch(level, parent, points, radii, tip=level == last)
        out.append(me)
        index = len(out) - 1
        if me.tip:
            return
        split(index, points[-1], end, length, radii[-1], level + 1)
        for _ in range(s["shoots"][level]):
            origin2, r2 = me.at(dice(0.42, 0.8))
            side = outward(origin2, _turned(end, math.radians(dice(38, 58)), dice(0.0, 2.0 * math.pi)))
            if side[2] < 0.05:
                side = v_norm((side[0], side[1], abs(side[2]) + 0.1))
            branch(index, origin2, side, length * s["ratio"] * dice(0.62, 0.85), r2 * 0.55, level + 1)

    trunk_h, r, limb, n = s["trunk"] * scale, s["radius"] * scale, s["limb"] * scale, s["limbs"]
    turn = dice(0.0, 2.0 * math.pi)
    lo, hi = s["limb_angle"]
    if trunk_h <= 0.0:  # many stems from the ground: the "trunk" is only a stub below the snow
        out.append(Branch(0, -1, [v_sub(start, (0.0, 0.0, 0.05)), v_add(start, (0.0, 0.0, 0.02))], [r * 2.2, r * 2.0]))
        for i in range(n):
            angle = math.radians(lo + (hi - lo) * ((i + 0.5) / n) ** 0.7)
            direction = _turned(UP, angle, turn + GOLDEN * i + dice(-0.2, 0.2))
            branch(0, start, direction, limb * dice(0.88, 1.06), r, 1)
        return out
    # The trunk flares at its foot and sways a little; limbs leave it round its upper part.
    points, radii = [start], [r * 1.5]
    heading = v_norm((lean[0], lean[1], 1.0))
    for z, wide in ((0.06, 1.18), (0.18, 1.0), (0.5, 0.93), (0.78, 0.87), (1.0, 0.8)):
        sway = (dice(-0.02, 0.02) * trunk_h * z, dice(-0.02, 0.02) * trunk_h * z, 0.0)
        points.append(v_add(v_add(start, v_scale(heading, trunk_h * z / heading[2])), sway))
        radii.append(r * wide)
    trunk = Branch(0, -1, points, radii)
    out.append(trunk)
    for i in range(n):
        t = 1.0 if i == 0 else s["first"] + (0.98 - s["first"]) * (n - 1 - i) / max(1, n - 2)
        origin, here = trunk.at(t)
        angle = math.radians(dice(lo, hi)) * (0.2 if i == 0 else 1.0)
        direction = _turned(heading, angle, turn + GOLDEN * i + dice(-0.2, 0.2))
        reach = s["lead"] if i == 0 else dice(0.88, 1.06)
        if i == 0:
            origin = v_sub(origin, v_scale(heading, 0.6 * here))
        branch(0, origin, direction, limb * reach, here * (0.88 if i == 0 else s["thin"] * 0.92), 1)
    return out


# -- bark ----------------------------------------------------------------------------------------

def _trunk(k, b, swatch, seed):
    """The trunk: round above, spreading into a few roots at its foot."""
    thick = b.radii[2]
    sides = 12 if thick > 0.12 else (9 if thick > 0.06 else 6)
    dice = Dice(seed)
    roots = [dice(0.6, 1.4) if j % 3 == 0 else 0.0 for j in range(sides)]
    flare = (0.42, 0.26, 0.08) if thick > 0.12 else (0.0, 0.0, 0.0)
    rings = []
    for i, (p, r) in enumerate(zip(b.points, b.radii)):
        d = b.heading(i / (len(b.points) - 1.0))
        a = v_norm(v_sub((1.0, 0.0, 0.0), v_scale(d, d[0])))
        c = v_cross(d, a)
        row = []
        for j in range(sides):
            u = 2.0 * math.pi * j / sides
            wide = r * (1.0 + (flare[i] * roots[j] if i < 3 else 0.0))
            row.append(v_add(p, v_add(v_scale(a, wide * math.cos(u)), v_scale(c, wide * math.sin(u)))))
        rings.append(row)
    k.put(shapes.loft(rings, closed=True), swatch)


def _bark(k, skeleton, seed, bark, twig, thin):
    """Every branch as a tapered tube; branches thinner than `thin` take the twig colour."""
    for i, b in enumerate(skeleton):
        r = b.radii[0]
        swatch = bark if r >= thin else twig
        if b.level == 0:
            _trunk(k, b, swatch, seed + i)
        else:
            sides = min((12, 8, 6, 5, 4, 3)[min(b.level, 5)], 9 if r > 0.13 else (7 if r > 0.06 else (5 if r > 0.032 else 4)))
            k.put(shapes.tube(b.points, r, segments=sides, caps=(None, None), radii=b.radii), swatch)
        if b.radii[-1] > (0.035 if b.level < 2 else 0.07):  # a knuckle where thick branches part, so the joint reads as wood
            r = b.radii[-1] * 1.05
            k.put(shapes.ellipsoid(b.points[-1], (r, r, r), 7 if r > 0.1 else 6, 4), swatch)


# -- snow ----------------------------------------------------------------------------------------

def snow_on(b, thickness, faces, seed):
    """Snow lying along the upper side of a branch: an open strip a little wider than the branch,
    lumpy, thicker where the branch lies flatter and gone where it stands up; the dark end of a twig
    pokes out of it. Returns None when the branch is too steep to hold any."""
    segments = len(b.points) - 1
    if b.tip:
        stations = (0.0, 0.4, 0.76)
    elif segments == 1:
        stations = (0.0, 0.5, 1.0)
    else:
        stations = [i / (2.0 * segments) for i in range(2 * segments + 1)]
    rows, covers = [], []
    for i, t in enumerate(stations):
        p, r = b.at(t)
        d = b.heading(t)
        n = v_sub(UP, v_scale(d, d[2]))
        flat = v_len(n)
        if flat < 1e-3:
            return None
        n = v_scale(n, 1.0 / flat)
        side = v_cross(d, n)
        cover = shapes._smoothstep(0.26, 0.7, flat)
        covers.append(cover)
        depth = thickness * cover * (0.85 + 0.4 * shapes.noise1(seed, 1.7 * i + 0.4))
        if b.tip:
            depth *= (0.8, 1.0, 0.7)[i]
        elif i == 0:
            depth *= 0.4  # it starts inside the parent branch
        reach = math.radians(82.0) * math.sqrt(cover) * (0.7 if i == 0 else 1.0)
        r *= 0.88 + 0.14 * min(1.0, cover / 0.3)  # where hardly any snow holds, it sinks into the bark
        over = min(0.4 * depth, 0.5 * r + 0.004)  # it overhangs the bark a little on both sides
        row = []
        for j in range(faces + 1):
            a = -reach + 2.0 * reach * j / faces
            edge = j in (0, faces)
            up = math.cos(a) * r + (0.0 if edge else depth * (0.5 + 0.5 * math.cos(a)))
            row.append(v_add(p, v_add(v_scale(n, up), v_scale(side, math.sin(a) * (r + over)))))
        rows.append(row)
    # Keep the stretch that holds snow, with one bare station each side where it runs out.
    snowy = [i for i, cover in enumerate(covers) if cover > 0.12]
    if not snowy:
        return None
    first, final = max(0, snowy[0] - 1), min(len(rows) - 1, snowy[-1] + 1)
    end = None
    if covers[-1] > 0.12:  # the far end rounds off over the tip or the next fork
        p, r = b.at(stations[-1])
        end = v_add(p, v_add(v_scale(b.heading(1.0), 0.35 * thickness if b.tip else r), v_scale(UP, r + 0.15 * thickness)))
    return shapes.loft(rows[first:final + 1], closed=False, caps=(None, end))


SNOW_DEPTH = (0.0, 0.075, 0.064, 0.052, 0.042, 0.034, 0.03)  # on the branches of each level


def _snow(k, skeleton, scale, seed, amount=1.0):
    size = amount * (0.6 + 0.4 * scale)
    for i, b in enumerate(skeleton):
        if b.level == 0:
            continue
        faces = 4 if b.level <= 2 else (3 if b.radii[0] > 0.04 else 2)
        strip = snow_on(b, SNOW_DEPTH[min(b.level, 6)] * size, faces, seed + i)
        if strip is not None:
            k.snow(strip)


def _cushion(k, p, radii, seed, segments=8):
    """A soft uneven lump of snow."""
    k.snow(shapes.ellipsoid(p, radii, segments, 4, bump=lambda u, v: 1.0 + 0.16 * shapes.noise2(seed, u * 1.2, v * 1.3)))


def _crotch_snow(k, skeleton, b, index, seed):
    """A cushion of snow where several limbs part at the top of a thick trunk."""
    top, r = b.points[-1], b.radii[-1]
    if r > 0.1 and sum(1 for c in skeleton if c.parent == index and math.dist(c.points[0], top) < 3.2 * r) >= 3:
        _cushion(k, (top[0], top[1], top[2] + 0.45 * r), (1.75 * r, 1.75 * r, 0.95 * r), seed + 9)


def _drift(k, radius, height, seed):
    """A soft round drift at the foot of a tree, running out to nothing along a wavy edge."""
    segments = 28
    dice, rings = Dice(seed), []
    waves = [(n, size, dice(0.0, 2.0 * math.pi)) for n, size in ((2, 0.09), (3, 0.07), (5, 0.03))]
    for x in (1.0, 0.9, 0.64, 0.36, 0.13):
        ring = []
        for j in range(segments):
            a = 2.0 * math.pi * j / segments
            c, s = math.cos(a), math.sin(a)
            wavy = 1.0 + x * sum(size * math.sin(n * a + phase) for n, size, phase in waves)
            z = height * (1.0 - x ** 1.8) * (1.0 + 0.3 * shapes.noise2(seed + 4, 3.0 + 2.2 * x * c, 3.0 + 2.2 * x * s))
            ring.append((radius * x * wavy * c, radius * x * wavy * s, -0.012 if x == 1.0 else z))
        rings.append(ring)
    k.snow(shapes.loft(rings, closed=True, caps=(None, (0.0, 0.0, height))))


# -- street furniture round a tree ---------------------------------------------------------------

def _guard(k, half=0.68, height=0.5, seed=1):
    """A low iron tree guard round a street tree's pit, with snow on its rails and in the pit."""
    iron = "iron_black"
    corners = [(-half, -half), (half, -half), (half, half), (-half, half)]
    for x, y in corners:
        k.put(cube((x - 0.025, y - 0.025, 0.0), (x + 0.025, y + 0.025, height + 0.06), 0.0, ("-z",)), iron)
        k.put(shapes.pyramid((x, y, height + 0.06), 0.07, 0.05), iron)
    for (ax, ay), (bx, by) in zip(corners, corners[1:] + corners[:1]):
        lo, hi = (min(ax, bx), min(ay, by)), (max(ax, bx), max(ay, by))
        along_x = abs(bx - ax) > abs(by - ay)
        ends = ("-x", "+x") if along_x else ("-y", "+y")
        for z in (0.1, height - 0.05):
            k.put(cube((lo[0] - (0.0 if along_x else 0.012), lo[1] - (0.012 if along_x else 0.0), z),
                       (hi[0] + (0.0 if along_x else 0.012), hi[1] + (0.012 if along_x else 0.0), z + 0.024), 0.0, ends), iron)
        for j in range(1, 7):
            t = j / 7.0
            x, y = ax + (bx - ax) * t, ay + (by - ay) * t
            k.put(cube((x - 0.009, y - 0.009, 0.1), (x + 0.009, y + 0.009, height), 0.0, ("-z",)), iron)
        d = v_norm((bx - ax, by - ay, 0.0))
        path = [(ax + d[0] * 0.05, ay + d[1] * 0.05, height - 0.026), (bx - d[0] * 0.05, by - d[1] * 0.05, height - 0.026)]
        k.snow(shapes.snow_ridge(path, (d[1], -d[0], 0.0), 0.02, 0.022, 0.03, droop=0.004, seed=seed + int(ax * 10), sides=4, step=0.45))
    k.put(shapes.quad((-half, -half, 0.004), (half, -half, 0.004), (half, half, 0.004), (-half, half, 0.004)), "boot_brown")

    def well(x, y):
        return 0.55 + 0.45 * shapes._smoothstep(0.1, 0.4, math.hypot(x, y))

    k.snow(shapes.snow_field(-half + 0.02, half - 0.02, -half + 0.02, half - 0.02, 0.0, 0.15, cell=0.26, seed=seed, noise=0.35, scale=0.6,
                             shape=well, edges={"-x": "soft", "+x": "soft", "-y": "soft", "+y": "soft"}, edge_width=0.2))


def _bulb(k, p, colour, size=1.0):
    k.put(shapes.ellipsoid(p, (0.027 * size, 0.027 * size, 0.035 * size), 4, 3), colour)


def _wound_lights(k, skeleton, colours, scale):
    """Fairy lights wound round the trunk and the bigger limbs, in a spiral. On top of a limb they lie
    on its snow."""
    count = 0
    for b in skeleton:
        if b.level > 2:
            continue
        first = 0.1 if b.level == 0 else 0.04
        n = int(b.length * (0.98 - first) / (0.12 if b.level == 0 else 0.16))
        for j in range(n):
            t = first + (0.98 - first) * (j + 0.5) / n
            (p, r), d = b.at(t), b.heading(t)
            out = _turned(d, math.pi / 2.0, GOLDEN * (b.level + 1) + j * 2.15)
            flat = math.hypot(d[0], d[1])
            snow = 1.1 * SNOW_DEPTH[b.level] * scale * shapes._smoothstep(0.26, 0.7, flat) * max(0.0, out[2])
            _bulb(k, v_add(p, v_scale(out, r + snow + 0.026)), colours[count % len(colours)], 1.4)
            count += 1


# -- broadleaf trees and shrubs ------------------------------------------------------------------

def _start(spec, palette):
    mesh = Mesh(spec["id"], ["M_Palette", "M_Snow"])
    b = Builder(mesh, palette)
    b.paint("bark_brown")
    return mesh, parts.Kit(b), int(float(spec["seed"]) * 10007)


def tree(spec, palette):
    """A leafless winter tree. spec: species, scale, stems, bark, twig, thin, snow, guard, stake, lights."""
    mesh, k, seed = _start(spec, palette)
    scale = float(spec.get("scale", 1.0))
    stems = int(spec.get("stems", 1))
    skeleton = []
    for n in range(stems):
        lean, foot, size = (0.0, 0.0), (0.0, 0.0, 0.0), scale
        if stems > 1:  # a clump: the stems lean apart from a shared foot
            a = 2.0 * math.pi * n / stems + 0.6
            lean, foot = (0.17 * math.cos(a), 0.17 * math.sin(a)), (0.13 * scale * math.cos(a), 0.13 * scale * math.sin(a), 0.0)
            size = scale * (1.0 - 0.1 * n)
        part, shift = grow(spec["species"], seed + 211 * n, size, lean=lean, start=foot), len(skeleton)
        for b in part:
            b.parent = b.parent + shift if b.parent >= 0 else -1
        skeleton += part
    bark = spec.get("bark", "bark_brown")
    _bark(k, skeleton, seed, bark, spec.get("twig", bark), float(spec.get("thin", 0.0)))
    _snow(k, skeleton, scale, seed, float(spec.get("snow", 1.0)))
    for i, b in enumerate(skeleton):
        if b.level == 0:
            _crotch_snow(k, skeleton, b, i, seed + 13 * i)
    if spec.get("guard"):
        _guard(k, seed=seed + 5)
    else:
        r = SPECIES[spec["species"]]["radius"] * scale
        _drift(k, max(0.5, r * 4.4 + 0.25 * stems), 0.12 + 0.2 * r, seed + 5)
    if spec.get("stake"):
        h = 1.25
        k.put(shapes.cylinder((0.2, 0.02, 0.0), 0.028, h, segments=6, caps=(None, "flat")), "wood_brown")
        k.put(cube((0.0, -0.012, h - 0.14), (0.2, 0.012, h - 0.09), 0.0, ("-x", "+x")), "rubber")
        k.snow(shapes.ellipsoid((0.2, 0.02, h + 0.005), (0.036, 0.036, 0.02), 6, 3))
    if spec.get("lights"):
        _wound_lights(k, skeleton, spec["lights"], scale)
    mesh.check()
    return mesh


def shrub(spec, palette):
    """A leafless bush: many little stems splitting from the ground, holding cushions of snow."""
    mesh, k, seed = _start(spec, palette)
    scale = float(spec.get("scale", 1.0))
    skeleton = grow("shrub", seed, scale)
    bark = spec.get("bark", "bark_brown")
    _bark(k, skeleton[1:], seed, bark, bark, 0.0)
    _snow(k, skeleton, scale, seed, 1.0)
    dice = Dice(seed + 9)
    forks = [b.points[-1] for b in skeleton if b.level == 1]
    middle = tuple(sum(p[i] for p in forks) / len(forks) for i in range(3))
    _cushion(k, (middle[0], middle[1], middle[2] - 0.02 * scale), (0.3 * scale, 0.28 * scale, 0.17 * scale), seed, 9)
    for i, p in enumerate(forks[1::2]):
        r = scale * dice(0.14, 0.2)
        _cushion(k, tuple(m + (q - m) * 0.8 for m, q in zip(middle, p)), (r, 0.95 * r, 0.55 * r), seed + i + 1, 9)
    _drift(k, 0.62 * scale, 0.14, seed + 5)
    mesh.check()
    return mesh


# -- conifers ------------------------------------------------------------------------------------

def _underside(rows):
    """The flat underside of a bough. A separate piece, so its shade does not darken the needles above."""
    piece = Piece()
    edges = [(piece.add_point(row[0]), piece.add_point(row[-1])) for row in rows[:-1]]
    tip = piece.add_point(rows[-1][0])
    faces = [(a[0], a[1], b[1], b[0]) for a, b in zip(edges[:-1], edges[1:])] + [(edges[-1][0], edges[-1][1], tip)]
    for ids in faces:
        n = newell_normal([piece.points[i] for i in ids])
        if n[2] > 0.0:
            ids, n = tuple(reversed(ids)), v_scale(n, -1.0)
        piece.add_face(ids, [v_norm(n)] * len(ids))
    return piece


def _star(k, centre, size, depth):
    """A five-pointed star with a raised middle, front and back, so its facets catch the light."""
    x, y, z = centre
    outline = [(x + u, y, z + v) for u, v in shapes.star_outline(5, size, 0.45 * size)]
    k.put(shapes.loft([[(x, y - depth, z)] * 10, outline, [(x, y + depth, z)] * 10], closed=True, smooth=False), "star_gold")


def _bough(k, root, azimuth, length, width, lift, droop, fingers, scale, seed, green):
    """One fir bough: a rib that rises, then sags under its snow, fringed with fingers of needles (its
    side branchlets) and covered by a quilt of snow that leaves the green fingertips showing.
    Returns the fingertips, for lights."""
    out = (math.cos(azimuth), math.sin(azimuth), 0.0)
    across = (-math.sin(azimuth), math.cos(azimuth), 0.0)
    dice = Dice(seed)
    body = 0.03 * scale + 0.022 * length
    snow = 0.05 * scale + 0.012 * length

    def rib(t):
        return v_add(root, v_add(v_scale(out, length * t), (0.0, 0.0, length * (lift * t - droop * t * t))))

    def upward(t):
        slope = lift - 2.0 * droop * t
        return v_norm((-out[0] * slope, -out[1] * slope, 1.0))

    # Stations along the rib: (t on the rib, t of the edge, half-width left and right, is a finger).
    step = 0.76 / fingers
    stations = [(0.0, 0.0, 0.3 * width, 0.3 * width, False)]
    for j in range(fingers):
        t = 0.13 + step * j
        w = width * 1.25 * min(1.0, 0.68 + t) * (1.0 - t) ** 0.6
        left, right = w * dice(0.82, 1.12), w * dice(0.82, 1.12)
        reach = min(0.95, t + 0.45 * w / length)
        stations.append((t, reach, left, right, True))
        stations.append((t + 0.55 * step, max(t + 0.8 * step, reach + 0.01), 0.44 * w, 0.44 * w, False))
    needles, quilt, tips = [], [], []
    for i, (t, edge, left, right, finger) in enumerate(stations):
        n = upward(t)
        high = body * (1.0 - 0.65 * t)
        top = v_add(rib(t), v_scale(n, high))
        sag = dice(0.24, 0.42)
        l = v_add(rib(edge), v_add(v_scale(across, -left), (0.0, 0.0, -sag * left)))
        r = v_add(rib(edge), v_add(v_scale(across, right), (0.0, 0.0, -sag * right)))
        needles.append([l, top, r])
        if finger:
            tips += [l, r]
        reach = 0.72 if finger else 0.94
        deep = snow * (1.0 - 0.35 * t) * (0.85 + 0.35 * shapes.noise1(seed, 1.3 * i))
        half = v_scale(n, 0.88 * deep)
        quilt.append([
            v_add(top, v_add(v_scale(v_sub(l, top), reach), v_scale(n, 0.006))),
            v_add(v_add(top, v_scale(v_sub(l, top), 0.52 * reach)), half),
            v_add(top, v_scale(n, deep)),
            v_add(v_add(top, v_scale(v_sub(r, top), 0.52 * reach)), half),
            v_add(top, v_add(v_scale(v_sub(r, top), reach), v_scale(n, 0.006))),
        ])
    needles.append([rib(1.0)] * 3)
    quilt.append([v_add(rib(0.93), v_scale(upward(0.93), body * 0.35 + 0.3 * snow))] * 5)
    k.put(shapes.loft(needles, closed=False), green)
    k.put(_underside(needles), green)
    k.snow(shapes.loft(quilt, closed=False))
    return tips + [rib(1.0)]


def _foliage(k, z, radius, drop, rise, neck_radius, seed, swatch):
    """One tier of the dark inner foliage: a ragged cone that hides the trunk behind the boughs."""
    points = 8
    dice = Dice(seed)
    turn = dice(0.0, 2.0 * math.pi)
    hem, middle, neck = [], [], []
    for j in range(2 * points):
        a = turn + math.pi * j / points
        c, s, long = math.cos(a), math.sin(a), j % 2 == 0
        r = radius * (1.0 if long else 0.7) * dice(0.88, 1.12)
        hem.append((r * c, r * s, z - drop * (1.0 if long else 0.65) * dice(0.85, 1.15)))
        r = (0.55 * neck_radius + 0.45 * radius) * (0.82 if long else 1.16) * dice(0.92, 1.08)
        middle.append((r * c, r * s, z + 0.4 * rise + (0.0 if long else -0.14 * rise)))
        neck.append((neck_radius * c, neck_radius * s, z + rise))
    k.put(shapes.loft([hem, middle, neck], closed=True, caps=((0.0, 0.0, z - 0.25 * drop), None)), swatch)


def fir(spec, palette):
    """A snowy conifer: tiers of sagging boughs, each split into fingers, shorter towards the top.
    spec: height, radius, tiers, boughs (in the lowest tier), greens, lights (colours), star."""
    mesh, k, seed = _start(spec, palette)
    height, radius = float(spec["height"]), float(spec["radius"])
    tiers, most = int(spec["tiers"]), int(spec["boughs"])
    skirt = max(0.11 * height, 0.42 * radius)
    scale = min(1.6, 0.45 + 0.13 * height)
    greens = spec.get("greens", ["fir_green", "fir_light"])
    dice = Dice(seed)
    trunk_r = 0.02 * height + 0.02
    k.put(shapes.tube([(0.0, 0.0, 0.0), (0.0, 0.0, 0.08 * height), (0.0, 0.0, 0.9 * height)], trunk_r, segments=7,
                      caps=(None, None), radii=[trunk_r * 1.35, trunk_r, 0.012]), spec.get("bark", "bark_brown"))
    ends = []
    turn = dice(0.0, 2.0 * math.pi)
    levels = []  # (height, bough length) of each tier: wide apart below, close together at the top
    for i in range(tiers):
        x = i / (tiers - 0.3)
        levels.append((skirt + (0.93 * height - skirt) * (1.0 - (1.0 - x) ** 1.32), radius * (0.93 * (1.0 - x) ** 0.92 + 0.07)))
    levels.append((0.95 * height, 0.05 * radius))
    for i, (z, length) in enumerate(levels[:-1]):
        x = i / (tiers - 0.3)
        count = max(5, int(round(most * (1.0 - 0.45 * x))))
        fingers = 5 if length > 1.1 else (4 if length > 0.7 else (3 if length > 0.35 else 2))
        lift, droop = 0.02 + 0.7 * x * x, 0.4 - 0.08 * x
        _foliage(k, z, 0.62 * length, 0.3 * length, levels[i + 1][0] - z + 0.02, 0.3 * levels[i + 1][1], seed + 900 + i, "fir_core")
        turn += math.pi / count + dice(-0.1, 0.1)
        for b in range(count):
            a = turn + 2.0 * math.pi * b / count + dice(-0.1, 0.1)
            start = (0.06 * length * math.cos(a), 0.06 * length * math.sin(a), z + dice(-0.16, 0.16) * (levels[i + 1][0] - z))
            ends += _bough(k, start, a, length * dice(0.9, 1.08), 0.37 * length, lift + dice(-0.05, 0.05), droop, fingers, scale,
                           seed + 101 * i + 7 * b, greens[(i + b) % len(greens)])
    # The leader: a slim green tip above a few short sprays.
    for b in range(4):
        _bough(k, (0.0, 0.0, 0.935 * height), turn + 0.5 * math.pi * b + 0.4, 0.035 * height + 0.04, 0.016 * height + 0.016, 0.75, 0.4, 2, 0.4 * scale,
               seed + 700 + b, greens[b % len(greens)])
    k.put(shapes.lathe([(0.03 * scale, 0.0), (0.02 * scale, 0.04 * height), (0.0, 0.085 * height)], 6, (0.0, 0.0, 0.93 * height)), greens[0])
    if spec.get("star"):
        size = 0.13 * scale + 0.07
        _star(k, (0.0, 0.0, 1.012 * height + 0.35 * size), size, 0.3 * size)
    if spec.get("lights"):
        placed = []
        for p in sorted(ends, key=lambda q: (round(q[2], 2), q)):
            if all(math.dist(p, q) > 0.24 for q in placed):
                placed.append(p)
        for i, p in enumerate(placed):
            _bulb(k, (p[0], p[1], p[2] + 0.012), spec["lights"][i % len(spec["lights"])], 1.25)
    _drift(k, 0.55 * radius + 0.3, 0.1 + 0.05 * scale, seed + 5)
    mesh.check()
    return mesh
