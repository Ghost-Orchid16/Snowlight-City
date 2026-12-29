"""Roofs and roof clutter, in building space (Blender space: Z up, the front faces -Y, origin at the
base centre): flat roofs inside parapets, gable roofs, and the things that stand on roofs (chimneys,
water towers, stair bulkheads, AC units, vents, antennas, skylights), all with their snow.

Every clutter helper returns its footprint (x0, x1, y0, y1) so the roof's snow blanket can drift
round it and leave it out.
"""

import math

from . import parts, shapes
from .mesh import m_rotate, m_translate
from .shapes import box_between as cube

SNOW = "snow"


def _drift_shape(blocks, amount=0.55, reach=0.3):
    def shape(x, y):
        if not blocks:
            return 1.0
        d = min(math.hypot(max(a - x, 0.0, x - c), max(e - y, 0.0, y - f)) for a, c, e, f in blocks)
        return 1.0 + amount * math.exp(-d / reach)
    return shape


def _holes(blocks, cell):
    """Where there is no snow (x0, x1, y0, y1): under what stands on the roof, as far as whole cells of it are. In the
    light versions what is small has none: it sticks through the snow."""
    h = cell / 2.0 + 0.02
    return [(a + h, c - h, e + h, f - h) for a, c, e, f in blocks if not shapes.COARSE or min(c - a, f - e) > 2.6]


def _lines(lo, hi, edges):
    """Where a sheet of snow has corners along one way: at its rims and a little inside them, at the edges of its holes, and in between."""
    lines = [lo, hi] + [edge for edge in edges if lo < edge < hi]
    lines += [line for line in ([lo + 1.1, hi - 1.1] if hi - lo > 3.6 else []) if all(abs(edge - line) > 0.45 for edge in edges)]
    out = []
    for a, b in zip(sorted(lines), sorted(lines)[1:]):
        count = max(1, int(round((b - a) / 2.4)))
        out += [a + (b - a) * i / count for i in range(count)]
    return out + [hi]


def snow_ring(k, x0, x1, y0, y1, z, width, seed):
    """Snow right round a ledge or a parapet top `width` wide; the rectangle is its outer edge."""
    t = width / 2.0
    xm, ya, xr, yb, xl = (x0 + x1) / 2.0, y0 + t, x1 - t, y1 - t, x0 + t
    path = [(xm, ya, z), (xr, ya, z), (xr, yb, z), (xl, yb, z), (xl, ya, z), (xm, ya, z)]
    outs = [(0.0, -1.0, 0.0), (1.0, 0.0, 0.0), (0.0, 1.0, 0.0), (-1.0, 0.0, 0.0), (0.0, -1.0, 0.0)]
    k.snow(shapes.snow_ridge(path, outs, t + 0.03, t + 0.05, 0.06, droop=0.02, seed=seed, ends=(False, False)))


