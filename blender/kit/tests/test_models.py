"""Tests for the hero models built from pipeline_test.json: the brownstone's windows (_WINDOW and the
UVWindow probe), the figure's six pivoted parts (_PART and its probes), the stoop lantern's marker,
the display base, face orientation and triangle budgets. Standard library only.

    python3 -m unittest discover -s blender/kit/tests -t blender
"""

import json
import os
import unittest

from kit import brownstone, plinth
from kit.glb import to_gltf
from kit.mesh import v_dot, v_len, v_norm, v_cross, v_sub
from kit.palette import Palette
from kit.scene import build_pipeline_test
from kit.tests.checks import lies_upside_down, snow_pieces

SPEC_PATH = os.path.join(os.path.dirname(__file__), "..", "..", "assets", "pipeline_test.json")
with open(SPEC_PATH, encoding="utf-8") as handle:
    SPEC = json.load(handle)
HERO = SPEC["hero"]
PALETTE = Palette()
MESHES, MARKERS = build_pipeline_test(SPEC, PALETTE)
BY_NAME = {m.name: m for m in MESHES}
BUDGETS = {"Brownstone": 24000, "Figure": 4500, "DisplayBase": 5000}
EPS = 1e-4


def attribute(mesh, name):
    return mesh.attributes[name][1]


def corner_vertices(mesh):
    for t, tri in enumerate(mesh.triangles):
        for k in range(3):
            yield 3 * t + k, tri[k]


def face_normal(mesh, tri):
    a, b, c = (mesh.positions[i] for i in tri)
    return v_cross(v_sub(b, a), v_sub(c, a))


def window_frame(window):
    """(plane axis, plane value, outward normal, local x of a point) for a window's glass."""
    spec = HERO["brownstone"]
    depth = spec["recess"][window["kind"]]
    wall = window.get("wall")
    if wall == "left":
        return 0, -brownstone.HALF + depth, (-1.0, 0.0, 0.0), lambda p: -p[1]
    if wall == "right":
        return 0, brownstone.HALF - depth, (1.0, 0.0, 0.0), lambda p: p[1]
    return 1, spec["facade"] + depth, (0.0, -1.0, 0.0), lambda p: p[0]


