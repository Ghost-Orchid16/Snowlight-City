"""The character: a toy-like person dressed for a snowy night, in six pivoted parts.

Blender space, standing at the origin facing -Y (the offset in pipeline_test.json places it).
Parts (the _PART convention, unchanged): 0 body (coat and scarf), 1 head (face, hat, hair),
2 arm_l (-x), 3 arm_r (+x), 4 leg_l (-x), 5 leg_r (+x). Every vertex carries
_PART = (part id, its pivot in glTF space), and the probes _PARTID and _PARTPIVOT.
Rounded, lofted shapes throughout: no boxes for limbs.
"""

import math

from . import shapes
from .glb import to_gltf
from .mesh import Builder, Mesh, m_rotate, m_translate, v_add

COAT = "coat_red"
TROUSERS = "trousers_navy"
BOOTS = "boot_brown"
SKIN = "skin_mid"
HAT = "hat_green"
KNIT = "trim_cream"
MITTENS = "hat_green"
EYES = "iron_black"
HAIR = "boot_brown"


def _superellipse(cx, cy, z, rx, ry, segments, power=2.6, front=1.0):
    """A ring with squarer shoulders than an ellipse; `front` scales the -y half (a fuller chest)."""
    out = []
    for i in range(segments):
        a = 2.0 * math.pi * i / segments
        c, s = math.cos(a), math.sin(a)
        x = rx * math.copysign(abs(c) ** (2.0 / power), c)
        y = ry * math.copysign(abs(s) ** (2.0 / power), s)
        if y < 0.0:
            y *= front
        out.append((cx + x, cy + y, z))
    return out