def flat_roof(k, x0, x1, y0, y1, z_roof, z_parapet, *, wall, coping="limestone", thick=0.25, blocks=(), seed=1,
              snow_t=0.22, cell=None, coping_snow=True, sides="fblr", coping_sides=None, brimful=False):
    """A roof deck at z_roof inside parapets rising to z_parapet (the outer walls must reach z_parapet).
    blocks: footprints of things standing on the roof. sides: which parapets exist (f, b, l, r);
    coping_sides: which of them get a coping (default: all). The others get a plain flat top, since a
    cornice (with its snow) already caps them on the outside. brimful: low parapets have vanished under
    the snow, which lies level with their tops and right over them."""
    coping_sides = sides if coping_sides is None else coping_sides
    if cell is None:  # finer on small roofs, coarser on big ones
        cell = max(0.35, min(0.8, math.sqrt((x1 - x0) * (y1 - y0)) / 22.0))
    t = thick
    holes = _holes(blocks, cell)
    at = [sorted({edge for hole in holes for edge in hole[i:i + 2]}) for i in (0, 2)]
    hidden = lambda x, y: any(a < x < c and e < y < f for a, c, e, f in holes)
    if shapes.COARSE == 2 and brimful:
        k.snow(shapes.snow_field(x0, x1, y0, y1, z_parapet, snow_t))
        return
    ix0, ix1 = (x0 + t if "l" in sides else x0), (x1 - t if "r" in sides else x1)
    iy0, iy1 = (y0 + t if "f" in sides else y0), (y1 - t if "b" in sides else y1)
    inner = {
        "f": ((0.0, iy0, 0.0), (-1.0, 0.0, 0.0), (-ix1, -ix0)),
        "r": ((ix1, 0.0, 0.0), (0.0, -1.0, 0.0), (-iy1, -iy0)),
        "b": ((0.0, iy1, 0.0), (1.0, 0.0, 0.0), (ix0, ix1)),
        "l": ((ix0, 0.0, 0.0), (0.0, 1.0, 0.0), (iy0, iy1)),
    }
    for side in sides:
        origin, U, (u0, u1) = inner[side]
        k.put(shapes.wall(u0, u1, z_roof, z_parapet, (origin, U, (0.0, 0.0, 1.0))), wall)
    if shapes.COARSE == 2:
        k.snow(shapes.sheet(_lines(ix0, ix1, at[0]), _lines(iy0, iy1, at[1]), z_roof + 0.7 * snow_t, hidden))
        rims = {"f": (x0, x1, y0, iy0), "b": (x0, x1, iy1, y1), "l": (x0, ix0, iy0, iy1), "r": (ix1, x1, iy0, iy1)}
        for side in sides:
            a, b, c, e = rims[side]
            rim = shapes.quad((a, c, z_parapet), (b, c, z_parapet), (b, e, z_parapet), (a, e, z_parapet))
            k.snow(rim) if coping_snow else k.put(rim, coping)
        return
    with k.b.using(swatch=coping):
        o = 0.05
        if "f" in coping_sides:
            k.b.add(cube((x0 - o, y0 - o, z_parapet), (x1 + o, iy0 + 0.02, z_parapet + 0.08), 0.015, ("-z",)))
        if "b" in coping_sides:
            k.b.add(cube((x0 - o, iy1 - 0.02, z_parapet), (x1 + o, y1 + o, z_parapet + 0.08), 0.015, ("-z",)))
        if "l" in coping_sides:
            k.b.add(cube((x0 - o, iy0, z_parapet), (ix0 + 0.02, iy1, z_parapet + 0.08), 0.015, ("-z", "-y", "+y")))
        if "r" in coping_sides:
            k.b.add(cube((ix1 - 0.02, iy0, z_parapet), (x1 + o, iy1, z_parapet + 0.08), 0.015, ("-z", "-y", "+y")))
        strips = {"f": (x0, x1, y0, iy0), "b": (x0, x1, iy1, y1), "l": (x0, ix0, iy0, iy1), "r": (ix1, x1, iy0, iy1)}
        for side in sides:
            if side not in coping_sides:
                a, b, c, e = strips[side]
                k.b.add(shapes.quad((a, c, z_parapet), (b, c, z_parapet), (b, e, z_parapet), (a, e, z_parapet)))
    k.put(shapes.quad((ix0, iy0, z_roof), (ix1, iy0, z_roof), (ix1, iy1, z_roof), (ix0, iy1, z_roof)), "tar_black")
    zc = z_parapet + 0.08
    if coping_snow and coping_sides != "fblr":
        # Each run goes counter-clockwise (seen from above), so its snow stands up.
        runs = {"f": ((x0, y0 + t / 2.0), (x1, y0 + t / 2.0), (0.0, -1.0, 0.0)), "b": ((x1, y1 - t / 2.0), (x0, y1 - t / 2.0), (0.0, 1.0, 0.0)),
                "l": ((x0 + t / 2.0, y1), (x0 + t / 2.0, y0), (-1.0, 0.0, 0.0)), "r": ((x1 - t / 2.0, y0), (x1 - t / 2.0, y1), (1.0, 0.0, 0.0))}
        for i, side in enumerate(coping_sides):
            (ax, ay), (bx, by), out = runs[side]
            k.snow(shapes.snow_ridge([(ax, ay, zc), (bx, by, zc)], out, t / 2.0 + 0.03, t / 2.0 + 0.05, 0.06, droop=0.02, seed=seed + 3 + i))
    if coping_snow and coping_sides == "fblr":
        snow_ring(k, x0, x1, y0, y1, zc, t, seed + 3)
    if brimful:
        k.snow(shapes.snow_field(x0 + 0.03, x1 - 0.03, y0 + 0.03, y1 - 0.03, z_parapet, 0.7 * snow_t, cell=cell, seed=seed, noise=0.3, scale=1.3,
                                 edge_width=0.4, shape=_drift_shape(list(blocks)), skip=hidden, at=at))
        return
    edges = {"-x": "wall", "+x": "wall", "-y": "wall", "+y": "wall"}
    k.snow(shapes.snow_field(ix0, ix1, iy0, iy1, z_roof, snow_t, cell=cell, seed=seed, noise=0.3, scale=1.3,
                             shape=_drift_shape(list(blocks)), skip=hidden, at=at, edges=edges))


