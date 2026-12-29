"""Mesh data for the Snowlight geometry kit.

Pure Python, standard library only, Python 3.11+ syntax. No Blender.

A Mesh is a list of triangles with explicit corner normals and corner UVs, per-vertex attributes
and a material slot per triangle. Two consumers copy it as it is:
- blender/lib/meshkit.py turns it into a Blender mesh (custom normals, UV maps, attributes), which
  Blender's glTF exporter writes into the real GLB on the laptop;
- kit/glb.py writes it straight into a draft GLB for cloud previews.
Both therefore carry the same triangles, and verify-models checks that they match.

Space: Blender space. Metres, Z up, the asset's front faces -Y, origin at the base centre.
UVs are Blender UVs (origin bottom-left); writers of glTF flip V, as Blender's exporter does.

Building blocks:
- Piece: points + polygons + a normal for every polygon corner, in local space (kit/shapes.py makes them).
- Builder: places pieces into a Mesh with the current transform, palette swatch, material slot,
  attribute values and extra UV values. Pieces never share vertices with each other, so a piece
  can carry its own attribute values (a window pane's seed, an arm's part id).
"""

import math
from contextlib import contextmanager

ATTRIBUTE_SIZES = {"FLOAT": 1, "FLOAT2": 2, "FLOAT_VECTOR": 3, "FLOAT_COLOR": 4}
EPS = 1e-9
# Metres: what the far versions of models leave out (shapes.coarse() sets it): pieces shorter than the first
# number, and thinner than the second. Whatever gives light stays, and so does glass.
SMALLEST = (0.0, 0.0)


def too_small(points):
    """Whether a piece is left out of the model being built."""
    if SMALLEST[0] <= 0.0:
        return False
    size = sorted(max(p[k] for p in points) - min(p[k] for p in points) for k in range(3))
    return size[2] < SMALLEST[0] or size[1] < SMALLEST[1]


# -- vectors --------------------------------------------------------------------------------------

def v_add(a, b):
    return (a[0] + b[0], a[1] + b[1], a[2] + b[2])


def v_sub(a, b):
    return (a[0] - b[0], a[1] - b[1], a[2] - b[2])


def v_scale(a, s):
    return (a[0] * s, a[1] * s, a[2] * s)


def v_dot(a, b):
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]


def v_cross(a, b):
    return (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])


def v_len(a):
    return math.sqrt(v_dot(a, a))


def v_norm(a, fallback=(0.0, 0.0, 1.0)):
    n = v_len(a)
    if n < EPS:
        return fallback
    return (a[0] / n, a[1] / n, a[2] / n)


def v_lerp(a, b, t):
    return (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t)


def newell_normal(points):
    """Unnormalised normal of a polygon by Newell's method (fine for slightly non-planar polygons)."""
    nx = ny = nz = 0.0
    count = len(points)
    for i in range(count):
        x0, y0, z0 = points[i]
        x1, y1, z1 = points[(i + 1) % count]
        nx += (y0 - y1) * (z0 + z1)
        ny += (z0 - z1) * (x0 + x1)
        nz += (x0 - x1) * (y0 + y1)
    return (nx, ny, nz)


# -- affine matrices (3 rows x 4 columns) ---------------------------------------------------------

IDENTITY = ((1.0, 0.0, 0.0, 0.0), (0.0, 1.0, 0.0, 0.0), (0.0, 0.0, 1.0, 0.0))


def m_translate(t):
    return ((1.0, 0.0, 0.0, float(t[0])), (0.0, 1.0, 0.0, float(t[1])), (0.0, 0.0, 1.0, float(t[2])))


def m_scale(s):
    sx, sy, sz = (float(s), float(s), float(s)) if isinstance(s, (int, float)) else (float(c) for c in s)
    return ((sx, 0.0, 0.0, 0.0), (0.0, sy, 0.0, 0.0), (0.0, 0.0, sz, 0.0))


