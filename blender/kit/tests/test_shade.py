"""Tests for the soft shade that the kit stores in every model (kit/shade.py): open places stay open,
corners and niches are shaded, lit panes warm what is beside them, and a model lays its shade on the
ground around it. Standard library only.

    python3 -m unittest discover -s blender/kit/tests -t blender
"""

import base64
import unittest

from kit import catalogue, shade, shapes
from kit.mesh import Builder, Mesh, m_translate
from kit.palette import Palette
from kit.parts import Kit
from kit.shapes import box_between as cube

PALETTE = Palette()


def built(*boxes, panes=()):
    """Boxes (lo, hi), and window panes (x0, x1, z0, z1, y, swatch, seed) that face the viewer."""
    mesh = Mesh("Test", ["M_Palette"])
    b = Builder(mesh, PALETTE)
    b.attribute("_WINDOW", "FLOAT2", (0.0, 0.0))
    b.paint("limestone")
    for lo, hi in boxes:
        b.add(cube(lo, hi))
    for x0, x1, z0, z1, y, swatch, seed in panes:
        with b.using(swatch, _WINDOW=(1.0, seed)):
            b.add(shapes.quad((x0, y, z0), (x1, y, z0), (x1, y, z1), (x0, y, z1)))
    shade.bake([mesh], PALETTE)
    mesh.check()
    return mesh


def values(mesh, where):
    """`_SHADE` of the corners for which where(point, normal) holds."""
    baked = mesh.corner_attributes[shade.NAME][1]
    return [baked[3 * t + k] for t, tri in enumerate(mesh.triangles) for k in range(3) if where(mesh.positions[tri[k]], mesh.normals[3 * t + k])]


def mean(found):
    assert found
    return sum(found) / len(found)


def ground_at(mesh, x, y):
    g = mesh.extras["ground"]
    i, j = int((x - g["x"]) / g["cell"]), int((y - g["y"]) / g["cell"])
    assert 0 <= i < g["wide"] and 0 <= j < g["deep"], "outside the picture"
    return base64.b64decode(g["shade"])[g["wide"] * j + i] / g["steps"]


