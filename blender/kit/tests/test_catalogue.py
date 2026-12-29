"""Tests for the asset catalogue (blender/assets/catalogue.json): every building, street piece and
person builds; origins, budgets and face orientation; snow the right way up; window glass and seeds;
people's six pivoted parts; paving that shows and joins up; windows that keep clear of doors; lamp markers; one GLB per family with markers parented to their objects. Standard library only.

    python3 -m unittest discover -s blender/kit/tests -t blender
"""

import json
import math
import os
import struct
import tempfile
import unittest
from concurrent.futures import ProcessPoolExecutor

from kit import catalogue, masks, parts, people
from kit.glb import to_gltf, write_glb
from kit.mesh import Builder, v_cross, v_dot, v_len, v_norm, v_sub
from kit.palette import Palette
from kit.scene import MATERIALS
from kit.tests.checks import lies_upside_down, snow_pieces

PALETTE = Palette()
CATALOGUE = catalogue.load()
ENTRIES = {e["id"]: e for e in CATALOGUE["assets"]}


class Built(dict):
    """The models by their names, each built when a test first asks for it: (entry, mesh, markers)."""

    def __missing__(self, name):
        self[name] = (ENTRIES[name],) + catalogue.build_asset(ENTRIES[name], PALETTE)
        return self[name]


BUILT = Built()
BUILDING_FAMILIES = ("rowhouses", "houses", "shops", "stores", "civic", "landmarks", "towers", "skyline", "apartments", "flats", "lofts")
BUDGETS = {"rowhouses": 13000, "houses": 16000, "shops": 14000, "civic": 20000, "towers": 23000, "apartments": 26000,
           "street": 4000, "people": 4500, "trees": 21000, "trees_far": 1500, "water": 2000, "vehicles": 6000,
           "rowhouses_far": 3700, "houses_far": 6000, "shops_far": 4400, "civic_far": 5400, "towers_far": 9500, "apartments_far": 11500,
           "street_far": 1900, "people_far": 1200, "vehicles_far": 1900,
           "rowhouses_least": 420, "houses_least": 320, "shops_least": 380, "civic_least": 1100, "towers_least": 3500, "apartments_least": 1400,
           "street_least": 130, "people_least": 60, "vehicles_least": 400, "trees_least": 280,
           "stores": 17500, "landmarks": 30000, "skyline": 34000, "flats": 30500, "lofts": 25500, "bridges": 20000, "park": 6000, "yard": 2000, "lake": 6500,
           "stores_far": 6300, "landmarks_far": 13000, "skyline_far": 17000, "flats_far": 12000, "lofts_far": 12000, "bridges_far": 11000, "park_far": 3700, "yard_far": 700, "lake_far": 2800,
           "stores_least": 420, "landmarks_least": 3000, "skyline_least": 5400, "flats_least": 1650, "lofts_least": 2300, "bridges_least": 2000, "park_least": 760, "yard_least": 110, "lake_least": 850,
           "water_far": 900, "water_least": 300}
DEEPEST = {family + look: -1.65 for family in ("water", "bridges", "lake") for look in ("", "_far", "_least")}  # what goes down into the water; nothing else reaches below -0.31


def by_family(*families):
    return [BUILT[e["id"]] for e in CATALOGUE["assets"] if e["family"] in families]


def top_swatch(mesh, x, y):
    """The colour seen from straight above at (x, y)."""
    best = (-1e9, None)
    for t, tri in enumerate(mesh.triangles):
        (ax, ay, az), (bx, by, bz), (cx, cy, cz) = (mesh.positions[i] for i in tri)
        area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)
        if abs(area) < 1e-12:
            continue
        u = ((bx - x) * (cy - y) - (by - y) * (cx - x)) / area
        v = ((cx - x) * (ay - y) - (cy - y) * (ax - x)) / area
        if u >= 0.0 and v >= 0.0 and u + v <= 1.0:
            best = max(best, (u * az + v * bz + (1.0 - u - v) * cz, mesh.tri_swatch[t]))
    return best[1]


