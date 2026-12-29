"""Shape generators for the geometry kit. Each returns a mesh.Piece in local space.

Normals are part of the design, not an afterthought:
- flat faces keep their face normal, so large walls shade evenly;
- chamfers get the normals of the two faces they join ("hardened" normals), so a narrow bevel
  catches a soft highlight while the faces beside it stay flat;
- curved surfaces (lofts, lathes, snow) get smooth normals averaged over the surface;
- extruded and swept outlines are smooth where the outline turns gently, and sharp at corners.

Faces are wound counter-clockwise seen from outside; generators check this themselves.
"""

import math
from contextlib import contextmanager

from . import mesh
from .mesh import (
    Piece,
    newell_normal,
    v_add,
    v_cross,
    v_dot,
    v_len,
    v_norm,
    v_scale,
    v_sub,
)

Z_UP = (0.0, 0.0, 1.0)
COARSE = 0  # how light shapes come out, for seeing them from afar: 0 not at all, 1 light, 2 lightest (coarse())


@contextmanager
def coarse(smallest=(0.2, 0.03), level=1):
    """Everything built inside this block is for a far version of a model. The same code builds all versions,
    so they always agree.
    level 1: no rounded edges, half the sides on round things, larger cells in the snow, and nothing tiny
    (mesh.SMALLEST).
    level 2, for whole districts seen at once: walls without holes, the glass lying flat on them, snow in single
    sheets, and round things with as few sides as they can have."""
    global COARSE
    before, COARSE = (COARSE, mesh.SMALLEST), level
    mesh.SMALLEST = smallest
    try:
        yield
    finally:
        COARSE, mesh.SMALLEST = before


def _slim(size, axis):
    """Whether a face of a box (the one across `axis`) is so narrow that nobody misses it from afar."""
    b, k = (size[i] for i in range(3) if i != axis)
    area, most = b * k, max(size[0] * size[1], size[1] * size[2], size[0] * size[2])
    slim = 0.045 if COARSE == 1 else 0.25
    return min(b, k) < slim and area < 0.5 * most or min(b, k) < 2.0 * slim and area < 0.15 * most


def fewer(count, least=5, radius=0.0):
    """How many sides a round thing gets. radius: metres, for the light version to stay round to within 6 cm."""
    if COARSE == 2:
        return min(count, max(min(least, 4), int(round(0.3 * count))))
    if radius > 0.07:
        least = max(least, int(math.ceil(math.pi / math.acos(1.0 - 0.06 / radius))))
    return count if not COARSE or count <= least else max(least, int(round(0.5 * count)))


_FACE_KEYS = {"-x": (0, -1), "+x": (0, 1), "-y": (1, -1), "+y": (1, 1), "-z": (2, -1), "+z": (2, 1)}


def _unit(axis, sign):
    v = [0.0, 0.0, 0.0]
    v[axis] = float(sign)
    return tuple(v)


def _emit(piece, ids, normals, outward):
    """Add a face, flipping it if it does not face `outward`."""
    pts = [piece.points[i] for i in ids]
    if v_dot(newell_normal(pts), outward) < 0.0:
        ids = list(reversed(ids))
        normals = list(reversed(normals))
    piece.add_face(ids, normals)


# -- boxes and flat pieces ------------------------------------------------------------------------

def box(size, center=(0.0, 0.0, 0.0), chamfer=0.0, open_faces=()):
    """Axis-aligned box with optional chamfered edges (one bevel segment, hardened normals).

    open_faces: faces to leave out, e.g. ("-z",) for a box sitting on the ground or ("+y",) for one
    against a wall. Edges along an open side are not chamfered, so the box meets the surface cleanly.
    """
    h = tuple(abs(float(s)) / 2.0 for s in size)
    opened = {_FACE_KEYS[key] for key in open_faces}
    if COARSE:
        opened |= {(a, s) for a in range(3) for s in (-1, 1) if _slim([2.0 * v for v in h], a)}
    c = 0.0 if COARSE else max(0.0, float(chamfer))
    c = min(c, 0.45 * 2.0 * min(h))
    piece = Piece()
    index = {}
    corners = [(sx, sy, sz) for sx in (-1, 1) for sy in (-1, 1) for sz in (-1, 1)]
    for corner in corners:
        for a in range(3):
            p = [0.0, 0.0, 0.0]
            for b in range(3):
                if b == a:
                    p[b] = corner[b] * h[b]
                else:
                    inset = 0.0 if (b, corner[b]) in opened else c
                    p[b] = corner[b] * (h[b] - inset)
            index[(corner, a)] = piece.add_point((center[0] + p[0], center[1] + p[1], center[2] + p[2]))

    for a in range(3):
        b, k = [axis for axis in range(3) if axis != a]
        for s in (-1, 1):
            if (a, s) in opened:
                continue
            ids = []
            for sb, sk in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                corner = [0, 0, 0]
                corner[a], corner[b], corner[k] = s, sb, sk
                ids.append(index[(tuple(corner), a)])
            n = _unit(a, s)
            _emit(piece, ids, [n] * 4, n)

    if c > 1e-6:
        for a in range(3):
            for b in range(a + 1, 3):
                k = 3 - a - b
                for sa in (-1, 1):
                    for sb in (-1, 1):
                        if (a, sa) in opened or (b, sb) in opened:
                            continue
                        ends = []
                        for sk in (-1, 1):
                            corner = [0, 0, 0]
                            corner[a], corner[b], corner[k] = sa, sb, sk
                            ends.append(tuple(corner))
                        na, nb = _unit(a, sa), _unit(b, sb)
                        ids = [index[(ends[0], a)], index[(ends[1], a)], index[(ends[1], b)], index[(ends[0], b)]]
                        _emit(piece, ids, [na, na, nb, nb], v_add(na, nb))
        for corner in corners:
            if any((axis, corner[axis]) in opened for axis in range(3)):
                continue
            ids = [index[(corner, 0)], index[(corner, 1)], index[(corner, 2)]]
            normals = [_unit(0, corner[0]), _unit(1, corner[1]), _unit(2, corner[2])]
            _emit(piece, ids, normals, tuple(float(s) for s in corner))
    return piece