def m_rotate(axis, degrees):
    """Rotation about the x, y or z axis (right-handed, counter-clockwise seen from +axis)."""
    a = math.radians(degrees)
    c, s = math.cos(a), math.sin(a)
    if axis == "x":
        return ((1.0, 0.0, 0.0, 0.0), (0.0, c, -s, 0.0), (0.0, s, c, 0.0))
    if axis == "y":
        return ((c, 0.0, s, 0.0), (0.0, 1.0, 0.0, 0.0), (-s, 0.0, c, 0.0))
    if axis == "z":
        return ((c, -s, 0.0, 0.0), (s, c, 0.0, 0.0), (0.0, 0.0, 1.0, 0.0))
    raise ValueError("axis must be x, y or z")


def m_mul(a, b):
    """a after b: m_point(m_mul(a, b), p) == m_point(a, m_point(b, p))."""
    rows = []
    for i in range(3):
        row = []
        for j in range(4):
            value = a[i][0] * b[0][j] + a[i][1] * b[1][j] + a[i][2] * b[2][j]
            if j == 3:
                value += a[i][3]
            row.append(value)
        rows.append(tuple(row))
    return tuple(rows)


def m_chain(*matrices):
    """m_chain(a, b, c) applies c first, then b, then a."""
    result = IDENTITY
    for matrix in matrices:
        result = m_mul(result, matrix)
    return result


def m_point(m, p):
    return (
        m[0][0] * p[0] + m[0][1] * p[1] + m[0][2] * p[2] + m[0][3],
        m[1][0] * p[0] + m[1][1] * p[1] + m[1][2] * p[2] + m[1][3],
        m[2][0] * p[0] + m[2][1] * p[1] + m[2][2] * p[2] + m[2][3],
    )


def m_det(m):
    return (
        m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1])
        - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0])
        + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0])
    )


def m_normal_matrix(m):
    """Inverse transpose of the linear part, for transforming normals (handles non-uniform scale)."""
    det = m_det(m)
    if abs(det) < EPS:
        raise ValueError("transform is degenerate")
    a, b, c = m[0][0], m[0][1], m[0][2]
    d, e, f = m[1][0], m[1][1], m[1][2]
    g, h, i = m[2][0], m[2][1], m[2][2]
    # Cofactor matrix / det == inverse transpose.
    return (
        ((e * i - f * h) / det, -(d * i - f * g) / det, (d * h - e * g) / det),
        (-(b * i - c * h) / det, (a * i - c * g) / det, -(a * h - b * g) / det),
        ((b * f - c * e) / det, -(a * f - c * d) / det, (a * e - b * d) / det),
    )


def m3_apply(m3, v):
    return (
        m3[0][0] * v[0] + m3[0][1] * v[1] + m3[0][2] * v[2],
        m3[1][0] * v[0] + m3[1][1] * v[1] + m3[1][2] * v[2],
        m3[2][0] * v[0] + m3[2][1] * v[1] + m3[2][2] * v[2],
    )


# -- pieces ---------------------------------------------------------------------------------------

class Piece:
    """Local geometry: points, polygons (point indices, counter-clockwise seen from outside) and a
    normal for every polygon corner. Polygons are triangles, quads or convex planar n-gons."""

    __slots__ = ("points", "faces", "normals")

    def __init__(self, points=None, faces=None, normals=None):
        self.points = list(points or [])
        self.faces = list(faces or [])
        self.normals = list(normals or [])

    def add_face(self, indices, normals):
        if len(indices) != len(normals):
            raise ValueError("a face needs one normal per corner")
        self.faces.append(list(indices))
        self.normals.append([tuple(n) for n in normals])

    def add_point(self, p):
        self.points.append((float(p[0]), float(p[1]), float(p[2])))
        return len(self.points) - 1

    def extend(self, other):
        """Append another piece (it stays a separate shell)."""
        base = len(self.points)
        self.points.extend(other.points)
        for face, normals in zip(other.faces, other.normals):
            self.faces.append([base + i for i in face])
            self.normals.append(list(normals))
        return self

    def transformed(self, matrix):
        """A copy moved by an affine matrix (normals follow; mirrored transforms keep faces outward)."""
        nm = m_normal_matrix(matrix)
        flip = m_det(matrix) < 0.0
        out = Piece([m_point(matrix, p) for p in self.points])
        for face, normals in zip(self.faces, self.normals):
            ns = [v_norm(m3_apply(nm, n)) for n in normals]
            if flip:
                out.faces.append(list(reversed(face)))
                out.normals.append(list(reversed(ns)))
            else:
                out.faces.append(list(face))
                out.normals.append(ns)
        return out