class Figure:
    def __init__(self, builder, spec, offset):
        self.b = builder
        self.offset = tuple(offset)
        self.pivots = {p["id"]: tuple(p["pivot"]) for p in spec["parts"]}

    def part(self, part_id):
        """Attribute values for one part: id and its pivot in glTF space (after the offset)."""
        pivot = to_gltf(v_add(self.pivots[part_id], self.offset))
        return {"_PART": (float(part_id),) + pivot, "_PARTID": float(part_id), "_PARTPIVOT": pivot}

    def add(self, piece, swatch, part_id):
        with self.b.using(swatch=swatch, **self.part(part_id)):
            self.b.add(piece)

    def build(self):
        self.legs()
        self.body()
        self.head()
        self.arms()

    def legs(self):
        for part_id, s in ((4, -1.0), (5, 1.0)):
            x = s * 0.088
            trouser = [(x, 0.0, 0.9), (x + s * 0.004, -0.005, 0.62), (x + s * 0.006, 0.0, 0.36), (x + s * 0.008, 0.0, 0.17)]
            self.add(shapes.tube(trouser, 0.08, segments=10, radii=[0.088, 0.078, 0.068, 0.062], caps=(None, None)), TROUSERS, part_id)
            # Chunky boot: a rounded upper on a thick sole, the toe turned a little outwards.
            bx = x + s * 0.008
            with self.b.at(m_translate((bx, 0.0, 0.0)), m_rotate("z", s * 8.0)):
                rings = []
                for z, rx, ry, dy in ((0.035, 0.068, 0.125, -0.035), (0.075, 0.07, 0.128, -0.033), (0.12, 0.068, 0.09, -0.012), (0.2, 0.066, 0.07, 0.0)):
                    rings.append(shapes.ring((0.0, dy, 0.0), rx, ry, 12, z))
                self.add(shapes.loft(rings, caps=((0.0, -0.07, 0.035), None)), BOOTS, part_id)
                self.add(shapes.box((0.15, 0.27, 0.04), (0.0, -0.036, 0.02), chamfer=0.016), "rubber", part_id)
                fur = lambda i, j: 1.0 + 0.18 * shapes.noise2(5 + part_id, i * 1.7, j * 1.1)
                self.add(shapes.torus((0.0, 0.0, 0.205), 0.068, 0.028, segments=14, sides=6, bump=fur), KNIT, part_id)

    def body(self):
        # A-line coat: hem to neck, fuller at the chest, square at the shoulders.
        levels = [
            (0.5, 0.268, 0.215, 2.2, 1.0),
            (0.555, 0.262, 0.21, 2.2, 1.0),
            (0.78, 0.226, 0.17, 2.3, 1.0),
            (0.96, 0.2, 0.148, 2.4, 1.05),
            (1.16, 0.212, 0.152, 2.6, 1.1),
            (1.27, 0.208, 0.14, 3.0, 1.05),
            (1.335, 0.172, 0.118, 2.6, 1.0),
            (1.38, 0.1, 0.088, 2.0, 1.0),
            (1.41, 0.07, 0.065, 2.0, 1.0),
        ]
        rings = [_superellipse(0.0, 0.0, z, rx, ry, 16, power, front) for z, rx, ry, power, front in levels]
        self.add(shapes.loft(rings, caps=("flat", None), sharp_rings=(1,)), COAT, 0)
        # Toggles down the front, a placket and two pocket flaps.
        for z, y in ((0.72, -0.188), (0.9, -0.17), (1.08, -0.178)):
            self.add(shapes.tube([(-0.035, y, z), (0.035, y, z)], 0.014, segments=6), KNIT, 0)
        for s in (-1.0, 1.0):
            self.add(shapes.box((0.11, 0.024, 0.036), (s * 0.125, -0.157, 0.73), chamfer=0.01), COAT, 0)
        # Knitted scarf: a lumpy wrap round the neck and a tail with a fringe.
        knit = lambda i, j: 1.0 + 0.12 * math.sin(i * 2.4) + 0.06 * shapes.noise2(9, i, j)
        self.add(shapes.torus((0.0, 0.0, 1.4), 0.1, 0.048, segments=16, sides=7, scale=(1.05, 0.95, 1.0), bump=knit), KNIT, 0)
        tail = [(-0.055, -0.12, 1.385), (-0.068, -0.176, 1.28), (-0.074, -0.196, 1.15), (-0.072, -0.192, 1.03)]
        self.add(shapes.tube(tail, 0.03, segments=6, radii=[0.034, 0.032, 0.031, 0.03]), KNIT, 0)
        for k in range(4):
            fx = -0.09 + k * 0.012
            self.add(shapes.box((0.008, 0.012, 0.05), (fx, -0.192, 1.0), chamfer=0.0), KNIT, 0)

    def head(self):
        # A slightly big, toy-like head; the face sits low, under a beanie that hugs the skull.
        rx, ry, rz = 0.136, 0.13, 0.152
        cz = 1.6
        self.add(shapes.ellipsoid((0.0, 0.0, cz), (rx, ry, rz), 16, 10), SKIN, 1)

        def surface_y(x, z):
            return -ry * math.sqrt(max(0.0, 1.0 - (x / rx) ** 2 - ((z - cz) / rz) ** 2))

        self.add(shapes.ellipsoid((0.0, surface_y(0.0, 1.578) - 0.012, 1.578), (0.025, 0.022, 0.022), 8, 6), SKIN, 1)
        for s in (-1.0, 1.0):
            self.add(shapes.ellipsoid((s * 0.05, surface_y(0.05, 1.608) + 0.004, 1.608), (0.015, 0.01, 0.019), 6, 4), EYES, 1)
            self.add(shapes.ellipsoid((s * 0.078, surface_y(0.078, 1.562) + 0.006, 1.562), (0.027, 0.012, 0.02), 8, 4), SKIN, 1)
            self.add(shapes.ellipsoid((s * 0.134, 0.004, 1.592), (0.02, 0.03, 0.034), 6, 5), SKIN, 1)
        # Hair: a cap of hair under the hat at the back and sides, and a short fringe.
        self.add(shapes.ellipsoid((0.0, 0.03, 1.622), (0.139, 0.128, 0.104), 14, 8), HAIR, 1)
        self.add(shapes.ellipsoid((0.0, surface_y(0.0, 1.668) + 0.02, 1.668), (0.09, 0.04, 0.026), 10, 6), HAIR, 1)
        # Bobble hat: a folded, ribbed band, a soft slouchy crown and a lumpy pompom.
        rib = lambda i, a: 1.0 + 0.04 * (1 if i % 2 else -1)
        band = [shapes.ring((0.0, 0.0, 0.0), 0.148, 0.142, 24, z, radius_fn=rib) for z in (1.66, 1.69, 1.718)]
        self.add(shapes.loft(band), KNIT, 1)
        crown = [(0.142, 1.716), (0.14, 1.75), (0.126, 1.79), (0.096, 1.822), (0.05, 1.842), (0.0, 1.846)]
        self.add(shapes.lathe(crown, 16, (0.0, 0.006, 0.0)), HAT, 1)
        pom = lambda i, j: 1.0 + 0.16 * shapes.noise2(23, i * 1.3, j * 1.7)
        self.add(shapes.ellipsoid((0.0, 0.01, 1.884), (0.056, 0.056, 0.052), 12, 8, bump=pom), KNIT, 1)

    def arms(self):
        for part_id, s in ((2, -1.0), (3, 1.0)):
            # The sleeve hangs close to the coat, bends a little at the elbow and brings the hand forward.
            sleeve = [(s * 0.195, 0.0, 1.29), (s * 0.236, 0.0, 1.19), (s * 0.255, 0.008, 1.07), (s * 0.25, -0.03, 0.96), (s * 0.238, -0.072, 0.88)]
            self.add(shapes.tube(sleeve, 0.07, segments=10, radii=[0.07, 0.068, 0.063, 0.06, 0.058], caps=(None, None)), COAT, part_id)
            self.add(shapes.ellipsoid((s * 0.195, 0.0, 1.29), (0.07, 0.07, 0.066), 10, 7), COAT, part_id)  # rounded shoulder
            cuff = lambda i, j: 1.0 + 0.1 * shapes.noise2(31 + part_id, i * 1.2, j)
            self.add(shapes.torus((s * 0.238, -0.074, 0.878), 0.056, 0.022, segments=12, sides=6, bump=cuff), KNIT, part_id)
            self.add(shapes.ellipsoid((s * 0.235, -0.088, 0.81), (0.047, 0.045, 0.068), 10, 7), MITTENS, part_id)
            self.add(shapes.ellipsoid((s * 0.208, -0.122, 0.832), (0.021, 0.021, 0.033), 8, 5), MITTENS, part_id)


def build_figure(spec, palette):
    mesh = Mesh(spec["object"], ["M_Palette"])
    b = Builder(mesh, palette)
    b.attribute("_PART", "FLOAT_COLOR", (0.0, 0.0, 0.0, 0.0))
    b.attribute("_PARTID", "FLOAT", 0.0)
    b.attribute("_PARTPIVOT", "FLOAT_VECTOR", (0.0, 0.0, 0.0))
    b.paint(COAT)
    offset = spec["offset"]
    with b.at(m_translate(offset)):
        Figure(b, spec, offset).build()
    mesh.check()
    return mesh
