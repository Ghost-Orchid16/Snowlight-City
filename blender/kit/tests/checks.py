"""Checks shared by the test modules. Standard library only."""

from kit.mesh import v_cross, v_len, v_sub


def snow_pieces(mesh):
    """The connected pieces of snow in a mesh, as lists of triangle indices."""
    parent = {}

    def root(i):
        while parent.setdefault(i, i) != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    snow = [t for t in range(len(mesh.triangles)) if mesh.tri_swatch[t] == "snow"]
    for t in snow:
        a, b, c = (root(i) for i in mesh.triangles[t])
        parent[b] = parent[c] = a
    pieces = {}
    for t in snow:
        pieces.setdefault(root(mesh.triangles[t][0]), []).append(t)
    return list(pieces.values())


def lies_upside_down(mesh, piece):
    """Whether a piece of snow shows its top from below. Icicles and other small bits hang freely."""
    corners = [mesh.positions[i] for t in piece for i in mesh.triangles[t]]
    if max(max(p[axis] for p in corners) - min(p[axis] for p in corners) for axis in (0, 1)) < 0.15:
        return False
    up = total = 0.0
    for t in piece:
        a, b, c = (mesh.positions[i] for i in mesh.triangles[t])
        n = v_cross(v_sub(b, a), v_sub(c, a))
        up, total = up + n[2], total + v_len(n)
    return up < -0.05 * total