def gable_roof(k, x0, x1, y0, y1, z_eave, pitch, *, swatch="shingle_grey", wall="paint_white", trim="wood_white",
               overhang=0.32, gable_over=0.26, thick=0.14, seed=1, snow=True, lights=None, icicles=True,
               gable_walls=(True, True)):
    """A gable roof whose ridge runs along x over the rectangle (x0, x1, y0, y1), eaves at z_eave.
    Gable-end triangles fill the end walls (in `wall`), with bargeboards and fascias in `trim`.
    Returns the ridge height. For a ridge along y, place it with the builder's transform stack."""
    tan = math.tan(math.radians(pitch))
    yc = (y0 + y1) / 2.0
    half = (y1 - y0) / 2.0
    z_ridge = z_eave + half * tan
    tv = thick / math.cos(math.radians(pitch))
    xa, xb = x0 - gable_over, x1 + gable_over
    if shapes.COARSE == 2:
        return _light_gable(k, (x0, x1), (xa, xb), (yc - half - overhang, yc, yc + half + overhang), (z_eave, z_eave - overhang * tan, z_ridge), tv,
                            swatch, wall, trim, snow, lights, gable_walls, (y0, y1), seed)
    frame = ((xa, 0.0, 0.0), (0.0, 1.0, 0.0), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0))
    for s in (-1.0, 1.0):
        y_e = yc + s * (half + overhang)
        z_e = z_eave - overhang * tan
        profile = [(y_e, z_e), (yc, z_ridge), (yc, z_ridge + tv), (y_e, z_e + tv)]
        k.put(shapes.prism(profile, xb - xa, frame, centered=False, smooth_angle=5.0), swatch)
        # Fascia board along the eave.
        k.put(cube((xa, min(y_e + s * 0.012, y_e - s * 0.04), z_e - 0.12), (xb, max(y_e + s * 0.012, y_e - s * 0.04), z_e + tv - 0.015), 0.0), trim)
    if not snow:  # deep snow hides the ridge cap; only its ends would poke out
        k.put(cube((xa, yc - 0.07, z_ridge + tv - 0.04), (xb, yc + 0.07, z_ridge + tv + 0.06), 0.015), swatch)
    # Gable ends and bargeboards.
    for end, x in ((0, x0), (1, x1)):
        outward = (-1.0 if end == 0 else 1.0, 0.0, 0.0)
        if gable_walls[end]:
            pts = [(x, y0, z_eave), (x, y1, z_eave), (x, yc, z_ridge)]
            piece = shapes.Piece(pts)
            shapes._emit(piece, [0, 1, 2], [outward] * 3, outward)
            k.put(piece, wall)
        xg = xa if end == 0 else xb
        for s in (-1.0, 1.0):
            y_e = yc + s * (half + overhang)
            z_e = z_eave - overhang * tan
            board = [(y_e, z_e - 0.06), (yc, z_ridge - 0.06), (yc, z_ridge + tv + 0.05), (y_e, z_e + tv + 0.05)]
            k.put(shapes.prism(board, 0.06, ((xg, 0.0, 0.0), (0.0, 1.0, 0.0), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0))), trim)
    if not snow:
        return z_ridge
    length = (half + overhang) / math.cos(math.radians(pitch))
    xc = (x0 + x1) / 2.0
    hw = (xb - xa) / 2.0
    k.snow(shapes.snow_saddle(xa + 0.01, xb - 0.01, yc, z_ridge + tv, length - 0.02, pitch, 0.16, seed=seed + 9))
    for s, turn in ((-1.0, 0.0), (1.0, 180.0)):
        with k.b.at(m_translate((xc, yc, z_ridge + tv)), m_rotate("z", turn), m_rotate("x", pitch)):
            lip = [(-hw + 0.08, -length + 0.06, 0.0), (hw - 0.08, -length + 0.06, 0.0)]
            k.snow(shapes.snow_ridge(lip, (0.0, -1.0, 0.0), 0.1, 0.12, 0.12, droop=0.08, seed=seed + 31 + int(s), noise=0.4, step=0.5, sides=5))
        if icicles:
            y_e = yc + s * (half + overhang)
            z_e = z_eave - overhang * tan
            with k.b.at(m_translate((0.0, y_e, 0.0)), m_rotate("z", 0.0 if s < 0 else 180.0)):
                xs = (x0, x1) if s < 0 else (-x1, -x0)
                k.icicles(xs[0] + 0.1, xs[1] - 0.1, -0.02, z_e - 0.1, int((x1 - x0) / 0.8), 0.32, seed + 40 + int(s))
    if lights:
        y_e = yc - (half + overhang)
        z_e = z_eave - overhang * tan - 0.1
        parts.string_lights(k, [(xa + 0.1, y_e - 0.03, z_e), (xb - 0.1, y_e - 0.03, z_e)], lights, sag=0.12, spacing=0.3, seed=seed)
    return z_ridge