def pane_size(mesh, t):
    """The width and height in metres of the pane that a glass triangle's UVs stand for, worked out as
    the browser does it (src/world/windows.ts): how far the surface moves per unit of texel."""
    tri = mesh.triangles[t]
    ex, ey = (v_sub(mesh.positions[tri[k]], mesh.positions[tri[0]]) for k in (1, 2))
    (u0, v0), (u1, v1), (u2, v2) = mesh.uvs["UVMap"][3 * t:3 * t + 3]
    span = 16.0 / (1.0 - 2.0 * Builder.TEXEL_INSET)
    ax, ay, bx, by = ((d * span) for d in (u1 - u0, v1 - v0, u2 - u0, v2 - v0))
    det = ax * by - bx * ay
    right = tuple((p * by - q * ay) / det for p, q in zip(ex, ey))
    up = tuple((q * ax - p * bx) / det for p, q in zip(ex, ey))
    return v_len(right), v_len(up)


# -- what every model has to get right --------------------------------------------------------------

CHECK = unittest.TestCase()
GLASS = {name: PALETTE.texel_rect(name, 0.0) for name, surface in PALETTE.surfaces["swatches"].items() if surface["pattern"] == "glass"}
TILES = {name: masks.rect(name) for name, tile in masks.SHEET["tiles"].items() if tile["kind"] == "cutout"}


def budget_and_origin(entry, mesh, openings):
    CHECK.assertLessEqual(mesh.triangle_count(), BUDGETS[entry["family"]], entry["id"])
    (x0, y0, z0), (x1, y1, z1) = mesh.bounds()
    loose = 0.1 if entry.get("light") else 0.0  # light versions leave thin plates out
    CHECK.assertTrue(x0 <= loose and x1 >= -loose and y0 <= loose and y1 >= -loose, "origin inside the footprint")
    if entry["family"] in BUILDING_FAMILIES or entry["family"] == "people":
        CHECK.assertAlmostEqual(z0, 0.0, delta=0.05, msg="stands on z = 0")
    else:
        CHECK.assertGreaterEqual(z0, DEEPEST.get(entry["family"], -0.31))


def faces_agree_with_normals(entry, mesh, openings):
    least = -0.05 if entry.get("light") else 0.0  # their round shapes have few corners, up to a right angle apart
    for t, tri in enumerate(mesh.triangles):
        a, b, c = (mesh.positions[i] for i in tri)
        n = v_cross(v_sub(b, a), v_sub(c, a))
        CHECK.assertGreater(v_len(n), 1e-10, "degenerate triangle")
        n = v_norm(n)
        for k in range(3):
            CHECK.assertGreaterEqual(v_dot(n, mesh.normals[3 * t + k]), least, "flipped corner (%s)" % mesh.tri_swatch[t])


def snow_is_the_right_way_up(entry, mesh, openings):
    for piece in snow_pieces(mesh):
        CHECK.assertFalse(lies_upside_down(mesh, piece), "snow upside down near %s" % (tuple(round(v, 2) for v in mesh.positions[mesh.triangles[piece[0]][0]]),))


def window_glass(entry, mesh, openings):
    """Gives back the kinds of glass that the building shows."""
    if entry["family"] not in BUILDING_FAMILIES:
        return set()
    values, shown, seeds, glass_vertices = mesh.attributes["_WINDOW"][1], set(), set(), set()
    for t, tri in enumerate(mesh.triangles):
        if mesh.tri_swatch[t] not in GLASS:
            continue
        glass_rect = GLASS[mesh.tri_swatch[t]]
        shown.add(mesh.tri_swatch[t])
        glass_vertices.update(tri)
        seed = values[tri[0]][1]
        for i in tri:
            CHECK.assertEqual(values[i], (1.0, seed))
        CHECK.assertTrue(0.0 < seed < 1.0)
        seeds.add(seed)
        for k in range(3):
            u, v = mesh.uvs["UVMap"][3 * t + k]
            CHECK.assertTrue(glass_rect[0] <= u <= glass_rect[1] and glass_rect[2] <= v <= glass_rect[3], "glass lies on its own colour")
        for size in pane_size(mesh, t):
            CHECK.assertAlmostEqual(size * 10.0, round(size * 10.0), places=4, msg="panes are whole decimetres")
    CHECK.assertGreaterEqual(len(seeds), 4, "at least four lit windows")
    for i, value in enumerate(values):
        if i not in glass_vertices:
            CHECK.assertEqual(value, (0.0, 0.0))
    for t, tri in enumerate(mesh.triangles):
        for k in range(3):
            CHECK.assertEqual(mesh.uvs["UVWindow"][3 * t + k], values[tri[k]])
    return shown


