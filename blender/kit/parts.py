"""Facade parts shared by every building: windows, doors, cornices, shopfronts, awnings, signs, bay
windows, fire escapes, porches, steps, fences and festive details.

Facade-local space: x runs along the wall (left to right, seen from outside), z is up, the wall plane
is y = 0 and outside is -y, so recesses go to +y and projections to -y. buildings.Building.facade()
places a facade on any side of a building with the builder's transform stack, so each part is
written once. Roofs and roof clutter are in roofs.py (building space).
Snow goes in material slot 1; window glass carries _WINDOW = (1, seed) and the UVWindow probe.
"""

import math
from contextlib import contextmanager

from . import letters, masks, shapes
from .mesh import m_rotate, m_translate
from .shapes import box_between as cube

SNOW = "snow"
GLASS = "window_glass"
LEDGE = {"sides": 4, "step": 0.42}  # snow sampling on catalogue ledges: cheap, still rounded
IRON = "iron_black"
WALL_FRAME = ((0.0, 0.0, 0.0), (1.0, 0.0, 0.0), (0.0, 0.0, 1.0))  # facade-local wall: faces -y
OUT = (0.0, -1.0, 0.0)


def rand(seed, i):
    """Deterministic value in [0, 1), identical in the cloud and in Blender."""
    return 0.5 + 0.5 * shapes._hash(seed, i) * 0.9999


def arc(xc, zc, r, a0, a1, segments):
    """Points (x, z) on a circle from angle a0 to a1 (radians), both ends included."""
    return [(xc + r * math.cos(a0 + (a1 - a0) * k / segments), zc + r * math.sin(a0 + (a1 - a0) * k / segments))
            for k in range(segments + 1)]


def plate(outline, y0, y1, back=False):
    """A flat plate in the facade plane: a 2D outline [(x, z)] extruded from y0 to y1 (y1 > y0).
    The back face (y1) is left open unless back=True."""
    frame = ((0.0, y0, 0.0), (1.0, 0.0, 0.0), (0.0, 0.0, 1.0), (0.0, 1.0, 0.0))
    return shapes.prism(outline, y1 - y0, frame, centered=False, caps=(True, back))


def flat(outline, y=0.0):
    """A one-sided polygon [(x, z)] in the plane y, facing -y (spandrels, gable ends)."""
    piece = shapes.Piece([(x, y, z) for x, z in outline])
    shapes._emit(piece, list(range(len(outline))), [OUT] * len(outline), OUT)
    return piece


class Kit:
    """The builder plus the habits every model shares: swatches, the snow slot and window glass."""

    def __init__(self, builder):
        self.b = builder
        self.pane = GLASS

    @contextmanager
    def panes(self, swatch):
        """What lies behind the glass placed inside this block: one of the glass swatches (palette.json
        "surfaces" says which rooms and shop displays the browser draws behind them)."""
        before, self.pane = self.pane, swatch
        try:
            yield
        finally:
            self.pane = before

    @contextmanager
    def floodlit(self, foot, reach):
        """What is built inside this block has lamps along its foot, at the height `foot`, that shine up it:
        bright down there, gone `reach` metres higher. The light is baked into the model (kit/shade.py)."""
        first = len(self.b.mesh.triangles)
        yield
        self.b.mesh.floods.append((first, len(self.b.mesh.triangles), foot, reach))

    def lamplit(self, x, y, z, reach, power=0.5):
        """Lamps at a place high above the street, on a roof or a terrace. The browser's own lamp light ends far
        below, so theirs is baked into whatever lies within `reach` metres (kit/shade.py)."""
        self.b.mesh.pools.append((self.b.placed((x, y, z)), reach, power))

    def put(self, piece, swatch, **kw):
        with self.b.using(swatch=swatch):
            self.b.add(piece, **kw)

    def puts(self, pieces, swatch):
        with self.b.using(swatch=swatch):
            for piece in pieces:
                self.b.add(piece)

    def snow(self, piece):
        with self.b.using(swatch=SNOW, slot=1):
            self.b.add(piece)

    def glass(self, x0, x1, z0, z1, y, seed, outline=None):
        """One lit pane facing -y: _WINDOW = (1, seed), UVs spread across the glass texel (shapes.pane_uv).
        outline: optional polygon [(x, z)] round the middle of the rectangle (a round window)."""
        if outline:  # wedges from the middle: thin slivers would spoil the slopes the browser measures
            middle = ((x0 + x1) / 2.0, (z0 + z1) / 2.0)
            polygons = [[middle, a, b] for a, b in zip(outline, outline[1:] + outline[:1])]
        else:
            polygons = [[(x0, z0), (x1, z0), (x1, z1), (x0, z1)]]
        if shapes.COARSE == 2:  # flat on the wall, which has no holes
            y = min(y, 0.0) - 0.02
        with self.b.using(swatch=self.pane, _WINDOW=(1.0, seed), uvs={"UVWindow": (1.0, seed)}):
            for polygon in polygons:
                self.b.add(flat(polygon, y), local_uv=shapes.pane_uv(x0, x1, z0, z1))

    def icicles(self, x0, x1, y, z, count, longest, seed):
        """A loose, uneven row of icicles hanging below z (clusters, not a picket line)."""
        with self.b.using(swatch=SNOW, slot=1):
            for i in range(count):
                t = (i + 0.2 + 0.6 * rand(seed, i)) / count
                length = longest * (0.25 + 0.75 * rand(seed + 11, i) ** 1.6)
                radius = 0.012 + 0.02 * length / max(longest, 1e-6)
                self.b.add(shapes.icicle((x0 + (x1 - x0) * t, y, z + 0.01), radius, length, segments=5, phase=rand(seed + 3, i)))


# -- small mouldings -----------------------------------------------------------------------------

def console(k, x, y, z, height, top, bottom, width, swatch, segments=6, volutes=False):
    """A console bracket against the wall at (x, y), foot at z, projecting to -y."""
    outline = shapes.console_outline(height, top, bottom, segments)
    frame = ((x, y, z), OUT, (0.0, 0.0, 1.0), (1.0, 0.0, 0.0))
    k.put(shapes.prism(outline, width, frame, skip_edges=(len(outline) - 1,)), swatch)
    if volutes:
        length = width + 0.03
        for u, v, r in ((0.62 * bottom, 0.12 * height, 0.55 * bottom), (0.78 * top, height - 0.2 * top, 0.2 * top)):
            with k.b.at(m_translate((x, y - u, z + v)), m_rotate("y", 90.0)):
                k.put(shapes.cylinder((0.0, 0.0, -length / 2.0), r, length, segments=8), swatch)


def band(k, x0, x1, z, height, proj, swatch, chamfer=0.015):
    """A projecting horizontal band (belt course, sill course, sign moulding)."""
    k.put(cube((x0, -proj, z), (x1, 0.0, z + height), chamfer, ("+y",)), swatch)


def pilaster(k, x0, x1, z0, z1, proj, swatch, cap=True):
    k.put(cube((x0, -proj, z0), (x1, 0.0, z1), 0.015, ("+y", "-z")), swatch)
    if cap:
        k.put(cube((x0 - 0.03, -proj - 0.03, z1 - 0.12), (x1 + 0.03, 0.0, z1), 0.015, ("+y",)), swatch)


def bulb(k, x, y, z, i, radii, colour):
    """Number i in a row of small bulbs. In the lightest models one large bulb stands for four of them."""
    if shapes.COARSE == 2:
        if i % 4 == 1:
            k.put(shapes.ellipsoid((x, y, z), tuple(2.0 * r for r in radii), 4, 2), colour)
        return
    k.put(shapes.ellipsoid((x, y, z), radii, 4, 3), colour)


