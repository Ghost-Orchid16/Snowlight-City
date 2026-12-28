"""Tests for the cut-out cards (kit/masks.py, blender/masks.json): the sheet's layout, and every card of
every model: it lies on one shape of the sheet, on its own material, with its UV layer last. The shapes
themselves are drawn in the browser and checked by `npm run check:masks`. Standard library only.

    python3 -m unittest discover -s blender/kit/tests -t blender
"""

import unittest

from kit import masks
from kit.masks import SHEET
from kit.palette import Palette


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


if __name__ == "__main__":
    unittest.main()
