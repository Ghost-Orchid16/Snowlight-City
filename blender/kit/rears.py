"""The walls that no street front looks at: the backs of buildings in a row, and gable walls at a corner.

The city can be turned round, so no wall may be blank. A Rear gives one plain windows, a back door under
a lantern, a rain pipe and, behind a kitchen, a steel duct. It is planned before the walls go up, because
it needs holes in them, and built last, so that the windows of the front keep the seeds that they have.

wall_windows() is a model of its own: windows that lie on a blank side wall. The city map puts them on the
last house of a row, where the neighbour would be.
"""

from . import letters, parts, shapes
from .shapes import box_between as cube
from .street import Asset
from .towers import simple_window


class Rear:
    """floors: how high every floor lies, the lowest first. columns: windows to a floor, evenly spaced.
    door: the column with the back door at ground level. low, high: a window above its floor."""

    def __init__(self, B, blocks, floors, columns, *, side="back", door=None, width=0.95, low=0.75, high=2.35):
        self.B, self.block, self.side = B, blocks[-1], side
        u0, u1 = self.block.span(side)
        self.windows, self.door = [], None
        for c in range(columns):
            xc = u0 + (u1 - u0) * (c + 0.5) / columns
            if c == door:
                self.door = (xc - 0.48, xc + 0.48, 0.12, 2.2)
            self.windows += [(xc - width / 2.0, xc + width / 2.0, z + low, z + high) for z in floors if c != door or z + low > 2.5]
        for rect in self.windows + ([self.door] if self.door else []):
            for block in blocks:
                block.hole(side, *rect)

    def build(self, *, wall, frame="wood_white", sill="limestone", colour="paint_navy", pipe=True, duct=False):
        """Everything that belongs to it. duct: the exhaust of a kitchen."""
        B, k = self.B, self.B.k
        u0, u1 = self.block.span(self.side)
        top = self.block.z1
        with B.facade(self.block, self.side):
            for a, c, z0, z1 in self.windows:
                seed = B.window_seed()
                simple_window(k, a, c, z0, z1, seed, frame=frame, reveal=wall, sill=sill)
                k.snow(shapes.snow_sill(a - 0.05, c + 0.05, 0.0, -0.09, z0, 0.05, droop=0.02, seed=int(seed * 997), sides=4, step=0.6))
            if self.door:
                a, c, z0, z1 = self.door
                parts.door(k, a, c, z0, z1, colour=colour, wall=wall, recess=0.16, surround="casing", surround_swatch=frame, step_swatch="concrete")
                parts.wall_lantern(k, c + 0.36, 2.0)
            if pipe:
                x = u1 - 0.22
                k.put(shapes.tube([(x, -0.24, 0.12), (x, -0.08, 0.32), (x, -0.08, top - 0.3)], 0.045, segments=5), "steel")
                for z in (1.6, 0.5 * (1.6 + top), top - 0.7):
                    k.put(cube((x - 0.075, -0.1, z), (x + 0.075, 0.0, z + 0.05), 0.0, ("+y",)), "steel")
            if duct:
                x = u0 + 0.75
                k.put(cube((x - 0.2, -0.46, 2.55), (x + 0.2, -0.06, top + 0.7), 0.015, ("+z",)), "steel")
                k.put(cube((x - 0.27, -0.53, top + 0.7), (x + 0.27, 0.01, top + 0.82), 0.015), "steel")
                k.snow(shapes.snow_field(x - 0.26, x + 0.26, -0.52, 0.0, top + 0.82, 0.09, cell=0.26, seed=B.iseed + 41))
                for z in (3.2, 0.5 * (3.2 + top), top - 0.4):
                    k.put(cube((x - 0.24, -0.48, z), (x + 0.24, 0.0, z + 0.05), 0.0, ("+y",)), "iron_black")


def painted_sign(k, text, x, z, height, swatch):
    """Tall letters painted on a wall, as on old warehouses."""
    k.puts(letters.text_pieces(text, x, z, height, depth=0.012, y_face=-0.012), swatch)


def wall_windows(spec, palette):
    """Windows for a blank side wall: `columns` of them, `apart` metres from each other, on every height in
    `floors`. They stand a little proud of it. The origin is at the foot of the wall."""
    A = Asset(spec, palette)
    k, colours = A.k, spec.get("colours", {})
    frame, sill = colours.get("frame", "wood_white"), colours.get("sill", "limestone")
    columns, half, tall = spec.get("columns", 2), 0.5 * spec.get("width", 0.95), spec.get("height", 1.65)
    for f, z0 in enumerate(spec["floors"]):
        for c in range(columns):
            x = (c - 0.5 * (columns - 1)) * spec.get("apart", 3.4)
            n = columns * f + c
            z1 = z0 + tall
            with k.b.using(swatch=frame):
                k.b.add(cube((x - half - 0.09, -0.06, z1), (x + half + 0.09, 0.0, z1 + 0.1), 0.01, ("+y",)))
                for s in (-1.0, 1.0):
                    k.b.add(cube((x + s * (half + 0.045) - 0.045, -0.06, z0), (x + s * (half + 0.045) + 0.045, 0.0, z1), 0.0, ("+y", "-z", "+z")))
                k.b.add(cube((x - half, -0.045, 0.5 * (z0 + z1) - 0.03), (x + half, -0.01, 0.5 * (z0 + z1) + 0.03), 0.0, ("+y", "-x", "+x")))
                k.b.add(cube((x - 0.016, -0.04, z0), (x + 0.016, -0.01, z1), 0.0, ("+y", "-z", "+z")))
            k.glass(x - half, x + half, z0, z1, -0.012, round(0.02 + 0.96 * parts.rand(int(A.seed * 10007) + 7, n), 4))
            k.put(cube((x - half - 0.14, -0.13, z0 - 0.09), (x + half + 0.14, 0.0, z0), 0.012, ("+y",)), sill)
            k.put(cube((x - half - 0.14, -0.1, z1 + 0.1), (x + half + 0.14, 0.0, z1 + 0.2), 0.012, ("+y",)), sill)
            for z, out in ((z0, 0.14), (z1 + 0.2, 0.11)):
                k.snow(shapes.snow_sill(x - half - 0.13, x + half + 0.13, 0.0, -out, z, 0.05, droop=0.02, seed=int(A.seed * 997) + 2 * n, sides=4, step=0.6))
    return A.finish()