def box_between(lo, hi, chamfer=0.0, open_faces=()):
    """box() given two opposite corners."""
    size = tuple(abs(hi[i] - lo[i]) for i in range(3))
    center = tuple((hi[i] + lo[i]) / 2.0 for i in range(3))
    return box(size, center, chamfer, open_faces)


def quad(p0, p1, p2, p3):
    """One flat four-sided polygon (counter-clockwise as given)."""
    piece = Piece([p0, p1, p2, p3])
    n = v_norm(newell_normal(piece.points))
    piece.add_face([0, 1, 2, 3], [n] * 4)
    return piece


def pane_uv(x0, x1, z0, z1):
    """local_uv for window glass (x0, x1, z0, z1) in a facade plane. The texel stands for a pane from the
    same foot and around the same middle, rounded up to whole decimetres: the browser works out the
    pane's size from how the UVs run, and can round away the error (src/world/windows.ts)."""
    width, height = (math.ceil((b - a) * 10.0 - 1e-6) / 10.0 for a, b in ((x0, x1), (z0, z1)))
    middle = (x0 + x1) / 2.0
    return lambda p: (0.5 + (p[0] - middle) / width, (p[2] - z0) / height)


def wall(u0, u1, v0, v1, frame, holes=(), breaks_u=(), breaks_v=()):
    """A flat wall rectangle with rectangular holes, as a grid of quads with no T-junctions.

    frame = (origin, U, V): point(u, v) = origin + u*U + v*V; the wall faces U x V.
    holes: (hu0, hu1, hv0, hv1) rectangles in the same (u, v) coordinates.
    breaks_u / breaks_v: extra grid lines, so walls that share an edge share its vertices too.
    """
    origin, U, V = frame
    normal = v_norm(v_cross(U, V))
    if COARSE == 2:
        holes = breaks_u = ()

    def key(x):
        return round(float(x), 6)

    us, vs = {key(u0), key(u1)}, {key(v0), key(v1)}
    us.update(key(u) for u in breaks_u if u0 < u < u1)
    vs.update(key(v) for v in breaks_v if v0 < v < v1)
    clipped = []
    for hu0, hu1, hv0, hv1 in holes:
        a, b = max(u0, min(hu0, hu1)), min(u1, max(hu0, hu1))
        c, d = max(v0, min(hv0, hv1)), min(v1, max(hv0, hv1))
        if b - a > 1e-6 and d - c > 1e-6:
            clipped.append((a, b, c, d))
            us.update((key(a), key(b)))
            vs.update((key(c), key(d)))
    us, vs = sorted(us), sorted(vs)
    piece = Piece()
    nodes = {}

    def node(i, j):
        if (i, j) not in nodes:
            u, v = us[i], vs[j]
            nodes[(i, j)] = piece.add_point(v_add(origin, v_add(v_scale(U, u), v_scale(V, v))))
        return nodes[(i, j)]

    for i in range(len(us) - 1):
        for j in range(len(vs) - 1):
            cu, cv = (us[i] + us[i + 1]) / 2.0, (vs[j] + vs[j + 1]) / 2.0
            if any(a < cu < b and c < cv < d for a, b, c, d in clipped):
                continue
            ids = [node(i, j), node(i + 1, j), node(i + 1, j + 1), node(i, j + 1)]
            _emit(piece, ids, [normal] * 4, normal)
    return piece


def reveal(u0, u1, v0, v1, depth, frame, sides="lrtb"):
    """Inner faces of a rectangular opening in a wall() with the same frame, from the wall plane
    back to `depth` behind it. sides: any of l(eft), r(ight), t(op), b(ottom)."""
    origin, U, V = frame
    inward = v_scale(v_norm(v_cross(U, V)), -1.0)  # into the wall

    def p(u, v, d):
        return v_add(origin, v_add(v_scale(U, u), v_add(v_scale(V, v), v_scale(inward, d))))

    piece = Piece()
    if COARSE == 2:  # there is no opening
        return piece
    specs = {
        "l": ([(u0, v0), (u0, v1)], v_norm(U)),
        "r": ([(u1, v0), (u1, v1)], v_scale(v_norm(U), -1.0)),
        "t": ([(u0, v1), (u1, v1)], v_scale(v_norm(V), -1.0)),
        "b": ([(u0, v0), (u1, v0)], v_norm(V)),
    }
    for side in sides:
        (a, b), n = specs[side]
        ids = [
            piece.add_point(p(a[0], a[1], 0.0)),
            piece.add_point(p(b[0], b[1], 0.0)),
            piece.add_point(p(b[0], b[1], depth)),
            piece.add_point(p(a[0], a[1], depth)),
        ]
        _emit(piece, ids, [n] * 4, n)
    return piece


# -- outlines: triangulation, extrusion, sweeps ---------------------------------------------------

