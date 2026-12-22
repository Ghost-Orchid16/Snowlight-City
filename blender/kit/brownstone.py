"""The hero brownstone: a Brooklyn Italianate rowhouse, built as a detailed night-time miniature.

Blender space, metres: origin at the base centre, Z up, the facade faces -Y at y = -5.
- Base: a rusticated brownstone basement with barred windows, the stoop with cast-iron railings
  and a lantern, and the areaway fence.
- Shaft: three brick floors with recessed sash windows, sills on corbels, bracketed hoods on the
  parlour floor and keystone lintels above.
- Crown: a bracketed cornice with dentils and frieze panels, then a snowy roof with parapets,
  chimneys, a hatch, a skylight and vents.
- Sides: brick party walls with chimney breasts carried up as stacks, small lot-line windows,
  downspouts and tie-rod stars.
Openings and their seeds come from pipeline_test.json (hero.brownstone); the rest is defined here.
Snow goes in material slot 1 (M_Snow), everything else in slot 0 (M_Palette).
"""

import math

from . import shapes
from .mesh import Builder, Mesh, m_rotate, m_translate
from .shapes import box_between as cube

HALF = 3.2  # half width
BACK = 5.0  # rear wall (y)
CORNER = 0.04  # chamfer on the front corners of the main mass
PARAPET = 13.1  # top of the side and rear walls
ROOF = 12.8  # roof deck, under the snow
INNER = 2.95  # inner faces of the side parapets (x)
SOFFIT = 12.55  # underside of the cornice crown
FRIEZE = (11.95, 12.42)
PARLOUR = 1.9  # parlour floor = the stoop's landing
COURSES = (0.3, 0.6, 0.92, 1.24, 1.55, 1.85)  # rusticated basement courses
BAND = 0.08  # rustication projection
BELT = 1.85
STOOP = (-2.95, -1.05)  # outer faces of the stoop's cheek walls (x)
CHEEK = 0.22
RISERS = 9
TREAD = 0.28
LANDING = -6.1  # front edge of the landing (y)
NOSING = 0.035
SLAB = 0.06  # tread thickness
CHEEK_FRONT = -8.55
CHEEK_LOW, CHEEK_HIGH = 0.3, 2.02
COPING = 0.085
DOOR = (-2.625, -1.375)
DOOR_TOP = 4.95
FENCE_Y = -6.6
FENCE_X = (-1.05, 3.1)
BRACKETS = (-3.0, -1.8, -0.6, 0.6, 1.8, 3.0)
BREASTS = ((-1.0, -1.4), (1.0, 1.6))  # (side, y): chimney breasts on the party walls, carried up as stacks
BREAST = 0.22  # how far a breast stands out of its wall
STACKS = ((-2.45, 2.6),)  # interior chimney stacks (x, y)
STACK_TOP = 14.15
STARS = (-3.4, 0.2, 3.6)  # tie-rod anchors along the side walls (y)
DOWNSPOUT_Y = -3.95

BRICK = "brick_red"
STONE = "brownstone"
STONE_DARK = "brownstone_dark"
SASH = "wood_white"
GLASS = "window_glass"
IRON = "iron_black"
CORNICE = "brownstone_dark"
SNOW = "snow"


def rand(seed, i):
    """Deterministic value in [0, 1) (identical in the cloud and in Blender)."""
    return 0.5 + 0.5 * shapes._hash(seed, i) * 0.9999


