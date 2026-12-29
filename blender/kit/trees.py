"""Fractal trees for streets and parks: one rule, applied again and again, splits every branch into
smaller branches (trunk, limbs, branches, twigs), each thinner and shorter than its parent.

- grow(species, seed) makes only the skeleton: a list of Branch objects. Tests check it on its own.
- tree() turns a skeleton into geometry: tapered bark with roots at the foot, snow lying along the
  upper side of every branch (thicker where the branch lies flatter) and a drift round its foot; the
  bark shader adds snow blown onto one side of the trunk (src/world/surfaces.ts). The finest twigs are
  cut-out sprays (kit/masks.py). Options: an iron tree guard, a stake, or lights wound round trunk and limbs.
- fir() uses the same idea for conifers: tiers of boughs, each a cut-out frond of needles under a
  quilt of snow, over ragged dark inner foliage; options for coloured lights and a star.
- shrub() is a many-stemmed little fractal holding cushions of snow.

spec["far"] builds the light version for seeing the city from afar: the same skeleton and outline, with
trunk and limbs as geometry and everything finer on a few large cut-out cards.

Blender space, standing at the origin. Everything is seeded, so the cloud and Blender agree.
"""

import math

from . import masks, parts, shapes
from .mesh import Builder, Mesh, Piece, newell_normal, v_add, v_cross, v_dot, v_len, v_norm, v_scale, v_sub
from .shapes import box_between as cube

UP = (0.0, 0.0, 1.0)
GOLDEN = math.pi * (3.0 - math.sqrt(5.0))

# trunk, radius: clear trunk height and its radius. limb, limbs, limb_angle: length, number and angle
# from the trunk (degrees) of the first limbs; first: how far up the trunk they start; lead: length of
# the topmost one against the others. levels: how many times the rule is applied. split, angle, ratio:
# how many children a tip gets, their angle and their length against the parent. leader: how much of
# that angle the first child keeps (it carries on almost straight). shoots: extra side branches per
# level. thin: how much thinner side branches are. wobble: how crooked. lift: + reaches up, - weeps.
# spread: how strongly branches turn away from the middle of the crown, towards the light. twigs: the
# cut-out shape of its finest twigs.
SPECIES = {
    "street": dict(trunk=1.95, radius=0.09, limb=1.16, limbs=6, limb_angle=(24, 42), levels=6, split=(2, 3), angle=(22, 36),
                   ratio=0.76, leader=0.4, shoots=(0, 1, 1, 0, 0), wobble=0.075, lift=0.06, spread=0.08, thin=0.68, first=0.84, lead=1.04, twigs="twig_open"),
    "plane": dict(trunk=2.6, radius=0.15, limb=1.7, limbs=6, limb_angle=(30, 50), levels=6, split=(2, 3), angle=(24, 40),
                  ratio=0.76, leader=0.45, shoots=(0, 1, 1, 0, 0), wobble=0.09, lift=0.05, spread=0.09, thin=0.66, first=0.82, lead=1.0, twigs="twig_crooked"),
    "oak": dict(trunk=1.8, radius=0.3, limb=2.15, limbs=7, limb_angle=(42, 66), levels=6, split=(2, 3), angle=(28, 46),
                ratio=0.73, leader=0.5, shoots=(0, 1, 1, 0, 0), wobble=0.13, lift=0.08, spread=0.1, thin=0.56, first=0.76, lead=0.78, twigs="twig_crooked"),
    "maple": dict(trunk=1.6, radius=0.17, limb=1.62, limbs=8, limb_angle=(24, 52), levels=6, split=(2, 3), angle=(22, 38),
                  ratio=0.75, leader=0.4, shoots=(0, 1, 0, 0, 0), wobble=0.075, lift=0.05, spread=0.09, thin=0.62, first=0.76, lead=1.0, twigs="twig_open"),
    "birch": dict(trunk=4.5, radius=0.085, limb=0.9, limbs=7, limb_angle=(26, 42), levels=5, split=(2, 2), angle=(18, 32),
                  ratio=0.76, leader=0.4, shoots=(0, 1, 0, 0, 0), wobble=0.06, lift=-0.04, spread=0.05, thin=0.5, first=0.46, lead=1.1, twigs="twig_fine"),
    "sapling": dict(trunk=1.35, radius=0.034, limb=0.7, limbs=5, limb_angle=(26, 44), levels=5, split=(2, 2), angle=(22, 36),
                    ratio=0.72, leader=0.35, shoots=(0, 1, 0, 0), wobble=0.07, lift=0.07, spread=0.1, thin=0.74, first=0.7, lead=1.1, twigs="twig_fine"),
    "shrub": dict(trunk=0.0, radius=0.022, limb=0.5, limbs=11, limb_angle=(12, 64), levels=5, split=(2, 2), angle=(22, 40),
                  ratio=0.7, leader=0.35, shoots=(0, 0, 0, 0), wobble=0.11, lift=0.05, spread=0.1, thin=0.76, first=1.0, lead=1.0, twigs="twig_fine"),
}
THINNEST = 0.011  # twigs start no thinner than this, or they would vanish at miniature scale
THIN_TIP = 0.02  # tips up to this radius are cut-out twigs only; thicker ones keep some wood of their own