def windows_and_doors_keep_clear(entry, mesh, openings):
    if entry["family"] in BUILDING_FAMILIES:
        for i, (wall, kind, a0, a1, c0, c1) in enumerate(openings):
            for other, kind2, b0, b1, d0, d1 in openings[i + 1:]:
                if wall == other and min(c1, d1) - max(c0, d0) > 0.05:
                    CHECK.assertLess(min(a1, b1) - max(a0, b0), 0.001, "a %s runs into a %s" % (kind, kind2))


def cards_lie_on_one_shape(entry, mesh, openings):
    """Gives back the shapes of the cut-out sheet that the model uses."""
    used = set()
    if masks.MATERIAL not in mesh.materials:
        CHECK.assertNotIn(masks.LAYER, mesh.uvs)
        return used
    CHECK.assertEqual(mesh.uv_order[-1], masks.LAYER, "the browser looks for the sheet on the last UV set")
    slot, uvs = mesh.materials.index(masks.MATERIAL), mesh.uvs[masks.LAYER]
    for t in range(mesh.triangle_count()):
        corners = uvs[3 * t:3 * t + 3]
        if mesh.tri_material[t] != slot:
            CHECK.assertEqual(corners, [(0.0, 0.0)] * 3)
            continue
        home = [name for name, (u0, v0, u1, v1) in TILES.items() if all(u0 - 1e-9 <= u <= u1 + 1e-9 and v0 - 1e-9 <= v <= v1 + 1e-9 for u, v in corners)]
        CHECK.assertEqual(len(home), 1, "a card lies on exactly one shape")
        (ax, ay), (bx, by), (cx, cy) = corners
        CHECK.assertGreater(abs((bx - ax) * (cy - ay) - (by - ay) * (cx - ax)), 1e-7, "a card shows its shape")
        used.add(home[0])
    return used


CHECKS = (budget_and_origin, faces_agree_with_normals, snow_is_the_right_way_up, window_glass, windows_and_doors_keep_clear, cards_lie_on_one_shape)


def look_over(name):
    """Builds one model and puts it through every check. Returns what is wrong with it, and what the checks found in it."""
    openings = []
    real = parts.window, parts.door

    def window(k, x0, x1, z0, z1, seed, **options):
        side = 0.09 if options.get("lintel", "flat") == "cap" else 0.0
        if options.get("shutters"):
            wide = options.get("shutter_w")
            side = 0.1 + (0.5 * (x1 - x0) if wide is None else wide)
        openings.append((repr(k.b._stack), "window", x0 - side, x1 + side, z0, z1))  # with its casing and shutters
        return real[0](k, x0, x1, z0, z1, seed, **options)

    def door(k, x0, x1, z0, z1, *args, **options):
        side = 0.32 if options.get("surround") in ("pediment", "pilasters", "hood") else 0.0
        openings.append((repr(k.b._stack), "door", x0 - side, x1 + side, z0, z1))
        return real[1](k, x0, x1, z0, z1, *args, **options)

    parts.window, parts.door = window, door
    try:
        mesh, _ = catalogue.build_asset(ENTRIES[name], PALETTE)
    finally:
        parts.window, parts.door = real
    wrong, found = {}, {}
    for check in CHECKS:
        try:
            found[check.__name__] = check(ENTRIES[name], mesh, openings)
        except AssertionError as error:
            wrong[check.__name__] = "%s: %s" % (name, error)
    return wrong, found