class TestModels(unittest.TestCase):
    def test_objects_and_budgets(self):
        self.assertEqual(sorted(BY_NAME), sorted(BUDGETS))
        for name, budget in BUDGETS.items():
            self.assertLessEqual(BY_NAME[name].triangle_count(), budget, name)

    def test_faces_agree_with_their_normals(self):
        for mesh in MESHES:
            flipped = degenerate = 0
            for t, tri in enumerate(mesh.triangles):
                n = face_normal(mesh, tri)
                if v_len(n) < 1e-10:
                    degenerate += 1
                    continue
                n = v_norm(n)
                for k in range(3):
                    if v_dot(n, mesh.normals[3 * t + k]) < 0.0:
                        flipped += 1
            self.assertEqual(degenerate, 0, "%s: degenerate triangles" % mesh.name)
            self.assertEqual(flipped, 0, "%s: corners whose normal points into the face" % mesh.name)

    def test_snow_is_the_right_way_up(self):
        for mesh in MESHES:
            self.assertEqual([p[0] for p in snow_pieces(mesh) if lies_upside_down(mesh, p)], [], mesh.name)

    def test_window_glass(self):
        mesh = BY_NAME["Brownstone"]
        windows = HERO["brownstone"]["windows"]
        seeds = [w["seed"] for w in windows]
        self.assertEqual(len(set(seeds)), len(seeds), "window seeds must be unique")
        by_seed = {w["seed"]: dict(w, half=w["width"] / 2.0) for w in windows}
        values = attribute(mesh, "_WINDOW")
        area = {w["id"]: 0.0 for w in windows}
        glass_rect = PALETTE.texel_rect("window_glass", 0.0)
        for t, tri in enumerate(mesh.triangles):
            masks = [values[i][0] for i in tri]
            if max(masks) < 0.5:
                continue
            self.assertEqual(masks, [1.0, 1.0, 1.0], "glass triangles are all glass")
            self.assertEqual(mesh.tri_swatch[t], "window_glass")
            seed = values[tri[0]][1]
            self.assertTrue(all(values[i][1] == seed for i in tri))
            self.assertIn(seed, by_seed, "glass seed %s belongs to no window" % seed)
            w = by_seed[seed]
            axis, plane, outward, local_x = window_frame(w)
            centre = w["x"] if "x" in w else local_x((0.0, w["y"], 0.0))
            for i in tri:
                p = mesh.positions[i]
                self.assertAlmostEqual(p[axis], plane, delta=EPS, msg=w["id"])
                self.assertGreaterEqual(local_x(p), centre - w["half"] - EPS, w["id"])
                self.assertLessEqual(local_x(p), centre + w["half"] + EPS, w["id"])
                self.assertGreaterEqual(p[2], w["z"][0] - EPS, w["id"])
                self.assertLessEqual(p[2], w["z"][1] + EPS, w["id"])
            for k in range(3):
                self.assertGreater(v_dot(mesh.normals[3 * t + k], outward), 0.999, w["id"])
                u, v = mesh.uvs["UVMap"][3 * t + k]
                self.assertTrue(glass_rect[0] <= u <= glass_rect[1] and glass_rect[2] <= v <= glass_rect[3], "glass UV outside its texel")
            area[w["id"]] += 0.5 * v_len(face_normal(mesh, tri))
        for w in windows:
            full = w["width"] * (w["z"][1] - w["z"][0])
            self.assertGreater(area[w["id"]], 0.6 * full, "%s: too little glass" % w["id"])
            self.assertLessEqual(area[w["id"]], full + EPS, w["id"])

    def test_window_attribute_off_the_glass_and_probe(self):
        for mesh in (BY_NAME["Brownstone"], BY_NAME["DisplayBase"]):
            values = attribute(mesh, "_WINDOW")
            glass_vertices = set()
            for t, tri in enumerate(mesh.triangles):
                if mesh.tri_swatch[t] == "window_glass":
                    glass_vertices.update(tri)
            for i, value in enumerate(values):
                if i not in glass_vertices:
                    self.assertEqual(value, (0.0, 0.0), mesh.name)
            if "UVWindow" in mesh.uvs:
                for corner, vertex in corner_vertices(mesh):
                    self.assertEqual(mesh.uvs["UVWindow"][corner], values[vertex])
        self.assertFalse(any(v[0] > 0.0 for v in attribute(BY_NAME["DisplayBase"], "_WINDOW")))

    def test_figure_parts(self):
        mesh = BY_NAME["Figure"]
        spec = HERO["figure"]
        offset = spec["offset"]
        pivots = {p["id"]: to_gltf(tuple(a + b for a, b in zip(p["pivot"], offset))) for p in spec["parts"]}
        part, ids, probe = attribute(mesh, "_PART"), attribute(mesh, "_PARTID"), attribute(mesh, "_PARTPIVOT")
        seen = set()
        for i, value in enumerate(part):
            pid = int(value[0])
            self.assertEqual(float(pid), value[0])
            self.assertIn(pid, pivots)
            self.assertEqual(ids[i], (value[0],))
            self.assertEqual(tuple(value[1:]), pivots[pid])
            self.assertEqual(probe[i], pivots[pid])
            seen.add(pid)
            x, y, z = (a - b for a, b in zip(mesh.positions[i], offset))
            if pid == 1:
                self.assertGreater(z, 1.4, "head geometry stays above the neck")
            elif pid in (2, 3):
                self.assertGreater(x * (1 if pid == 3 else -1), 0.1, "arms stay on their side")
                self.assertTrue(0.7 < z < 1.4, "arms hang from the shoulders")
            elif pid in (4, 5):
                self.assertGreater(x * (1 if pid == 5 else -1), -0.01, "legs stay on their side")
                self.assertLess(z, 0.95, "legs stay below the hips")
            else:
                self.assertTrue(0.45 < z < 1.5 and abs(x) < 0.3, "body: coat and scarf")
        self.assertEqual(seen, set(pivots))

    def test_figure_stands_on_the_pavement(self):
        lowest = min(p[2] for p in BY_NAME["Figure"].positions)
        self.assertAlmostEqual(lowest, plinth.PAVEMENT, delta=0.005)

    def test_marker_in_the_lantern(self):
        self.assertEqual([m["name"] for m in MARKERS], ["MK_bulb_000"])
        marker = MARKERS[0]
        self.assertEqual(marker["extras"], {"marker": "bulb"})
        mesh = BY_NAME["Brownstone"]
        points = [mesh.positions[i] for t, tri in enumerate(mesh.triangles) if mesh.tri_swatch[t] == "lamp_gold" for i in tri]
        for axis in range(3):
            lo, hi = min(p[axis] for p in points), max(p[axis] for p in points)
            self.assertTrue(lo < marker["location"][axis] < hi, "the marker sits inside the lantern's glass")

    def test_base_bounds(self):
        mesh = BY_NAME["DisplayBase"]
        spec = HERO["base"]
        (x0, y0, z0), (x1, y1, _) = mesh.bounds()
        self.assertAlmostEqual(z0, -spec["depth"], delta=EPS)
        self.assertGreaterEqual(x0, spec["x"][0] - 0.02)
        self.assertLessEqual(x1, spec["x"][1] + 0.02)
        self.assertGreaterEqual(y0, spec["y"][0] - 0.02)
        self.assertLessEqual(y1, spec["y"][1] + 0.02)


if __name__ == "__main__":
    unittest.main()