class Dice:
    """A deterministic stream of random numbers."""

    def __init__(self, seed):
        self.seed, self.count = int(seed), 0

    def __call__(self, lo=0.0, hi=1.0):
        self.count += 1
        return lo + (hi - lo) * (0.5 + 0.5 * shapes._hash(self.seed, self.count))


class Branch:
    """One branch of the skeleton: its path and radii, its level (0 = trunk) and its parent's index.
    tip: it does not split any further. fades: it runs out into cut-out twigs (see _taper)."""
    __slots__ = ("level", "parent", "points", "radii", "tip", "fades")

    def __init__(self, level, parent, points, radii, tip=False):
        self.level, self.parent, self.points, self.radii, self.tip, self.fades = level, parent, points, radii, tip, False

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


def _is_twig(b, scale):
    """A tip so thin that a cut-out spray stands for all of it."""
    return b.tip and b.radii[0] <= THIN_TIP * scale


def _taper(skeleton, scale):
    """Wood that ends in cut-out twigs thins out towards them, and so does the snow on it."""
    forks = {}
    for b in skeleton:
        if b.parent >= 0:
            forks.setdefault(b.parent, []).append(_is_twig(b, scale))
    for i, twigs in forks.items():
        b = skeleton[i]
        if b.level > 0 and all(twigs):
            b.fades = True
            last = len(b.radii) - 1
            b.radii = [r * (1.0 - 0.55 * (n / last) ** 1.5) for n, r in enumerate(b.radii)]


def _bark(k, skeleton, seed, bark, twig, thin, scale=1.0):
    """Every branch as a tapered tube; branches thinner than `thin` take the twig colour."""
    for i, b in enumerate(skeleton):
        r = b.radii[0]
        swatch = bark if r >= thin else twig
        if _is_twig(b, scale):
            continue
        if b.level == 0:
            _trunk(k, b, swatch, seed + i)
        else:
            sides = min((12, 8, 6, 5, 4, 3)[min(b.level, 5)], 9 if r > 0.13 else (7 if r > 0.06 else (5 if r > 0.032 else 4)))
            k.put(shapes.tube(b.points, r, segments=sides, caps=(None, None), radii=b.radii), swatch)
        if b.radii[-1] > (0.035 if b.level < 2 else 0.07):  # a knuckle where thick branches part, so the joint reads as wood
            r = b.radii[-1] * 1.05
            k.put(shapes.ellipsoid(b.points[-1], (r, r, r), 7 if r > 0.1 else 6, 4), swatch)


# -- twigs ---------------------------------------------------------------------------------------