def polygon_triangles(points):
    """Triangles (as corner-index triples) for one polygon: quads split on the shorter diagonal."""
    count = len(points)
    if count == 3:
        return [(0, 1, 2)]
    if count == 4:
        d02 = v_len(v_sub(points[0], points[2]))
        d13 = v_len(v_sub(points[1], points[3]))
        if d02 <= d13 + 1e-12:
            return [(0, 1, 2), (0, 2, 3)]
        return [(0, 1, 3), (1, 2, 3)]
    return [(0, i, i + 1) for i in range(1, count - 1)]


# -- mesh -----------------------------------------------------------------------------------------

class Mesh:
    """Final geometry of one object: triangles, corner normals and UVs, per-vertex attributes."""

    def __init__(self, name, materials):
        self.name = name
        self.materials = list(materials)  # material names, in slot order
        self.positions = []
        self.attributes = {}  # name -> (data_type, [value tuple per vertex])
        self.corner_attributes = {}  # name -> (data_type, [value tuple per corner]); added to the finished mesh (kit/shade.py)
        self.extras = {}  # more facts about the object, for the browser (glTF extras; Blender custom properties)
        self.floods = []  # what floodlights shine on (Kit.floodlit): (first triangle, end, foot, reach); not exported
        self.pools = []  # lamps high above the street (Kit.lamplit): (place, reach, power); not exported
        self.attribute_order = []
        self.triangles = []  # (a, b, c) vertex indices, counter-clockwise seen from outside
        self.normals = []  # one unit normal per corner: 3 per triangle
        self.uvs = {"UVMap": []}  # UV layer -> one (u, v) per corner
        self.uv_order = ["UVMap"]
        self.tri_material = []  # material slot per triangle
        self.tri_swatch = []  # palette swatch name per triangle (for checks; not exported)

    # -- attributes ---------------------------------------------------------------------------

    def add_attribute(self, name, data_type, default):
        size = ATTRIBUTE_SIZES[data_type]
        value = _as_value(default, size, name)
        if name in self.attributes:
            raise ValueError("%s: attribute already exists" % name)
        self.attributes[name] = (data_type, [value] * len(self.positions))
        self.attribute_order.append(name)
        return value

    def add_uv_layer(self, name, default=(0.0, 0.0)):
        if name in self.uvs:
            raise ValueError("%s: UV layer already exists" % name)
        self.uvs[name] = [(float(default[0]), float(default[1]))] * (3 * len(self.triangles))
        self.uv_order.append(name)

    # -- queries ------------------------------------------------------------------------------

    def triangle_count(self):
        return len(self.triangles)

    def bounds(self):
        if not self.positions:
            return ((0.0, 0.0, 0.0), (0.0, 0.0, 0.0))
        xs, ys, zs = zip(*self.positions)
        return ((min(xs), min(ys), min(zs)), (max(xs), max(ys), max(zs)))

    def triangle_area(self, index):
        a, b, c = (self.positions[i] for i in self.triangles[index])
        return 0.5 * v_len(v_cross(v_sub(b, a), v_sub(c, a)))

    def surface_area(self):
        return sum(self.triangle_area(i) for i in range(len(self.triangles)))

    def keep(self, wanted):
        """Leave out every triangle t for which wanted(t) is not true, and the points that only those used."""
        kept = [t for t in range(len(self.triangles)) if wanted(t)]
        count, floods = 0, []
        before = []  # how many triangles before t stay
        marks = set(kept)
        for t in range(len(self.triangles) + 1):
            before.append(count)
            count += t in marks
        for first, end, foot, reach in self.floods:
            floods.append((before[first], before[end], foot, reach))
        self.floods = floods
        used = sorted({i for t in kept for i in self.triangles[t]})
        place = {old: new for new, old in enumerate(used)}
        self.positions = [self.positions[i] for i in used]
        for name, (kind, values) in self.attributes.items():
            self.attributes[name] = (kind, [values[i] for i in used])
        for name, (kind, values) in self.corner_attributes.items():
            self.corner_attributes[name] = (kind, [values[3 * t + k] for t in kept for k in range(3)])
        self.normals = [self.normals[3 * t + k] for t in kept for k in range(3)]
        for layer, values in self.uvs.items():
            self.uvs[layer] = [values[3 * t + k] for t in kept for k in range(3)]
        self.tri_material = [self.tri_material[t] for t in kept]
        self.tri_swatch = [self.tri_swatch[t] for t in kept]
        self.triangles = [tuple(place[i] for i in self.triangles[t]) for t in kept]

    def check(self):
        """Internal consistency; raises ValueError on the first problem."""
        corners = 3 * len(self.triangles)
        if len(self.normals) != corners:
            raise ValueError("%s: %d corner normals for %d corners" % (self.name, len(self.normals), corners))
        for layer, values in self.uvs.items():
            if len(values) != corners:
                raise ValueError("%s: UV layer %s has %d values for %d corners" % (self.name, layer, len(values), corners))
        for name, (_, values) in self.attributes.items():
            if len(values) != len(self.positions):
                raise ValueError("%s: attribute %s has %d values for %d vertices" % (self.name, name, len(values), len(self.positions)))
        for name, (_, values) in self.corner_attributes.items():
            if len(values) != corners:
                raise ValueError("%s: attribute %s has %d values for %d corners" % (self.name, name, len(values), corners))
        if len(self.tri_material) != len(self.triangles) or len(self.tri_swatch) != len(self.triangles):
            raise ValueError("%s: per-triangle data out of step" % self.name)
        for slot in self.tri_material:
            if not 0 <= slot < len(self.materials):
                raise ValueError("%s: material slot %d does not exist" % (self.name, slot))
        for n in self.normals:
            if abs(v_len(n) - 1.0) > 1e-4:
                raise ValueError("%s: a corner normal is not unit length" % self.name)