def _area2(points):
    return 0.5 * sum(points[i][0] * points[(i + 1) % len(points)][1] - points[(i + 1) % len(points)][0] * points[i][1] for i in range(len(points)))


def _cross2(a, b, c):
    return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])


def _inside_tri(p, a, b, c):
    return _cross2(a, b, p) >= -1e-12 and _cross2(b, c, p) >= -1e-12 and _cross2(c, a, p) >= -1e-12


def triangulate_2d(points):
    """Ear-clipping triangulation of a simple polygon; returns counter-clockwise index triples."""
    count = len(points)
    if count < 3:
        return []
    idx = list(range(count))
    if _area2(points) < 0.0:
        idx.reverse()
    triangles = []
    while len(idx) > 3:
        for k in range(len(idx)):
            i0, i1, i2 = idx[k - 1], idx[k], idx[(k + 1) % len(idx)]
            a, b, c = points[i0], points[i1], points[i2]
            if _cross2(a, b, c) <= 1e-12:
                continue
            if any(_inside_tri(points[j], a, b, c) for j in idx if j not in (i0, i1, i2)):
                continue
            triangles.append((i0, i1, i2))
            idx.pop(k)
            break
        else:  # degenerate outline: clip anyway rather than loop forever
            triangles.append((idx[-1], idx[0], idx[1]))
            idx.pop(0)
    triangles.append((idx[0], idx[1], idx[2]))
    return triangles


def _outline_normals(profile, closed, smooth_angle):
    """2D outward normals per edge and, per vertex, whether the outline is smooth there."""
    count = len(profile)
    ccw = _area2(profile) >= 0.0 if closed else True
    edges = count if closed else count - 1
    normals = []
    for i in range(edges):
        a, b = profile[i], profile[(i + 1) % count]
        du, dv = b[0] - a[0], b[1] - a[1]
        length = math.hypot(du, dv) or 1.0
        n = (dv / length, -du / length) if ccw else (-dv / length, du / length)
        normals.append(n)
    cos_limit = math.cos(math.radians(smooth_angle))
    smooth = []
    for i in range(count):
        if not closed and (i == 0 or i == count - 1):
            smooth.append(False)
            continue
        n_in, n_out = normals[i - 1], normals[i % edges]
        smooth.append(n_in[0] * n_out[0] + n_in[1] * n_out[1] >= cos_limit)
    return normals, smooth


def _vertex_normal_2d(normals, smooth, i, edge, edges):
    """Normal at vertex i for the face of `edge` (smooth vertices share the averaged normal)."""
    if not smooth[i]:
        return normals[edge]
    n_in, n_out = normals[(i - 1) % edges], normals[i % edges]
    u, v = n_in[0] + n_out[0], n_in[1] + n_out[1]
    length = math.hypot(u, v) or 1.0
    return (u / length, v / length)


def prism(profile, depth, frame, smooth_angle=30.0, caps=(True, True), centered=True, skip_edges=()):
    """Extrude a closed 2D outline [(u, v)] by `depth` along W.

    frame = (origin, U, V, W): point(u, v, w) = origin + u*U + v*V + w*W, with w from -depth/2 to
    depth/2 (centered) or 0 to depth. skip_edges: outline edges (i -> i+1) to leave open, such as
    the side resting on the ground or against a wall.
    """
    origin, U, V, W = frame
    w0, w1 = (-depth / 2.0, depth / 2.0) if centered else (0.0, depth)
    count = len(profile)
    normals2d, smooth = _outline_normals(profile, True, smooth_angle)
    piece = Piece()

    def p(uv, w):
        return v_add(origin, v_add(v_scale(U, uv[0]), v_add(v_scale(V, uv[1]), v_scale(W, w))))

    low = [piece.add_point(p(uv, w0)) for uv in profile]
    high = [piece.add_point(p(uv, w1)) for uv in profile]
    for i in range(count):
        if i in skip_edges:
            continue
        j = (i + 1) % count
        n_face = normals2d[i]
        outward = v_add(v_scale(U, n_face[0]), v_scale(V, n_face[1]))
        ni = _vertex_normal_2d(normals2d, smooth, i, i, count)
        nj = _vertex_normal_2d(normals2d, smooth, j, i, count)
        n3i = v_norm(v_add(v_scale(U, ni[0]), v_scale(V, ni[1])))
        n3j = v_norm(v_add(v_scale(U, nj[0]), v_scale(V, nj[1])))
        _emit(piece, [low[i], low[j], high[j], high[i]], [n3i, n3j, n3j, n3i], outward)
    tris = triangulate_2d(profile)
    if caps[0]:
        n = v_scale(v_norm(W), -1.0)
        for a, b, c in tris:
            _emit(piece, [low[a], low[b], low[c]], [n] * 3, n)
    if caps[1]:
        n = v_norm(W)
        for a, b, c in tris:
            _emit(piece, [high[a], high[b], high[c]], [n] * 3, n)
    return piece


def _segment_frames(path, outs, ups):
    frames = []
    for i in range(len(path) - 1):
        t = v_norm(v_sub(path[i + 1], path[i]))
        out = v_norm(outs[i] if isinstance(outs[0], (tuple, list)) and len(outs) > 1 else outs[0])
        if ups is None:
            up = v_norm(v_cross(out, t))
        else:
            up = v_norm(ups[i] if len(ups) > 1 else ups[0])
        frames.append((t, out, up))
    return frames


def _mitre(a, b):
    """Direction and scale that put an offset on both segments' offset lines."""
    m = v_norm(v_add(a, b), a)
    d = v_dot(m, a)
    return m, (1.0 / d if d > 0.2 else 5.0)