def _twigs(k, skeleton, tile, swatch, seed, scale):
    """The finest twigs, too many and too thin to model, as cut-out sprays. A thin tip of the skeleton
    becomes one spray; a thick one keeps its wood and carries three along it."""
    for i, b in enumerate(skeleton):
        if not b.tip:
            continue
        dice = Dice(seed + 31 * i)
        spots = ((0.0, 1.55, 0.0),) if _is_twig(b, scale) else ((0.72, 1.0, 0.15), (0.45, 0.95, 0.65), (0.18, 0.95, 0.75))
        for t, size, turn in spots:
            heading = _turned(b.heading(t), turn * dice(0.8, 1.2), dice(0.0, 2.0 * math.pi))
            if heading[2] < -0.35:
                heading = (heading[0], heading[1], -0.35)
            length = b.length * size * dice(0.88, 1.15)
            masks.folded(k, b.at(t)[0], heading, length, 0.95 * length, tile, swatch, roll=dice(-0.95, 0.95),
                         fold=dice(12.0, 30.0), mirror=dice() < 0.5)


def _descendants(skeleton, index):
    """The tips that grow out of a branch, however many forks away."""
    children = [[] for _ in skeleton]
    for i, b in enumerate(skeleton):
        if b.parent >= 0:
            children[b.parent].append(i)
    found, queue = [], [index]
    while queue:
        i = queue.pop()
        queue += children[i]
        if skeleton[i].tip:
            found.append(skeleton[i])
    return found


def _crowns(k, skeleton, level, tile, swatch, seed):
    """Seen from afar: two crossed cut-out sprays stand for all that grows out of each branch of `level`."""
    for i, b in enumerate(skeleton):
        if b.level != level:
            continue
        foot = b.points[0]
        ends = [v_sub(t.points[-1], foot) for t in _descendants(skeleton, i)]
        middle = v_norm(tuple(sum(e[c] for e in ends) for c in range(3)))
        length = 1.15 * max(v_dot(e, middle) for e in ends)
        dice = Dice(seed + 17 * i)
        side = v_norm(v_cross(middle, UP), (1.0, 0.0, 0.0))
        face = v_cross(side, middle)
        first = dice(-0.5, 0.5)
        for roll in (first, first + 0.5 * math.pi):
            # As wide as the twigs it stands for spread that way.
            along = v_add(v_scale(side, math.cos(roll)), v_scale(face, math.sin(roll)))
            reach = sorted(abs(v_dot(e, along)) for e in ends)
            wide = max(0.65 * length, 2.35 * reach[int(0.85 * len(reach))])
            masks.folded(k, foot, middle, length * dice(0.92, 1.04), wide, tile, swatch, roll=roll, fold=dice(14.0, 26.0),
                         mirror=dice() < 0.5, bend=0.5, floor=0.01)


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
        if b.fades:
            depth *= 1.0 - 0.7 * shapes._smoothstep(0.3, 1.0, t)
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
        if b.level == 0 or _is_twig(b, scale):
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


def drift(k, radius, height, seed, far=False, segments=28):
    """A soft round drift at the foot of a tree, running out to nothing along a wavy edge."""
    if shapes.COARSE == 2:
        return
    segments = 12 if far else segments
    dice, rings = Dice(seed), []
    waves = [(n, size, dice(0.0, 2.0 * math.pi)) for n, size in ((2, 0.09), (3, 0.07), (5, 0.03))]
    for x in (1.0, 0.6) if far else (1.0, 0.9, 0.64, 0.36, 0.13):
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

def _guard(k, half=0.68, height=0.5, seed=1, far=False):
    """A low iron tree guard round a street tree's pit, with snow on its rails and in the pit."""
    if shapes.COARSE == 2:
        return
    iron = "iron_black"
    corners = [(-half, -half), (half, -half), (half, half), (-half, half)]
    if far:  # its dark outline round a flat bed of snow
        rail = 0.015
        for side in (-half, half):
            k.put(cube((-half - rail, side - rail, 0.84 * height), (half + rail, side + rail, height), 0.0), iron)
            k.put(cube((side - rail, rail - half, 0.84 * height), (side + rail, half - rail, height), 0.0, ("-y", "+y")), iron)
        k.snow(shapes.quad((-half, -half, 0.06), (half, -half, 0.06), (half, half, 0.06), (-half, half, 0.06)))
        return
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