def _light_gable(k, walls_x, edge_x, ys, zs, thick, swatch, wall, trim, snow, lights, gable_walls, walls_y, seed):
    """The lightest gable roof: two sheets (snow or shingles), the boards along their edges and the gable ends."""
    (x0, x1), (xa, xb), (ya, yc, yb), (z_eave, z_low, z_ridge) = walls_x, edge_x, ys, zs
    low, high = z_low + thick, z_ridge + thick
    for a, b, y, z in ((xa, xb, ya, z_low), (xb, xa, yb, z_low)):
        slope = shapes.quad((a, y, z + thick), (b, y, z + thick), (b, yc, high), (a, yc, high))
        k.snow(slope) if snow else k.put(slope, swatch)
        k.put(shapes.quad((a, y, z - 0.12), (b, y, z - 0.12), (b, y, low), (a, y, low)), trim)
    for end, (x, edge) in enumerate(((x0, xa), (x1, xb))):
        out = (-1.0 if end == 0 else 1.0, 0.0, 0.0)
        if gable_walls[end]:
            piece = shapes.Piece([(x, walls_y[0], z_eave), (x, walls_y[1], z_eave), (x, yc, z_ridge)])
            shapes._emit(piece, [0, 1, 2], [out] * 3, out)
            k.put(piece, wall)
        for y in (ya, yb):
            board = shapes.Piece([(edge, y, z_low - 0.06), (edge, yc, z_ridge - 0.06), (edge, yc, high + 0.05), (edge, y, low + 0.05)])
            shapes._emit(board, [0, 1, 2, 3], [out] * 4, out)
            k.put(board, trim)
    if lights:
        parts.string_lights(k, [(xa + 0.1, ya - 0.03, z_low - 0.1), (xb - 0.1, ya - 0.03, z_low - 0.1)], lights, sag=0.12, spacing=0.3, seed=seed)
    return z_ridge


def dome_snow(k, centre, radius, height, *, reach=38.0, thick=0.13, segments=20, seed=1):
    """Snow on the top of a dome, down to about `reach` degrees above its foot, where it breaks off in
    lobes. Its segments must match the dome's."""
    rings = []
    for t, deep in ((0.0, -0.04), (0.02, 0.6), (0.12, 1.0), (0.4, 1.0), (0.75, 0.9)):
        ring = []
        for j in range(segments):
            a = 2.0 * math.pi * j / segments
            edge = math.radians(reach + 9.0 * shapes.noise2(seed, 4.0 + 1.9 * math.cos(a), 4.0 + 1.9 * math.sin(a)) + 5.0 * math.sin(3.0 * a + seed))
            up = edge + (0.5 * math.pi - edge) * t
            r, h = (radius + thick * deep) * math.cos(up), (height + thick * deep) * math.sin(up)
            ring.append((centre[0] + r * math.cos(a), centre[1] + r * math.sin(a), centre[2] + h))
        rings.append(ring)
    k.snow(shapes.loft(rings, closed=True, caps=(None, (centre[0], centre[1], centre[2] + height + 0.9 * thick))))


# -- roof clutter ----------------------------------------------------------------------------------