def sweep(profile, path, outs, ups=None, caps=(True, True), smooth_angle=30.0, closed_profile=True, skip_edges=()):
    """Sweep a 2D profile [(u, v)] along a polyline with mitred joints (mouldings, rails, copings).

    u runs along `out` (away from the wall), v along `up`. outs: one vector per path segment (or a
    single one for all). ups: likewise; by default up = out x tangent (Z for horizontal paths).
    skip_edges: profile edge indices not to build (e.g. the face hidden against a wall).
    """
    if not isinstance(outs[0], (tuple, list)):
        outs = [outs]
    if ups is not None and not isinstance(ups[0], (tuple, list)):
        ups = [ups]
    frames = _segment_frames(path, outs, ups)
    count = len(profile)
    edges = count if closed_profile else count - 1
    normals2d, smooth = _outline_normals(profile, closed_profile, smooth_angle)
    piece = Piece()
    segs = len(path) - 1

    def ring(j, seg):
        """Profile points at path vertex j, using segment seg's normals but mitred positions."""
        t, out, up = frames[seg]
        if 0 < j < segs:
            m_out, s_out = _mitre(frames[j - 1][1], frames[j][1])
            m_up, s_up = _mitre(frames[j - 1][2], frames[j][2])
        else:
            m_out, s_out, m_up, s_up = out, 1.0, up, 1.0
        return [
            piece.add_point(v_add(path[j], v_add(v_scale(m_out, u * s_out), v_scale(m_up, v * s_up))))
            for u, v in profile
        ]

    for seg in range(segs):
        t, out, up = frames[seg]
        start, end = ring(seg, seg), ring(seg + 1, seg)
        for i in range(edges):
            if i in skip_edges:
                continue
            j = (i + 1) % count
            nf = normals2d[i]
            outward = v_add(v_scale(out, nf[0]), v_scale(up, nf[1]))
            ni = _vertex_normal_2d(normals2d, smooth, i, i, edges)
            nj = _vertex_normal_2d(normals2d, smooth, j, i, edges)
            n3i = v_norm(v_add(v_scale(out, ni[0]), v_scale(up, ni[1])))
            n3j = v_norm(v_add(v_scale(out, nj[0]), v_scale(up, nj[1])))
            _emit(piece, [start[i], start[j], end[j], end[i]], [n3i, n3j, n3j, n3i], outward)
        if closed_profile:
            tris = triangulate_2d(profile)
            if seg == 0 and caps[0]:
                n = v_scale(t, -1.0)
                for a, b, c in tris:
                    _emit(piece, [start[a], start[b], start[c]], [n] * 3, n)
            if seg == segs - 1 and caps[1]:
                for a, b, c in tris:
                    _emit(piece, [end[a], end[b], end[c]], [t] * 3, t)
    return piece


# -- lofts and solids of revolution ---------------------------------------------------------------

def _collapsed(ring_points, eps=1e-7):
    first = ring_points[0]
    return all(v_len(v_sub(p, first)) < eps for p in ring_points[1:])


def _centroid(points):
    n = float(len(points))
    return (sum(p[0] for p in points) / n, sum(p[1] for p in points) / n, sum(p[2] for p in points) / n)


def loft(rings, closed=True, caps=(None, None), smooth=True, sharp_rings=(), loop=False):
    """A surface through rings of points (equal counts). Rings that collapse to a point become poles.

    closed: each ring wraps around (tubes); otherwise rings are open strips (snow ridges).
    caps: None, "flat", or a point to fan to, for the first and last ring.
    sharp_rings: ring indices where normals split (a crease, e.g. a coat hem).
    loop: connect the last ring back to the first (tori).
    """
    piece = Piece()
    count = len(rings[0])
    ids = []
    for ring_points in rings:
        if _collapsed(ring_points):
            k = piece.add_point(ring_points[0])
            ids.append([k] * count)
        else:
            ids.append([piece.add_point(p) for p in ring_points])
    centres = [_centroid(r) for r in rings]
    faces = []  # (ids, band)
    ring_pairs = len(rings) if loop else len(rings) - 1
    columns = count if closed else count - 1
    for r in range(ring_pairs):
        r2 = (r + 1) % len(rings)
        for j in range(columns):
            j2 = (j + 1) % count
            quad_ids = [ids[r][j], ids[r][j2], ids[r2][j2], ids[r2][j]]
            unique = []
            for k in quad_ids:
                if k not in unique:
                    unique.append(k)
            if len(unique) >= 3:
                faces.append((unique, r))
    # One orientation for the whole surface: faces point away from their rings' centres. A flat sheet has no such side: it faces up.
    score = area = up = 0.0
    for face_ids, band in faces:
        pts = [piece.points[k] for k in face_ids]
        axis = v_add(centres[band], centres[(band + 1) % len(rings)])
        normal = newell_normal(pts)
        score += v_dot(normal, v_sub(_centroid(pts), v_scale(axis, 0.5)))
        area += v_len(normal)
        up += normal[2]
    flip = (up if abs(score) < 1e-6 * area else score) < 0.0

    cap_faces = []
    for end, cap in ((0, caps[0]), (len(rings) - 1, caps[1])):
        if cap is None or _collapsed(rings[end]):
            continue
        ring_ids = list(ids[end])
        other = centres[1] if end == 0 else centres[-2]
        outward = v_norm(v_sub(centres[end], other))
        if cap == "flat":
            cap_faces.append((ring_ids, outward, True))
        else:
            pole = piece.add_point(cap)
            for j in range(count if closed else count - 1):
                cap_faces.append(([ring_ids[j], ring_ids[(j + 1) % count], pole], outward, False))

    groups = []
    sharp = sorted(set(sharp_rings))
    for _, band in faces:
        groups.append(sum(1 for s in sharp if 0 < s <= band))
    accum = {}
    face_normals = []
    for (face_ids, band), group in zip(faces, groups):
        pts = [piece.points[k] for k in face_ids]
        n = newell_normal(pts)
        if flip:
            n = v_scale(n, -1.0)
        face_normals.append(n)
        for k in face_ids:
            key = (k, group)
            accum[key] = v_add(accum.get(key, (0.0, 0.0, 0.0)), n)
    for (face_ids, band), group, n in zip(faces, groups, face_normals):
        ordered = list(reversed(face_ids)) if flip else face_ids
        if smooth:
            normals = [v_norm(accum[(k, group)], v_norm(n)) for k in ordered]
        else:
            normals = [v_norm(n)] * len(ordered)
        piece.add_face(ordered, normals)
    for face_ids, outward, flat in cap_faces:
        pts = [piece.points[k] for k in face_ids]
        if v_dot(newell_normal(pts), outward) < 0.0:
            face_ids = list(reversed(face_ids))
        if flat:
            piece.add_face(face_ids, [outward] * len(face_ids))
        else:
            n = v_norm(newell_normal([piece.points[k] for k in face_ids]))
            piece.add_face(face_ids, [n] * len(face_ids))
    return piece