def _bulb(k, p, colour, size=1.0, far=False):
    """A drop-shaped fairy light."""
    profile = [(0.0, -0.034), (0.027, 0.0), (0.0, 0.03)] if far else [(0.0, -0.04), (0.02, -0.022), (0.026, 0.002), (0.013, 0.026), (0.0, 0.03)]
    k.put(shapes.lathe([(r * size, z * size) for r, z in profile], 4 if far else 5, p), colour)


def _wound_lights(k, skeleton, colours, scale, far=False, few=False):
    """Fairy lights wound round the trunk and the bigger limbs, in a spiral. On top of a limb they lie
    on its snow. From afar: fewer, larger ones. few: fewer still, and none on the thinner limbs."""
    count, few = 0, few or shapes.COARSE == 2
    for b in skeleton:
        if b.level > (1 if few else 2):
            continue
        first = 0.1 if b.level == 0 else 0.04
        n = int(b.length * (0.98 - first) / ((0.12 if b.level == 0 else 0.16) * (3.0 if few else 1.6 if far else 1.0)))
        for j in range(n):
            count += 1
            if shapes.COARSE == 2 and count % 4:
                continue
            t = first + (0.98 - first) * (j + 0.5) / n
            (p, r), d = b.at(t), b.heading(t)
            out = _turned(d, math.pi / 2.0, GOLDEN * (b.level + 1) + j * 2.15)
            flat = math.hypot(d[0], d[1])
            snow = 1.1 * SNOW_DEPTH[b.level] * scale * shapes._smoothstep(0.26, 0.7, flat) * max(0.0, out[2])
            _bulb(k, v_add(p, v_scale(out, r + snow + 0.026)), colours[(count - 1) % len(colours)], (2.2 if far else 1.4) * (2.0 if shapes.COARSE == 2 else 1.0), far)


# -- broadleaf trees and shrubs ------------------------------------------------------------------

def _start(spec, palette):
    mesh = Mesh(spec["id"], ["M_Palette", "M_Snow", masks.MATERIAL])
    b = Builder(mesh, palette)
    masks.add(b)
    b.paint("bark_brown")
    return mesh, parts.Kit(b), int(float(spec["seed"]) * 10007)


def _far_tree(k, spec, skeleton, scale, seed):
    """A broadleaf tree from afar: trunk and limbs, the snow on them, and one large spray per branch."""
    bark = spec.get("bark", "bark_brown")
    if shapes.COARSE == 2:
        for b in skeleton:
            if b.level == 0:
                k.put(shapes.tube([b.points[0], b.points[-1]], b.radii[0], 4, (None, None), [b.radii[0], b.radii[-1]]), bark)
        _crowns(k, skeleton, 1, "crown", spec.get("twig", bark), seed)
        return
    for b in skeleton:
        if b.level > 1:
            continue
        points, radii = (b.points, b.radii) if b.level == 0 else (b.points[::2], b.radii[::2])
        k.put(shapes.tube(points, radii[0], segments=6 if b.level == 0 else 4, caps=(None, None), radii=radii), bark)
        if b.level == 1:
            thin = Branch(1, 0, points, radii)
            strip = snow_on(thin, 1.2 * SNOW_DEPTH[1] * (0.6 + 0.4 * scale), 2, seed)
            if strip is not None:
                k.snow(strip)
    _crowns(k, skeleton, 2, "crown", spec.get("twig", bark), seed)