def chimney(k, x, y, w, d, z0, z1, *, swatch="brick_red", cap="limestone", pots=2, seed=1):
    """A brick stack with a corbelled top, a stone cap, clay pots and a snow cap. `smoke` in the model's
    extras lists where smoke may rise from it (src/world/smoke.ts)."""
    xa, xb, ya, yb = x - w / 2.0, x + w / 2.0, y - d / 2.0, y + d / 2.0
    with k.b.using(swatch=swatch):
        k.b.add(cube((xa, ya, z0), (xb, yb, z1), 0.02, ("-z",)))
        k.b.add(cube((xa - 0.05, ya - 0.05, z1), (xb + 0.05, yb + 0.05, z1 + 0.1), 0.015, ("-z",)))
    k.put(cube((xa - 0.09, ya - 0.09, z1 + 0.1), (xb + 0.09, yb + 0.09, z1 + 0.17), 0.015), cap)
    top = z1 + 0.17
    pot = [(0.1, 0.0), (0.115, 0.06), (0.09, 0.28), (0.108, 0.32), (0.108, 0.38), (0.078, 0.38), (0.078, 0.28), (0.0, 0.28)]
    for i in range(pots):
        t = (i + 0.5) / pots
        px, py = (xa + (xb - xa) * t, y) if w >= d else (x, ya + (yb - ya) * t)
        k.put(shapes.lathe(pot, 8, (px, py, top - 0.02)), "terracotta")
    k.b.mesh.extras.setdefault("smoke", []).append([round(x, 3), round(y, 3), round(top + 0.3, 3)])
    k.snow(shapes.snow_field(xa - 0.08, xb + 0.08, ya - 0.08, yb + 0.08, top, 0.08, cell=0.2, seed=seed))
    return (xa, xb, ya, yb)


def water_tower(k, x, y, z, *, radius=1.25, height=2.3, legs=2.2, seed=1):
    """The classic wooden rooftop water tank on a steel stand, with hoops, a conical roof and snow."""
    r = radius
    lx = r * 0.72
    with k.b.using(swatch="iron_black"):
        for sx in (-1.0, 1.0):
            for sy in (-1.0, 1.0):
                k.b.add(shapes.cylinder((x + sx * lx, y + sy * lx, z), 0.06, legs, segments=6, caps=(None, None)))
        for a, b in (((-1, -1), (1, -1)), ((1, -1), (1, 1)), ((1, 1), (-1, 1)), ((-1, 1), (-1, -1))):
            k.b.add(shapes.tube([(x + a[0] * lx, y + a[1] * lx, z + 0.25), (x + b[0] * lx, y + b[1] * lx, z + legs - 0.2)], 0.025, segments=4))
        k.b.add(shapes.cylinder((x, y, z + legs - 0.08), r + 0.18, 0.1, segments=16))
    tank_z = z + legs + 0.02
    k.put(shapes.cylinder((x, y, tank_z), r, height, segments=18, caps=(None, None)), "wood_planks")
    for t in (0.18, 0.5, 0.82):
        k.put(shapes.torus((x, y, tank_z + height * t), r + 0.015, 0.025, segments=18, sides=4), "iron_black")
    roof = [(r + 0.12, 0.0), (r + 0.1, 0.06), (0.06, 0.95), (0.0, 0.98)]
    k.put(shapes.lathe(roof, 18, (x, y, tank_z + height)), "wood_planks")
    k.put(shapes.ellipsoid((x, y, tank_z + height + 1.02), (0.07, 0.07, 0.09), 6, 4), "iron_black")
    snow = [(r + 0.1, 0.07), (r * 0.7, 0.36), (r * 0.35, 0.68), (0.0, 0.99)]
    k.snow(shapes.lathe([(a, b + 0.05) for a, b in snow], 18, (x, y, tank_z + height), caps=(None, None)))
    k.snow(shapes.snow_field(x - r - 0.15, x + r + 0.15, y - r - 0.15, y + r + 0.15, z + legs + 0.02, 0.06, cell=0.3, seed=seed,
                             shape=lambda px, py: 1.0 if math.hypot(px - x, py - y) > r - 0.05 else 0.3))
    if shapes.COARSE:  # snow lies under it too
        return (x, x, y, y)
    return (x - lx - 0.1, x + lx + 0.1, y - lx - 0.1, y + lx + 0.1)


