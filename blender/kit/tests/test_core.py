"""Unit tests for the kit core (run by `npm run check:blender`; standard library only).

    python3 -m unittest discover -s blender/kit/tests -t blender
"""

import json
import math
import os
import struct
import tempfile
import unittest
import zlib

from kit import shapes
from kit.glb import write_glb
from kit.mesh import Builder, Mesh, m_rotate, m_scale, m_translate, newell_normal, v_dot, v_norm
from kit.palette import Palette

PALETTE = Palette()
MATERIALS = {"M_Palette": {"texture": True, "roughness": 0.82}, "M_Snow": {"swatch": "snow", "roughness": 0.75}}


def build(*pieces, matrix=None):
    mesh = Mesh("Test", ["M_Palette"])
    b = Builder(mesh, PALETTE)
    b.paint("brownstone")
    for piece in pieces:
        if matrix is None:
            b.add(piece)
        else:
            with b.at(matrix):
                b.add(piece)
    mesh.check()
    return mesh


def welded_edges(mesh, digits=6):
    """Directed edges between welded positions: {(a, b): count}."""
    key = {}
    ids = []
    for p in mesh.positions:
        k = tuple(round(c, digits) for c in p)
        ids.append(key.setdefault(k, len(key)))
    edges = {}
    for tri in mesh.triangles:
        a, b, c = (ids[i] for i in tri)
        if a == b or b == c or a == c:
            continue
        for e in ((a, b), (b, c), (c, a)):
            edges[e] = edges.get(e, 0) + 1
    return edges


def signed_volume(mesh):
    total = 0.0
    for a, b, c in mesh.triangles:
        pa, pb, pc = mesh.positions[a], mesh.positions[b], mesh.positions[c]
        total += v_dot(pa, (pb[1] * pc[2] - pb[2] * pc[1], pb[2] * pc[0] - pb[0] * pc[2], pb[0] * pc[1] - pb[1] * pc[0])) / 6.0
    return total


class ClosedShells(unittest.TestCase):
    def assertClosed(self, mesh):
        edges = welded_edges(mesh)
        for (a, b), count in edges.items():
            self.assertEqual(count, 1, "edge used twice in one direction (inverted face?)")
            self.assertEqual(edges.get((b, a)), 1, "open or non-manifold edge")

    def assertNormalsAgree(self, mesh, limit=0.0):
        for t, (a, b, c) in enumerate(mesh.triangles):
            face = newell_normal([mesh.positions[a], mesh.positions[b], mesh.positions[c]])
            for k in range(3):
                self.assertGreater(v_dot(face, mesh.normals[3 * t + k]), limit, "corner normal points against its face")

    def test_box(self):
        mesh = build(shapes.box((2, 3, 4), (1, 1, 1)))
        self.assertClosed(mesh)
        self.assertAlmostEqual(signed_volume(mesh), 24.0, places=6)
        self.assertEqual(mesh.triangle_count(), 12)

    def test_chamfered_box(self):
        mesh = build(shapes.box((2, 3, 4), (0, 0, 2), chamfer=0.1))
        self.assertClosed(mesh)
        self.assertNormalsAgree(mesh)
        volume = signed_volume(mesh)
        self.assertLess(volume, 24.0)
        self.assertGreater(volume, 23.0)

    def test_open_box_keeps_faces_outward(self):
        mesh = build(shapes.box((1, 1, 1), (0, 0, 0.5), chamfer=0.05, open_faces=("-z", "+y")))
        self.assertNormalsAgree(mesh)
        for (a, b), count in welded_edges(mesh).items():
            self.assertEqual(count, 1)

    def test_mirrored_placement_keeps_faces_outward(self):
        mesh = build(shapes.box((2, 3, 4), (1, 1, 1), chamfer=0.1), matrix=m_scale((-1, 1, 1)))
        self.assertClosed(mesh)
        self.assertGreater(signed_volume(mesh), 0.0)
        self.assertNormalsAgree(mesh)

    def test_rotated_placement(self):
        mesh = build(shapes.box((2, 3, 4), (0, 0, 0)), matrix=m_translate((5, 0, 0)))
        mesh2 = build(shapes.box((2, 3, 4), (0, 0, 0)), matrix=m_rotate("z", 90))
        self.assertAlmostEqual(signed_volume(mesh), 24.0, places=6)
        self.assertAlmostEqual(signed_volume(mesh2), 24.0, places=6)

    def test_prism(self):
        outline = [(0, 0), (1, 0), (1, 0.5), (0.5, 1), (0, 0.5)]
        mesh = build(shapes.prism(outline, 2.0, ((0, 0, 0), (1, 0, 0), (0, 0, 1), (0, 1, 0))))
        self.assertClosed(mesh)
        self.assertAlmostEqual(abs(signed_volume(mesh)), 0.75 * 2.0, places=6)
        self.assertGreater(signed_volume(mesh), 0.0)

    def test_sweep(self):
        profile = [(0, 0), (0.2, 0), (0.25, 0.1), (0.2, 0.2), (0, 0.2)]
        path = [(-1, 0, 0), (1, 0, 0), (1, 1, 0)]
        mesh = build(shapes.sweep(profile, path, [(0, -1, 0), (1, 0, 0)]))
        self.assertClosed(mesh)
        self.assertGreater(signed_volume(mesh), 0.0)
        self.assertNormalsAgree(mesh)

    def test_lathe_ellipsoid_torus_cylinder(self):
        for piece in (
            shapes.lathe([(0.0, 0.0), (0.3, 0.1), (0.25, 0.5), (0.0, 0.6)], 10),
            shapes.ellipsoid((0, 0, 1), (0.2, 0.3, 0.4)),
            shapes.torus((0, 0, 0), 0.5, 0.1),
            shapes.cylinder((0, 0, 0), 0.2, 1.0),
            shapes.cone((0, 0, 0), 0.2, 0.5),
            shapes.pyramid((0, 0, 0), 0.1, 0.2),
            shapes.tube([(0, 0, 0), (0, 0, 1), (0.5, 0, 1.5)], 0.05),
        ):
            mesh = build(piece)
            self.assertClosed(mesh)
            self.assertGreater(signed_volume(mesh), 0.0)
            self.assertNormalsAgree(mesh, limit=-1e-9)

    def test_ellipsoid_volume(self):
        mesh = build(shapes.ellipsoid((0, 0, 0), (0.5, 0.5, 0.5), segments=24, rings_count=16))
        self.assertAlmostEqual(signed_volume(mesh), 4.0 / 3.0 * math.pi * 0.125, delta=0.02)

    def test_wall_with_holes(self):
        frame = ((0, 0, 0), (1, 0, 0), (0, 0, 1))
        mesh = build(shapes.wall(0, 4, 0, 3, frame, holes=[(1, 2, 1, 2), (2.5, 3.5, 0.5, 2.5)]))
        self.assertAlmostEqual(mesh.surface_area(), 12 - 1 - 2, places=6)
        for n in mesh.normals:
            self.assertAlmostEqual(n[1], -1.0)

    def test_snow_shapes(self):
        ridge = build(shapes.snow_sill(0, 1, 0, -0.2, 1.0, 0.06, droop=0.02))
        lo, hi = ridge.bounds()
        self.assertGreater(hi[2], 1.03)
        self.assertLess(lo[1], -0.15)
        field = build(shapes.snow_field(0, 2, 0, 2, 0, 0.2))
        for n in field.normals:
            self.assertGreater(n[2], 0.0)