def tree(spec, palette):
    """A leafless winter tree. spec: species, scale, stems, bark, twig, thin, snow, guard, stake, lights, far."""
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
    bark, far = spec.get("bark", "bark_brown"), bool(spec.get("far"))
    if far:
        _far_tree(k, spec, skeleton, scale, seed)
    else:
        _taper(skeleton, scale)
        _bark(k, skeleton, seed, bark, spec.get("twig", bark), float(spec.get("thin", 0.0)), scale)
        _twigs(k, skeleton, SPECIES[spec["species"]]["twigs"], spec.get("twig", bark), seed, scale)
        _snow(k, skeleton, scale, seed, float(spec.get("snow", 1.0)))
        for i, b in enumerate(skeleton):
            if b.level == 0:
                _crotch_snow(k, skeleton, b, i, seed + 13 * i)
    if spec.get("guard"):
        _guard(k, seed=seed + 5, far=far)
    else:
        r = SPECIES[spec["species"]]["radius"] * scale
        drift(k, max(0.5, r * 4.4 + 0.25 * stems), 0.12 + 0.2 * r, seed + 5, far)
    if spec.get("stake"):
        h = 1.25
        k.put(shapes.cylinder((0.2, 0.02, 0.0), 0.028, h, segments=6, caps=(None, "flat")), "wood_brown")
        k.put(cube((0.0, -0.012, h - 0.14), (0.2, 0.012, h - 0.09), 0.0, ("-x", "+x")), "rubber")
        k.snow(shapes.ellipsoid((0.2, 0.02, h + 0.005), (0.036, 0.036, 0.02), 6, 3))
    if spec.get("lights"):
        _wound_lights(k, skeleton, spec["lights"], scale, far)
    mesh.check()
    return mesh


def shrub(spec, palette):
    """A leafless bush: many little stems splitting from the ground, holding cushions of snow."""
    mesh, k, seed = _start(spec, palette)
    scale, far = float(spec.get("scale", 1.0)), bool(spec.get("far"))
    skeleton = grow("shrub", seed, scale)
    bark = spec.get("bark", "bark_brown")
    if far:
        _crowns(k, skeleton, 1 if shapes.COARSE != 2 else 0, "crown", bark, seed)
    else:
        _taper(skeleton, scale)
        _bark(k, skeleton[1:], seed, bark, bark, 0.0, scale)
        _twigs(k, skeleton, SPECIES["shrub"]["twigs"], bark, seed, scale)
        _snow(k, skeleton, scale, seed, 0.62)
    dice = Dice(seed + 9)
    forks = [b.points[-1] for b in skeleton if b.level == 1]
    middle = tuple(sum(p[i] for p in forks) / len(forks) for i in range(3))
    _cushion(k, (middle[0], middle[1], middle[2] - 0.02 * scale), (0.3 * scale, 0.28 * scale, 0.17 * scale), seed, 6 if far else 9)
    for i, p in enumerate(forks[1::2] if shapes.COARSE != 2 else ()):
        r = scale * dice(0.14, 0.2)
        _cushion(k, tuple(m + (q - m) * 0.8 for m, q in zip(middle, p)), (r, 0.95 * r, 0.55 * r), seed + i + 1, 5 if far else 9)
    drift(k, 0.62 * scale, 0.14, seed + 5, far)
    mesh.check()
    return mesh


# -- conifers ------------------------------------------------------------------------------------

def _underside(rows):
    """The flat underside of a bough's snow, a separate piece: it shows dark from below. The first and
    last row are the points the snow closes to."""
    piece = Piece()
    left, right = [r[0] for r in rows], [r[-1] for r in rows[1:-1]]
    ids = [piece.add_point(p) for p in left + right[::-1]]
    n = len(left)
    pairs = [(0, 0)] + [(i, len(ids) - i) for i in range(1, n - 1)] + [(n - 1, n - 1)]
    for (a, d), (b, c) in zip(pairs[:-1], pairs[1:]):
        corners = [ids[a], ids[b], ids[c], ids[d]]
        corners = [q for j, q in enumerate(corners) if q not in corners[:j]]
        normal = v_norm(newell_normal([piece.points[q] for q in corners]))
        if normal[2] > 0.0:
            corners.reverse()
            normal = v_scale(normal, -1.0)
        piece.add_face(corners, [normal] * len(corners))
    return piece


def _star(k, centre, size, depth):
    """A five-pointed star with a raised middle, front and back, so its facets catch the light."""
    x, y, z = centre
    outline = [(x + u, y, z + v) for u, v in shapes.star_outline(5, size, 0.45 * size)]
    k.put(shapes.loft([[(x, y - depth, z)] * 10, outline, [(x, y + depth, z)] * 10], closed=True, smooth=False), "star_gold")