class Shade(unittest.TestCase):
    def test_a_box_in_the_open_is_not_shaded(self):
        mesh = built(((-1.0, -1.0, 0.0), (1.0, 1.0, 2.0)))
        found = values(mesh, lambda p, n: n[2] > -0.5)
        self.assertLess(max(s for s, _ in found), 0.05)
        self.assertEqual(max(g for _, g in found), 0.0)

    def test_corners_and_niches_are(self):
        floor = ((-2.0, -2.0, -0.2), (2.0, 2.0, 0.0))
        wall = ((-2.0, 1.6, 0.0), (2.0, 2.0, 3.0))
        mesh = built(floor, wall)
        front = values(mesh, lambda p, n: n[2] > 0.9 and abs(p[2]) < 1e-6 and p[1] < -1.9)
        self.assertLess(mean([s for s, _ in front]), 0.3)
        roofed = built(floor, wall, ((-2.0, 0.2, 0.35), (2.0, 1.6, 0.5)))  # a shelf over the floor, along the wall
        under = values(roofed, lambda p, n: n[2] < -0.9 and abs(p[2] - 0.35) < 1e-6)
        above = values(roofed, lambda p, n: n[2] > 0.9 and abs(p[2] - 0.5) < 1e-6)
        self.assertGreater(mean([s for s, _ in under]), mean([s for s, _ in above]) + 0.3)

    def test_only_lit_panes_warm_what_is_beside_them(self):
        # A pane at the back of a niche one metre wide and 0.4 metres deep.
        sides = (((-1.0, 0.0, 0.0), (-0.5, 0.5, 2.0)), ((0.5, 0.0, 0.0), (1.0, 0.5, 2.0)))
        lit = next(s for s in range(64) if shade.is_lit(PALETTE.surfaces, "window_glass", (s + 0.5) / 1024.0))
        dark = next(s for s in range(64) if not shade.is_lit(PALETTE.surfaces, "window_glass", (s + 0.5) / 1024.0))
        reveal = lambda p, n: abs(n[0]) > 0.9 and abs(abs(p[0]) - 0.5) < 1e-6  # noqa: E731
        for seed, glows in ((lit, True), (dark, False)):
            mesh = built(*sides, panes=((-0.5, 0.5, 0.0, 2.0, 0.4, "window_glass", (seed + 0.5) / 1024.0),))
            most = max(g for _, g in values(mesh, reveal))
            (self.assertGreater if glows else self.assertLess)(most, 0.1 if glows else 1e-9)

    def test_as_many_windows_are_lit_as_the_palette_says(self):
        lit = PALETTE.surfaces["lit"]
        for swatch, surface in PALETTE.surfaces["swatches"].items():
            if surface["pattern"] == "glass":
                on = sum(shade.is_lit(PALETTE.surfaces, swatch, (s + 0.5) / 1024.0) for s in range(1024)) / 1024.0
                self.assertAlmostEqual(on, lit[surface.get("behind", "plain")], delta=0.02, msg=swatch)

    def test_shade_on_the_ground(self):
        mesh = built(((-1.0, -1.0, 0.0), (1.0, 1.0, 2.0)))
        self.assertGreater(ground_at(mesh, 0.95, 0.0), 0.4)
        beside, further = ground_at(mesh, 1.15, 0.0), ground_at(mesh, 1.6, 0.0)
        self.assertGreater(beside, 0.25)
        self.assertGreater(beside, further + 0.1)
        g = mesh.extras["ground"]
        picture = base64.b64decode(g["shade"])
        self.assertEqual(len(picture), g["wide"] * g["deep"])
        self.assertLess(max(picture[:g["wide"]]), 0.1 * g["steps"], "it must have faded out at its border")
        self.assertNotIn("ground", built(((-2.0, -2.0, -0.1), (2.0, 2.0, 0.05))).extras, "paving shades nothing")

    def test_floodlights(self):
        """Bright at the foot of the wall that they shine on, less further up, and nothing on top or on other things."""
        mesh = Mesh("Test", ["M_Palette"])
        b = Builder(mesh, PALETTE)
        kit = Kit(b)
        kit.put(cube((-1.0, -1.0, 0.0), (1.0, 1.0, 2.0)), "limestone")
        with kit.floodlit(2.0, 8.0):
            kit.put(cube((-0.5, -0.5, 2.0), (0.5, 0.5, 6.0)), "limestone")
        shade.bake([mesh], PALETTE)
        glow = lambda where: {g for _, g in values(mesh, where)}  # noqa: E731
        steps = lambda v: round(v * shade.STEPS) / shade.STEPS  # noqa: E731
        side = lambda p, n: abs(n[2]) < 0.1  # noqa: E731
        self.assertEqual(glow(lambda p, n: side(p, n) and abs(p[0]) > 0.9), {0.0})
        self.assertEqual(glow(lambda p, n: side(p, n) and abs(p[0]) < 0.6 and p[2] < 2.1), {steps(shade.FLOOD)})
        self.assertEqual(glow(lambda p, n: side(p, n) and p[2] > 5.9), {steps(shade.FLOOD * 0.5 ** 1.8)})
        self.assertEqual(glow(lambda p, n: n[2] > 0.9), {0.0})

    def test_real_models(self):
        """Every corner has its two numbers between 0 and 1, and the same ones every time."""
        for entry in (e for e in catalogue.load()["assets"] if e["id"] in ("person_red_coat", "streetlight_classic", "fir_small", "ice_floe_small")):
            made = []
            for _ in range(2):
                mesh, _markers = catalogue.build_asset(entry, PALETTE)
                shade.bake([mesh], PALETTE)
                kind, found = mesh.corner_attributes[shade.NAME]
                self.assertEqual((kind, len(found)), ("FLOAT2", 3 * len(mesh.triangles)), entry["id"])
                self.assertTrue(all(0.0 <= v <= 1.0 for pair in found for v in pair), entry["id"])
                made.append((found, mesh.extras.get("ground")))
            self.assertEqual(made[0], made[1], entry["id"])

    def test_things_that_are_baked_together_shade_each_other(self):
        def box(x):
            mesh = Mesh("Box%g" % x, ["M_Palette"])
            b = Builder(mesh, PALETTE)
            b.paint("limestone")
            with b.at(m_translate((x, 0.0, 0.0))):
                b.add(cube((-1.0, -1.0, 0.0), (1.0, 1.0, 2.0)))
            return mesh

        facing = lambda p, n: n[0] > 0.9  # noqa: E731
        alone, pair = [box(0.0)], [box(0.0), box(2.4)]
        shade.bake(alone, PALETTE)
        shade.bake(pair, PALETTE)
        self.assertGreater(mean([s for s, _ in values(pair[0], facing)]), mean([s for s, _ in values(alone[0], facing)]) + 0.2)


if __name__ == "__main__":
    unittest.main()
