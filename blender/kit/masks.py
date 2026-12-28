"""Cut-out cards: flat pieces whose outline comes from the mask sheet (look step 4).

blender/masks.json says where each shape (a spray of twigs, a fir frond, a stretch of railings) sits on
the sheet; src/world/maskShapes.ts draws the shapes in the browser, from code. A card is a small grid of
points, foot row first, each row from left to right; its UVMask coordinates spread one shape over it.

Models that use cards have a third material slot, M_Cutout, and UVMask as their last UV layer. Cards are
seen from both sides. The browser rounds the shape and lays snow on whatever looks up (src/world/masks.ts).
"""

import json
import math
import os

from . import shapes
from .mesh import Piece, newell_normal, too_small, v_add, v_cross, v_norm, v_scale

PATH = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "masks.json")
MATERIAL = "M_Cutout"
LAYER = "UVMask"
UP = (0.0, 0.0, 1.0)

with open(PATH, "r", encoding="utf-8") as _handle:
    SHEET = json.load(_handle)


def rect(name, x0=0.0, x1=None):
    """(u0, v0, u1, v1) of a shape in Blender UVs (v runs up), between texels x0 and x1 of its tile."""
    tile = SHEET["tiles"][name]
    if tile["kind"] != "cutout":
        raise ValueError("%s is a picture for windows, not a cut-out" % name)
    left, top, width, height = tile["at"]
    size = float(SHEET["size"])
    x1 = width if x1 is None else x1
    return ((left + x0) / size, 1.0 - (top + height) / size, (left + x1) / size, 1.0 - top / size)


def add(mesh_builder):
    """Give a builder's mesh the UVMask layer (after its other UV layers)."""
    mesh_builder.uv_layer(LAYER, (0.0, 0.0))


def tidy(mesh):
    """Drop the cut-out slot and its UV layer from a finished mesh that turned out to have no cards."""
    if mesh.materials.index(MATERIAL) not in mesh.tri_material:
        mesh.materials.remove(MATERIAL)
        mesh.uv_order.remove(LAYER)
        del mesh.uvs[LAYER]


def card(k, rows, name, swatch, x0=0.0, x1=None, stops=None, bend=0.0):
    """Put a card into a kit: `rows` of points from the foot of the shape to its top, left to right.
    stops: how far up the shape each row lies (evenly by default). bend: tilts the normals towards the sky,
    so that a steep card takes light and snow like the bushy thing it stands for."""
    u0, v0, u1, v1 = rect(name, x0, x1)
    piece, uvs, ids = Piece(), [], []
    for j, row in enumerate(rows):
        t = stops[j] if stops else j / (len(rows) - 1.0)
        ids.append([piece.add_point(p) for p in row])
        uvs += [(u0 + (u1 - u0) * i / (len(row) - 1.0), v0 + (v1 - v0) * t) for i in range(len(row))]
    for low, high in zip(ids[:-1], ids[1:]):
        for i in range(len(low) - 1):
            face = [low[i], low[i + 1], high[i + 1], high[i]]
            n = v_norm(newell_normal([piece.points[q] for q in face]))
            n = v_norm(v_add(n, (0.0, 0.0, math.copysign(bend, n[2]))))
            piece.add_face(face, [n] * 4)
    if shapes.COARSE == 2 and too_small(piece.points):
        return
    with k.b.using(swatch=swatch, slot=k.b.mesh.materials.index(MATERIAL)):
        k.b.add(piece, mask=uvs)


def folded(k, foot, heading, length, width, name, swatch, roll=0.0, fold=22.0, mirror=False, bend=0.0, floor=-math.inf):
    """A card that grows from `foot` along `heading`, folded along its stem (4 triangles), so that it never
    looks flat. roll turns it round the stem (radians): at 0 it lies as level as the heading lets it.
    floor: no corner goes below this height."""
    d = v_norm(heading)
    side = v_norm(v_cross(d, UP), (1.0, 0.0, 0.0))
    face = v_cross(side, d)
    c, s = math.cos(roll), math.sin(roll)
    side, face = v_add(v_scale(side, c), v_scale(face, s)), v_add(v_scale(face, c), v_scale(side, -s))
    f = math.radians(fold)
    out, lift = 0.5 * width * math.cos(f), -0.5 * width * math.sin(f)
    tip = v_add(foot, v_scale(d, length))
    rows = []
    for middle in (foot, tip):
        row = [v_add(middle, v_add(v_scale(side, -out), v_scale(face, lift))), middle,
               v_add(middle, v_add(v_scale(side, out), v_scale(face, lift)))]
        rows.append(row if shapes.COARSE != 2 else row[::2])
    rows = [[(x, y, max(z, floor)) for x, y, z in row] for row in rows]
    across = SHEET["tiles"][name]["at"][2]
    card(k, rows, name, swatch, *((across, 0.0) if mirror else (0.0, across)), bend=bend)
