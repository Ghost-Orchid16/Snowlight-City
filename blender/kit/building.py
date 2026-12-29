"""Massing shared by every catalogue building: boxes ("blocks") whose four walls carry openings,
facade-local drawing on any side, cornices round chosen sides, and the mesh setup every building
needs (M_Palette + M_Snow, _WINDOW and the UVWindow probe, one fresh seed per window).

Blender space: metres, Z up, the front faces -Y, origin at the base centre of the main block.
"""

from contextlib import contextmanager

from . import masks, parts, shapes
from .mesh import Builder, Mesh, m_rotate, m_translate

SIDES = ("front", "right", "back", "left")  # counter-clockwise seen from above
PROFILES = {
    "crown": [(0.0, 0.0), (0.5, 0.0), (0.5, 0.07), (0.55, 0.09), (0.55, 0.14), (0.6, 0.18), (0.66, 0.26), (0.72, 0.33),
              (0.76, 0.38), (0.76, 0.46), (0.0, 0.46)],
    "simple": [(0.0, 0.0), (0.12, 0.0), (0.12, 0.06), (0.2, 0.12), (0.26, 0.2), (0.3, 0.24), (0.3, 0.32), (0.0, 0.32)],
    "deco": [(0.0, 0.0), (0.1, 0.0), (0.1, 0.15), (0.2, 0.15), (0.2, 0.3), (0.3, 0.3), (0.3, 0.42), (0.0, 0.42)],
    "slab": [(0.0, 0.0), (0.35, 0.0), (0.35, 0.22), (0.0, 0.22)],
    "band": [(0.0, 0.0), (0.08, 0.0), (0.08, 0.16), (0.0, 0.16)],
}


class Block:
    """A box of walls from (x0, y0, z0) to (x1, y1, z1). openings[side]: holes in facade-local (x, z)."""

    def __init__(self, x0, x1, y0, y1, z0, z1, wall, sides=SIDES):
        self.x0, self.x1, self.y0, self.y1, self.z0, self.z1 = x0, x1, y0, y1, z0, z1
        self.wall = wall
        self.sides = tuple(sides)
        self.openings = {side: [] for side in SIDES}

    def frame(self, side):
        """(origin, angle, (u0, u1)) of a side: facade-local x runs from u0 to u1."""
        if side == "front":
            return (0.0, self.y0, 0.0), 0.0, (self.x0, self.x1)
        if side == "right":
            return (self.x1, 0.0, 0.0), 90.0, (self.y0, self.y1)
        if side == "back":
            return (0.0, self.y1, 0.0), 180.0, (-self.x1, -self.x0)
        return (self.x0, 0.0, 0.0), -90.0, (-self.y1, -self.y0)

    def span(self, side):
        return self.frame(side)[2]

    def hole(self, side, x0, x1, z0, z1):
        self.openings[side].append((x0, x1, z0, z1))