class Brownstone:
    def __init__(self, builder, spec, lantern):
        self.b = builder
        self.lantern = tuple(lantern)  # MK_bulb_000: the stoop lantern's glass is built around it
        self.front = float(spec["facade"])
        self.recess = spec["recess"]
        self.windows = []
        for w in spec["windows"]:
            half = w["width"] / 2.0
            # Side-wall windows give y along their wall; seen from outside, local x = -y (left) or y (right).
            x = w["x"] if "x" in w else (-w["y"] if w["wall"] == "left" else w["y"])
            self.windows.append(dict(w, x0=x - half, x1=x + half, z0=w["z"][0], z1=w["z"][1]))

    def kind(self, name):
        return [w for w in self.windows if w["kind"] == name]

    # -- helpers ------------------------------------------------------------------------------

    def put(self, piece, swatch, **kw):
        with self.b.using(swatch=swatch):
            self.b.add(piece, **kw)

    def snow(self, piece):
        with self.b.using(swatch=SNOW, slot=1):
            self.b.add(piece)

    def console(self, x, y, z, height, top, bottom, width, out=(0.0, -1.0, 0.0), swatch=STONE, segments=7, volutes=False):
        """A console bracket against a wall at (x, y), foot at height z, projecting along `out`.
        volutes: scroll rolls at the foot and under the top, a little wider than the bracket."""
        outline = shapes.console_outline(height, top, bottom, segments)
        across = (abs(out[1]), abs(out[0]), 0.0)
        frame = ((x, y, z), out, (0.0, 0.0, 1.0), across)
        last = len(outline) - 1
        self.put(shapes.prism(outline, width, frame, skip_edges=(last,)), swatch)
        if not volutes:
            return
        turn = m_rotate("y", 90.0) if across[0] > 0.5 else m_rotate("x", -90.0)  # z -> across
        length = width + 0.03
        for u, v, r in ((0.62 * bottom, 0.12 * height, 0.55 * bottom), (top - 0.22 * top, height - 0.2 * top, 0.2 * top)):
            centre = (x + u * out[0], y + u * out[1], z + v)
            with self.b.at(m_translate(centre), turn):
                self.put(shapes.cylinder((0.0, 0.0, -length / 2.0), r, length, segments=10), swatch)

    def glass(self, x0, x1, z0, z1, y, seed):
        """One lit pane: _WINDOW = (1, seed), UVs spread across the glass texel."""
        with self.b.using(swatch=GLASS, _WINDOW=(1.0, seed), uvs={"UVWindow": (1.0, seed)}):
            self.b.add(
                shapes.quad((x0, y, z0), (x1, y, z0), (x1, y, z1), (x0, y, z1)),
                local_uv=lambda p: ((p[0] - x0) / (x1 - x0), (p[2] - z0) / (z1 - z0)),
            )

    def opening(self, x0, x1, z0, z1, depth, sides="lrtb", swatch=BRICK):
        frame = ((0.0, self.front, 0.0), (1.0, 0.0, 0.0), (0.0, 0.0, 1.0))
        self.put(shapes.reveal(x0, x1, z0, z1, depth, frame, sides), swatch)

    def sash(self, x0, x1, z0, z1, glass_y, seed, muntin=True, rail=True):
        """Glass plus a painted frame, a meeting rail and (2-over-2) vertical bars, set at glass_y."""
        self.glass(x0, x1, z0, z1, glass_y, seed)
        fw, fb, d = 0.07, 0.09, 0.05
        y0, y1 = glass_y - d, glass_y
        with self.b.using(swatch=SASH):
            add = self.b.add
            add(cube((x0, y0, z1 - fw), (x1, y1, z1), 0.012, ("+y", "+z")))
            add(cube((x0, y0, z0), (x1, y1, z0 + fb), 0.012, ("+y", "-z")))
            add(cube((x0, y0, z0 + fb), (x0 + fw, y1, z1 - fw), 0.012, ("+y", "-z", "+z", "-x")))
            add(cube((x1 - fw, y0, z0 + fb), (x1, y1, z1 - fw), 0.012, ("+y", "-z", "+z", "+x")))
            zm = (z0 + fb + z1 - fw) / 2.0
            if rail:
                add(cube((x0 + fw, y0 + 0.004, zm - 0.03), (x1 - fw, y1, zm + 0.03), 0.01, ("+y", "-x", "+x")))
            if muntin:
                xm = (x0 + x1) / 2.0
                bottom, top = (zm - 0.03, zm + 0.03) if rail else (zm, zm)
                add(cube((xm - 0.016, y0 + 0.016, z0 + fb), (xm + 0.016, y1, bottom), 0.008, ("+y", "-z", "+z")))
                add(cube((xm - 0.016, y0 + 0.016, top), (xm + 0.016, y1, z1 - fw), 0.008, ("+y", "-z", "+z")))

    def sill(self, x0, x1, z_top, proj, thick, corbels=True, swatch=STONE):
        F = self.front
        self.put(cube((x0, F - proj, z_top - thick), (x1, F, z_top), 0.02, ("+y",)), swatch)
        if corbels:
            for xc in (x0 + 0.08, x1 - 0.08):
                self.console(xc, F, z_top - thick - 0.15, 0.15, proj - 0.035, 0.035, 0.08, swatch=swatch, segments=5)

    def icicles(self, x0, x1, y, z, count, longest, seed):
        """A loose, uneven row of icicles hanging below z at depth y (clusters, not a picket line)."""
        with self.b.using(swatch=SNOW, slot=1):
            for i in range(count):
                t = (i + 0.2 + 0.6 * rand(seed, i)) / count
                x = x0 + (x1 - x0) * t
                length = longest * (0.25 + 0.75 * rand(seed + 11, i) ** 1.6)
                radius = 0.012 + 0.02 * length / max(longest, 1e-6)
                self.b.add(shapes.icicle((x, y, z + 0.01), radius, length, segments=5, phase=rand(seed + 3, i)))

    # -- the building -------------------------------------------------------------------------

    def build(self):
        self.walls()
        self.basement()
        self.upper_windows()
        self.door()
        self.stoop()
        self.areaway()
        self.cornice()
        self.roof()
        self.side_windows()
        self.side_details()

    def walls(self):
        F = self.front
        frame = ((0.0, F, 0.0), (1.0, 0.0, 0.0), (0.0, 0.0, 1.0))
        u0, u1 = -HALF + CORNER, HALF - CORNER
        low = [(w["x0"], w["x1"], w["z0"], w["z1"]) for w in self.kind("basement")]
        high = [(w["x0"], w["x1"], w["z0"], w["z1"]) for w in self.windows if w["kind"] in ("parlour", "upper")]
        high.append((DOOR[0], DOOR[1], PARLOUR, DOOR_TOP))
        breaks = sorted({h[0] for h in low + high} | {h[1] for h in low + high})
        self.put(shapes.wall(u0, u1, 0.0, BELT, frame, low, breaks_u=breaks), STONE_DARK)
        self.put(shapes.wall(u0, u1, BELT, SOFFIT, frame, high, breaks_u=breaks), BRICK)
        # Softly chamfered front corners (they catch a line of moonlight).
        for s in (-1.0, 1.0):
            a0, a1 = (s * (HALF - CORNER), F, 0.0), (s * (HALF - CORNER), F, PARAPET)
            b0, b1 = (s * HALF, F + CORNER, 0.0), (s * HALF, F + CORNER, PARAPET)
            piece = shapes.Piece([a0, b0, b1, a1])
            n_front, n_side = (0.0, -1.0, 0.0), (s, 0.0, 0.0)
            if s < 0:
                piece.add_face([1, 0, 3, 2], [n_side, n_front, n_front, n_side])
            else:
                piece.add_face([0, 1, 2, 3], [n_front, n_side, n_side, n_front])
            self.put(piece, BRICK)
        # Side and rear walls (party walls: plain brick), up to the parapet.
        left = ((-HALF, 0.0, 0.0), (0.0, -1.0, 0.0), (0.0, 0.0, 1.0))  # u = -y
        right = ((HALF, 0.0, 0.0), (0.0, 1.0, 0.0), (0.0, 0.0, 1.0))  # u = y
        rear = ((0.0, BACK, 0.0), (-1.0, 0.0, 0.0), (0.0, 0.0, 1.0))
        holes = {"left": [], "right": []}
        for w in self.kind("side"):
            holes[w["wall"]].append((w["x0"], w["x1"], w["z0"], w["z1"]))
        self.put(shapes.wall(-BACK, -(F + CORNER), 0.0, PARAPET, left, holes["left"]), BRICK)
        self.put(shapes.wall(F + CORNER, BACK, 0.0, PARAPET, right, holes["right"]), BRICK)
        self.put(shapes.wall(-HALF, HALF, 0.0, PARAPET, rear), BRICK)

    def basement(self):
        F = self.front
        windows = self.kind("basement")
        with self.b.using(swatch=STONE_DARK):
            # Base course, returned along both sides.
            for x0, x1 in ((-HALF - 0.08, STOOP[0]), (STOOP[1], HALF + 0.08)):
                self.b.add(cube((x0, F - 0.12, 0.0), (x1, F, COURSES[0]), 0.03, ("+y", "-z")))
            self.b.add(cube((-HALF - 0.08, F, 0.0), (-HALF, BACK, COURSES[0]), 0.03, ("-y", "-z", "+x")))
            self.b.add(cube((HALF, F, 0.0), (HALF + 0.08, BACK, COURSES[0]), 0.03, ("-y", "-z", "-x")))
        # Banded rustication: deep V-joints between proud courses, cut around the windows. What runs out
        # to a front corner needs a back, because the corner of the wall behind it is cut off.
        with self.b.using(swatch=STONE):
            for z0, z1 in zip(COURSES[:-1], COURSES[1:]):
                cuts = [(w["x0"], w["x1"]) for w in windows if z0 < w["z1"] and z1 > w["z0"]]
                for x0, x1 in _split([(-HALF, STOOP[0]), (STOOP[1], HALF)], cuts):
                    self.b.add(cube((x0, F - BAND, z0 + 0.012), (x1, F, z1 - 0.012), 0.035, () if x0 <= -HALF or x1 >= HALF else ("+y",)))
        for w in windows:
            x0, x1, z0, z1 = w["x0"], w["x1"], w["z0"], w["z1"]
            depth = self.recess["basement"]
            self.opening(x0, x1, z0, z1, depth, swatch=STONE_DARK)
            self.sash(x0, x1, z0, z1, F + depth, w["seed"], muntin=False)
            self.sill(x0 - 0.1, x1 + 0.1, z0, 0.17, 0.07, corbels=False, swatch=STONE)
            with self.b.using(swatch=IRON):  # security bars
                for k in range(5):
                    x = x0 + (x1 - x0) * (k + 0.5) / 5.0
                    self.b.add(shapes.tube([(x, F - 0.035, z0), (x, F - 0.035, z1 + 0.03)], 0.014, segments=6, caps=(None, None)))
                for z in (z0 + 0.22, z1 - 0.2):
                    self.b.add(cube((x0, F - 0.05, z - 0.013), (x1, F - 0.02, z + 0.013), 0.0, ("-x", "+x")))
            self.snow(shapes.snow_sill(x0 - 0.1, x1 + 0.1, F, F - 0.17, z0, 0.05, droop=0.02, seed=int(w["seed"] * 100)))
        # Belt course at the parlour floor, interrupted by the stoop.
        belt = [(0.0, 0.0), (0.09, 0.0), (0.12, 0.04), (0.14, 0.1), (0.14, 0.17), (0.11, 0.2), (0.11, 0.23), (0.0, 0.23)]
        for x0, x1 in ((-HALF, STOOP[0]), (STOOP[1], HALF)):
            self.put(shapes.sweep(belt, [(x0, F, BELT), (x1, F, BELT)], (0.0, -1.0, 0.0)), STONE)
            self.snow(shapes.snow_sill(x0 + 0.02, x1 - 0.02, F, F - 0.12, BELT + 0.23, 0.035, droop=0.015, seed=7, ends=(x0 > -HALF, True)))
        # Base course snow (a thin line along the pavement edge).
        for x0, x1 in ((-HALF - 0.08, STOOP[0]), (STOOP[1], HALF + 0.08)):
            self.snow(shapes.snow_sill(x0, x1, F, F - 0.12, COURSES[0], 0.04, droop=0.0, seed=5))

    def upper_windows(self):
        F = self.front
        for w in self.windows:
            if w["kind"] not in ("parlour", "upper"):
                continue
            x0, x1, z0, z1 = w["x0"], w["x1"], w["z0"], w["z1"]
            depth = self.recess[w["kind"]]
            seed = int(w["seed"] * 1000)
            self.opening(x0, x1, z0, z1, depth, swatch=STONE)
            self.sash(x0, x1, z0, z1, F + depth, w["seed"])
            if w["kind"] == "parlour":
                aw = 0.13
                with self.b.using(swatch=STONE):
                    self.b.add(cube((x0 - aw, F - 0.05, z0), (x0, F, z1 + aw), 0.015, ("+y",)))
                    self.b.add(cube((x1, F - 0.05, z0), (x1 + aw, F, z1 + aw), 0.015, ("+y",)))
                    self.b.add(cube((x0, F - 0.05, z1), (x1, F, z1 + aw), 0.015, ("+y", "-x", "+x")))
                    self.b.add(cube((x0 - aw, F - 0.04, z1 + aw), (x1 + aw, F, z1 + aw + 0.2), 0.012, ("+y",)))
                hood_z = z1 + aw + 0.2
                hood = [(0.0, 0.0), (0.17, 0.0), (0.17, 0.03), (0.21, 0.06), (0.25, 0.13), (0.25, 0.19), (0.0, 0.19)]
                hx0, hx1 = x0 - aw - 0.14, x1 + aw + 0.14
                self.put(shapes.sweep(hood, [(hx0, F, hood_z), (hx1, F, hood_z)], (0.0, -1.0, 0.0), skip_edges=(6,)), STONE)
                for xc in (x0 - aw - 0.06, x1 + aw + 0.06):
                    self.console(xc, F, z1 - 0.24, 0.24 + aw + 0.2, 0.16, 0.05, 0.1, volutes=True)
                self.sill(x0 - aw - 0.05, x1 + aw + 0.05, z0, 0.15, 0.11)
                self.snow(shapes.snow_sill(hx0 + 0.01, hx1 - 0.01, F, F - 0.27, hood_z + 0.19, 0.09, droop=0.05, seed=seed))
                self.icicles(hx0 + 0.1, hx1 - 0.1, F - 0.25, hood_z + 0.18, 4, 0.22, seed)
                self.snow(shapes.snow_sill(x0 - aw - 0.04, x1 + aw + 0.04, F, F - 0.16, z0, 0.06, droop=0.03, seed=seed + 1))
            else:
                ext, lh = 0.12, 0.3
                with self.b.using(swatch=STONE):
                    self.b.add(cube((x0 - ext, F - 0.06, z1), (x1 + ext, F, z1 + lh), 0.02, ("+y",)))
                    xm = (x0 + x1) / 2.0
                    key = [(-0.085, 0.0), (0.085, 0.0), (0.115, lh + 0.05), (-0.115, lh + 0.05)]
                    self.b.add(shapes.prism(key, 0.095, ((xm, F - 0.095, z1 - 0.02), (1.0, 0.0, 0.0), (0.0, 0.0, 1.0), (0.0, 1.0, 0.0)), centered=False, caps=(True, False)))
                    self.b.add(cube((x0 - ext - 0.05, F - 0.12, z1 + lh), (x1 + ext + 0.05, F, z1 + lh + 0.07), 0.02, ("+y",)))
                self.sill(x0 - 0.1, x1 + 0.1, z0, 0.13, 0.09)
                self.snow(shapes.snow_sill(x0 - ext - 0.04, x1 + ext + 0.04, F, F - 0.13, z1 + lh + 0.07, 0.07, droop=0.03, seed=seed))
                self.snow(shapes.snow_sill(x0 - 0.09, x1 + 0.09, F, F - 0.14, z0, 0.055, droop=0.03, seed=seed + 1))
                if w["seed"] > 0.5:
                    self.icicles(x0 - 0.05, x1 + 0.05, F - 0.11, z1 + lh, 3, 0.16, seed)

    def door(self):
        F = self.front
        x0, x1 = DOOR
        depth = self.recess["transom"]
        dy = F + depth  # door and transom glass plane
        transom = self.kind("transom")[0]
        self.opening(x0, x1, PARLOUR, DOOR_TOP, depth, sides="lrt", swatch=STONE)
        self.put(cube((x0, F, PARLOUR - SLAB), (x1, dy, PARLOUR), 0.0, ("-x", "+x", "-y", "+y", "-z")), STONE)
        self.glass(x0, x1, transom["z0"], transom["z1"], dy, transom["seed"])
        jamb, xm = 0.07, (x0 + x1) / 2.0
        with self.b.using(swatch="door_green"):
            add = self.b.add
            add(cube((x0, dy - 0.06, PARLOUR), (x0 + jamb, dy, DOOR_TOP), 0.012, ("+y", "-x", "-z", "+z")))
            add(cube((x1 - jamb, dy - 0.06, PARLOUR), (x1, dy, DOOR_TOP), 0.012, ("+y", "+x", "-z", "+z")))
            add(cube((x0 + jamb, dy - 0.06, 4.38), (x1 - jamb, dy, transom["z0"]), 0.012, ("+y", "-x", "+x")))
            add(cube((x0 + jamb, dy - 0.05, DOOR_TOP - 0.06), (x1 - jamb, dy, DOOR_TOP), 0.01, ("+y", "-x", "+x", "+z")))
            for k in (1, 2):
                xb = x0 + (x1 - x0) * k / 3.0
                add(cube((xb - 0.014, dy - 0.03, transom["z0"]), (xb + 0.014, dy, DOOR_TOP - 0.06), 0.006, ("+y", "-z", "+z")))
            # Double doors with raised panels.
            for a, c in ((x0 + jamb, xm - 0.006), (xm + 0.006, x1 - jamb)):
                add(cube((a, dy - 0.045, PARLOUR + 0.015), (c, dy, 4.38), 0.012, ("+y", "+z")))
                for z_lo, z_hi in ((2.08, 2.95), (3.12, 4.22)):
                    add(cube((a + 0.085, dy - 0.07, z_lo), (c - 0.085, dy - 0.04, z_hi), 0.014, ("+y",)))
        with self.b.using(swatch="gold_trim"):
            for x in (xm - 0.07, xm + 0.07):
                self.b.add(shapes.ellipsoid((x, dy - 0.085, 3.05), (0.03, 0.03, 0.03), 8, 6))
            self.b.add(cube((xm - 0.12, dy - 0.055, 3.32), (xm + 0.12, dy - 0.04, 3.36), 0.004, ("+y",)))
        self.wreath(xm, dy - 0.08, 3.62)
        # The surround: pilasters, console brackets, an entablature and a projecting hood.
        pil = 0.26
        with self.b.using(swatch=STONE):
            add = self.b.add
            for a, c in ((x0 - pil, x0), (x1, x1 + pil)):
                add(cube((a, F - 0.08, PARLOUR), (c, F, 4.98), 0.02, ("+y", "-z")))
                add(cube((a - 0.03, F - 0.11, PARLOUR), (c + 0.03, F, PARLOUR + 0.24), 0.02, ("+y", "-z")))
                add(cube((a - 0.03, F - 0.12, 4.76), (c + 0.03, F, 4.98), 0.02, ("+y",)))
                add(cube((a + 0.05, F - 0.1, PARLOUR + 0.4), (c - 0.05, F - 0.06, 4.6), 0.012, ("+y",)))
            add(cube((x0 - pil - 0.04, F - 0.1, 4.98), (x1 + pil + 0.04, F, 5.28), 0.015, ("+y",)))
        for xc in (x0 - pil / 2.0, x1 + pil / 2.0):
            self.console(xc, F - 0.08, 4.5, 0.78, 0.32, 0.07, 0.15)
        hood = [(0.0, 0.0), (0.36, 0.0), (0.36, 0.04), (0.4, 0.08), (0.45, 0.17), (0.45, 0.24), (0.0, 0.24)]
        hx0, hx1 = x0 - pil - 0.16, x1 + pil + 0.16
        self.put(shapes.sweep(hood, [(hx0, F, 5.28), (hx1, F, 5.28)], (0.0, -1.0, 0.0), skip_edges=(6,)), STONE)
        self.snow(shapes.snow_sill(hx0 + 0.01, hx1 - 0.01, F, F - 0.47, 5.52, 0.12, droop=0.06, seed=31))
        self.icicles(hx0 + 0.12, hx1 - 0.12, F - 0.45, 5.51, 7, 0.32, 41)

    def wreath(self, x, y, z):
        """A lumpy evergreen wreath with a bow, hung on the doors."""
        bump = lambda i, j: 1.0 + 0.28 * shapes.noise2(17, i * 0.9, j * 1.3)
        with self.b.at(m_translate((x, y, z)), m_rotate("x", 90.0)):
            self.put(shapes.torus((0.0, 0.0, 0.0), 0.22, 0.075, segments=20, sides=7, scale=(1.0, 1.0, 0.75), bump=bump), "garland_green")
        with self.b.using(swatch="awning_red"):
            for s in (-1.0, 1.0):
                self.b.add(shapes.ellipsoid((x + s * 0.065, y - 0.05, z - 0.21), (0.06, 0.025, 0.04), 8, 6))
                self.b.add(shapes.tube([(x + s * 0.015, y - 0.05, z - 0.22), (x + s * 0.05, y - 0.055, z - 0.33), (x + s * 0.07, y - 0.05, z - 0.4)], 0.016, segments=5))
            self.b.add(shapes.ellipsoid((x, y - 0.06, z - 0.215), (0.028, 0.025, 0.028), 8, 6))

    def stoop(self):
        F = self.front
        xs0, xs1 = STOOP
        in0, in1 = xs0 + CHEEK, xs1 - CHEEK
        rise = PARLOUR / RISERS
        ys = [LANDING - (RISERS - 1 - i) * TREAD for i in range(RISERS)]
        zs = [(i + 1) * rise for i in range(RISERS)]
        outline = [(ys[0], 0.0), (F, 0.0), (F, zs[-1] - SLAB), (ys[-1], zs[-1] - SLAB)]
        for i in range(RISERS - 1, 0, -1):
            outline.append((ys[i], zs[i - 1] - SLAB))
            outline.append((ys[i - 1], zs[i - 1] - SLAB))
        mass_frame = (((in0 + in1) / 2.0, 0.0, 0.0), (0.0, 1.0, 0.0), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0))
        self.put(shapes.prism(outline, in1 - in0, mass_frame, caps=(False, False), skip_edges=(0, 1)), STONE)
        with self.b.using(swatch=STONE):
            for i in range(RISERS):
                back = ys[i + 1] if i + 1 < RISERS else F
                self.b.add(cube((in0, ys[i] - NOSING, zs[i] - SLAB), (in1, back, zs[i]), 0.012, ("+y", "-x", "+x", "-z")))
        # Cheek walls with a sloped coping.
        cheek = [(CHEEK_FRONT, 0.0), (F, 0.0), (F, CHEEK_HIGH), (LANDING, CHEEK_HIGH), (CHEEK_FRONT, CHEEK_LOW)]
        slope = (CHEEK_HIGH - CHEEK_LOW) / (LANDING - CHEEK_FRONT)
        coping = [(-0.15, 0.0), (0.15, 0.0), (0.15, 0.05), (0.12, COPING), (-0.12, COPING), (-0.15, 0.05)]
        lift = COPING / math.cos(math.atan(slope))
        for xa, xc in ((xs0, in0), (in1, xs1)):
            mid = (xa + xc) / 2.0
            self.put(shapes.prism(cheek, CHEEK, ((mid, 0.0, 0.0), (0.0, 1.0, 0.0), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0)), skip_edges=(0, 1, 2, 3)), STONE)
            path = [(mid, CHEEK_FRONT - 0.03, CHEEK_LOW - 0.03 * slope), (mid, LANDING, CHEEK_HIGH), (mid, F, CHEEK_HIGH)]
            self.put(shapes.sweep(coping, path, (1.0, 0.0, 0.0), caps=(True, False)), STONE)
            snow_path = [(mid, CHEEK_FRONT - 0.02, CHEEK_LOW + lift - 0.03), (mid, LANDING, CHEEK_HIGH + COPING - 0.01), (mid, F - 0.02, CHEEK_HIGH + COPING - 0.01)]
            self.snow(shapes.snow_ridge(snow_path, (1.0, 0.0, 0.0), 0.13, 0.13, 0.05, seed=int(mid * 100) + 400, ends=(True, False)))
        top = lambda y: (CHEEK_LOW + (y - CHEEK_FRONT) * slope + lift) if y < LANDING else CHEEK_HIGH + COPING
        # Cast-iron railings: newel, handrail, a lower rail and square balusters.
        marker_x, newel_y = self.lantern[0], self.lantern[1]
        rail_h = 0.86
        for xc in ((xs0 + in0) / 2.0, (in1 + xs1) / 2.0):
            with self.b.using(swatch=IRON):
                path = [(xc, newel_y, top(newel_y) + rail_h), (xc, LANDING, top(LANDING) + rail_h), (xc, F - 0.03, top(LANDING) + rail_h)]
                self.b.add(shapes.tube(path, 0.028, segments=8))
                low = [(xc, newel_y, top(newel_y) + 0.13), (xc, LANDING, top(LANDING) + 0.13), (xc, F - 0.03, top(LANDING) + 0.13)]
                self.b.add(shapes.tube(low, 0.014, segments=6))
                y = -8.22
                while y < F - 0.12:
                    base = top(y) - 0.02
                    self.b.add(cube((xc - 0.011, y - 0.011, base), (xc + 0.011, y + 0.011, top(y) + rail_h), 0.0, ("-z", "+z")))
                    y += 0.19
            self.newel(xc, newel_y, top(newel_y), lantern=abs(xc - marker_x) < 0.2)
        # Snow on the treads, shovelled clear down the middle.
        for i in range(RISERS):
            back = ys[i + 1] if i + 1 < RISERS else F
            y_mid = (ys[i] - NOSING + back) / 2.0
            half = (back - ys[i] + NOSING) / 2.0
            reach = 0.34 + 0.08 * rand(21, i)
            self.snow(shapes.snow_ridge([(in0, y_mid, zs[i]), (in0 + reach, y_mid, zs[i])], (0.0, -1.0, 0.0), half, half + 0.012, 0.05, droop=0.02, seed=60 + i, ends=(False, True), step=0.09))
            reach = 0.3 + 0.1 * rand(22, i)
            self.snow(shapes.snow_ridge([(in1 - reach, y_mid, zs[i]), (in1, y_mid, zs[i])], (0.0, -1.0, 0.0), half, half + 0.012, 0.05, droop=0.02, seed=80 + i, ends=(True, False), step=0.09))
        # Garden-level door tucked under the stoop, facing the areaway.
        with self.b.using(swatch="door_green"):
            self.b.add(cube((xs1, -5.95, 0.02), (xs1 + 0.035, -5.25, 1.5), 0.01, ("-x",)))
            for z_lo, z_hi in ((0.2, 0.72), (0.86, 1.36)):
                self.b.add(cube((xs1 + 0.035, -5.85, z_lo), (xs1 + 0.055, -5.35, z_hi), 0.008, ("-x",)))
        self.put(cube((xs1, -6.05, 1.5), (xs1 + 0.07, -5.15, 1.64), 0.015, ("-x",)), STONE_DARK)

    def newel(self, x, y, z, lantern):
        """A cast-iron newel post; the left one carries the stoop lantern (MK_bulb_000 sits in its glass)."""
        height = 0.955
        profile = [(0.09, 0.0), (0.09, 0.05), (0.07, 0.09), (0.05, 0.14), (0.042, 0.2), (0.042, 0.62), (0.055, 0.66),
                   (0.068, 0.72), (0.068, 0.8), (0.05, 0.84), (0.05, 0.9), (0.062, 0.93), (0.0, 0.955)]
        scale = height / 0.955
        with self.b.using(swatch=IRON):
            self.b.add(shapes.lathe([(r, h * scale) for r, h in profile], 10, (x, y, z)))
        top = z + height
        if not lantern:
            self.put(shapes.ellipsoid((x, y, top + 0.05), (0.066, 0.066, 0.066), 10, 7), IRON)
            self.snow(shapes.ellipsoid((x, y, top + 0.1), (0.05, 0.05, 0.025), 8, 4))
            return
        with self.b.using(swatch=IRON):
            self.b.add(cube((x - 0.12, y - 0.12, top), (x + 0.12, y + 0.12, top + 0.03), 0.01))
            for sx in (-1.0, 1.0):
                for sy in (-1.0, 1.0):
                    self.b.add(cube((x + sx * 0.095 - 0.013, y + sy * 0.095 - 0.013, top + 0.03), (x + sx * 0.095 + 0.013, y + sy * 0.095 + 0.013, top + 0.31), 0.0, ("-z", "+z")))
            self.b.add(cube((x - 0.118, y - 0.118, top + 0.31), (x + 0.118, y + 0.118, top + 0.335), 0.008))
            self.b.add(shapes.pyramid((x, y, top + 0.335), 0.27, 0.13))
            self.b.add(shapes.ellipsoid((x, y, top + 0.48), (0.026, 0.026, 0.026), 8, 6))
        self.put(cube((x - 0.083, y - 0.083, top + 0.03), (x + 0.083, y + 0.083, top + 0.31), 0.0, ("-z", "+z")), "lamp_gold")
        centre = (x, y, top + 0.17)
        if max(abs(a - b) for a, b in zip(centre, self.lantern)) > 0.02:
            raise ValueError("the stoop lantern's glass centre %s does not hold the marker %s" % (centre, self.lantern))
        self.snow(shapes.ellipsoid((x, y, top + 0.39), (0.075, 0.075, 0.035), 8, 4))

    def areaway(self):
        F = self.front
        x0, x1 = FENCE_X
        y = FENCE_Y
        end_y = F - 0.12
        with self.b.using(swatch=STONE_DARK):  # granite curb under the fence
            self.b.add(cube((x0, y - 0.11, 0.0), (x1 + 0.11, y + 0.11, 0.15), 0.02, ("-z", "-x")))
            self.b.add(cube((x1 - 0.11, y + 0.11, 0.0), (x1 + 0.11, end_y, 0.15), 0.02, ("-z", "-y", "+y")))
        self.snow(shapes.snow_ridge([(x0, y, 0.15), (x1 + 0.11, y, 0.15)], (0.0, -1.0, 0.0), 0.11, 0.12, 0.05, droop=0.02, seed=91, ends=(False, True)))
        self.snow(shapes.snow_ridge([(x1, y + 0.11, 0.15), (x1, end_y, 0.15)], (1.0, 0.0, 0.0), 0.11, 0.12, 0.05, droop=0.02, seed=92, ends=(False, False)))
        posts = [(x0 + 0.06, y), (1.05, y), (x1, y), (x1, end_y - 0.06)]
        with self.b.using(swatch=IRON):
            for px, py in posts:
                self.b.add(cube((px - 0.035, py - 0.035, 0.15), (px + 0.035, py + 0.035, 1.12), 0.01, ("-z",)))
                self.b.add(cube((px - 0.048, py - 0.048, 1.12), (px + 0.048, py + 0.048, 1.15), 0.008))
                self.b.add(shapes.ellipsoid((px, py, 1.2), (0.045, 0.045, 0.05), 8, 6))
            for z in (0.24, 0.93):
                self.b.add(cube((x0 + 0.06, y - 0.014, z), (x1, y + 0.014, z + 0.03), 0.0, ("-x", "+x")))
                self.b.add(cube((x1 - 0.014, y, z), (x1 + 0.014, end_y - 0.06, z + 0.03), 0.0, ("-y", "+y")))
            pickets = []
            x = x0 + 0.06 + 0.13
            while x < x1 - 0.07:
                if abs(x - 1.05) > 0.06:
                    pickets.append((x, y))
                x += 0.13
            yy = y + 0.13
            while yy < end_y - 0.12:
                pickets.append((x1, yy))
                yy += 0.13
            for px, py in pickets:
                self.b.add(cube((px - 0.011, py - 0.011, 0.15), (px + 0.011, py + 0.011, 0.99), 0.0, ("-z", "+z")))
                self.b.add(shapes.pyramid((px, py, 0.99), 0.042, 0.085))
        for px, py in posts:
            self.snow(shapes.ellipsoid((px, py, 1.245), (0.04, 0.04, 0.022), 8, 4))

    def cornice(self):
        F = self.front
        with self.b.using(swatch=CORNICE):
            add = self.b.add
            add(cube((-HALF - 0.06, F - 0.06, FRIEZE[0]), (HALF + 0.06, F, FRIEZE[1]), 0.015, ("+y",)))
            for s in (-1.0, 1.0):
                xa, xb = (-HALF - 0.06, -HALF) if s < 0 else (HALF, HALF + 0.06)
                add(cube((xa, F, FRIEZE[0]), (xb, -4.2, FRIEZE[1]), 0.015, ("-y", "+x" if s < 0 else "-x")))
            # Raised frieze panels and a dentil course between the brackets.
            for a, c in zip(BRACKETS[:-1], BRACKETS[1:]):
                add(cube((a + 0.2, F - 0.08, FRIEZE[0] + 0.08), (c - 0.2, F - 0.06, FRIEZE[1] - 0.12), 0.01, ("+y",)))
                count = int((c - a - 0.24) / 0.125)
                for k in range(count):
                    x = a + 0.12 + (k + 0.5) * (c - a - 0.24) / count
                    add(cube((x - 0.032, F - 0.15, FRIEZE[1]), (x + 0.032, F - 0.06, FRIEZE[1] + 0.1), 0.0, ("+y",)))
        for x in BRACKETS:
            self.console(x, F - 0.06, 11.88, SOFFIT - 11.88, 0.49, 0.13, 0.17, swatch=CORNICE, segments=9, volutes=True)
        for s in (-1.0, 1.0):
            self.console(s * (HALF + 0.06), -4.55, 11.88, SOFFIT - 11.88, 0.49, 0.13, 0.17, out=(s, 0.0, 0.0), swatch=CORNICE, segments=9, volutes=True)
        # The crown: soffit, fascia, bead and a cyma recta, swept round the front corners.
        crown = [(0.0, 0.0), (0.55, 0.0), (0.55, 0.07), (0.6, 0.09), (0.6, 0.14)]
        for k in range(1, 7):
            t = k / 6.0
            crown.append((0.6 + 0.2 * (1.0 - math.cos(math.pi * t)) / 2.0, 0.14 + 0.26 * t))
        crown += [(0.83, 0.42), (0.83, 0.48), (-0.25, 0.48), (-0.25, ROOF - SOFFIT), (0.0, ROOF - SOFFIT)]
        n = len(crown)
        path = [(-HALF, -4.2, SOFFIT), (-HALF, F, SOFFIT), (HALF, F, SOFFIT), (HALF, -4.2, SOFFIT)]
        outs = [(-1.0, 0.0, 0.0), (0.0, -1.0, 0.0), (1.0, 0.0, 0.0)]
        self.put(shapes.sweep(crown, path, outs, skip_edges=(n - 2, n - 1)), CORNICE)
        top = SOFFIT + 0.48
        snow_path = [(-HALF - 0.38, -4.2, top), (-HALF - 0.38, F - 0.38, top), (HALF + 0.38, F - 0.38, top), (HALF + 0.38, -4.2, top)]
        self.snow(shapes.snow_ridge(snow_path, outs, 0.58, 0.47, 0.15, droop=0.07, seed=101, noise=0.25, ends=(True, True), sides=9, step=0.25))
        self.icicles(-HALF - 0.6, -0.9, F - 0.85, top - 0.01, 9, 0.42, 111)
        self.icicles(0.4, HALF + 0.6, F - 0.85, top - 0.01, 7, 0.36, 121)

    def roof(self):
        F = self.front
        with self.b.using(swatch=BRICK):
            # Parapet inner faces (the front one is part of the cornice).
            for s in (-1.0, 1.0):
                x = s * INNER
                frame = ((x, 0.0, 0.0), (0.0, -s, 0.0), (0.0, 0.0, 1.0))  # faces the roof
                lo, hi = (-4.75, 4.2) if s > 0 else (-4.2, 4.75)
                self.b.add(shapes.wall(lo, hi, ROOF, PARAPET, frame))
            self.b.add(shapes.wall(-INNER, INNER, ROOF, PARAPET, ((0.0, 4.75, 0.0), (1.0, 0.0, 0.0), (0.0, 0.0, 1.0))))
        with self.b.using(swatch=STONE_DARK):  # copings
            for s in (-1.0, 1.0):
                xa, xb = (-HALF - 0.05, -INNER + 0.05) if s < 0 else (INNER - 0.05, HALF + 0.05)
                self.b.add(cube((xa, F, PARAPET), (xb, BACK + 0.05, PARAPET + 0.08), 0.02, ("-z",)))
            self.b.add(cube((-INNER + 0.01, 4.7, PARAPET), (INNER - 0.01, BACK + 0.05, PARAPET + 0.08), 0.02, ("-z", "-x", "+x")))
        for s in (-1.0, 1.0):
            x = s * (HALF - 0.12)
            stops = [cy for side, cy in BREASTS if side == s]
            runs = _split([(F + 0.02, BACK + 0.03)], [(cy - 0.48, cy + 0.48) for cy in stops])
            for k, (ya, yb) in enumerate(runs):
                ends = (ya < F + 0.1, yb > BACK - 0.1)
                self.snow(shapes.snow_ridge([(x, ya, PARAPET + 0.08), (x, yb, PARAPET + 0.08)], (s, 0.0, 0.0), 0.17, 0.19, 0.06, droop=0.02, seed=131 + int(s) + 7 * k, ends=ends))
        self.snow(shapes.snow_ridge([(-HALF + 0.02, 4.87, PARAPET + 0.08), (HALF - 0.02, 4.87, PARAPET + 0.08)], (0.0, 1.0, 0.0), 0.17, 0.19, 0.06, droop=0.02, seed=137))
        # Roof snow blanket: drifted against the parapets and round everything standing on the roof.
        stacks = [self.stack_box(side, cy) for side, cy in BREASTS] + [(cx - 0.35, cx + 0.35, cy - 0.5, cy + 0.5) for cx, cy in STACKS]
        blocks = stacks + [(0.7, 1.7, 2.3, 3.4), (-1.4, -0.3, 0.3, 1.5)]  # + the hatch and the skylight
        cell = 0.3

        def drifts(x, y):
            d = min(math.hypot(max(a - x, 0.0, x - c), max(e - y, 0.0, y - f)) for a, c, e, f in blocks)
            return 1.0 + 0.55 * math.exp(-d / 0.3)

        def buried(x, y):
            h = cell / 2.0 + 0.02
            return any(a + h < x < c - h and e + h < y < f - h for a, c, e, f in blocks)

        self.snow(shapes.snow_field(-INNER, INNER, -4.75, 4.75, ROOF, 0.21, cell=cell, seed=141, noise=0.3, scale=1.3, shape=drifts, skip=buried,
                                    edges={"-x": "wall", "+x": "wall", "+y": "wall", "-y": "soft"}))
        for x0, x1, y0, y1 in stacks:
            self.chimney(x0, x1, y0, y1, 0.0 if x0 < -HALF or x1 > HALF else ROOF - 0.05)
        # Roof hatch bulkhead.
        with self.b.using(swatch="roof_slate"):
            self.b.add(cube((0.7, 2.3, ROOF - 0.05), (1.7, 3.4, 13.45), 0.03, ("-z",)))
            self.b.add(cube((0.65, 2.25, 13.45), (1.75, 3.45, 13.53), 0.025))
        self.snow(shapes.snow_field(0.67, 1.73, 2.27, 3.43, 13.53, 0.1, cell=0.25, seed=151))
        # Skylight over the stairwell.
        self.put(cube((-1.4, 0.3, ROOF - 0.05), (-0.3, 1.5, 13.2), 0.025, ("-z",)), "roof_slate")
        gable = [(-0.6, 0.0), (0.6, 0.0), (0.0, 0.3)]
        frame = ((-0.85, 0.9, 13.2), (0.0, 1.0, 0.0), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0))
        self.put(shapes.prism(gable, 1.1, frame, skip_edges=(0,)), "cold_slate")
        self.snow(shapes.snow_ridge([(-1.36, 0.6, 13.22), (-0.34, 0.6, 13.22)], (0.0, -1.0, 0.0), 0.1, 0.25, 0.08, droop=0.02, seed=161))
        # Vent pipes with mushroom caps.
        with self.b.using(swatch=IRON):
            for vx, vy in ((-1.9, 3.6), (2.0, -2.9), (2.25, -2.75)):
                self.b.add(shapes.cylinder((vx, vy, ROOF - 0.05), 0.05, 0.75, segments=8, caps=(None, "flat")))
                self.b.add(shapes.lathe([(0.0, 0.0), (0.1, 0.0), (0.08, 0.05), (0.0, 0.08)], 8, (vx, vy, ROOF + 0.72)))

    @staticmethod
    def stack_box(side, cy):
        """Footprint (x0, x1, y0, y1) of a breast's stack: flush with the breast, reaching into the roof."""
        x_out, x_in = side * (HALF + BREAST), side * (HALF - 0.6)
        return (min(x_out, x_in), max(x_out, x_in), cy - 0.5, cy + 0.5)

    def chimney(self, x0, x1, y0, y1, z0):
        """A brick stack with a corbelled top, a stone cap, two clay pots and a snow cap. A stack that
        starts at z0 = 0 is a chimney breast: it rises out of the ground up the side wall."""
        z1 = STACK_TOP
        cx, cy = (x0 + x1) / 2.0, (y0 + y1) / 2.0
        with self.b.using(swatch=BRICK):
            self.b.add(cube((x0, y0, z0), (x1, y1, z1), 0.025, ("-z",)))
            self.b.add(cube((x0 - 0.05, y0 - 0.05, z1), (x1 + 0.05, y1 + 0.05, z1 + 0.1), 0.02, ("-z",)))
            self.b.add(cube((x0 - 0.1, y0 - 0.1, z1 + 0.1), (x1 + 0.1, y1 + 0.1, z1 + 0.2), 0.02))
        self.put(cube((x0 - 0.12, y0 - 0.12, z1 + 0.2), (x1 + 0.12, y1 + 0.12, z1 + 0.27), 0.02), STONE_DARK)
        cap = z1 + 0.27
        pot = [(0.11, 0.0), (0.125, 0.06), (0.1, 0.3), (0.118, 0.34), (0.118, 0.4), (0.085, 0.4), (0.085, 0.3), (0.0, 0.3)]
        for dy in (-0.22, 0.22):
            self.put(shapes.lathe(pot, 10, (cx, cy + dy, cap - 0.02)), "brick_red")
        self.snow(shapes.snow_field(x0 - 0.11, x1 + 0.11, y0 - 0.11, y1 + 0.11, cap, 0.09, cell=0.2, seed=int(cy * 10) + 170))
        if z0 == 0.0:
            # The breast's shoulders: a stone weathering where it steps in under the stack's corbels.
            side = 1.0 if cx > 0 else -1.0
            xa, xb = sorted((side * HALF, side * (HALF + BREAST + 0.04)))
            self.put(cube((xa, y0 - 0.04, 5.85), (xb, y1 + 0.04, 5.95), 0.015), STONE)
            self.put(cube((xa, y0 - 0.04, 9.05), (xb, y1 + 0.04, 9.15), 0.015), STONE)
            for z in (5.95, 9.15):
                xs = side * (HALF + BREAST + 0.02)
                self.snow(shapes.snow_ridge([(xs, y0 - 0.02, z), (xs, y1 + 0.02, z)], (side, 0.0, 0.0), 0.015, 0.05, 0.035, droop=0.015, seed=int(z * 10 + cy * 7), step=0.12))

    def side_windows(self):
        """Small lot-line windows in the party walls: built like facade windows, then turned onto the wall."""
        F = self.front
        for w in self.kind("side"):
            s = -1.0 if w["wall"] == "left" else 1.0
            x0, x1, z0, z1 = w["x0"], w["x1"], w["z0"], w["z1"]
            depth = self.recess["side"]
            seed = int(w["seed"] * 1000)
            with self.b.at(m_translate((s * HALF, 0.0, 0.0)), m_rotate("z", 90.0 * s), m_translate((0.0, -F, 0.0))):
                self.opening(x0, x1, z0, z1, depth)
                self.sash(x0, x1, z0, z1, F + depth, w["seed"], muntin=False)
                with self.b.using(swatch=STONE):
                    self.b.add(cube((x0 - 0.1, F - 0.05, z1), (x1 + 0.1, F, z1 + 0.2), 0.015, ("+y",)))
                self.sill(x0 - 0.07, x1 + 0.07, z0, 0.11, 0.08, corbels=False)
                self.snow(shapes.snow_sill(x0 - 0.09, x1 + 0.09, F, F - 0.07, z1 + 0.2, 0.05, droop=0.02, seed=seed))
                self.snow(shapes.snow_sill(x0 - 0.06, x1 + 0.06, F, F - 0.12, z0, 0.05, droop=0.03, seed=seed + 1))

    def downspout(self, s):
        """A leader down a party wall behind the cornice return: head, pipe, wall straps and a shoe."""
        y = DOWNSPOUT_Y
        x = s * (HALF + 0.075)
        r = 0.042
        head_lo, head_hi = 12.05, 12.32
        xa, xb = sorted((s * HALF, s * (HALF + 0.17)))
        with self.b.using(swatch=IRON):
            self.b.add(cube((xa, y - 0.12, head_lo), (xb, y + 0.12, head_hi - 0.03), 0.015))
            la, lb = (xa, xb + 0.015) if s > 0 else (xa - 0.015, xb)  # a rolled lip round the top
            self.b.add(cube((la, y - 0.135, head_hi - 0.03), (lb, y + 0.135, head_hi), 0.01))
            self.b.add(shapes.cylinder((x, y, 0.42), r, head_lo - 0.42, segments=8, caps=(None, None)))
            self.b.add(shapes.tube([(x, y, 0.46), (x, y, 0.3), (x, y - 0.07, 0.19), (x, y - 0.22, 0.14)], r, segments=8, caps=(None, "flat")))
            for z in (1.6, 3.8, 6.0, 8.2, 10.4):
                self.b.add(shapes.cylinder((x, y, z), r + 0.009, 0.04, segments=8))
        self.snow(shapes.snow_field(xa + 0.01, xb - 0.01, y - 0.11, y + 0.11, head_hi, 0.045, cell=0.08, seed=180 + int(s)))

    def side_details(self):
        """Downspouts, and iron tie-rod anchors (stars) at the floor lines of both party walls."""
        for s in (-1.0, 1.0):
            self.downspout(s)
        star = shapes.star_outline(5, 0.15, 0.065)
        for s in (-1.0, 1.0):
            for y in STARS:
                for z in (5.85, 9.05):
                    frame = ((s * HALF, y, z), (0.0, -s, 0.0), (0.0, 0.0, 1.0), (s, 0.0, 0.0))
                    self.put(shapes.prism(star, 0.03, frame, centered=False, caps=(False, True)), IRON)


def _split(segments, cuts):
    """Remove the (x0, x1) cuts from a list of (x0, x1) segments."""
    out = []
    for a, c in segments:
        pieces = [(a, c)]
        for x0, x1 in cuts:
            next_pieces = []
            for p, q in pieces:
                if x1 <= p or x0 >= q:
                    next_pieces.append((p, q))
                    continue
                if x0 > p:
                    next_pieces.append((p, x0))
                if x1 < q:
                    next_pieces.append((x1, q))
            pieces = next_pieces
        out.extend(pieces)
    return out


def build_brownstone(spec, palette, lantern):
    """The Brownstone mesh object (with _WINDOW and the UVWindow probe). lantern: MK_bulb_000's location."""
    mesh = Mesh(spec["object"], ["M_Palette", "M_Snow"])
    b = Builder(mesh, palette)
    b.attribute("_WINDOW", "FLOAT2", (0.0, 0.0))
    b.uv_layer("UVWindow", (0.0, 0.0))
    b.paint(BRICK)
    Brownstone(b, spec, lantern).build()
    mesh.check()
    return mesh