class TestEveryModel(unittest.TestCase):
    """Each model is built once, by as many processes as there are processors."""

    @classmethod
    def setUpClass(cls):
        with ProcessPoolExecutor() as pool:
            cls.results = list(pool.map(look_over, ENTRIES, chunksize=4))

    def assertAllPass(self, check):
        self.assertEqual([wrong[check.__name__] for wrong, _ in self.results if check.__name__ in wrong], [])
        return set().union(*(found[check.__name__] or () for _, found in self.results))

    def test_budgets_and_origins(self):
        self.assertAllPass(budget_and_origin)

    def test_faces_agree_with_normals(self):
        self.assertAllPass(faces_agree_with_normals)

    def test_snow_is_the_right_way_up(self):
        self.assertAllPass(snow_is_the_right_way_up)

    def test_window_glass(self):
        self.assertIn("window_glass", GLASS)
        self.assertEqual(self.assertAllPass(window_glass), set(GLASS), "every kind of room and shop display is somewhere in the city")
        for name in GLASS:
            surface = PALETTE.surfaces["swatches"][name]
            self.assertEqual(PALETTE.srgb8(name), PALETTE.srgb8("window_glass"), "%s: glass is one colour, what lies behind it differs" % name)
            self.assertIn(surface["behind"], ("home", "plain", "office", "cafe", "hall", "garden", "lantern", "stained", "shop"), name)
            self.assertEqual("goods" in surface, surface["behind"] == "shop", name)
            self.assertEqual("cloth" in surface, surface["behind"] == "cafe", name)

    def test_windows_and_doors_keep_clear(self):
        """Casings and shutters never run into a neighbour or into a door and its surround."""
        self.assertAllPass(windows_and_doors_keep_clear)

    def test_every_card_lies_on_one_shape(self):
        self.assertEqual(self.assertAllPass(cards_lie_on_one_shape), set(TILES), "every cut-out shape on the sheet is used by some model")