def _sprig(k, foot, heading, length, i, tone="fir_green"):
    """One cut-out sprig of needles that lies flat in the plane of `heading` and x."""
    masks.folded(k, foot, heading, length, 0.72 * length, "needles", tone, roll=0.35 * (rand(7, i) - 0.5), fold=16.0, mirror=i % 2 == 1, bend=0.8)


def wreath(k, x, y, z, size=1.0):
    """An evergreen wreath with a red bow, berries and gold baubles, hung facing -y. Its needles are
    cut-out cards: two rounds of sprigs, one leaning outwards and one leaning in."""
    if shapes.COARSE == 2:
        return
    ring = 0.22 * size
    with k.b.at(m_translate((x, y, z)), m_rotate("x", 90.0)):  # here z comes out of the wall
        k.put(shapes.torus((0.0, 0.0, 0.0), ring, 0.05 * size, segments=12, sides=4, scale=(1.0, 1.0, 0.85)), "fir_core")
        for count, lean, length, height, tone in ((14, 0.55, 0.21, 0.012, "fir_green"), (12, -0.45, 0.17, 0.03, "fir_light"), (12, 0.1, 0.18, 0.045, "fir_green")):
            for i in range(count):
                a = 2.0 * math.pi * (i + 0.6 * rand(count, i)) / count
                out, on = (math.cos(a), math.sin(a)), (-math.sin(a), math.cos(a))
                c, s = math.cos(lean), math.sin(lean)
                heading = (on[0] * c + out[0] * s, on[1] * c + out[1] * s, 0.12)
                _sprig(k, (ring * out[0], ring * out[1], height * size), heading, length * size * (0.9 + 0.25 * rand(count + 3, i)), i, tone)
        for i in range(6):
            a = math.pi * (0.3 + i / 3.0)
            spot = (ring * math.cos(a) * (1.0 + 0.1 * (-1) ** i), ring * math.sin(a) * (1.0 + 0.1 * (-1) ** i), 0.075 * size)
            k.put(shapes.ellipsoid(spot, (0.023 * size,) * 3, 5, 3), "gold_trim" if i % 2 else "door_red")
    with k.b.using(swatch="awning_red"):
        for s in (-1.0, 1.0):
            k.b.add(shapes.ellipsoid((x + s * 0.07 * size, y - 0.09 * size, z - 0.2 * size), (0.066 * size, 0.026 * size, 0.045 * size), 6, 4))
            k.b.add(shapes.tube([(x, y - 0.085 * size, z - 0.21 * size), (x + s * 0.035 * size, y - 0.095 * size, z - 0.28 * size),
                                 (x + s * 0.06 * size, y - 0.085 * size, z - 0.37 * size)], 0.016 * size, segments=4))
        k.b.add(shapes.ellipsoid((x, y - 0.1 * size, z - 0.205 * size), (0.028 * size, 0.026 * size, 0.03 * size), 6, 4))


def wall_lantern(k, x, z, swatch="iron_black"):
    """A small carriage lantern beside a door (its glass glows later, like the stoop lantern)."""
    k.put(cube((x - 0.03, -0.08, z - 0.05), (x + 0.03, 0.0, z + 0.05), 0.0, ("+y",)), swatch)
    k.put(cube((x - 0.075, -0.24, z - 0.13), (x + 0.075, -0.09, z + 0.12), 0.0), "lamp_gold")
    k.put(shapes.pyramid((x, -0.165, z + 0.12), 0.2, 0.09), swatch)
    k.put(cube((x - 0.085, -0.25, z - 0.16), (x + 0.085, -0.08, z - 0.13), 0.0), swatch)
    k.snow(shapes.ellipsoid((x, -0.165, z + 0.2), (0.06, 0.06, 0.025), 6, 3))


# -- windows -------------------------------------------------------------------------------------

def sash(k, x0, x1, z0, z1, y, seed, bars="2/2", swatch="wood_white", fw=0.07):
    """Glass plus a painted frame set at depth y. bars: 1/1, 2/2, 6/6, cross, fixed."""
    k.glass(x0, x1, z0, z1, y, seed)
    fb, d = fw + 0.02, 0.05
    y0, y1 = y - d, y
    with k.b.using(swatch=swatch):
        add = k.b.add
        add(cube((x0, y0, z1 - fw), (x1, y1, z1), 0.0, ("+y", "+z")))
        add(cube((x0, y0, z0), (x1, y1, z0 + fb), 0.0, ("+y", "-z")))
        add(cube((x0, y0, z0 + fb), (x0 + fw, y1, z1 - fw), 0.0, ("+y", "-z", "+z", "-x")))
        add(cube((x1 - fw, y0, z0 + fb), (x1, y1, z1 - fw), 0.0, ("+y", "-z", "+z", "+x")))
        if bars == "fixed":
            return
        zm = (z0 + fb + z1 - fw) / 2.0 if bars != "cross" else z0 + fb + 0.62 * (z1 - fw - z0 - fb)
        add(cube((x0 + fw, y0 + 0.004, zm - 0.028), (x1 - fw, y1, zm + 0.028), 0.0, ("+y", "-x", "+x")))
        if bars in ("2/2", "cross"):
            xm = (x0 + x1) / 2.0
            add(cube((xm - 0.016, y0 + 0.012, z0 + fb), (xm + 0.016, y1, z1 - fw), 0.0, ("+y", "-z", "+z")))
        elif bars == "6/6":
            for t in (1.0 / 3.0, 2.0 / 3.0):
                xm = x0 + fw + (x1 - x0 - 2 * fw) * t
                add(cube((xm - 0.012, y0 + 0.014, z0 + fb), (xm + 0.012, y1, z1 - fw), 0.0, ("+y", "-z", "+z")))
            for za, zb in ((z0 + fb, zm), (zm, z1 - fw)):
                zq = (za + zb) / 2.0
                add(cube((x0 + fw, y0 + 0.014, zq - 0.012), (x1 - fw, y1, zq + 0.012), 0.0, ("+y", "-x", "+x")))


def sill(k, x0, x1, z_top, proj, thick, swatch, snow=True, seed=1, corbels=False):
    k.put(cube((x0, -proj, z_top - thick), (x1, 0.0, z_top), 0.015, ("+y",)), swatch)
    if corbels:
        for xc in (x0 + 0.08, x1 - 0.08):
            console(k, xc, 0.0, z_top - thick - 0.14, 0.14, proj - 0.035, 0.035, 0.08, swatch, segments=4)
    if snow:
        k.snow(shapes.snow_sill(x0 + 0.01, x1 - 0.01, 0.0, -proj - 0.01, z_top, 0.05, droop=0.03, seed=seed, **LEDGE))