def bulkhead(k, x0, x1, y0, y1, z, height, *, swatch="brick_red", door="door_green", seed=1):
    """A rooftop stair bulkhead: a brick box with a door on its -y face, a lamp beside it and a snowy flat top."""
    k.put(cube((x0, y0, z), (x1, y1, z + height), 0.02, ("-z",)), swatch)
    xm = (x0 + x1) / 2.0
    k.put(cube((xm - 0.42, y0 - 0.04, z + 0.05), (xm + 0.42, y0, z + min(2.0, height - 0.18)), 0.01, ("+y",)), door)
    with k.b.at(m_translate((0.0, y0, 0.0))):
        parts.wall_lantern(k, xm + 0.62, z + 1.75)
    k.lamplit(xm + 0.62, y0 - 0.4, z + 1.7, 4.5, 0.9)
    k.put(cube((x0 - 0.06, y0 - 0.06, z + height), (x1 + 0.06, y1 + 0.06, z + height + 0.1), 0.015), "limestone")
    k.snow(shapes.snow_field(x0 - 0.04, x1 + 0.04, y0 - 0.04, y1 + 0.04, z + height + 0.1, 0.12, cell=0.3, seed=seed))
    return (x0, x1, y0, y1)


def ac_unit(k, x, y, z, *, w=1.1, d=0.8, h=0.75, seed=1):
    k.put(cube((x - w / 2.0, y - d / 2.0, z), (x + w / 2.0, y + d / 2.0, z + h), 0.03, ("-z",)), "steel")
    k.put(shapes.cylinder((x, y, z + h), 0.3, 0.04, segments=12), "iron_black")
    k.snow(shapes.snow_field(x - w / 2.0, x + w / 2.0, y - d / 2.0, y + d / 2.0, z + h + 0.02, 0.06, cell=0.25, seed=seed))
    return (x - w / 2.0, x + w / 2.0, y - d / 2.0, y + d / 2.0)


def vent(k, x, y, z, height=0.7):
    k.put(shapes.cylinder((x, y, z - 0.05), 0.05, height, segments=8, caps=(None, "flat")), "iron_black")
    k.put(shapes.lathe([(0.0, 0.0), (0.1, 0.0), (0.08, 0.05), (0.0, 0.08)], 8, (x, y, z + height - 0.03)), "iron_black")
    k.snow(shapes.ellipsoid((x, y, z + height + 0.06), (0.08, 0.08, 0.025), 6, 3))
    return (x - 0.1, x + 0.1, y - 0.1, y + 0.1)


def beacon(k, x, y, z):
    """The red light on the tip of anything tall, for aeroplanes."""
    k.put(shapes.ellipsoid((x, y, z), (0.17, 0.17, 0.17), 6, 4), "bulb_red")


def antenna(k, x, y, z, height=2.4):
    """A TV antenna: a mast with a few crossbars."""
    k.put(shapes.cylinder((x, y, z), 0.025, height, segments=5, caps=(None, "flat")), "steel")
    for i, span in enumerate((1.0, 0.8, 0.6)):
        zb = z + height - 0.2 - i * 0.28
        k.put(shapes.tube([(x - span / 2.0, y, zb), (x + span / 2.0, y, zb)], 0.012, segments=4), "steel")
    return (x - 0.1, x + 0.1, y - 0.1, y + 0.1)


def skylight(k, x0, x1, y0, y1, z, *, seed=1):
    k.put(cube((x0, y0, z - 0.05), (x1, y1, z + 0.35), 0.02, ("-z",)), "roof_slate")
    xm = (x0 + x1) / 2.0
    gable = [(-(x1 - x0) / 2.0 + 0.05, 0.0), ((x1 - x0) / 2.0 - 0.05, 0.0), (0.0, 0.28)]
    frame = ((xm, y0 + 0.05, z + 0.35), (1.0, 0.0, 0.0), (0.0, 0.0, 1.0), (0.0, 1.0, 0.0))
    k.put(shapes.prism(gable, (y1 - y0) - 0.1, frame, centered=False, skip_edges=(0,)), "cold_slate")
    k.snow(shapes.snow_ridge([(xm, y0 + 0.1, z + 0.62), (xm, y1 - 0.1, z + 0.62)], (1.0, 0.0, 0.0), 0.18, 0.18, 0.06, seed=seed))
    return (x0, x1, y0, y1)
