"""Tests for the cut-out cards (kit/masks.py, blender/masks.json): the sheet's layout, and every card of
every model: it lies on one shape of the sheet, on its own material, with its UV layer last. The shapes
themselves are drawn in the browser and checked by `npm run check:masks`. Standard library only.

    python3 -m unittest discover -s blender/kit/tests -t blender
"""

import unittest

from kit import masks
from kit.masks import SHEET
from kit.palette import Palette
from kit.tests.test_catalogue import BUILT


class TestSheet(unittest.TestCase):
    def test_layout(self):
        size, taken = SHEET["size"], []
        for name, tile in SHEET["tiles"].items():
            x, y, w, h = tile["at"]
            self.assertTrue(0 <= x and x + w <= size and 0 <= y and y + h <= size, "%s lies on the sheet" % name)
            self.assertIn(tile["kind"], ("cutout", "picture"), name)
            for other, (x2, y2, w2, h2) in taken:
                self.assertTrue(x + w <= x2 or x2 + w2 <= x or y + h <= y2 or y2 + h2 <= y, "%s overlaps %s" % (name, other))
            taken.append((name, (x, y, w, h)))

    def test_colours_come_from_the_palette(self):
        known = {s["name"] for s in Palette().swatches}
        for name, tile in SHEET["tiles"].items():
            if tile["kind"] == "picture":
                self.assertGreater(tile["metres"], 0.0, name)
                self.assertEqual(len(tile["colours"]), 3, name)
                self.assertLessEqual(set(tile["colours"]), known, name)
        self.assertLessEqual(set(SHEET["fabrics"] + SHEET["stained"]), known)

    def test_only_cut_outs_have_cards(self):
        self.assertRaises(ValueError, masks.rect, "candle")
        u0, v0, u1, v1 = masks.rect("twig_crooked")
        self.assertEqual((u0, v0, u1, v1), (0.0, 0.75, 0.25, 1.0), "Blender's v runs up from the sheet's foot")


class TestCards(unittest.TestCase):
    def test_every_card_lies_on_one_shape(self):
        tiles = {name: masks.rect(name) for name, tile in SHEET["tiles"].items() if tile["kind"] == "cutout"}
        used = set()
        for entry, mesh, _ in BUILT.values():
            if masks.MATERIAL not in mesh.materials:
                self.assertNotIn(masks.LAYER, mesh.uvs, entry["id"])
                continue
            self.assertEqual(mesh.uv_order[-1], masks.LAYER, "%s: the browser looks for the sheet on the last UV set" % entry["id"])
            slot, uvs = mesh.materials.index(masks.MATERIAL), mesh.uvs[masks.LAYER]
            for t in range(mesh.triangle_count()):
                corners = uvs[3 * t:3 * t + 3]
                if mesh.tri_material[t] != slot:
                    self.assertEqual(corners, [(0.0, 0.0)] * 3, entry["id"])
                    continue
                home = [name for name, (u0, v0, u1, v1) in tiles.items()
                        if all(u0 - 1e-9 <= u <= u1 + 1e-9 and v0 - 1e-9 <= v <= v1 + 1e-9 for u, v in corners)]
                self.assertEqual(len(home), 1, "%s: a card lies on exactly one shape" % entry["id"])
                (ax, ay), (bx, by), (cx, cy) = corners
                self.assertGreater(abs((bx - ax) * (cy - ay) - (by - ay) * (cx - ax)), 1e-7, "%s: a card shows its shape" % entry["id"])
                used.add(home[0])
        self.assertGreaterEqual(used, {"twig_crooked", "twig_open", "twig_fine", "crown", "needles", "needles_snowy"})


if __name__ == "__main__":
    unittest.main()