def window(k, x0, x1, z0, z1, seed, *, recess=0.18, bars="2/2", sash_swatch="wood_white", reveal="brick_red",
           sill_swatch="limestone", lintel="flat", lintel_swatch="limestone", shutters=None, snow=True,
           icicles=False, box=False, sill_kind="plain", shutter_w=None):
    """A recessed window: reveals, sash and glass, a sill and a lintel (flat, keystone, hood, cap or
    none), optional shutters (each half the window wide, or shutter_w) and a window box. The wall needs
    a hole at (x0, x1, z0, z1)."""
    k.put(shapes.reveal(x0, x1, z0, z1, recess, WALL_FRAME, "lrtb"), reveal)
    sash(k, x0, x1, z0, z1, recess, seed, bars, sash_swatch)
    iseed = int(seed * 997)
    if sill_kind == "plain":
        sill(k, x0 - 0.08, x1 + 0.08, z0, 0.12, 0.08, sill_swatch, snow, iseed)
    elif sill_kind == "corbel":
        sill(k, x0 - 0.1, x1 + 0.1, z0, 0.14, 0.1, sill_swatch, snow, iseed, corbels=True)
    w = x1 - x0
    if lintel == "flat":
        k.put(cube((x0 - 0.1, -0.05, z1), (x1 + 0.1, 0.0, z1 + 0.2), 0.015, ("+y",)), lintel_swatch)
        if snow:
            k.snow(shapes.snow_sill(x0 - 0.09, x1 + 0.09, 0.0, -0.07, z1 + 0.2, 0.05, droop=0.02, seed=iseed + 2, **LEDGE))
    elif lintel == "keystone":
        lh = 0.28
        k.put(cube((x0 - 0.12, -0.06, z1), (x1 + 0.12, 0.0, z1 + lh), 0.015, ("+y",)), lintel_swatch)
        xm = (x0 + x1) / 2.0
        key = [(-0.08, 0.0), (0.08, 0.0), (0.11, lh + 0.05), (-0.11, lh + 0.05)]
        k.put(shapes.prism(key, 0.09, ((xm, -0.09, z1 - 0.02), (1.0, 0.0, 0.0), (0.0, 0.0, 1.0), (0.0, 1.0, 0.0)), centered=False, caps=(True, False)), lintel_swatch)
        k.put(cube((x0 - 0.17, -0.12, z1 + lh), (x1 + 0.17, 0.0, z1 + lh + 0.07), 0.015, ("+y",)), lintel_swatch)
        if snow:
            k.snow(shapes.snow_sill(x0 - 0.16, x1 + 0.16, 0.0, -0.13, z1 + lh + 0.07, 0.065, droop=0.03, seed=iseed + 2, **LEDGE))
    elif lintel == "hood":
        hood = [(0.0, 0.0), (0.15, 0.0), (0.15, 0.03), (0.19, 0.06), (0.23, 0.12), (0.23, 0.18), (0.0, 0.18)]
        hx0, hx1, hz = x0 - 0.2, x1 + 0.2, z1 + 0.16
        k.put(cube((x0 - 0.1, -0.04, z1), (x1 + 0.1, 0.0, hz), 0.012, ("+y",)), lintel_swatch)
        k.put(shapes.sweep(hood, [(hx0, 0.0, hz), (hx1, 0.0, hz)], OUT, skip_edges=(6,)), lintel_swatch)
        for xc in (x0 - 0.12, x1 + 0.12):
            console(k, xc, 0.0, z1 - 0.3, 0.46, 0.14, 0.045, 0.09, lintel_swatch, segments=5, volutes=True)
        if snow:
            k.snow(shapes.snow_sill(hx0 + 0.01, hx1 - 0.01, 0.0, -0.25, hz + 0.18, 0.08, droop=0.05, seed=iseed + 2, **LEDGE))
            if icicles:
                k.icicles(hx0 + 0.1, hx1 - 0.1, -0.23, hz + 0.17, 4, 0.2, iseed)
    elif lintel == "cap":  # a painted entablature cap (houses, painted rows)
        k.put(cube((x0 - 0.12, -0.05, z1 + 0.06), (x1 + 0.12, 0.0, z1 + 0.22), 0.012, ("+y",)), lintel_swatch)
        k.put(cube((x0 - 0.16, -0.11, z1 + 0.22), (x1 + 0.16, 0.0, z1 + 0.29), 0.012, ("+y",)), lintel_swatch)
        if snow:
            k.snow(shapes.snow_sill(x0 - 0.15, x1 + 0.15, 0.0, -0.12, z1 + 0.29, 0.06, droop=0.03, seed=iseed + 2, **LEDGE))
    if lintel in ("cap",) or sill_kind == "trim":
        # Flat casing boards round the opening (wood siding houses).
        with k.b.using(swatch=lintel_swatch):
            k.b.add(cube((x0 - 0.09, -0.03, z0), (x0, 0.0, z1 + 0.06), 0.0, ("+y", "-z")))
            k.b.add(cube((x1, -0.03, z0), (x1 + 0.09, 0.0, z1 + 0.06), 0.0, ("+y", "-z")))
    if shutters:
        sw = shutter_w if shutter_w is not None else w * 0.5
        for a, c in ((x0 - 0.1 - sw, x0 - 0.1), (x1 + 0.1, x1 + 0.1 + sw)):
            k.put(cube((a, -0.04, z0 + 0.02), (c, 0.0, z1 - 0.02), 0.0, ("+y",)), shutters)
    if box:
        window_box(k, x0 - 0.05, x1 + 0.05, z0 - 0.08, iseed)


def glazed_grid(k, x0, x1, z0, z1, columns, rows, y, seed, frame, bar=0.07, deep=0.08, rooms=1):
    """One big pane at depth y behind a grid of glazing bars: a single room lies behind all of it, or a few
    side by side, each with a lamp of its own. The bars run round the outside too."""
    xs = [x0 + (x1 - x0) * i / columns for i in range(columns + 1)]
    zs = [z0 + (z1 - z0) * j / rows for j in range(rows + 1)]
    for i in range(rooms):
        k.glass(x0 + (x1 - x0) * i / rooms, x0 + (x1 - x0) * (i + 1) / rooms, z0, z1, y, seed)
    h = bar / 2.0
    with k.b.using(swatch=frame):
        for x in xs:
            k.b.add(cube((max(x0, x - h), y - deep, z0), (min(x1, x + h), y, z1), 0.0, ("+y", "-z", "+z")))
        for z in zs:
            k.b.add(cube((x0, y - deep + 0.01, max(z0, z - h)), (x1, y, min(z1, z + h)), 0.0, ("+y", "-x", "+x")))


def window_box(k, x0, x1, z_top, seed):
    """A painted planter under a sill with evergreen sprigs poking through the snow."""
    if shapes.COARSE == 2:
        return
    k.put(cube((x0, -0.3, z_top - 0.22), (x1, -0.12, z_top), 0.012, ("+y",)), "wood_brown")
    count = max(2, int((x1 - x0) / 0.2))
    for i in range(count):
        x = x0 + 0.08 + (x1 - x0 - 0.16) * (i + 0.5) / count
        for j, (lean, out) in enumerate(((-0.55, -0.75), (0.6, -0.6), (0.05, -0.2))):
            n = seed + 5 * i + j
            _sprig(k, (x, -0.21, z_top + 0.01), (lean + 0.3 * (rand(n, 1) - 0.5), out, 0.62), 0.24 + 0.08 * rand(n, 2), n, "fir_green" if j else "fir_light")
    k.snow(shapes.snow_sill(x0 + 0.02, x1 - 0.02, -0.12, -0.3, z_top + 0.07, 0.05, droop=0.02, seed=seed + 9, **LEDGE))


