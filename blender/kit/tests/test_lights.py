"""Tests for the light sources that the kit lists for every model (kit/lights.py): every lamp has one, at
its marker; lit windows shine outwards and dark ones do not; wide fronts and floors are kept apart.
Standard library only.

    python3 -m unittest discover -s blender/kit/tests -t blender
"""

import json
import math
import unittest

from kit import catalogue, lights, shade, shapes
from kit.mesh import Builder, Mesh
from kit.palette import Palette

PALETTE = Palette()
ENTRIES = {e["id"]: e for e in catalogue.load()["assets"]}
KINDS = {"lamp", "bulbs", "sign", "board", "upstairs"} | set(PALETTE.surfaces["lit"])


def found(asset):
    return lights.find(catalogue.build_asset(ENTRIES[asset], PALETTE)[0], PALETTE)


def seed(swatch, lit):
    return next(s for s in ((n + 0.5) / 1024.0 for n in range(1024)) if shade.is_lit(PALETTE.surfaces, swatch, s) == lit)


def panes(*rects):
    """Panes (x0, x1, z0, z1, swatch, lit) that face the viewer."""
    mesh = Mesh("Test", ["M_Palette"])
    b = Builder(mesh, PALETTE)
    b.attribute("_WINDOW", "FLOAT2", (0.0, 0.0))
    for x0, x1, z0, z1, swatch, lit in rects:
        with b.using(swatch, _WINDOW=(1.0, seed(swatch, lit))):
            b.add(shapes.quad((x0, 0.0, z0), (x1, 0.0, z0), (x1, 0.0, z1), (x0, 0.0, z1)))
    return lights.find(mesh, PALETTE)


class Lights(unittest.TestCase):
    def test_every_marked_lamp_is_a_source(self):
        marked = 0
        for entry in ENTRIES.values():
            if entry["family"] != "street":
                continue
            mesh, markers = catalogue.build_asset(entry, PALETTE)
            sources = lights.find(mesh, PALETTE)
            for marker in markers:
                near = min(math.dist(marker["location"], s["at"]) for s in sources if s["kind"] == "lamp")
                self.assertLess(near, 0.25, entry["id"])
                marked += 1
        self.assertGreaterEqual(marked, 9)

    def test_lamps(self):
        (lamp,) = found("streetlight_classic")
        self.assertNotIn("way", lamp, "a lantern shines all round")
        self.assertGreater(lamp["colour"][0], 2.0 * lamp["colour"][2], "warm light")
        self.assertEqual(len(found("streetlight_twin")), 2)
        self.assertEqual(found("streetlight_cobra")[0]["way"], [0.0, 0.0, -1.0], "it hangs over the road and shines down")

    def test_shop_windows(self):
        shop = [s for s in found("shop_bakery") if s["kind"] == "shop"]
        self.assertEqual(len(shop), 2)
        for source in shop:
            self.assertEqual(source["way"], [0.0, -1.0, 0.0])
            self.assertGreater(source["half"], 1.0)

    def test_signs(self):
        """One slim lamp over the whole board, just under its cap, that shines down and back."""
        (sign,) = [s for s in found("shop_bakery") if s["kind"] == "sign"]
        self.assertGreater(sign["half"], 2.0)
        self.assertEqual(sign["way"], [0.0, 0.447, -0.894])
        self.assertNotIn("tall", sign)
        lamps = [s for s in found("shop_bakery") if s["kind"] == "lamp"]
        self.assertEqual([s for s in lamps if s["at"][1] < 0.0], [], "it is no globe")
        self.assertEqual(len(lamps), 1, "the lantern at the back door (kit/rears.py)")

    def test_boards_lit_from_inside(self):
        """The cinema's marquee shines out over the pavement on three sides, and somebody sits in the ticket booth."""
        cinema = found("cinema_starlight")
        front, *sides = [s for s in cinema if s["kind"] == "board"]
        self.assertEqual(front["way"], [0.0, -0.8, -0.6])
        self.assertGreater(front["half"], 4.0)
        self.assertEqual(sorted(s["way"][0] for s in sides), [-0.8, 0.8])
        lamps = [s for s in cinema if s["kind"] == "lamp"]
        self.assertEqual([s for s in lamps if s["at"][1] < 0.0], [], "the board shines by itself")
        self.assertEqual(len(lamps), 3, "lanterns at the back door and the two side exits (kit/rears.py)")
        self.assertTrue([s for s in cinema if s["kind"] == "plain" and math.dist(s["at"][:2], (0.0, -ENTRIES["cinema_starlight"]["d"] / 2.0 - 1.5)) < 0.8])

    def test_floodlights_are_no_sources(self):
        """What they shine on is baked into the model (kit/shade.py)."""
        self.assertEqual([s for s in found("deco_tower_cream") if s["kind"] in ("lamp", "sign", "board")], [])

    def test_only_lit_windows_shine(self):
        self.assertEqual(panes((0, 1, 1, 2.5, "window_glass", False)), [])
        (one,) = panes((0, 1, 1, 2.5, "window_glass", True))
        self.assertEqual((one["kind"], one["at"], one["half"], one["tall"], one["way"]), ("home", [0.5, 0.0, 1.75], 0.5, 0.75, [0.0, -1.0, 0.0]))

    def test_panes_side_by_side_are_one_source(self):
        (one,) = panes((0, 1, 1, 3, "glass_bakery", True), (1.1, 2.1, 1, 3, "glass_bakery", True))
        self.assertAlmostEqual(one["half"], 1.05)
        self.assertAlmostEqual(one["power"], 4.0)

    def test_wide_fronts_and_floors_are_kept_apart(self):
        front = panes((0, 13, 1, 3, "glass_hall", True))
        self.assertEqual(len(front), 3)
        self.assertAlmostEqual(sum(s["power"] for s in front), 26 * lights.SHARES["hall"], delta=0.01)
        self.assertEqual(len(panes((0, 1, 0.5, 1.5, "window_glass", True), (0, 1, 2.6, 3.9, "window_glass", True))), 2)
        (above,) = panes(*((2 * i, 2 * i + 1, 6, 8, "window_glass", True) for i in range(4)))
        self.assertEqual(above["kind"], "upstairs")
        self.assertAlmostEqual(above["at"][0], 3.5)
        self.assertNotIn("tall", above, "only windows near the ground throw a shaft of light on to it")

    def test_every_model(self):
        """Plain numbers that fit into a file, few enough, inside the model, and the same every time."""
        for entry in ENTRIES.values():
            if entry["family"] in ("people", "water", "trees_far", "towers"):
                continue
            mesh, _ = catalogue.build_asset(entry, PALETTE)
            sources = lights.find(mesh, PALETTE)
            self.assertLessEqual(len(sources), lights.MOST, entry["id"])
            self.assertEqual(json.loads(json.dumps(sources)), sources, entry["id"])
            self.assertEqual(sources, lights.find(mesh, PALETTE), entry["id"])
            lo, hi = mesh.bounds()
            for s in sources:
                self.assertIn(s["kind"], KINDS, entry["id"])
                self.assertGreater(s["power"], 0.0, entry["id"])
                self.assertTrue(all(l - 0.01 <= v <= h + 0.01 for l, v, h in zip(lo, s["at"], hi)) or s["kind"] == "upstairs", (entry["id"], s))


if __name__ == "__main__":
    unittest.main()