class PaletteTests(unittest.TestCase):
    def test_uv_round_trip(self):
        for swatch in PALETTE.swatches:
            name = swatch["name"]
            u, v = PALETTE.uv(name)
            self.assertEqual(PALETTE.swatch_at_uv(u, v), name)
            u0, u1, v0, v1 = PALETTE.texel_rect(name, 0.08)
            self.assertEqual(PALETTE.swatch_at_uv(u0 + 1e-6, v0 + 1e-6), name)
            self.assertEqual(PALETTE.swatch_at_uv(u1 - 1e-6, v1 - 1e-6), name)

    def test_png(self):
        data = PALETTE.png_bytes()
        self.assertEqual(data[:8], b"\x89PNG\r\n\x1a\n")
        width, height = struct.unpack(">II", data[16:24])
        self.assertEqual((width, height), (PALETTE.size, PALETTE.size))
        start = data.index(b"IDAT") + 4
        length = struct.unpack(">I", data[start - 8:start - 4])[0]
        raw = zlib.decompress(data[start:start + length])
        row = 1 + 3 * PALETTE.size
        first = PALETTE.swatches[0]["name"]
        self.assertEqual(tuple(raw[1:4]), PALETTE.srgb8(first))
        last = PALETTE.size * PALETTE.size - 1
        self.assertEqual(tuple(raw[(last // PALETTE.size) * row + 1 + 3 * (last % PALETTE.size):][:3]), (255, 0, 255))


class GlbWriterTests(unittest.TestCase):
    def test_round_trip(self):
        mesh = Mesh("Thing", ["M_Palette", "M_Snow"])
        b = Builder(mesh, PALETTE)
        b.attribute("_WINDOW", "FLOAT2", (0.0, 0.0))
        b.paint("brick_red")
        b.add(shapes.box((1, 1, 1), (0, 0, 0.5), chamfer=0.05))
        with b.using(swatch="window_glass", _WINDOW=(1.0, 0.25)):
            b.add(shapes.quad((0, -0.6, 0), (1, -0.6, 0), (1, -0.6, 1), (0, -0.6, 1)), local_uv=lambda p: (p[0], p[2]))
        with b.using(swatch="snow", slot=1):
            b.add(shapes.snow_sill(-0.5, 0.5, 0.5, -0.5, 1.0, 0.05))
        with tempfile.TemporaryDirectory() as tmp:
            path = os.path.join(tmp, "t.glb")
            write_glb(path, [mesh], PALETTE, MATERIALS, [{"name": "MK_bulb_000", "location": (1, 2, 3), "extras": {"marker": "bulb"}}])
            with open(path, "rb") as handle:
                data = handle.read()
        magic, version, length = struct.unpack("<III", data[:12])
        self.assertEqual((magic, version, length), (0x46546C67, 2, len(data)))
        json_len = struct.unpack("<I", data[12:16])[0]
        gltf = json.loads(data[20:20 + json_len])
        self.assertEqual([m["name"] for m in gltf["materials"]], ["M_Palette", "M_Snow"])
        marker = [n for n in gltf["nodes"] if n["name"] == "MK_bulb_000"][0]
        self.assertEqual(marker["translation"], [1, 3, -2])
        self.assertEqual(marker["extras"], {"marker": "bulb"})
        prims = gltf["meshes"][0]["primitives"]
        self.assertEqual(len(prims), 2)
        self.assertIn("_WINDOW", prims[0]["attributes"])
        tris = sum(gltf["accessors"][p["indices"]]["count"] for p in prims) // 3
        self.assertEqual(tris, mesh.triangle_count())


if __name__ == "__main__":
    unittest.main()