def ring(center, rx, ry, segments, z=0.0, phase=0.0, radius_fn=None):
    """Points on an ellipse around `center` (counter-clockwise seen from +Z)."""
    out = []
    for i in range(segments):
        a = phase + 2.0 * math.pi * i / segments
        k = radius_fn(i, a) if radius_fn else 1.0
        out.append((center[0] + rx * k * math.cos(a), center[1] + ry * k * math.sin(a), center[2] + z))
    return out


def lathe(profile, segments=12, center=(0.0, 0.0, 0.0), scale_xy=(1.0, 1.0), phase=0.0, caps=(None, None), sharp=(), smooth=True):
    """Revolve [(r, z)] around the vertical axis through `center`. r = 0 at an end makes a pole."""
    segments = fewer(segments, radius=max(r for r, _ in profile) * max(scale_xy))
    rings = [ring(center, r * scale_xy[0], r * scale_xy[1], segments, z, phase) for r, z in profile]
    return loft(rings, closed=True, caps=caps, sharp_rings=sharp, smooth=smooth)


def ellipsoid(center, radii, segments=12, rings_count=8, bump=None):
    """An ellipsoid; bump(i, j) -> radius factor adds lumps (pompoms, snow)."""
    segments, rings_count = fewer(segments, radius=max(radii[:2])), fewer(rings_count, 3)
    rings = []
    for j in range(rings_count + 1):
        phi = math.pi * j / rings_count
        z = -math.cos(phi)
        rho = math.sin(phi)
        row = []
        for i in range(segments):
            a = 2.0 * math.pi * i / segments
            k = bump(i, j) if (bump and 0 < j < rings_count) else 1.0
            row.append((
                center[0] + radii[0] * rho * math.cos(a) * k,
                center[1] + radii[1] * rho * math.sin(a) * k,
                center[2] + radii[2] * z * (k if bump else 1.0),
            ))
        rings.append(row)
    return loft(rings, closed=True)


def cylinder(base, radius, height, segments=12, caps=("flat", "flat"), smooth=True, scale_xy=(1.0, 1.0)):
    return lathe([(radius, 0.0), (radius, height)], segments, base, scale_xy, caps=caps, smooth=smooth)


def cone(base, radius, height, segments=8, cap="flat", smooth=True, phase=0.0):
    return lathe([(radius, 0.0), (0.0, height)], segments, base, phase=phase, caps=(cap, None), smooth=smooth)


def tube(points, radius, segments=8, caps=("flat", "flat"), radii=None):
    """A round tube along a polyline (rails, scarf tails, limbs). radii: per point, optional."""
    if COARSE == 2 and 2.0 * max(radii or [radius]) < mesh.SMALLEST[1]:  # thin, whichever way it runs
        return Piece()
    segments = fewer(segments, 3)
    rings = []
    a = None
    for i, p in enumerate(points):
        if i == 0:
            t = v_norm(v_sub(points[1], points[0]))
        elif i == len(points) - 1:
            t = v_norm(v_sub(points[-1], points[-2]))
        else:
            t = v_norm(v_add(v_norm(v_sub(p, points[i - 1])), v_norm(v_sub(points[i + 1], p))))
        if a is None:
            helper = (0.0, 0.0, 1.0) if abs(t[2]) < 0.9 else (1.0, 0.0, 0.0)
            a = v_norm(v_cross(t, helper))
        else:  # parallel transport: keep the previous side vector, so the tube never twists
            a = v_norm(v_sub(a, v_scale(t, v_dot(a, t))))
        b = v_norm(v_cross(t, a))
        r = radii[i] if radii else radius
        rings.append([
            v_add(p, v_add(v_scale(a, r * math.cos(2.0 * math.pi * k / segments)), v_scale(b, r * math.sin(2.0 * math.pi * k / segments))))
            for k in range(segments)
        ])
    return loft(rings, closed=True, caps=caps)