def _frond(k, rib, across, half, sag, stops, tile, swatch, mirror=False, bend=0.0):
    """A cut-out frond of needles lying along a rib (a function of 0 to 1), its sides sagging (radians)."""
    rows = []
    out, down = half * math.cos(sag), half * math.sin(sag)
    for t in stops:
        x, y, z = rib(t)
        low = max(z - down, 0.02)
        rows.append([(x - across[0] * out, y - across[1] * out, low), (x, y, z), (x + across[0] * out, y + across[1] * out, low)])
    width = masks.SHEET["tiles"][tile]["at"][2]
    masks.card(k, rows, tile, swatch, *((width, 0.0) if mirror else (0.0, width)), stops=stops, bend=bend)


def _rib(root, out, length, lift, droop):
    """The line of a bough: it rises, then sags under its snow, and comes to rest on the snow below."""
    def at(t):
        x, y, z = v_add(root, v_add(v_scale(out, length * t), (0.0, 0.0, length * (lift * t - droop * t * t))))
        return (x, y, max(z, 0.08))
    return at


def _bough(k, root, azimuth, length, lift, droop, scale, seed, green):
    """One fir bough: a frond of needles along a rib that rises, then sags, two side fronds that fork off it,
    and a lumpy pad of snow whose rim dips in among the needles. Returns points along its edge, for lights."""
    out = (math.cos(azimuth), math.sin(azimuth), 0.0)
    across = (-math.sin(azimuth), math.cos(azimuth), 0.0)
    dice, sag = Dice(seed), 0.3
    rib = _rib(root, out, length, lift, droop)
    slope = lambda t: lift - 2.0 * droop * t

    # The pad: rows across the bough, from near the trunk to just short of its tip. Its rim runs under the
    # needles, so they stick out of the snow instead of ending at a drawn edge.
    deep, under = 0.055 * scale + 0.026 * length, 0.02 * scale + 0.026 * length
    rows = []
    stations = ((0.05, 0.7), (0.2, 1.0), (0.37, 0.84), (0.54, 1.0), (0.69, 0.76), (0.79, 0.5)) if length > 0.8 else ((0.06, 0.75), (0.3, 1.0), (0.55, 0.92), (0.74, 0.58))
    for t, full in stations:
        n = v_norm((-out[0] * slope(t), -out[1] * slope(t), 1.0))
        wide = 0.24 * length * full
        high = deep * full * dice(0.85, 1.15)
        side = wide * dice(-0.12, 0.12)
        row = []
        for u, h in ((-1.0, None), (-0.52, 0.66), (0.0, 1.0), (0.52, 0.66), (1.0, None)):
            x = side + wide * u
            fall = -math.tan(sag) * abs(x)
            row.append(v_add(v_add(rib(t), v_scale(across, x)), v_add((0.0, 0.0, fall), v_scale(n, high * h if h else -under))))
        rows.append(row)
    rows.insert(0, [v_add(rib(0.0), (0.0, 0.0, -under))] * 5)
    rows.append([v_add(rib(0.86), (0.0, 0.0, -under))] * 5)
    k.snow(shapes.loft(rows, closed=False))
    k.put(_underside(rows), "fir_core")

    _frond(k, rib, across, 0.4 * length, sag, (0.0, 0.5, 1.0), "needles_snowy", green, dice() < 0.5)
    tips = [rib(0.92)]
    for hand in (-1.0, 1.0):
        t, turn, size = dice(0.18, 0.34), hand * dice(0.5, 0.78), length * dice(0.56, 0.7)
        a = azimuth + turn
        way, over = (math.cos(a), math.sin(a), 0.0), (-math.sin(a), math.cos(a), 0.0)
        side_rib = _rib(v_add(rib(t), (0.0, 0.0, -0.02 * length)), way, size, slope(t) - 0.06, droop * 0.9)
        _frond(k, side_rib, over, 0.42 * size, sag, (0.0, 0.55, 1.0), "needles_snowy" if dice() < 0.6 else "needles", green, hand > 0.0)
        tips.append(side_rib(0.9))
    return tips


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