class Building:
    """Start a building mesh; archetypes add blocks, openings and parts, then call finish()."""

    def __init__(self, spec, palette):
        self.spec = spec
        self.seed = float(spec["seed"])
        self.iseed = int(self.seed * 10007)
        self.colours = dict(spec.get("colours", {}))
        self.mesh = Mesh(spec["id"], ["M_Palette", "M_Snow", masks.MATERIAL])
        self.b = Builder(self.mesh, palette)
        self.b.attribute("_WINDOW", "FLOAT2", (0.0, 0.0))
        self.b.uv_layer("UVWindow", (0.0, 0.0))
        masks.add(self.b)
        self.b.paint("concrete")
        self.k = parts.Kit(self.b)
        self.blocks = []
        self._windows = self._tenants = 0

    def colour(self, key, default):
        return self.colours.get(key, default)

    def opt(self, key, default=None):
        return self.spec.get(key, default)

    def window_seed(self):
        """A fresh per-window seed in (0.02, 0.98): each window lights (or not) on its own."""
        self._windows += 1
        return round(0.02 + 0.96 * parts.rand(self.iseed + 7, self._windows), 4)

    def tenants(self, counts, floors):
        """Seeds for the windows of an office building: whoever has a few rooms side by side, also round a corner,
        works in all of them or has gone home from all of them. counts: how many windows each side has, in their
        order round the building. Gives back seed(side, floor, window)."""
        first, total = {}, 0
        for side, count in counts.items():
            first[side], total = total, total + count
        self._tenants += 1
        table = []
        for floor in range(floors):
            dice, drawn = self.iseed + 7919 * self._tenants + 211 * floor, [0]

            def draw():
                drawn[0] += 1
                return parts.rand(dice, drawn[0])

            night = draw()  # on some floors all lights are on, on some hardly any
            row, at = [0.0] * total, int(draw() * total)
            left = total
            while left > 0:
                lit = draw() < (0.95 if night < 0.06 else 0.12 if night < 0.2 else 0.5)
                rooms = min(left, 1 + int(draw() * (9.0 if night < 0.06 else 3.6)))
                own = int(101.0 * draw())
                while ((own * 37) % 101 < 101.0 * self.b.palette.surfaces["lit"]["office"]) != lit:
                    own = (own + 1 + int(97.0 * draw())) % 101
                for _ in range(rooms):
                    row[at] = round((own + 101 * int(10.0 * draw()) + 0.5) / 1024.0, 5)
                    at, left = (at + 1) % total, left - 1
            table.append(row)
        return lambda side, floor, window: table[floor][first[side] + window]

    def block(self, x0, x1, y0, y1, z0, z1, wall, sides=SIDES):
        blk = Block(x0, x1, y0, y1, z0, z1, wall, sides)
        self.blocks.append(blk)
        return blk

    @contextmanager
    def facade(self, block, side):
        origin, angle, _ = block.frame(side)
        with self.b.at(m_translate(origin), m_rotate("z", angle)):
            yield

    def walls(self, block, breaks=()):
        """breaks: heights at which the walls have corners, for light that changes on the way up (Kit.floodlit)."""
        for side in block.sides:
            u0, u1 = block.span(side)
            with self.facade(block, side):
                self.k.put(shapes.wall(u0, u1, block.z0, block.z1, parts.WALL_FRAME, block.openings[side], breaks_v=breaks), block.wall)

    def grid(self, block, side, columns, floors, width, *, margin=None):
        """Window rectangles (x0, x1, z0, z1) on a side: `columns` evenly spaced across it, one per
        (z0, z1) in floors. They are registered as holes."""
        u0, u1 = block.span(side)
        span = u1 - u0
        rects = []
        for c in range(columns):
            xc = u0 + span * (c + 0.5) / columns
            for z0, z1 in floors:
                rects.append((xc - width / 2.0, xc + width / 2.0, z0, z1))
                block.hole(side, xc - width / 2.0, xc + width / 2.0, z0, z1)
        return rects

    def cornice(self, block, z, *, sides=("front",), profile="crown", scale=1.0, swatch="limestone", returns=0.6,
                brackets=0.0, dentils=False, snow=True, snow_back=0.28, icicles=0, bracket_sides=("front",)):
        """A moulded cornice at height z swept round the given sides (counter-clockwise order), or "all".
        Open ends get short returns. brackets: spacing of console brackets (0 = none). snow_back: how far
        its snow reaches in over the wall top behind it."""
        prof = [(u * scale, v * scale) for u, v in PROFILES[profile]]
        height = max(v for _, v in prof)
        depth = max(u for u, _ in prof)
        if shapes.COARSE == 2:
            prof, brackets, dentils = [(0.0, 0.0), (depth, 0.0), (depth, height), (0.0, height)], 0.0, False
        x0, x1, y0, y1 = block.x0, block.x1, block.y0, block.y1
        corners = {"front": ((x0, y0), (x1, y0)), "right": ((x1, y0), (x1, y1)), "back": ((x1, y1), (x0, y1)), "left": ((x0, y1), (x0, y0))}
        outs = {"front": (0.0, -1.0, 0.0), "right": (1.0, 0.0, 0.0), "back": (0.0, 1.0, 0.0), "left": (-1.0, 0.0, 0.0)}
        if sides == "all":
            mx = (x0 + x1) / 2.0
            pts = [(mx, y0), (x1, y0), (x1, y1), (x0, y1), (x0, y0), (mx, y0)]
            seg_outs = [outs["front"], outs["right"], outs["back"], outs["left"], outs["front"]]
            ends = (False, False)
            side_list = list(SIDES)
        else:
            side_list = list(sides)
            pts = [corners[side_list[0]][0]] + [corners[s][1] for s in side_list]
            seg_outs = [outs[s] for s in side_list]
            first, last = side_list[0], side_list[-1]
            prev = SIDES[(SIDES.index(first) - 1) % 4]
            nxt = SIDES[(SIDES.index(last) + 1) % 4]
            a = corners[prev][1]
            b_dir = (corners[prev][1][0] - corners[prev][0][0], corners[prev][1][1] - corners[prev][0][1])
            length = max(1e-6, (b_dir[0] ** 2 + b_dir[1] ** 2) ** 0.5)
            start = (a[0] - b_dir[0] / length * returns, a[1] - b_dir[1] / length * returns)
            c = corners[nxt][0]
            n_dir = (corners[nxt][1][0] - c[0], corners[nxt][1][1] - c[1])
            length = max(1e-6, (n_dir[0] ** 2 + n_dir[1] ** 2) ** 0.5)
            end = (c[0] + n_dir[0] / length * returns, c[1] + n_dir[1] / length * returns)
            pts = [start] + pts + [end]
            seg_outs = [outs[prev]] + seg_outs + [outs[nxt]]
            ends = (True, True)
        path = [(px, py, z) for px, py in pts]
        n = len(prof)
        self.k.put(shapes.sweep(prof, path, seg_outs, skip_edges=(n - 1,)), swatch)
        for side in side_list:
            u0, u1 = block.span(side)
            with self.facade(block, side):
                if brackets and side in bracket_sides:
                    count = max(2, int(round((u1 - u0) / brackets)) + 1)
                    for i in range(count):
                        xb = u0 + 0.25 + (u1 - u0 - 0.5) * i / (count - 1)
                        parts.console(self.k, xb, 0.0, z - 0.62 * scale, 0.62 * scale, depth * 0.62, 0.12 * scale,
                                      0.15 * scale, swatch, segments=6, volutes=True)
                if dentils and side in bracket_sides:
                    count = int((u1 - u0) / (0.16 * scale))
                    for i in range(count):
                        xd = u0 + (i + 0.5) * (u1 - u0) / count
                        self.k.put(shapes.box_between((xd - 0.035 * scale, -0.1 * scale, z - 0.1 * scale), (xd + 0.035 * scale, 0.0, z), 0.0, ("+y", "+z")), swatch)
                if icicles:
                    self.k.icicles(u0 + 0.2, u1 - 0.2, -depth + 0.06, z + height - 0.01, icicles, 0.34, self.iseed + int(u0 * 10))
        if snow:
            spath = [(px, py, z + height) for px, py in pts]
            perimeter = sum(((bx - ax) ** 2 + (by - ay) ** 2) ** 0.5 for (ax, ay), (bx, by) in zip(pts[:-1], pts[1:]))
            self.k.snow(shapes.snow_ridge(spath, seg_outs, snow_back, depth * 0.9, 0.1 * max(1.0, scale), droop=0.05,
                                          seed=self.iseed + 101, noise=0.3, ends=ends, sides=6 if perimeter < 30 else 5,
                                          step=0.35 if perimeter < 30 else 0.6))
        return height

    def finish(self):
        masks.tidy(self.mesh)
        self.mesh.check()
        return self.mesh