def arched_window(k, x0, x1, z0, z1, seed, *, recess=0.2, sash_swatch="wood_white", wall="brick_red",
                  arch_swatch="limestone", keystone=True, sill_swatch="limestone", snow=True, segments=8):
    """A round-headed window: the wall hole is the rectangle (x0, x1, z0, z1); spandrels fill its top
    corners, a voussoir arch frames it, and the glass is the whole rectangle behind them."""
    r = (x1 - x0) / 2.0
    xc, zs = (x0 + x1) / 2.0, z1 - r
    curve = arc(xc, zs, r, 0.0, math.pi, segments)  # right -> left over the top
    left = [p for p in curve if p[0] <= xc + 1e-9]
    right = [p for p in curve if p[0] >= xc - 1e-9]
    k.put(flat([(x0, z1), (x0, zs)] + list(reversed(left))[1:-1] + [(xc, z1)]), wall)
    k.put(flat([(x1, z1), (xc, z1)] + list(reversed(right))[1:-1] + [(x1, zs)]), wall)
    k.put(shapes.reveal(x0, x1, z0, zs, recess, WALL_FRAME, "lrb"), wall)
    soffit = shapes.Piece()
    for (xa, za), (xb, zb) in zip(curve[:-1], curve[1:]):
        ids = [soffit.add_point((xa, 0.0, za)), soffit.add_point((xb, 0.0, zb)), soffit.add_point((xb, recess, zb)), soffit.add_point((xa, recess, za))]
        na = shapes.v_norm((xc - xa, 0.0, zs - za))
        nb = shapes.v_norm((xc - xb, 0.0, zs - zb))
        shapes._emit(soffit, ids, [na, nb, nb, na], shapes.v_norm((xc - (xa + xb) / 2.0, 0.0, zs - (za + zb) / 2.0)))
    k.put(soffit, wall)
    k.glass(x0, x1, z0, z1, recess, seed)
    fw = 0.065
    with k.b.using(swatch=sash_swatch):
        k.b.add(cube((x0, recess - 0.05, z0), (x1, recess, z0 + fw + 0.02), 0.0, ("+y", "-z")))
        k.b.add(cube((x0, recess - 0.05, z0 + fw), (x0 + fw, recess, zs), 0.0, ("+y", "-z", "-x")))
        k.b.add(cube((x1 - fw, recess - 0.05, z0 + fw), (x1, recess, zs), 0.0, ("+y", "-z", "+x")))
        band_outline = curve + list(reversed(arc(xc, zs, r - fw, 0.0, math.pi, segments)))
        k.b.add(plate(band_outline, recess - 0.05, recess))
        xm = xc
        k.b.add(cube((xm - 0.016, recess - 0.04, z0 + fw), (xm + 0.016, recess, z1 - fw), 0.0, ("+y", "-z", "+z")))
        k.b.add(cube((x0 + fw, recess - 0.04, zs - 0.025), (x1 - fw, recess, zs + 0.025), 0.0, ("+y", "-x", "+x")))
    # Voussoirs: a ring of stones round the head, a deeper keystone at the crown.
    count = 7
    ring = 0.2
    for i in range(count):
        a0 = math.pi * i / count
        a1 = math.pi * (i + 1) / count
        gap = 0.012
        outer = arc(xc, zs, r + ring, a0 + gap, a1 - gap, 2)
        inner = arc(xc, zs, r, a1 - gap, a0 + gap, 2)
        depth = 0.06 if (keystone and i == count // 2) else 0.035
        k.put(plate(outer + inner, -depth, 0.0), arch_swatch)
    sill(k, x0 - 0.1, x1 + 0.1, z0, 0.13, 0.09, sill_swatch, snow, int(seed * 991))
    if snow:
        k.snow(shapes.snow_sill(xc - 0.1, xc + 0.1, 0.0, -0.07, z1 + ring - 0.01, 0.035, droop=0.01, seed=int(seed * 977), **LEDGE))


# -- doors ---------------------------------------------------------------------------------------

def door(k, x0, x1, z0, z1, *, colour="door_red", wall="brick_red", recess=0.22, leaves=1, glazed=False,
         seeds=(), transom=None, transom_h=0.42, surround=None, surround_swatch="limestone", knob="gold_trim",
         wreath_on=False, step=True, step_swatch="limestone", snow=True, lanterns=False):
    """A recessed entrance: reveals, a threshold, one or two panelled (or glazed) leaves, an optional
    transom light (seed), a surround (casing, pilasters, pediment or hood), a wreath and a step."""
    if shapes.COARSE == 2:  # painted on the wall
        k.put(flat([(x0, z0), (x1, z0), (x1, z1), (x0, z1)], -0.01), colour)
        with k.panes("glass_plain"):
            if transom is not None:
                k.glass(x0, x1, z1 - transom_h, z1, 0.0, transom)
            for n, seed in enumerate(seeds if glazed else ()):
                a, wide = x0 + n * (x1 - x0) / leaves, (x1 - x0) / leaves
                k.glass(a + 0.09, a + wide - 0.09, z0 + 0.95, z1 - 0.16 - (transom_h if transom is not None else 0.0), 0.0, seed)
        return
    seed_i = int((transom or (seeds[0] if seeds else 0.37)) * 983)
    k.put(shapes.reveal(x0, x1, z0, z1, recess, WALL_FRAME, "lrt"), wall)
    k.put(cube((x0, 0.0, z0 - 0.02), (x1, recess, z0), 0.0, ("-x", "+x", "-y", "+y", "-z")), step_swatch)
    y = recess
    top = z1
    if transom is not None:
        with k.panes("glass_plain"):
            k.glass(x0, x1, z1 - transom_h, z1, y, transom)
        top = z1 - transom_h
        with k.b.using(swatch=colour):
            k.b.add(cube((x0, y - 0.06, top - 0.06), (x1, y, top), 0.0, ("+y", "-x", "+x")))
            k.b.add(cube((x0, y - 0.05, z1 - 0.05), (x1, y, z1), 0.0, ("+y", "-x", "+x", "+z")))
    width = (x1 - x0) / leaves
    for n in range(leaves):
        a, c = x0 + n * width + (0.006 if n else 0.0), x0 + (n + 1) * width - (0.006 if n < leaves - 1 else 0.0)
        with k.b.using(swatch=colour):
            k.b.add(cube((a, y - 0.045, z0), (c, y, top - (0.06 if transom is not None else 0.0)), 0.01, ("+y", "-z")))
        inset = 0.09
        if glazed:
            seed = seeds[n] if n < len(seeds) else rand(seed_i, n)
            with k.panes("glass_plain"):
                k.glass(a + inset, c - inset, z0 + 0.95, top - 0.16, y - 0.05, seed)
            with k.b.using(swatch=colour):
                k.b.add(cube((a + inset, y - 0.07, z0 + 0.2), (c - inset, y - 0.045, z0 + 0.78), 0.008, ("+y",)))
        else:
            span = top - z0 - 0.28
            for za, zb in ((z0 + 0.18, z0 + 0.18 + span * 0.38), (z0 + 0.28 + span * 0.42, top - 0.14)):
                with k.b.using(swatch=colour):
                    k.b.add(cube((a + inset, y - 0.07, za), (c - inset, y - 0.045, zb), 0.01, ("+y",)))
        kx = c - 0.09 if (leaves == 1 or n == 0) else a + 0.09
        k.put(shapes.ellipsoid((kx, y - 0.075, z0 + 1.0), (0.028, 0.028, 0.028), 6, 4), knob)
    xm = (x0 + x1) / 2.0
    if wreath_on:
        wreath(k, xm, y - 0.08, z0 + 1.55, 0.9)
    if surround == "casing":
        with k.b.using(swatch=surround_swatch):
            k.b.add(cube((x0 - 0.12, -0.035, z0), (x0, 0.0, z1 + 0.12), 0.0, ("+y", "-z")))
            k.b.add(cube((x1, -0.035, z0), (x1 + 0.12, 0.0, z1 + 0.12), 0.0, ("+y", "-z")))
            k.b.add(cube((x0 - 0.17, -0.07, z1 + 0.12), (x1 + 0.17, 0.0, z1 + 0.24), 0.012, ("+y",)))
        if snow:
            k.snow(shapes.snow_sill(x0 - 0.16, x1 + 0.16, 0.0, -0.08, z1 + 0.24, 0.05, droop=0.02, seed=seed_i + 3, **LEDGE))
    elif surround in ("pilasters", "pediment"):
        pw = 0.22
        for a, c in ((x0 - pw, x0), (x1, x1 + pw)):
            pilaster(k, a, c, z0, z1 + 0.1, 0.07, surround_swatch)
        k.put(cube((x0 - pw - 0.05, -0.1, z1 + 0.1), (x1 + pw + 0.05, 0.0, z1 + 0.34), 0.015, ("+y",)), surround_swatch)
        if surround == "pediment":
            half = (x1 - x0) / 2.0 + pw + 0.1
            tri = [(-half, 0.0), (half, 0.0), (0.0, 0.42)]
            k.put(shapes.prism(tri, 0.14, ((xm, -0.14, z1 + 0.34), (1.0, 0.0, 0.0), (0.0, 0.0, 1.0), (0.0, 1.0, 0.0)), centered=False, caps=(True, False)), surround_swatch)
            if snow:
                for s in (-1.0, 1.0):
                    path = [(xm + s * (half - 0.02), -0.07, z1 + 0.35), (xm, -0.07, z1 + 0.75)]
                    k.snow(shapes.snow_ridge(path, (0.0, -1.0, 0.0), 0.07, 0.08, 0.04, droop=0.01, seed=seed_i + int(s * 7), ends=(True, False)))
        elif snow:
            k.snow(shapes.snow_sill(x0 - pw - 0.04, x1 + pw + 0.04, 0.0, -0.11, z1 + 0.34, 0.06, droop=0.03, seed=seed_i + 3, **LEDGE))
    elif surround == "hood":
        hz = z1 + 0.12
        k.put(cube((x0 - 0.35, -0.75, hz), (x1 + 0.35, 0.0, hz + 0.12), 0.02, ("+y",)), surround_swatch)
        for xc in (x0 - 0.22, x1 + 0.22):
            console(k, xc, 0.0, hz - 0.5, 0.5, 0.7, 0.08, 0.1, surround_swatch, segments=5)
        if snow:
            k.snow(shapes.snow_field(x0 - 0.33, x1 + 0.33, -0.73, -0.01, hz + 0.12, 0.09, cell=0.2, seed=seed_i + 3,
                                     edges={"+y": "wall"}))
            k.icicles(x0 - 0.3, x1 + 0.3, -0.72, hz, 5, 0.25, seed_i)
    if lanterns:
        for x in (x0 - 0.35, x1 + 0.35):
            wall_lantern(k, x, z0 + 1.75)
    if step:
        k.put(cube((x0 - 0.25, -0.42, 0.0), (x1 + 0.25, 0.0, max(0.05, z0)), 0.02, ("+y", "-z")), step_swatch)
        if snow:
            for s, xa, xb in ((0, x0 - 0.24, x0 + 0.1), (1, x1 - 0.1, x1 + 0.24)):
                k.snow(shapes.snow_sill(xa, xb, 0.0, -0.41, max(0.05, z0), 0.05, droop=0.02, seed=seed_i + 11 + s, **LEDGE))


# -- shopfronts, awnings and signs ---------------------------------------------------------------

def awning(k, x0, x1, z_top, depth, drop, colours, stripe=0.32, valance=0.24, seed=1, snow=True):
    """A canvas awning sloping out from the wall: stripes, a scalloped valance, side cheeks and snow."""
    if shapes.COARSE == 2:
        low, foot = z_top - drop, z_top - drop - valance
        k.put(flat([(x0, foot), (x1, foot), (x1, low), (x0, low)], -depth), colours[0])
        for x, turn in ((x0, 1), (x1, -1)):
            cheek = [(x, 0.0, z_top), (x, 0.0, low), (x, -depth, low)][::turn]
            k.put(shapes.Piece(cheek, [[0, 1, 2]], [[(-float(turn), 0.0, 0.0)] * 3]), colours[0])
        cloth = shapes.quad((x0, -depth, low + 0.05), (x1, -depth, low + 0.05), (x1, 0.0, z_top + 0.05), (x0, 0.0, z_top + 0.05))
        k.snow(cloth) if snow else k.put(cloth, colours[0])
        return
    slope = math.atan2(drop, depth)
    length = math.hypot(depth, drop)
    count = max(1, int(round((x1 - x0) / stripe)))
    width = (x1 - x0) / count
    thick = 0.025
    profile = [(0.0, 0.0), (depth, -drop), (depth, -drop - thick), (0.0, -thick)]
    frame_base = (1.0, 0.0, 0.0)
    for i in range(count):
        a = x0 + i * width
        swatch = colours[i % len(colours)]
        frame = ((a, 0.0, z_top), OUT, (0.0, 0.0, 1.0), frame_base)
        k.put(shapes.prism(profile, width, frame, centered=False, smooth_angle=10.0), swatch)
        # Valance: a hanging flap with a rounded scallop.
        scallop = arc(a + width / 2.0, z_top - drop - valance * 0.55, width / 2.0, 0.0, -math.pi, 6)
        outline = [(a, z_top - drop)] + list(reversed(scallop)) + [(a + width, z_top - drop)]
        k.put(plate(outline, -depth - thick, -depth, back=True), swatch)
    for x in (x0, x1):
        cheek = [(0.0, 0.0), (depth, -drop), (0.0, -drop)]
        frame = ((x, 0.0, z_top), OUT, (0.0, 0.0, 1.0), (1.0, 0.0, 0.0))
        k.put(shapes.prism(cheek, 0.02, frame, centered=True), colours[0])
    if snow:
        with k.b.at(m_translate((0.0, 0.0, z_top)), m_rotate("x", math.degrees(slope))):
            k.snow(shapes.snow_field(x0 + 0.02, x1 - 0.02, -length + 0.03, -0.01, 0.0, 0.07, cell=0.25, seed=seed,
                                     edges={"+y": "wall", "-y": "soft", "-x": "soft", "+x": "soft"}, edge_width=0.08))


def sign_board(k, x0, x1, z0, z1, text, board="paint_navy", letters_swatch="gold_trim", depth=0.08, snow=True, seed=1):
    """A fascia board with chunky raised letters, and a little moulded cap that carries snow. Under the cap
    hides a slim lamp that lights the letters."""
    k.put(cube((x0, -depth, z0), (x1, 0.0, z1), 0.012, ("+y",)), board)
    k.put(cube((x0 - 0.05, -depth - 0.08, z1), (x1 + 0.05, 0.0, z1 + 0.07), 0.012, ("+y",)), board)
    k.put(cube((x0 + 0.08, -depth - 0.065, z1 - 0.032), (x1 - 0.08, -depth - 0.02, z1), 0.0, ("+y", "+z")), "sign_lamp")
    height = min(0.62 * (z1 - z0), (x1 - x0 - 0.3) / max(1.0, len(text) * letters.ADVANCE / 7.0))
    zb = z0 + (z1 - z0 - height) / 2.0
    k.puts(letters.text_pieces(text, (x0 + x1) / 2.0, zb, height, depth=0.035, y_face=-depth), letters_swatch)
    if snow:
        k.snow(shapes.snow_sill(x0 - 0.04, x1 + 0.04, 0.0, -depth - 0.085, z1 + 0.07, 0.06, droop=0.03, seed=seed, **LEDGE))


def blade_sign(k, x, z0, text, board="awning_red", letters_swatch="bulb_warm", width=0.55, out=0.9, seed=1, size=1.0):
    """A vertical sign projecting from the wall on a bracket, letters stacked on both faces."""
    height = (0.42 * len(text) + 0.3) * size
    z1 = z0 + height
    k.put(cube((x - 0.06, -out - 0.12, z0), (x + 0.06, -0.12, z1), 0.012), board)
    k.put(cube((x - 0.025, -0.14, z1 - 0.12), (x + 0.025, 0.0, z1 - 0.06), 0.0, ("+y",)), IRON)
    k.put(cube((x - 0.025, -0.14, z0 + 0.06), (x + 0.025, 0.0, z0 + 0.12), 0.0, ("+y",)), IRON)
    lh = 0.3 * size
    for i, ch in enumerate(text):
        zc = z1 - 0.2 * size - (i + 0.5) * 0.42 * size - lh / 2.0
        yc = -0.12 - out / 2.0
        for side in (-1.0, 1.0):
            with k.b.at(m_translate((x + side * 0.06, yc, 0.0)), m_rotate("z", 90.0 * side)):
                k.puts(letters.text_pieces(ch, 0.0, zc, lh, depth=0.03, y_face=0.0), letters_swatch)
    k.snow(shapes.snow_sill(x - 0.07, x + 0.07, -0.13, -out - 0.11, z1, 0.05, droop=0.02, seed=seed, **LEDGE))


def storefront(k, x0, x1, z0, z1, seed, *, display, frame="paint_navy", wall="brick_red", door_at=0.5, door_w=1.0,
               bulkhead=0.6, transom_h=0.45, mullions=2, sign=None, sign_board_swatch=None, letters_swatch="gold_trim",
               sign_h=0.7, awning_colours=None, awning_depth=1.2, snow=True, wreath_on=False, set_back=0.12):
    """A shopfront in the opening (x0, x1, z0, z1): display windows on a panelled bulkhead, a glazed door,
    transom lights, pilasters, a sign fascia above and an optional striped awning. display: the glass
    swatch of the display windows, which says what they show."""
    iseed = int(seed * 1000)
    yb = set_back if shapes.COARSE != 2 else 0.0
    k.put(shapes.reveal(x0, x1, z0, z1, yb, WALL_FRAME, "lrt"), frame)
    dx0 = x0 + (x1 - x0 - door_w) * door_at
    dx1 = dx0 + door_w
    with k.b.at(m_translate((0.0, yb, 0.0))):  # the door sits back in the glazing plane
        door(k, dx0, dx1, z0, z1, colour=frame, wall=frame, recess=0.25, glazed=True, seeds=(rand(iseed, 50),),
             transom=rand(iseed, 51), transom_h=transom_h, step=False, snow=snow, wreath_on=wreath_on, knob="chrome")
    zt = z1 - transom_h
    n = 0
    for a, c in ((x0, dx0), (dx1, x1)):
        if c - a < 0.3:
            continue
        with k.b.using(swatch=frame):
            k.b.add(cube((a, yb - 0.05, z0), (c, yb, z0 + bulkhead), 0.0, ("+y", "-z")))
            k.b.add(cube((a + 0.07, yb - 0.075, z0 + 0.1), (c - 0.07, yb - 0.05, z0 + bulkhead - 0.1), 0.01, ("+y",)))
            k.b.add(cube((a, yb - 0.08, z0 + bulkhead), (c, yb, z0 + bulkhead + 0.06), 0.0, ("+y",)))
            k.b.add(cube((a, yb - 0.06, zt - 0.05), (c, yb, zt + 0.02), 0.0, ("+y",)))
        panes = max(1, mullions if c - a > 1.6 else 1)
        pw = (c - a) / panes
        for p in range(panes):
            pa, pc = a + p * pw, a + (p + 1) * pw
            with k.panes(display):
                k.glass(pa, pc, z0 + bulkhead + 0.06, zt - 0.05, yb, rand(iseed, n))
            n += 1
            if p:
                k.put(cube((pa - 0.025, yb - 0.06, z0 + bulkhead), (pa + 0.025, yb, zt), 0.0, ("+y", "-z", "+z")), frame)
        tp = max(1, int((c - a) / 0.6))
        for t in range(tp):
            ta, tc = a + (c - a) * t / tp, a + (c - a) * (t + 1) / tp
            with k.panes("glass_plain"):
                k.glass(ta, tc, zt + 0.02, z1, yb, rand(iseed, 20 + n + t))
            if t:
                k.put(cube((ta - 0.02, yb - 0.05, zt), (ta + 0.02, yb, z1), 0.0, ("+y", "-z", "+z")), frame)
        if snow:
            k.snow(shapes.snow_sill(a + 0.01, c - 0.01, yb, yb - 0.08, z0 + bulkhead + 0.06, 0.035, droop=0.01, seed=iseed + n, **LEDGE))
    for a, c in ((x0 - 0.22, x0), (x1, x1 + 0.22)):
        pilaster(k, a, c, 0.0, z1 + sign_h, 0.09, frame)
    if sign:
        sign_board(k, x0 - 0.12, x1 + 0.12, z1 + 0.02, z1 + sign_h, sign, board=sign_board_swatch or frame,
                   letters_swatch=letters_swatch, depth=0.11, snow=snow, seed=iseed + 77)
    if awning_colours:
        awning(k, x0 - 0.05, x1 + 0.05, z1 - 0.02, awning_depth, 0.55, awning_colours, seed=iseed + 5, snow=snow)


# -- projections ---------------------------------------------------------------------------------

def bay_window(k, xc, front_w, depth, z0, z1, floors, seed, *, wall, trim="wood_white", sash_swatch="wood_white",
               cap=True, base_swatch=None, snow=True):
    """A canted three-sided bay from z0 to z1 standing out `depth`, with a window per face and floor.
    floors: [(zw0, zw1)] window heights. The bay closes itself; the wall behind needs no hole."""
    half = front_w / 2.0
    side_w = depth * math.sqrt(2.0)
    faces = [
        ((xc - half - depth, 0.0), (xc - half, -depth)),
        ((xc - half, -depth), (xc + half, -depth)),
        ((xc + half, -depth), (xc + half + depth, 0.0)),
    ]
    count = 0
    for (ax, ay), (bx, by) in faces:
        length = math.hypot(bx - ax, by - ay)
        angle = math.degrees(math.atan2(by - ay, bx - ax))
        with k.b.at(m_translate((ax, ay, 0.0)), m_rotate("z", angle)):
            holes = []
            ww = min(length - 0.36, 1.05)
            u0 = (length - ww) / 2.0
            for zw0, zw1 in floors:
                holes.append((u0, u0 + ww, zw0, zw1))
            k.put(shapes.wall(0.0, length, z0, z1, WALL_FRAME, holes), wall)
            for hx0, hx1, zw0, zw1 in holes:
                window(k, hx0, hx1, zw0, zw1, rand(seed, count), recess=0.12, bars="1/1", sash_swatch=sash_swatch,
                       reveal=trim, sill_swatch=trim, lintel="cap", lintel_swatch=trim, snow=snow)
                count += 1
            # Corner posts.
            k.put(cube((-0.05, -0.04, z0), (0.07, 0.0, z1), 0.0), trim)
    outline = [(xc - half - depth, 0.0), (xc - half, -depth), (xc + half, -depth), (xc + half + depth, 0.0)]
    if base_swatch:
        k.put(shapes.prism(outline, 0.12, ((0.0, 0.0, z0 - 0.12), (1.0, 0.0, 0.0), (0.0, 1.0, 0.0), (0.0, 0.0, 1.0)), centered=False, skip_edges=(3,)), base_swatch)
    if cap:
        grown = [(xc - half - depth - 0.12, 0.0), (xc - half - 0.05, -depth - 0.12), (xc + half + 0.05, -depth - 0.12), (xc + half + depth + 0.12, 0.0)]
        k.put(shapes.prism(grown, 0.26, ((0.0, 0.0, z1), (1.0, 0.0, 0.0), (0.0, 1.0, 0.0), (0.0, 0.0, 1.0)), centered=False, skip_edges=(3,)), trim)
        if snow:
            zt = z1 + 0.26
            path = [(grown[0][0] + 0.14, -0.03, zt), (grown[1][0] + 0.07, grown[1][1] + 0.12, zt),
                    (grown[2][0] - 0.07, grown[2][1] + 0.12, zt), (grown[3][0] - 0.14, -0.03, zt)]
            outs = []
            for (ax, ay, _), (bx, by, _) in zip(path[:-1], path[1:]):
                d = shapes.v_norm((bx - ax, by - ay, 0.0))
                outs.append((d[1], -d[0], 0.0))
            k.snow(shapes.snow_ridge(path, outs, 0.1, 0.14, 0.08, droop=0.03, seed=int(seed * 100) + 7, sides=6))


def fire_escape(k, x0, x1, floors, seed, depth=0.95, swatch=IRON):
    """An iron fire escape: a balcony at each floor (z of the floor), railings, stairs between them
    and a counterweighted drop ladder under the lowest balcony."""
    if shapes.COARSE == 2:  # the edges of the balconies, and the snow on them
        for z in floors:
            k.put(flat([(x0, z - 0.06), (x1, z - 0.06), (x1, z + 0.24), (x0, z + 0.24)], -depth), swatch)
            k.snow(shapes.quad((x0, -depth, z + 0.04), (x1, -depth, z + 0.04), (x1, 0.0, z + 0.04), (x0, 0.0, z + 0.04)))
        return
    rail_h = 0.95
    for i, z in enumerate(floors):
        k.put(cube((x0, -depth, z - 0.06), (x1, 0.0, z), 0.0, ("+y",)), swatch)
        with k.b.using(swatch=swatch):
            for zr in (z + 0.35, z + rail_h):
                k.b.add(cube((x0, -depth - 0.02, zr - 0.02), (x1, -depth + 0.02, zr + 0.02), 0.0, ("-x", "+x")))
                for xr in (x0, x1):
                    k.b.add(cube((xr - 0.02, -depth, zr - 0.02), (xr + 0.02, 0.0, zr + 0.02), 0.0, ("+y", "-y")))
            n = int((x1 - x0) / 0.45)
            for j in range(n + 1):
                xb = x0 + (x1 - x0) * j / max(n, 1)
                k.b.add(cube((xb - 0.012, -depth - 0.012, z), (xb + 0.012, -depth + 0.012, z + rail_h), 0.0, ("-z", "+z")))
            for xr in (x0, x1):
                for t in (0.33, 0.66):
                    yb = -depth * t
                    k.b.add(cube((xr - 0.012, yb - 0.012, z), (xr + 0.012, yb + 0.012, z + rail_h), 0.0, ("-z", "+z")))
        k.snow(shapes.snow_sill(x0 + 0.02, x1 - 0.02, -0.02, -depth + 0.03, z, 0.05, droop=0.0, seed=seed + i, ends=(True, True), **LEDGE))
        if i + 1 < len(floors):  # stairs up to the next balcony
            z_next = floors[i + 1]
            xs0, xs1 = (x0 + 0.15, x1 - 0.6) if i % 2 == 0 else (x1 - 0.15, x0 + 0.6)
            yc = -depth / 2.0 - 0.05
            for side in (-0.22, 0.22):
                path = [(xs0, yc + side, z), (xs1, yc + side, z_next - 0.06)]
                k.put(shapes.tube(path, 0.025, segments=4), swatch)
            steps = 6
            for s in range(1, steps):
                t = s / float(steps)
                xs = xs0 + (xs1 - xs0) * t
                zs = z + (z_next - 0.06 - z) * t
                k.put(cube((xs - 0.09, yc - 0.22, zs - 0.03), (xs + 0.09, yc + 0.22, zs), 0.0), swatch)
    z_low = floors[0]
    with k.b.using(swatch=swatch):
        xl = x1 - 0.45
        for side in (-0.2, 0.2):
            k.b.add(cube((xl + side - 0.02, -depth + 0.12, z_low - 2.0), (xl + side + 0.02, -depth + 0.16, z_low), 0.0))
        for s in range(6):
            zr = z_low - 1.8 + s * 0.3
            k.b.add(cube((xl - 0.2, -depth + 0.12, zr - 0.015), (xl + 0.2, -depth + 0.16, zr + 0.015), 0.0))


def porch(k, x0, x1, depth, floor_z, roof_z, seed, *, columns=None, deck="wood_white", post="wood_white",
          roof_swatch="shingle_grey", rail=True, steps_at=0.5, steps_w=1.3, lights=None, snow=True):
    """A front porch: a skirted deck, posts, a railing with balusters, a shed roof with snow and
    (optionally) Christmas lights along its edge. Steps come down to the path at steps_at."""
    k.put(cube((x0, -depth, 0.0), (x1, 0.0, floor_z), 0.015, ("+y", "-z")), deck)
    for i in range(int((x1 - x0) / 0.35)):
        xb = x0 + 0.1 + i * 0.35
        k.put(cube((xb, -depth - 0.01, 0.06), (xb + 0.04, -depth + 0.02, floor_z - 0.08), 0.0, ("+y", "-z", "+z")), "wood_planks")
    sx0 = x0 + (x1 - x0 - steps_w) * steps_at
    sx1 = sx0 + steps_w
    risers = max(2, int(round(floor_z / 0.18)))
    rise = floor_z / risers
    for r in range(risers):
        z = (r + 1) * rise
        y_front = -depth - (risers - 1 - r) * 0.28 - 0.28
        k.put(cube((sx0, y_front, z - rise), (sx1, -depth, z), 0.01, ("+y", "-z")), deck)
        if snow:
            k.snow(shapes.snow_sill(sx0 + 0.02, sx0 + 0.32, -depth - (risers - 1 - r) * 0.28, y_front, z, 0.04, droop=0.02, seed=seed + r, ends=(False, True), **LEDGE))
            k.snow(shapes.snow_sill(sx1 - 0.3, sx1 - 0.02, -depth - (risers - 1 - r) * 0.28, y_front, z, 0.04, droop=0.02, seed=seed + 20 + r, ends=(True, False), **LEDGE))
    cols = columns or [x0 + 0.12, x1 - 0.12]
    for xc in cols:
        k.put(cube((xc - 0.1, -depth + 0.03, floor_z), (xc + 0.1, -depth + 0.23, floor_z + 0.18), 0.012, ("-z",)), post)
        k.put(cube((xc - 0.07, -depth + 0.06, floor_z + 0.18), (xc + 0.07, -depth + 0.2, roof_z - 0.16), 0.01, ("-z", "+z")), post)
        k.put(cube((xc - 0.1, -depth + 0.03, roof_z - 0.16), (xc + 0.1, -depth + 0.23, roof_z), 0.012), post)
    k.put(cube((x0 - 0.05, -depth - 0.02, roof_z - 0.24), (x1 + 0.05, -depth + 0.25, roof_z), 0.012), post)
    if rail:
        spans = []
        for a, c in zip(cols[:-1], cols[1:]):
            for p, q in ((a + 0.07, sx0), (sx1, c - 0.07)) if a < sx0 < c else ((a + 0.07, c - 0.07),):
                if q - p > 0.2:
                    spans.append((p, q))
        for xe in sorted({e for p, q in spans for e in (p, q) if e in (sx0, sx1)}):  # newels where the steps go down
            y = -depth + 0.13
            k.put(cube((xe - 0.05, y - 0.05, floor_z), (xe + 0.05, y + 0.05, floor_z + 0.98), 0.01, ("-z",)), post)
            k.put(shapes.pyramid((xe, y, floor_z + 0.98), 0.13, 0.07), post)
            if snow:
                k.snow(shapes.ellipsoid((xe, y, floor_z + 1.03), (0.045, 0.045, 0.03), 6, 3))
        for p, q in spans:
            y = -depth + 0.13
            with k.b.using(swatch=post):
                k.b.add(cube((p, y - 0.05, floor_z + 0.82), (q, y + 0.05, floor_z + 0.88), 0.008, ("-x", "+x")))
                k.b.add(cube((p, y - 0.03, floor_z + 0.08), (q, y + 0.03, floor_z + 0.13), 0.0, ("-x", "+x")))
                n = int((q - p) / 0.13)
                for j in range(1, n):
                    xb = p + (q - p) * j / n
                    k.b.add(cube((xb - 0.018, y - 0.018, floor_z + 0.13), (xb + 0.018, y + 0.018, floor_z + 0.82), 0.0, ("-z", "+z")))
            if snow:
                k.snow(shapes.snow_sill(p + 0.02, q - 0.02, -depth + 0.08, -depth + 0.18, floor_z + 0.88, 0.035, droop=0.0, seed=seed + int(p * 10), **LEDGE))
    # Shed roof: from the wall down to the front beam, with an overhang.
    over = 0.35
    rise_r = 0.45
    yf = -depth - over
    roof = [(0.0, rise_r + 0.12), (0.0, rise_r), (-yf, 0.0), (-yf, 0.12)]
    k.put(shapes.prism([(u, v) for u, v in roof], (x1 - x0) + 2 * over, ((((x0 + x1) / 2.0), 0.0, roof_z), OUT, (0.0, 0.0, 1.0), (1.0, 0.0, 0.0)), smooth_angle=5.0), roof_swatch)
    if snow:
        slope = math.degrees(math.atan2(rise_r, -yf))
        with k.b.at(m_translate((0.0, 0.0, roof_z + rise_r + 0.12)), m_rotate("x", slope)):
            k.snow(shapes.snow_field(x0 - over + 0.03, x1 + over - 0.03, -math.hypot(yf, rise_r) + 0.04, -0.02, 0.0, 0.12, cell=0.3,
                                     seed=seed + 50, edges={"+y": "wall"}, edge_width=0.1))
        k.icicles(x0 - over + 0.1, x1 + over - 0.1, yf + 0.02, roof_z + 0.0, int((x1 - x0) / 0.5), 0.28, seed + 60)
    if lights:
        string_lights(k, [(x0 - over + 0.05, yf + 0.02, roof_z - 0.02), (x1 + over - 0.05, yf + 0.02, roof_z - 0.02)], lights, sag=0.1, spacing=0.28, seed=seed)


def stoop(k, x0, x1, top_z, depth_per_step=0.29, swatch="brownstone", rail=IRON, seed=1, snow=True):
    """Simple stone stairs up to an entrance at top_z, with iron handrails and newel posts."""
    risers = max(2, int(round(top_z / 0.19)))
    rise = top_z / risers
    for r in range(risers):
        z = (r + 1) * rise
        y_front = -(risers - r) * depth_per_step
        k.put(cube((x0, y_front - 0.03, 0.0), (x1, y_front + depth_per_step if r + 1 < risers else 0.0, z), 0.01, ("+y", "-z")), swatch)
        if snow:
            yb = y_front + depth_per_step
            k.snow(shapes.snow_sill(x0 + 0.02, x0 + 0.32, yb if r + 1 < risers else 0.0, y_front - 0.02, z, 0.045, droop=0.02, seed=seed + r, ends=(False, True), **LEDGE))
            k.snow(shapes.snow_sill(x1 - 0.3, x1 - 0.02, yb if r + 1 < risers else 0.0, y_front - 0.02, z, 0.045, droop=0.02, seed=seed + 30 + r, ends=(True, False), **LEDGE))
    run = risers * depth_per_step
    for x in (x0 + 0.06, x1 - 0.06):
        path = [(x, -run + 0.1, rise + 0.9), (x, -depth_per_step, top_z + 0.9), (x, -0.05, top_z + 0.9)]
        k.put(shapes.tube(path, 0.026, segments=6), rail)
        k.put(shapes.cylinder((x, -run + 0.1, 0.0), 0.045, rise + 0.95, segments=8, caps=(None, "flat")), rail)
        k.put(shapes.ellipsoid((x, -run + 0.1, rise + 1.0), (0.055, 0.055, 0.055), 8, 5), rail)
        k.snow(shapes.ellipsoid((x, -run + 0.1, rise + 1.05), (0.045, 0.045, 0.02), 6, 3))
        for r in range(1, risers):
            yb = -(risers - r) * depth_per_step + depth_per_step / 2.0
            zb = r * rise + rise
            k.put(cube((x - 0.011, yb - 0.011, zb), (x + 0.011, yb + 0.011, zb + 0.86), 0.0, ("-z", "+z")), rail)


# -- fences and lights ---------------------------------------------------------------------------

def picket_fence(k, points, height=0.9, swatch="paint_white", seed=1, snow=True, gap=0.14):
    """A painted picket fence along a polyline (building space): posts, rails and pointed pickets."""
    for (ax, ay), (bx, by) in zip(points[:-1], points[1:]):
        length = math.hypot(bx - ax, by - ay)
        if length < 0.05:
            continue
        angle = math.degrees(math.atan2(by - ay, bx - ax))
        with k.b.at(m_translate((ax, ay, 0.0)), m_rotate("z", angle)):
            if shapes.COARSE == 2:  # a board that covers as much as all the pickets do
                k.put(cube((0.0, -0.01, 0.3 * height), (length, 0.01, 0.8 * height), 0.0, ("-x", "+x", "-z", "+z")), swatch)
                continue
            k.put(cube((-0.05, -0.05, 0.0), (0.05, 0.05, height + 0.1), 0.01, ("-z",)), swatch)
            k.put(shapes.pyramid((0.0, 0.0, height + 0.1), 0.12, 0.07), swatch)
            for zr in (0.25, height - 0.15):
                k.put(cube((0.0, 0.02, zr), (length, 0.05, zr + 0.06), 0.0, ("-x", "+x")), swatch)
            n = int(length / gap)
            for j in range(1, n):
                x = length * j / n
                k.put(cube((x - 0.035, -0.012, 0.04), (x + 0.035, 0.012, height - 0.06), 0.0, ("-z", "+z")), swatch)
                tip = [(-0.035, 0.0), (0.035, 0.0), (0.0, 0.07)]
                k.put(shapes.prism(tip, 0.024, ((x, 0.0, height - 0.06), (1.0, 0.0, 0.0), (0.0, 0.0, 1.0), (0.0, 1.0, 0.0)), skip_edges=(0,)), swatch)
            if snow:
                k.snow(shapes.snow_sill(0.06, length - 0.06, 0.05, 0.015, height - 0.09, 0.03, droop=0.0, seed=seed + int(length * 10), **LEDGE))
    lx, ly = points[-1]
    k.put(cube((lx - 0.05, ly - 0.05, 0.0), (lx + 0.05, ly + 0.05, height + 0.1), 0.01, ("-z",)), swatch)
    k.put(shapes.pyramid((lx, ly, height + 0.1), 0.12, 0.07), swatch)


def string_lights(k, path, colours, sag=0.12, spacing=0.3, seed=1, wire=IRON):
    """Christmas bulbs hung along a sagging wire between the points of `path` (any space)."""
    count = 0
    for a, c in zip(path[:-1], path[1:]):
        length = math.dist(a, c)
        n = max(2, int(length / spacing))
        pts = []
        for j in range(n + 1):
            t = j / float(n)
            p = tuple(a[i] + (c[i] - a[i]) * t for i in range(3))
            pts.append((p[0], p[1], p[2] - sag * 4.0 * t * (1.0 - t)))
        k.put(shapes.tube(pts, 0.008, segments=3, caps=(None, None)), wire)
        for p in pts[1:-1]:
            bulb(k, p[0], p[1], p[2] - 0.035, count, (0.022, 0.022, 0.034), colours[(count + int(seed)) % len(colours)])
            count += 1
    return count