def _as_value(value, size, name):
    if size == 1 and isinstance(value, (int, float)):
        return (float(value),)
    value = tuple(float(c) for c in value)
    if len(value) != size:
        raise ValueError("%s: needs %d values, got %d" % (name, size, len(value)))
    return value


class Builder:
    """Places pieces into a Mesh.

    State (swatch, material slot, attribute values, extra UV values, transform) applies to every
    piece added until it changes. UVMap gets the centre of the swatch's palette texel, or, for
    pieces added with local_uv (window glass), a point inside that texel so the shader can recover
    pane-local coordinates as fract(uv * palette_size).
    """

    TEXEL_INSET = 0.08  # of a texel: keeps spanned UVs safely inside their texel

    def __init__(self, mesh, palette):
        self.mesh = mesh
        self.palette = palette
        self.slot = 0
        self.swatch = None
        self._attr = {}
        self._uv = {}
        self._stack = [IDENTITY]

    # -- state --------------------------------------------------------------------------------

    def attribute(self, name, data_type, default):
        self._attr[name] = self.mesh.add_attribute(name, data_type, default)

    def set(self, name, value):
        data_type = self.mesh.attributes[name][0]
        self._attr[name] = _as_value(value, ATTRIBUTE_SIZES[data_type], name)

    def uv_layer(self, name, default=(0.0, 0.0)):
        self.mesh.add_uv_layer(name, default)
        self._uv[name] = (float(default[0]), float(default[1]))

    def set_uv(self, name, value):
        if name not in self._uv:
            raise KeyError("UV layer %s does not exist" % name)
        self._uv[name] = (float(value[0]), float(value[1]))

    def material(self, slot):
        if not 0 <= slot < len(self.mesh.materials):
            raise IndexError("material slot %d does not exist" % slot)
        self.slot = slot

    def paint(self, swatch):
        self.palette.index_of(swatch)  # fail early on unknown swatches
        self.swatch = swatch

    @contextmanager
    def at(self, *matrices):
        """Temporarily place pieces with extra transforms (applied right to left, inside the current one)."""
        self._stack.append(m_mul(self._stack[-1], m_chain(*matrices)))
        try:
            yield
        finally:
            self._stack.pop()

    @contextmanager
    def using(self, swatch=None, slot=None, uvs=None, **attributes):
        """Temporarily change swatch, slot, attribute values and extra UV values ({layer: (u, v)})."""
        saved = (self.swatch, self.slot, dict(self._attr), dict(self._uv))
        if swatch is not None:
            self.paint(swatch)
        if slot is not None:
            self.material(slot)
        for name, value in attributes.items():
            self.set(name, value)
        for layer, value in (uvs or {}).items():
            self.set_uv(layer, value)
        try:
            yield
        finally:
            self.swatch, self.slot, self._attr, self._uv = saved

    # -- adding geometry ----------------------------------------------------------------------

    def placed(self, p):
        """Where a point of the present space lies in the model."""
        return m_point(self._stack[-1], p)

    def add(self, piece, local_uv=None, mask=None, keep=False):
        """Add a piece. local_uv(point) -> (s, t) in [0, 1] spreads UVMap across the swatch texel.
        mask: one (u, v) per point of the piece, for the UVMask layer of cut-out cards (kit/masks.py).
        keep: far models keep it, however thin it is."""
        if self.swatch is None:
            raise ValueError("paint() a swatch before adding geometry")
        mesh = self.mesh
        if not piece.faces:
            return len(mesh.positions)
        matrix = self._stack[-1]
        if not keep and local_uv is None and mask is None and not self.palette.glows(self.swatch) and too_small([m_point(matrix, p) for p in piece.points]):
            return len(mesh.positions)
        nm = m_normal_matrix(matrix)
        flip = m_det(matrix) < 0.0
        base = len(mesh.positions)
        for p in piece.points:
            mesh.positions.append(m_point(matrix, p))
        for name in mesh.attribute_order:
            mesh.attributes[name][1].extend([self._attr[name]] * len(piece.points))

        centre_uv = self.palette.uv(self.swatch)
        rect = self.palette.texel_rect(self.swatch, self.TEXEL_INSET) if local_uv else None
        for face, normals in zip(piece.faces, piece.normals):
            order = list(range(len(face)))
            if flip:
                order.reverse()
            corners = [face[k] for k in order]
            corner_normals = [v_norm(m3_apply(nm, normals[k])) for k in order]
            world = [mesh.positions[base + i] for i in corners]
            for tri in polygon_triangles(world):
                mesh.triangles.append(tuple(base + corners[k] for k in tri))
                mesh.tri_material.append(self.slot)
                mesh.tri_swatch.append(self.swatch)
                for k in tri:
                    mesh.normals.append(corner_normals[k])
                    if rect is None:
                        mesh.uvs["UVMap"].append(centre_uv)
                    else:
                        s, t = local_uv(piece.points[corners[k]])
                        s = min(1.0, max(0.0, s))
                        t = min(1.0, max(0.0, t))
                        mesh.uvs["UVMap"].append((rect[0] + (rect[1] - rect[0]) * s, rect[2] + (rect[3] - rect[2]) * t))
                    for layer, value in self._uv.items():
                        mesh.uvs[layer].append(mask[corners[k]] if mask and layer == "UVMask" else value)
        return base