class TestCatalogue(unittest.TestCase):
    def test_entries(self):
        ids = [e["id"] for e in CATALOGUE["assets"]]
        self.assertEqual(len(ids), len(set(ids)), "asset ids are unique")
        for e in CATALOGUE["assets"]:
            self.assertIn(e["archetype"], catalogue.ARCHETYPES, e["id"])
            self.assertIn(e["family"], BUDGETS, e["id"])
            self.assertTrue(0.0 < float(e["seed"]) < 1.0, e["id"])
        families = [e["family"] for e in CATALOGUE["assets"]]
        self.assertEqual(sum(families.count(f) for f in BUILDING_FAMILIES), 84, "eighty-four buildings")
        self.assertGreaterEqual(families.count("street"), 15)
        self.assertGreaterEqual(families.count("people"), 8)

    def test_paving_shows_and_joins_up(self):
        for name in ("pavement_straight", "pavement_corner"):
            mesh = BUILT[name][1]
            (x0, y0, _), (x1, y1, _) = mesh.bounds()
            spots = [top_swatch(mesh, x0 + (x1 - x0) * i / 11.0, y0 + (y1 - y0) * j / 11.0) for i in range(1, 11) for j in range(1, 11)]
            self.assertGreater(spots.count("concrete_light"), 45, "%s: the shovelled part shows its paving" % name)
            self.assertGreater(spots.count("snow"), 12, "%s: and snow is piled at its edges" % name)
        # The snow has the same section wherever two modules can meet.
        entry = dict(BUILT["pavement_straight"][0])
        ends = []
        for seed in (0.14, 0.77):
            mesh, _ = catalogue.build_asset(dict(entry, seed=seed), PALETTE)
            half = entry["length"] / 2.0
            for x in (-half, half):
                ends.append(sorted({(round(p[1], 4), round(p[2], 4)) for t, tri in enumerate(mesh.triangles) if mesh.tri_swatch[t] == "snow"
                                    for p in (mesh.positions[i] for i in tri) if abs(p[0] - x) < 1e-6}))
        self.assertGreater(len(ends[0]), 8)
        for other in ends[1:]:
            self.assertEqual(other, ends[0])

    def test_people_parts(self):
        for entry, mesh, markers in by_family("people"):
            scale = float(entry.get("scale", 1.0))
            pivots = {i: to_gltf(tuple(c * scale for c in p)) for i, p in people.PIVOTS.items()}
            seen = set()
            part, ids, probe = (mesh.attributes[n][1] for n in ("_PART", "_PARTID", "_PARTPIVOT"))
            for i, value in enumerate(part):
                pid = int(value[0])
                self.assertIn(pid, pivots, entry["id"])
                self.assertEqual(tuple(value[1:]), pivots[pid], entry["id"])
                self.assertEqual(ids[i], (value[0],), entry["id"])
                self.assertEqual(probe[i], pivots[pid], entry["id"])
                seen.add(pid)
                z = mesh.positions[i][2] / scale
                if pid == 1:
                    self.assertGreater(z, 1.4, entry["id"])
                elif pid in (4, 5):
                    self.assertLess(z, 0.95, entry["id"])
            self.assertEqual(seen, set(pivots), entry["id"])

    def test_vehicle_parts(self):
        """Wheels sit round their pivots and stand on the road, the right ones at -x; lamps look forwards and back; the
        light version moves just like the full one."""
        wheels, lamps = {10: (1, -1), 11: (-1, -1), 12: (1, 1), 13: (-1, 1)}, {20: -1, 21: 1}
        for entry, mesh, markers in by_family("vehicles", "vehicles_far"):
            parts_ = {}
            for p, value in zip(mesh.positions, mesh.attributes["_PART"][1]):
                parts_.setdefault((int(value[0]), tuple(value[1:])), []).append(p)
            ids = {part for part, _ in parts_}
            self.assertLessEqual({0, 10, 11, 12, 13, 20, 21}, ids, entry["id"])
            plough = entry["archetype"] == "snowplough"
            self.assertEqual(ids - {0, 10, 11, 12, 13, 20, 21}, {22, 30, 31, 32} if plough else set(), entry["id"])
            for (part, pivot), points in parts_.items():
                x, y, z = pivot[0], -pivot[2], pivot[1]
                if part in wheels:
                    self.assertGreater(x * wheels[part][0], 0.5, entry["id"])
                    self.assertGreater(y * wheels[part][1], 0.5, entry["id"])
                    self.assertAlmostEqual(min(p[2] for p in points), 0.0, delta=0.02, msg="%s: its wheels stand on the road" % entry["id"])
                    self.assertAlmostEqual(max(math.hypot(p[1] - y, p[2] - z) for p in points), z, delta=0.04, msg="%s: wheels are round" % entry["id"])
                elif part in lamps:
                    self.assertGreater(y * lamps[part], 1.5, entry["id"])
                    self.assertLess(max(math.dist(p, (x, y, z)) for p in points), 0.25, entry["id"])
            if entry["family"] == "vehicles":
                far = BUILT[entry["id"] + "_far"][1]
                self.assertEqual({tuple(v) for v in far.attributes["_PART"][1]}, {tuple(v) for v in mesh.attributes["_PART"][1]}, entry["id"])

    def test_traffic_light_parts(self):
        """Three heads with three lamps each look at the driver, and two boxes at those who walk."""
        colours = {40: "bulb_red", 41: "beacon_amber", 42: "bulb_green", 43: "bulb_ice", 44: "beacon_amber", 45: "bulb_ice", 46: "beacon_amber"}
        for name in ("traffic_light", "traffic_light_far"):
            mesh = BUILT[name][1]
            parts_ = [int(v[0]) for v in mesh.attributes["_PART"][1]]
            seen = {}
            for t, tri in enumerate(mesh.triangles):
                part = parts_[tri[0]]
                self.assertEqual({parts_[i] for i in tri}, {part}, name)
                if part:
                    self.assertEqual(mesh.tri_swatch[t], colours[part], name)
                    seen.setdefault(part, []).extend(mesh.positions[i] for i in tri)
            self.assertEqual(set(seen), set(colours), name)
            for part in (40, 41, 42):
                self.assertEqual(len({round(p[0]) for p in seen[part] if p[2] > 4.0}), 2, "two heads hang over the road")
            self.assertGreater(min(p[2] for p in seen[40]), max(min(p[2] for p in seen[c]) for c in (41, 42)), "red is on top")

    def test_streets_fit_together(self):
        """The pieces of the 12-metre streets meet without gaps or steps."""
        for name, x, y in (("avenue_straight", 4.0, 6.0), ("avenue_short", 2.0, 6.0), ("avenue_crosswalk", 2.8, 6.0), ("avenue_crossing", 6.0, 6.0)):
            for version in (name, name + "_far"):
                mesh = BUILT[version][1]
                (x0, y0, _), (x1, y1, z1) = mesh.bounds()
                self.assertEqual([round(v, 6) for v in (x0, x1, y0, y1)], [-x, x, -y, y], version)
                self.assertLess(z1, -0.13, version)
        bend = BUILT["avenue_bend"][1]
        for swatch, inner, outer in (("asphalt_crossing", -6.2, 9.6), ("concrete_light", -9.6, -6.3)):
            ends = [p[1] for t, tri in enumerate(bend.triangles) if bend.tri_swatch[t] == swatch for p in (bend.positions[i] for i in tri) if p[0] > 9.55]
            self.assertAlmostEqual(min(ends), inner, delta=0.1, msg=swatch)
            self.assertAlmostEqual(max(ends), outer, delta=0.1, msg=swatch)

    def test_lamp_markers(self):
        lamps = [b for b in by_family("street") if b[0]["archetype"].startswith("streetlight") or b[0]["archetype"] in ("wall_lantern", "gate_iron")]
        self.assertGreaterEqual(len(lamps), 4)
        for entry, mesh, markers in lamps:
            self.assertTrue(markers, entry["id"])
            lit = [mesh.positions[i] for t, tri in enumerate(mesh.triangles) if mesh.tri_swatch[t] == "lamp_gold" for i in tri]
            for marker in markers:
                self.assertEqual(marker["type"], "bulb")
                near = [p for p in lit if abs(p[0] - marker["location"][0]) < 0.6]  # its own lamp, where there are two
                for axis in range(3):
                    lo = min(p[axis] for p in near) - 0.05
                    hi = max(p[axis] for p in near) + 0.05
                    self.assertTrue(lo <= marker["location"][axis] <= hi, "%s: bulb marker inside its lamp" % entry["id"])

    def test_family_glb_parents_markers(self):
        meshes, markers = catalogue.build_family(CATALOGUE, "street", PALETTE)
        names = [m["name"] for m in markers]
        self.assertEqual(len(names), len(set(names)))
        for name in names:
            self.assertRegex(name, r"^MK_bulb_\d{3}$")
        with tempfile.TemporaryDirectory() as folder:
            path = os.path.join(folder, "street.glb")
            write_glb(path, meshes, PALETTE, MATERIALS, markers)
            with open(path, "rb") as handle:
                data = handle.read()
        length = struct.unpack_from("<I", data, 12)[0]
        gltf = json.loads(data[20:20 + length].decode("utf-8"))
        nodes = gltf["nodes"]
        children = {i for node in nodes for i in node.get("children", [])}
        for i, node in enumerate(nodes):
            if node["name"].startswith("MK_"):
                self.assertIn(i, children, "%s is parented to its lamp" % node["name"])
                self.assertEqual(node["extras"], {"marker": "bulb"})
        self.assertEqual(sorted(n["name"] for n in nodes if "mesh" in n), sorted(m.name for m in meshes))


if __name__ == "__main__":
    unittest.main()