def light_fir(k, height, levels, tiers, greens, seed, full=False):
    """A small conifer, or one seen from afar: tiers of snowy cut-out fronds that hang over each other
    round a dark core. full: round a green body instead, where the tiers are too few to fill it.
    Returns points near their tips, for lights."""
    dice, ends = Dice(seed), []
    wide, colour = (0.6, greens[0]) if full else (0.3, "fir_core")
    k.put(shapes.lathe([(wide * levels[0][1], levels[0][0]), (0.03, 0.95 * height)], 6, (0.0, 0.0, 0.0), caps=("flat", None)), colour)
    steps = []
    for i in range(tiers + 1):
        x = i * (len(levels) - 1.0) / tiers
        j = min(int(x), len(levels) - 2)
        steps.append(tuple(levels[j][c] + (levels[j + 1][c] - levels[j][c]) * (x - j) for c in (0, 1)))
    turn = 0.0
    for i, (z, length) in enumerate(steps[:-1]):
        gap = steps[i + 1][0] - z
        count = 7 if i < tiers // 2 else 5
        turn += math.pi / count
        for b in range(count):
            a = turn + 2.0 * math.pi * b / count + dice(-0.12, 0.12)
            out, across = (math.cos(a), math.sin(a), 0.0), (-math.sin(a), math.cos(a), 0.0)
            reach = length * dice(0.94, 1.1)
            rib = _rib((0.0, 0.0, z + 0.9 * gap), out, reach, 0.16, 0.1 + 1.1 * gap / reach)
            _frond(k, rib, across, (0.62 if count == 7 else 0.78) * reach, 0.34, (0.0, 0.5, 1.0) if i < tiers // 2 and not shapes.COARSE else (0.0, 1.0),
                   "needles_snowy", greens[(i + b) % len(greens)], b % 2 == 1, bend=1.1)
            ends.append(rib(0.88))
    return ends


def _least_fir(k, height, radius, skirt, green, seed):
    """A conifer for seeing whole districts: three green cones with jagged hems, and on each one of snow that lets
    the green tips stick out. Returns the tips."""
    dice, tips = Dice(seed), []
    for i, (low, high, reach) in enumerate(((0.0, 0.56, 1.0), (0.3, 0.8, 0.7), (0.58, 1.0, 0.42))):
        foot, top = skirt + (height - skirt) * low, skirt + (height - skirt) * high
        for swatch, share, lift in ((green, 1.0, 0.0), (None, 0.84, 0.05 * height)):
            hem = []
            for j in range(8):
                a = math.pi * (j + 0.3 * i + (0.5 if swatch is None else 0.0)) / 4.0
                r = share * reach * radius * (1.0 if j % 2 else 0.72) * dice(0.92, 1.08)
                hem.append((r * math.cos(a), r * math.sin(a), foot + lift + (0.0 if j % 2 else 0.04 * height)))
            cone = shapes.loft([hem, [(0.0, 0.0, top + 0.6 * lift)] * 8])
            k.snow(cone) if swatch is None else k.put(cone, swatch)
            tips += hem if swatch else []
    return tips


