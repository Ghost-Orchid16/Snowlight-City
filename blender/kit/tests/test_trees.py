"""Tests for the fractal trees (kit/trees.py): the splitting rule on the bare skeleton, then the
finished models: snow on the branches, lights where the catalogue asks for them. Standard library only.

    python3 -m unittest discover -s blender/kit/tests -t blender
"""

import math
import unittest

from kit import masks, trees
from kit.mesh import v_dot, v_len, v_scale, v_sub
from kit.tests.test_catalogue import BUILT

SEEDS = (3, 1417, 2025)


def children_of(skeleton):
    found = [[] for _ in skeleton]
    for i, b in enumerate(skeleton):
        if b.parent >= 0:
            found[b.parent].append(i)
    return found


def distance_to_path(p, points):
    """From a point to the nearest place on a polyline."""
    best = math.inf
    for a, b in zip(points[:-1], points[1:]):
        ab = v_sub(b, a)
        t = max(0.0, min(1.0, v_dot(v_sub(p, a), ab) / max(1e-12, v_dot(ab, ab))))
        best = min(best, v_len(v_sub(p, tuple(q + t * d for q, d in zip(a, ab)))))
    return best


class TestSkeleton(unittest.TestCase):
    def each(self):
        for species in trees.SPECIES:
            for seed in SEEDS:
                yield "%s, seed %d" % (species, seed), trees.SPECIES[species], trees.grow(species, seed)

    def test_every_branch_splits_until_the_last_level(self):
        for name, s, skeleton in self.each():
            self.assertGreaterEqual(s["levels"], 5, name)
            self.assertEqual({b.level for b in skeleton}, set(range(s["levels"])), name)
            for b, children in zip(skeleton, children_of(skeleton)):
                if b.tip:
                    self.assertEqual(children, [], name)
                    self.assertEqual(b.level, s["levels"] - 1, name)
                    self.assertEqual(b.radii[-1], 0.0, "%s: twigs end in a point" % name)
                else:
                    self.assertGreaterEqual(len(children), 2, "%s: a branch splits in two or more" % name)

    def test_children_are_smaller_and_start_on_their_parent(self):
        for name, s, skeleton in self.each():
            for b in skeleton[1:]:
                parent = skeleton[b.parent]
                self.assertEqual(b.level, parent.level + 1, name)
                self.assertLessEqual(distance_to_path(b.points[0], parent.points), 1e-6 + max(parent.radii), name)
                if parent.level > 0:
                    self.assertLessEqual(b.radii[0], max(parent.radii[0], trees.THINNEST) + 1e-9, "%s: thinner than its parent" % name)
                    self.assertLess(b.length, parent.length * 1.05, "%s: shorter than its parent" % name)
            by_level = [[b.length for b in skeleton if b.level == n] for n in range(1, s["levels"])]
            means = [sum(lengths) / len(lengths) for lengths in by_level]
            self.assertEqual(means, sorted(means, reverse=True), "%s: every level is shorter than the one before" % name)

    def test_enough_twigs(self):
        for name, s, skeleton in self.each():
            self.assertGreaterEqual(sum(b.tip for b in skeleton), 60, name)

    def test_seeded_and_scalable(self):
        one, again, other = (trees.grow("street", seed) for seed in (7, 7, 8))
        self.assertEqual([b.points for b in one], [b.points for b in again], "the same seed grows the same tree")
        self.assertNotEqual([b.points for b in one], [b.points for b in other], "another seed grows another tree")
        for small, large in zip(one, trees.grow("street", 7, scale=2.0)):
            for p, q in zip(small.points, large.points):
                self.assertLess(v_len(v_sub(v_scale(p, 2.0), q)), 1e-6, "scale only scales")


class TestTreeModels(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.built = [b for b in BUILT.values() if b[0]["family"] == "trees"]
        cls.far = [b for b in BUILT.values() if b[0]["family"] == "trees_far"]

    def test_variety(self):
        self.assertGreaterEqual(len(self.built), 10)
        self.assertGreaterEqual(len({e.get("species") for e, _, _ in self.built if e["archetype"] == "tree"}), 5, "different kinds of tree")
        self.assertGreaterEqual(sum(e["archetype"] == "fir" for e, _, _ in self.built), 3)

    def test_snow_lies_on_the_branches(self):
        for entry, mesh, _ in self.built:
            height = mesh.bounds()[1][2]
            snowy = [max(mesh.positions[i][2] for i in tri) for t, tri in enumerate(mesh.triangles) if mesh.tri_swatch[t] == "snow"]
            self.assertGreater(len(snowy), 0.15 * mesh.triangle_count(), entry["id"])
            self.assertGreater(sum(z > 0.5 * height for z in snowy), 100, "%s: snow in the crown, not just on the ground" % entry["id"])

    def test_twigs_and_needles_are_cut_out(self):
        for entry, mesh, _ in self.built + self.far:
            slot, height = mesh.materials.index(masks.MATERIAL), mesh.bounds()[1][2]
            cards = [t for t in range(mesh.triangle_count()) if mesh.tri_material[t] == slot]
            self.assertGreater(len(cards), 20, entry["id"])
            self.assertGreater(max(mesh.positions[i][2] for t in cards for i in mesh.triangles[t]), 0.85 * height, "%s: up to the top" % entry["id"])

    def test_lights(self):
        for entry, mesh, _ in self.built + self.far:
            used = {s for s in mesh.tri_swatch if s.startswith("bulb_")}
            self.assertEqual(used, set(entry.get("lights", [])), entry["id"])

    def test_every_tree_has_a_light_version_of_the_same_shape(self):
        self.assertEqual({e["far_of"] for e, _, _ in self.far}, {e["id"] for e, _, _ in self.built})
        for entry, mesh, _ in self.far:
            near = BUILT[entry["far_of"]][1]
            self.assertLess(mesh.triangle_count(), 0.15 * near.triangle_count(), entry["id"])
            for (lo, hi), (lo2, hi2), part in zip(zip(*near.bounds()), zip(*mesh.bounds()), (0.3, 0.3, 0.15)):
                self.assertLess(max(abs(lo - lo2), abs(hi - hi2)), part * (hi - lo), "%s: no jump when it takes over" % entry["id"])


if __name__ == "__main__":
    unittest.main()