def torus(center, major, minor, segments=16, sides=8, scale=(1.0, 1.0, 1.0), bump=None):
    """A ring in the XY plane (rotate the piece for other planes). bump(i, j) -> factor on minor."""
    if COARSE == 2 and 2.0 * minor < mesh.SMALLEST[1]:
        return Piece()
    segments, sides = fewer(segments, 6, major), fewer(sides, 3)
    rings = []
    for i in range(segments):
        a = 2.0 * math.pi * i / segments
        ca, sa = math.cos(a), math.sin(a)
        row = []
        for j in range(sides):
            b = 2.0 * math.pi * j / sides
            r = minor * (bump(i, j) if bump else 1.0)
            radial = major + r * math.cos(b)
            row.append((
                center[0] + radial * ca * scale[0],
                center[1] + radial * sa * scale[1],
                center[2] + r * math.sin(b) * scale[2],
            ))
        rings.append(row)
    return loft(rings, closed=True, loop=True)


def star_outline(points, outer, inner, phase=90.0):
    out = []
    for i in range(points * 2):
        a = math.radians(phase) + math.pi * i / points
        r = outer if i % 2 == 0 else inner
        out.append((r * math.cos(a), r * math.sin(a)))
    return out


# -- snow -----------------------------------------------------------------------------------------

def _hash(seed, i):
    x = (int(seed) * 374761393 + int(i) * 668265263) & 0xFFFFFFFF
    x = ((x ^ (x >> 13)) * 1274126177) & 0xFFFFFFFF
    return ((x ^ (x >> 16)) & 0xFFFF) / 32767.5 - 1.0


def noise1(seed, x):
    """Smooth value noise in [-1, 1]."""
    i = math.floor(x)
    f = x - i
    f = f * f * (3.0 - 2.0 * f)
    return _hash(seed, i) * (1.0 - f) + _hash(seed, i + 1) * f


def noise2(seed, x, y):
    i, j = math.floor(x), math.floor(y)
    fx, fy = x - i, y - j
    fx = fx * fx * (3.0 - 2.0 * fx)
    fy = fy * fy * (3.0 - 2.0 * fy)

    def h(a, b):
        return _hash(seed * 31 + a, b * 7919 + a)

    top = h(i, j) * (1.0 - fx) + h(i + 1, j) * fx
    bottom = h(i, j + 1) * (1.0 - fx) + h(i + 1, j + 1) * fx
    return top * (1.0 - fy) + bottom * fy


def _smoothstep(e0, e1, x):
    if e1 == e0:
        return 1.0 if x >= e1 else 0.0
    t = min(1.0, max(0.0, (x - e0) / (e1 - e0)))
    return t * t * (3.0 - 2.0 * t)


def snow_ridge(path, outs, back, front, thickness, droop=0.0, seed=1, noise=0.2, step=None, sides=6, ends=(True, True), end_reach=0.03, ups=None):
    """A soft, rounded snow cap along a ledge (sills, hoods, cornices, copings, rails, treads).

    path: points along the ledge centre line at the ledge top. outs: the 'front' direction per
    segment (snow overhangs and droops on that side). back/front: half widths behind and in front of
    the path. Thickness varies gently along the length; the ends round off. Open underneath.
    The path may run either way along the ledge: the snow always comes out on top.
    """
    if not isinstance(outs[0], (tuple, list)):
        outs = [outs]
    if ups is not None and not isinstance(ups[0], (tuple, list)):
        ups = [ups]
    frames = _segment_frames(path, outs, ups)
    if ups is None and frames[0][2][2] < 0.0:
        path, outs, ends = path[::-1], outs[::-1], ends[::-1]
        frames = _segment_frames(path, outs, ups)
    if step is None:  # finer on small ledges, coarser on long runs
        step = min(0.35, max(0.1, 2.2 * (back + front)))
    if COARSE == 1:
        step, sides = max(2.2, 5.0 * step), min(sides, 3)
    elif COARSE == 2:  # one long wedge from corner to corner
        step, sides = math.inf, 2
    # Sample positions along the path (with the segment index for the frame).
    samples = []
    total = 0.0
    lengths = [v_len(v_sub(path[i + 1], path[i])) for i in range(len(path) - 1)]
    reach = max(back, front)  # no samples this close to a bend: the inside of the bend would fold over
    last = len(lengths) - 1
    for seg, length in enumerate(lengths):
        n = max(1, int(math.ceil(length / step)))
        for k in range(n + (1 if seg == last else 0)):
            t = k / float(n)
            if 0 < k < n and ((seg > 0 and length * t < reach) or (seg < last and length * (1.0 - t) < reach)):
                continue
            samples.append((seg, t, total + length * t))
        total += length
    taper_len = min(0.4 * total, 1.3 * thickness + 0.06)
    rings = []
    for seg, t, s in samples:
        point = v_add(path[seg], v_scale(v_sub(path[seg + 1], path[seg]), t))
        tangent, out, up = frames[seg]
        if t == 0.0 and seg > 0:
            out, s_out = _mitre(frames[seg - 1][1], frames[seg][1])
            up, s_up = _mitre(frames[seg - 1][2], frames[seg][2])
        else:
            s_out = s_up = 1.0
        taper = 1.0
        if ends[0]:
            taper *= _smoothstep(-0.05 * taper_len, taper_len, s)
        if ends[1]:
            taper *= _smoothstep(-0.05 * taper_len, taper_len, total - s)
        taper = 0.25 + 0.75 * taper if COARSE != 2 else 1.0
        local_t = thickness * (1.0 + noise * noise1(seed, s / 0.45)) * taper
        local_droop = droop * (0.75 + 0.5 * (0.5 + 0.5 * noise1(seed + 7, s / 0.6))) * taper
        width_scale = 0.75 + 0.25 * taper
        row = []
        for k in range(sides + 1):
            theta = math.pi * (1.0 - k / float(sides))
            c, sn = math.cos(theta), math.sin(theta)
            half = front if c >= 0.0 else back
            u = half * width_scale * math.copysign(abs(c) ** 0.55, c)
            v = local_t * (sn ** 0.5)
            if c > 0.0:
                v -= local_droop * c ** 3
            row.append(v_add(point, v_add(v_scale(out, u * s_out), v_scale(up, v * s_up))))
        rings.append(row)
    caps = [None, None]
    if ends[0]:
        t0, o0, u0 = frames[0]
        caps[0] = v_add(path[0], v_add(v_scale(t0, -end_reach), v_scale(u0, 0.0)))
    if ends[1]:
        t1, o1, u1 = frames[-1]
        caps[1] = v_add(path[-1], v_scale(t1, end_reach))
    return loft(rings, closed=False, caps=tuple(caps))