def fir(spec, palette):
    """A snowy conifer: tiers of sagging boughs, shorter towards the top. spec: height, radius, tiers,
    boughs (in the lowest tier), greens, lights (colours), star, far."""
    mesh, k, seed = _start(spec, palette)
    height, radius, far = float(spec["height"]), float(spec["radius"]), bool(spec.get("far"))
    tiers, most = int(spec["tiers"]), int(spec["boughs"])
    skirt = max(0.11 * height, 0.42 * radius)
    scale = min(1.6, 0.45 + 0.13 * height)
    greens = spec.get("greens", ["fir_green", "fir_light"])
    dice = Dice(seed)
    trunk_r = 0.02 * height + 0.02
    k.put(shapes.tube([(0.0, 0.0, 0.0), (0.0, 0.0, 0.08 * height), (0.0, 0.0, 0.9 * height)], trunk_r, segments=4 if far else 7,
                      caps=(None, None), radii=[trunk_r * 1.35, trunk_r, 0.012]), spec.get("bark", "bark_brown"))
    ends = []
    turn = dice(0.0, 2.0 * math.pi)
    levels = []  # (height, bough length) of each tier: wide apart below, close together at the top
    for i in range(tiers):
        x = i / (tiers - 0.3)
        levels.append((skirt + (0.93 * height - skirt) * (1.0 - (1.0 - x) ** 1.32), radius * (0.93 * (1.0 - x) ** 0.92 + 0.07)))
    levels.append((0.95 * height, 0.05 * radius))
    if shapes.COARSE == 2:
        for i, p in enumerate(_least_fir(k, height, radius, skirt, greens[0], seed)):
            if spec.get("lights"):
                _bulb(k, p, spec["lights"][i % len(spec["lights"])], 3.6, True)
        if spec.get("star"):
            _star(k, (0.0, 0.0, 1.012 * height), 0.13 * scale + 0.07, 0.04)
        mesh.check()
        return mesh
    if far:
        ends = light_fir(k, height, levels, max(6, int(round(0.7 * tiers))), greens, seed)
    for i, (z, length) in enumerate(levels[:-1]):
        if far:
            break
        x, gap = i / (tiers - 0.3), levels[i + 1][0] - z
        count = max(5, int(round(most * (1.0 - 0.45 * x))))
        lift, droop = 0.02 + 0.7 * x * x, 0.4 - 0.08 * x
        _foliage(k, z, 0.4 * length, 0.24 * length, gap + 0.02, 0.3 * levels[i + 1][1], seed + 900 + i, "fir_core")
        turn += math.pi / count + dice(-0.1, 0.1)
        for b in range(count):
            a = turn + 2.0 * math.pi * b / count + dice(-0.1, 0.1)
            start = (0.06 * length * math.cos(a), 0.06 * length * math.sin(a), z + dice(-0.16, 0.16) * gap)
            ends += _bough(k, start, a, length * dice(0.88, 1.1), lift + dice(-0.05, 0.05), droop, scale, seed + 101 * i + 7 * b, greens[(i + b) % len(greens)])
        # Behind the boughs, a skirt of hanging fronds covers the dark foliage up to the next tier.
        for b in range(count + 1):
            a = turn + 2.0 * math.pi * (b + 0.5) / (count + 1.0) + dice(-0.15, 0.15)
            out, across = (math.cos(a), math.sin(a), 0.0), (-math.sin(a), math.cos(a), 0.0)
            reach = (0.74 + 0.16 * x) * length * dice(0.9, 1.1)
            _frond(k, _rib((0.0, 0.0, z + 1.05 * gap), out, reach, 0.12, (1.2 * gap) / reach), across, 0.48 * reach + 0.3 * gap, 0.4, (0.0, 0.5, 1.0),
                   "needles_snowy" if b % 3 == 0 else "needles", greens[(i + b) % len(greens)] if b % 2 else greens[0], b % 2 == 1)
    # The leader: fronds crossed on a thin stem.
    k.put(shapes.lathe([(0.02 * scale, 0.0), (0.0, 0.07 * height)], 5, (0.0, 0.0, 0.93 * height)), greens[0])
    for b in range(2 if far else 3):
        a = turn + math.pi * b / (2.0 if far else 3.0)
        size = 0.1 * height + 0.05
        _frond(k, lambda t: (0.0, 0.0, 0.905 * height + size * t), (math.cos(a), math.sin(a), 0.0), 0.3 * size, 0.0, (0.0, 1.0), "needles", greens[b % len(greens)])
    if spec.get("star"):
        size = 0.13 * scale + 0.07
        _star(k, (0.0, 0.0, 1.012 * height + 0.35 * size), size, 0.3 * size)
    if spec.get("lights"):
        placed = []
        for p in sorted(ends, key=lambda q: (round(q[2], 2), q)):
            if all(math.dist(p, q) > 0.24 for q in placed):
                placed.append(p)
        for i, p in enumerate(placed):
            _bulb(k, (p[0], p[1], p[2] + 0.012), spec["lights"][i % len(spec["lights"])], 1.8 if far else 1.25, far)
    drift(k, 0.55 * radius + 0.3, 0.1 + 0.05 * scale, seed + 5, far)
    mesh.check()
    return mesh