def snow_sill(x0, x1, y_back, y_front, z, thickness, droop=0.03, seed=1, noise=0.2, ends=(True, True), sides=6, step=None):
    """snow_ridge() on a rectangular ledge running along X whose front edge faces -Y."""
    mid = (y_back + y_front) / 2.0
    half = abs(y_back - y_front) / 2.0
    return snow_ridge([(x0, mid, z), (x1, mid, z)], (0.0, -1.0, 0.0), half, half, thickness, droop, seed, noise, ends=ends,
                      sides=sides, step=step)


def _bulge(i, j, deep):
    """The two triangles of a grid cell, split along the diagonal where the snow lies deeper: so it bulges,
    and no corner of a blanket is left lying flat on what is under it."""
    a, b, c, d = (i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)
    if deep(*a) + deep(*c) >= deep(*b) + deep(*d):
        return (a, b, c), (a, c, d)
    return (b, c, d), (b, d, a)


def _moved(lines, to):
    """The lines of a grid, with the nearest one moved to each of these places. A place without one near it gets its own."""
    lines, step = list(lines), lines[1] - lines[0]
    free = lines[1:-1]
    for place in to:
        near = min(free, key=lambda line: abs(line - place), default=math.inf)
        if abs(near - place) < step:
            free.remove(near)
            lines.remove(near)
        lines.append(place)
    return sorted(lines)


def snow_field(x0, x1, y0, y1, z, thickness, cell=0.35, seed=3, noise=0.22, edges=None, drift=0.35, edge_width=None, shape=None, scale=0.9, skip=None, at=((), ())):
    """A snow blanket over a rectangle, as a heightfield with rounded or drifted edges.

    edges: per side ("-x", "+x", "-y", "+y") one of "soft" (rounds down to nothing), "wall" (piles up
    a little against a wall) or "open" (stays full thickness to the edge). Default: all soft.
    shape(x, y) -> factor shapes the blanket further (tyre ruts, shovelled paths). scale: size of the
    large drifts in metres. skip(x, y) -> True leaves out the cell centred there (under a building).
    at: the edges of such holes, along x and y. The light version has corners there, or its large cells
    would leave out too much.
    """
    if COARSE == 2:
        high = z + 0.3 * thickness  # below the snow of the finer versions, or its shadow would fall on them
        return quad((x0, y0, high), (x1, y0, high), (x1, y1, high), (x0, y1, high))
    if COARSE:
        cell = 2.6 * cell
    edges = dict({"-x": "soft", "+x": "soft", "-y": "soft", "+y": "soft"}, **(edges or {}))
    width = edge_width if edge_width is not None else max(0.12, 1.6 * thickness)
    nx = max(2, int(math.ceil((x1 - x0) / cell)))
    ny = max(2, int(math.ceil((y1 - y0) / cell)))
    xs = [x0 + (x1 - x0) * i / nx for i in range(nx + 1)]
    ys = [y0 + (y1 - y0) * j / ny for j in range(ny + 1)]
    if COARSE:
        xs, ys = _moved(xs, at[0]), _moved(ys, at[1])
        nx, ny = len(xs) - 1, len(ys) - 1

    def height(x, y):
        factor = 1.0
        for side, dist in (("-x", x - x0), ("+x", x1 - x), ("-y", y - y0), ("+y", y1 - y)):
            mode = edges[side]
            if mode == "soft":
                k = _smoothstep(0.0, width, dist)
                factor *= math.sqrt(max(0.0, k))
            elif mode == "wall":
                factor *= 1.0 + drift * (1.0 - _smoothstep(0.0, 2.5 * width, dist))
        lump = 1.0 + noise * noise2(seed, x / scale, y / scale) + 0.5 * noise * noise2(seed + 5, x / 0.35, y / 0.35)
        if shape is not None:
            factor *= shape(x, y)
        return z + thickness * factor * lump

    piece = Piece()
    grid = [[height(x, y) for x in xs] for y in ys]
    ids = [[piece.add_point((xs[i], ys[j], grid[j][i])) for i in range(nx + 1)] for j in range(ny + 1)]

    def normal(i, j):
        i0, i1 = max(0, i - 1), min(nx, i + 1)
        j0, j1 = max(0, j - 1), min(ny, j + 1)
        dzdx = (grid[j][i1] - grid[j][i0]) / (xs[i1] - xs[i0])
        dzdy = (grid[j1][i] - grid[j0][i]) / (ys[j1] - ys[j0])
        return v_norm((-dzdx, -dzdy, 1.0))

    for j in range(ny):
        for i in range(nx):
            if skip is not None and skip((xs[i] + xs[i + 1]) / 2.0, (ys[j] + ys[j + 1]) / 2.0):
                continue
            for corners in _bulge(i, j, lambda a, b: grid[b][a]):
                piece.add_face([ids[b][a] for a, b in corners], [normal(a, b) for a, b in corners])
    return piece


def sheet(xs, ys, z, skip=None):
    """A flat sheet that looks up, over a grid of lines: its corners can be in shade or in warm light (kit/shade.py).
    skip(x, y) -> True leaves out the cell centred there."""
    piece = Piece()
    ids = [[piece.add_point((x, y, z)) for x in xs] for y in ys]
    for j in range(len(ys) - 1):
        for i in range(len(xs) - 1):
            if skip is None or not skip(0.5 * (xs[i] + xs[i + 1]), 0.5 * (ys[j] + ys[j + 1])):
                piece.add_face([ids[j][i], ids[j][i + 1], ids[j + 1][i + 1], ids[j + 1][i]], [(0.0, 0.0, 1.0)] * 4)
    return piece


def snow_saddle(x0, x1, yc, z, length, pitch, thickness, cell=0.55, seed=3, noise=0.35, scale=1.2, edge=0.12, crest=0.3, rim=0.032):
    """Snow over both slopes of a gable roof in one sheet, rounded where it goes over the ridge. The ridge
    runs along x at (yc, z); each slope is `length` long and falls at `pitch` degrees. The snow runs out
    to nothing at the eaves; at both ends of the ridge it lies `rim` deep against the bargeboards.
    crest: how far down each slope the rounding reaches."""
    a = math.radians(pitch)
    if COARSE == 2:
        high, wide, low = z + 0.3 * thickness, length * math.cos(a), length * math.sin(a)
        piece = quad((x0, yc - wide, high - low), (x1, yc - wide, high - low), (x1, yc, high), (x0, yc, high))
        piece.extend(quad((x0, yc, high), (x1, yc, high), (x1, yc + wide, high - low), (x0, yc + wide, high - low)))
        return piece
    if COARSE:
        cell = 2.6 * cell
    nx = max(2, int(math.ceil((x1 - x0) / cell)))
    rows = max(2, int(math.ceil((length - crest) / cell)))
    down = [length - (length - crest) * j / rows for j in range(rows + 1)] + [0.4 * crest]
    vs = [-v for v in down] + [0.0] + down[::-1]
    xs = [x0 + (x1 - x0) * i / nx for i in range(nx + 1)]

    def place(x, v):
        uneven = 1.0 + noise * noise2(seed, x / scale, v / scale) + 0.5 * noise * noise2(seed + 5, x / 0.35, v / 0.35)
        deep = rim + (thickness * uneven - rim) * math.sqrt(_smoothstep(0.0, edge, min(x - x0, x1 - x)))
        deep *= math.sqrt(_smoothstep(0.0, edge, length - abs(v)))
        tilt = a * max(-1.0, min(1.0, v / crest))
        return (x, yc + v * math.cos(a) + deep * math.sin(tilt), z - abs(v) * math.sin(a) + deep * math.cos(tilt)), deep

    grid = [[place(x, v) for x in xs] for v in vs]
    piece = Piece()
    ids = [[piece.add_point(p) for p, _ in row] for row in grid]

    def normal(i, j):
        i0, i1, j0, j1 = max(0, i - 1), min(nx, i + 1), max(0, j - 1), min(len(vs) - 1, j + 1)
        return v_norm(v_cross(v_sub(grid[j][i1][0], grid[j][i0][0]), v_sub(grid[j1][i][0], grid[j0][i][0])))

    for j in range(len(vs) - 1):
        for i in range(nx):
            for corners in _bulge(i, j, lambda c, b: grid[b][c][1]):
                piece.add_face([ids[b][c] for c, b in corners], [normal(c, b) for c, b in corners])
    return piece


# -- architectural details ------------------------------------------------------------------------

def console_outline(height, top, bottom, segments=8, scroll=0.35):
    """2D outline (u = projection from the wall, v = height) of a console bracket: a narrow foot,
    an S-curved front and a deep top that carries a hood or cornice."""
    pts = [(0.0, 0.0), (bottom, 0.0)]
    for k in range(1, segments):
        t = k / float(segments)
        s = t * t * (3.0 - 2.0 * t)
        bulge = scroll * bottom * math.sin(math.pi * t) * (1.0 - t)
        pts.append((bottom + (top - bottom) * s + bulge, height * t))
    pts.append((top, height))
    pts.append((0.0, height))
    return pts


def icicle(top, radius, length, segments=5, phase=0.0):
    """An icicle hanging from `top`: a slightly bulged cone, open at the top (hidden under a ledge)."""
    profile = [(0.0, -length), (radius * 0.35, -length * 0.6), (radius * 0.75, -length * 0.25), (radius, 0.0)]
    return lathe(profile, segments, top, phase=phase)


def pyramid(base_center, size, height, sides=4, phase=45.0):
    """A pointed cap (fence spear tips, lantern roofs)."""
    radius = size / math.sqrt(2.0) if sides == 4 else size / 2.0
    return lathe([(radius, 0.0), (0.0, height)], sides, base_center, phase=math.radians(phase), caps=("flat", None), smooth=False)
