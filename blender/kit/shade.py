"""Soft shade, worked out once by the kit and stored in the model (look step 7, ambient occlusion).

A wall in the open gets light from half the sky. Less of it finds its way under a cornice, into a window
reveal or between the branches of a tree, and next to a lit window there is warm light instead. The kit
works that out here, so that the browser only has to read it.

bake() gives a finished mesh
- `_SHADE` = (shade, glow) on every corner:
    shade  how much of its sky is hidden by things near it (0 open, 1 shut in)
    glow   how much of what it sees are the model's own lit windows and lamps (0 to 1), and the light of
           floodlights that shine up its walls and of lamps on its roofs (Kit.floodlit and Kit.lamplit)
- `ground` in its extras: a small picture of the shade that the model lays on the ground around it, for
  the browser to put on the map wherever the model stands (src/world/shade.ts).

How: the model is filled into a grid of small cells. From every corner, rays go out over the half of the
sky that it faces and walk from cell to cell until one is full. Far from the corner they walk through a
second, coarser grid, whose cells know how full they are. Standard library only; a second or so per asset.
"""

import base64
import math

from .mesh import v_cross, v_dot, v_len, v_norm, v_sub

NAME = "_SHADE"
RANGE = 3.0  # metres: things further away hide nothing
CELLS = 9e6  # about how many cells a model is cut into...
FINEST = 0.012  # ...but none is smaller than this (metres)
LOW = 0.28  # metres: whatever covers the ground and is lower than this counts as ground
NEAR = 8  # cells that a ray walks through the fine grid
COARSE = 4  # a coarse cell is this many fine cells wide
FAR = 15  # coarse cells that a ray may walk through after that
STEPS = 64  # values are rounded to steps of 1 / 64: they pack better, and nobody sees it
RAYS = 36  # directions over the whole sphere; a corner uses those on its side
LEAFY = {"fir_green": 0.35, "fir_light": 0.35, "fir_core": 0.35, "garland_green": 0.35}  # how much a cut-out card covers
SPARSE = 0.2  # any other card: twigs, railings
FLOOD = 0.62  # the glow at the foot of a floodlit wall


def _sphere(count):
    """Directions spread evenly over a sphere."""
    turn = math.pi * (3.0 - math.sqrt(5.0))
    out = []
    for i in range(count):
        z = 1.0 - (2.0 * i + 1.0) / count
        r = math.sqrt(1.0 - z * z)
        out.append((r * math.cos(turn * i), r * math.sin(turn * i), z))
    return out


DIRECTIONS = _sphere(RAYS)


def is_lit(surfaces, swatch, seed):
    """Whether the light is on behind a pane: the same whole-number rule as src/world/windows.ts."""
    share = surfaces["lit"][surfaces["swatches"][swatch].get("behind", "plain")]
    return (int(seed * 1024.0) * 37) % 101 < share * 101.0


class Grid:
    """The model as filled cells: 0 empty, 1 full, 2 full and giving light."""

    def __init__(self, triangles, bounds, reach_out):
        """triangles: (value, a, b, c, cover). reach_out: metres around the model that points may lie in."""
        lo, hi = bounds
        size = [max(h - l, 1e-3) for l, h in zip(lo, hi)]
        self.cell = max(FINEST, (size[0] * size[1] * size[2] / CELLS) ** (1.0 / 3.0))
        self.reach = min(RANGE, (NEAR + COARSE * (FAR - 1)) * self.cell)
        pad = NEAR + 4
        self.lo = tuple(l - (pad + 0.37) * self.cell for l in lo)  # no face lies just on the border between two cells
        n = [COARSE * (int((s / self.cell + 2 * pad) / COARSE) + 1) for s in size]
        self.nx, self.ny, self.nz = n
        self.fine = bytearray(n[0] * n[1] * n[2])
        lx, ly, lz = self.lo
        fit = 1.0 / self.cell
        for value, a, b, c, cover in triangles:
            self._fill(value, ((a[0] - lx) * fit, (a[1] - ly) * fit, (a[2] - lz) * fit), ((b[0] - lx) * fit, (b[1] - ly) * fit, (b[2] - lz) * fit),
                       ((c[0] - lx) * fit, (c[1] - ly) * fit, (c[2] - lz) * fit), cover)
        self._gather(int(math.ceil(max(reach_out, self.reach) / (self.cell * COARSE))) + 2)

    def _fill(self, value, a, b, c, cover):
        """Fill every cell that a triangle touches, in rows along one of its edges."""
        fine, nx, layer = self.fine, self.nx, self.nx * self.ny
        ax, ay, az = a
        bx, by, bz = b
        cx, cy, cz = c
        # The edge to follow: the longest one that runs along an axis (its rows are single stretches of
        # cells), or else simply the longest one.
        best = -1.0
        for x0, y0, z0, x1, y1, z1, x2, y2, z2 in ((ax, ay, az, bx, by, bz, cx, cy, cz), (bx, by, bz, cx, cy, cz, ax, ay, az), (cx, cy, cz, ax, ay, az, bx, by, bz)):
            ex, ey, ez = abs(x1 - x0), abs(y1 - y0), abs(z1 - z0)
            length = math.sqrt(ex * ex + ey * ey + ez * ez)
            most = 0.99999 * length
            axis = -1 if length < 1.0 else (0 if ex > most else (1 if ey > most else (2 if ez > most else -1)))
            score = length if axis < 0 else length + 1e6
            if score > best:
                best, along, line = score, axis, (length, x0, y0, z0, x1, y1, z1, x2, y2, z2)
        length, px, py, pz, qx, qy, qz, rx, ry, rz = line
        whole = cover >= 1.0
        if length < 0.8:  # smaller than a cell
            if whole:
                fine[int(px) + nx * int(py) + layer * int(pz)] = value
                fine[int(qx) + nx * int(qy) + layer * int(qz)] = value
                fine[int(rx) + nx * int(ry) + layer * int(rz)] = value
            return
        high = v_len(v_cross((qx - px, qy - py, qz - pz), (rx - px, ry - py, rz - pz))) / length
        rows = int(high * 1.2) + 1
        for j in range(rows + 1):
            t = j / rows
            x, y, z = px + (rx - px) * t, py + (ry - py) * t, pz + (rz - pz) * t
            ex, ey, ez = qx + (rx - qx) * t, qy + (ry - qy) * t, qz + (rz - qz) * t
            if along >= 0 and whole:
                stride, start, end = ((1, x, ex), (nx, y, ey), (layer, z, ez))[along]
                start, end = int(min(start, end)), int(max(start, end))
                count = end - start + 1
                first = int(x) + nx * int(y) + layer * int(z) + stride * (start - int((x, y, z)[along]))
                fine[first:first + stride * (count - 1) + 1:stride] = bytes((value,)) * count
                continue
            count = int(length * (1.0 - t) * 1.2) + 1
            dx, dy, dz = (ex - x) / count, (ey - y) / count, (ez - z) / count
            if whole:
                for _ in range(count + 1):
                    fine[int(x) + nx * int(y) + layer * int(z)] = value
                    x += dx
                    y += dy
                    z += dz
            else:
                for _ in range(count + 1):
                    i = int(x) + nx * int(y) + layer * int(z)
                    if i * 7919 % 1009 < cover * 1009.0:
                        fine[i] = value
                    x += dx
                    y += dy
                    z += dz

    def _gather(self, pad):
        """The coarse grid: how many of the fine cells in each cell are full, and how many give light."""
        nx, ny, nz = self.nx, self.ny, self.nz
        cx, cy, cz = nx // COARSE, ny // COARSE, nz // COARSE
        self.pad = pad
        self.wide, self.deep = cx + 2 * pad, cy + 2 * pad
        tall = cz + 2 * pad
        sums = []
        for keep in (bytes((0, 1, 1)), bytes((0, 0, 1))):
            table = keep + bytes(253)
            ones = bytes(self.fine).translate(table)
            coarse = bytearray(self.wide * self.deep * tall)
            for z in range(cz):
                for y in range(cy):
                    # Rows of bytes added up as one long number: every byte is its own little sum (at most 64).
                    total = 0
                    for k in range(COARSE):
                        for j in range(COARSE):
                            at = nx * (COARSE * y + j + ny * (COARSE * z + k))
                            total += int.from_bytes(ones[at:at + nx], "little")
                    if total:
                        total += (total >> 8) + (total >> 16) + (total >> 24)
                        row = (total & ((1 << (8 * nx)) - 1)).to_bytes(nx, "little")[::COARSE]
                        at = pad + self.wide * (pad + y + self.deep * (pad + z))
                        coarse[at:at + cx] = row
            sums.append(coarse)
        self.full, self.lights = sums
        self.clear = [min(1.0, n / 14.0) for n in range(65)]  # a wall through a cell fills 16
        self._rays = {}
        # Where the coarse steps lie (in coarse cells from the corner), and how much what stands there hides.
        self._far = []
        for s in range(FAR):
            metres = (NEAR + COARSE * s) * self.cell
            if metres < self.reach:
                t = max(0.0, (metres / self.reach - 0.2) / 0.8)
                self._far.append((NEAR / COARSE + s, 1.0 - t * t * (3.0 - 2.0 * t)))

    def rays(self, n):
        """For a surface that faces n: the step one cell outwards, and [(weight, steps through the fine grid,
        [(step, hidden)] through the coarse one)]."""
        most = max(abs(c) for c in n)
        key = (round(n[0] * 4.0), round(n[1] * 4.0), round(n[2] * 4.0), most > 0.9999)  # to within 7 degrees: shade is soft
        found = self._rays.get(key)
        if found is None:
            found = self._rays[key] = self._aim(v_norm(tuple(float(c) for c in key[:3]), n), key[3])
        return found

    def _aim(self, n, flat):
        floor, nx, layer, wide, coarse_layer = math.floor, self.nx, self.nx * self.ny, self.wide, self.wide * self.deep
        # Keep clear of the surface itself. One that slants or curves fills cells like a staircase.
        slant = 1.0 - max(abs(c) for c in n)
        lift, least = (1.0 if flat else 1.6 + 1.4 * slant), 0.24 + 0.4 * slant
        px, py, pz = (0.5 + c * lift for c in n)
        qx, qy, qz = (0.5 + c * lift / COARSE for c in n)
        chosen, total = [], 0.0
        for dx, dy, dz in DIRECTIONS:
            w = dx * n[0] + dy * n[1] + dz * n[2]
            if w < least:
                continue
            near = [floor(px + dx * s) + nx * floor(py + dy * s) + layer * floor(pz + dz * s) for s in range(NEAR)]
            far, last = [], None
            for a, hidden in self._far:
                step = floor(qx + dx * a) + wide * floor(qy + dy * a) + coarse_layer * floor(qz + dz * a)
                if step != last:
                    far.append((step, hidden))
                    last = step
            chosen.append((w, tuple(dict.fromkeys(near)), tuple(far)))
            total += w
        axis = max(range(3), key=lambda k: abs(n[k]))
        out = (1, nx, layer)[axis] * (1 if n[axis] > 0.0 else -1)
        return (0 if flat else out), [(w / total, near, far) for w, near, far in chosen]

    def look(self, p, n):
        """(shade, glow) of a point that faces n, or None if it lies inside something."""
        cell, lo = self.cell, self.lo
        x, y, z = (p[0] - lo[0]) / cell, (p[1] - lo[1]) / cell, (p[2] - lo[2]) / cell
        inside = NEAR + 2 < x < self.nx - NEAR - 2 and NEAR + 2 < y < self.ny - NEAR - 2 and NEAR + 2 < z < self.nz - NEAR - 2
        x, y, z = math.floor(x), math.floor(y), math.floor(z)
        at = x + self.nx * (y + self.ny * z)
        pad = self.pad
        far_at = pad + x // COARSE + self.wide * (pad + y // COARSE + self.deep * (pad + z // COARSE))
        fine, full, lights, clear = self.fine, self.full, self.lights, self.clear
        out, rays = self.rays(n)
        if inside:
            start = rays[0][1][0]
            for _ in range(3):
                if not fine[at + start]:
                    break
                at += out  # a fold in the surface itself: start a little higher
            else:
                return None
        shade = glow = 0.0
        for w, near, far in rays:
            if inside:
                met = 0
                for step in near:
                    met = fine[at + step]
                    if met:
                        break
                if met:
                    shade += w
                    if met == 2:
                        glow += w
                    continue
            for step, hidden in far:
                met = full[far_at + step]
                if met:
                    met = clear[met]
                    shade += w * met * hidden
                    lamp = lights[far_at + step]
                    if lamp:
                        glow += w * met * clear[lamp]
                    w *= 1.0 - met
                    if w < 0.002:
                        break
        return (shade if shade < 1.0 else 1.0, glow if glow < 1.0 else 1.0)


    def floor(self, x, y):
        """How high the ground lies at (x, y): on top of the model's own mounds, treads and paving, or else 0.
        None where something taller stands."""
        i, j = math.floor((x - self.lo[0]) / self.cell), math.floor((y - self.lo[1]) / self.cell)
        if not (0 <= i < self.nx and 0 <= j < self.ny):
            return 0.0
        column = i + self.nx * j
        layer = self.nx * self.ny
        zero = math.floor(-self.lo[2] / self.cell)
        top = min(self.nz - 1, zero + int(LOW / self.cell))
        for k in range(top, max(zero, 0), -1):  # nothing to look through under a garland that hangs over the street
            if self.fine[column + layer * k]:
                return None if k == top else (k + 0.5 - zero) * self.cell
        return 0.0


def _solids(mesh, palette):
    """The mesh's triangles for the grid. Lights come last, because what comes later wins."""
    surfaces = palette.surfaces
    swatches = surfaces["swatches"]
    warm = {name for name in swatches if swatches[name].get("glow", 0.0) > 0.0 and palette.srgb(name)[0] > palette.srgb(name)[2]}
    windows = mesh.attributes["_WINDOW"][1] if "_WINDOW" in mesh.attributes else None
    cards = mesh.materials.index("M_Cutout") if "M_Cutout" in mesh.materials else -1
    solid, lamps = [], []
    for t, tri in enumerate(mesh.triangles):
        swatch = mesh.tri_swatch[t]
        a, b, c = (mesh.positions[i] for i in tri)
        surface = swatches[swatch]
        lit = swatch in warm
        if surface["pattern"] == "glass" and windows and windows[tri[0]][0] > 0.5:
            lit = is_lit(surfaces, swatch, windows[tri[0]][1])
        cover = LEAFY.get(swatch, SPARSE) if mesh.tri_material[t] == cards else 1.0
        (lamps if lit else solid).append((2 if lit else 1, a, b, c, cover))
    return solid, lamps


def _flooded(z, n, foot, reach):
    """The light from lamps along the foot of a wall: most of it down there, none on top of things."""
    return FLOOD * max(0.0, 1.0 - max(0.0, z - foot) / reach) ** 1.8 * min(1.0, max(0.0, 1.0 - 1.6 * n[2]))


def _pools(p, n, pools):
    """The light of the lamps on roofs (Kit.lamplit) at a point that faces n."""
    light = 0.0
    for lamp, reach, power in pools:
        way = v_sub(lamp, p)
        far = v_len(way)
        if far < reach:
            light += power * (1.0 - far / reach) ** 2 * (0.4 + 0.6 * max(0.0, v_dot(way, n) / max(far, 1e-6)))
    return light


def _corners(mesh, grid):
    """`_SHADE` for every corner. Corners that share a point and a normal share their values, too.

    What counts is the shade a little way into the faces around a corner. Right in the corner it is darkest,
    which would smear over the whole of a big wall, and often the corner itself is hidden in another part."""
    around = {}  # (point, normal) -> the middles of the triangles that meet there
    for t, tri in enumerate(mesh.triangles):
        (ax, ay, az), (bx, by, bz), (cx, cy, cz) = (mesh.positions[i] for i in tri)
        middle = ((ax + bx + cx) / 3.0, (ay + by + cy) / 3.0, (az + bz + cz) / 3.0)
        for k in range(3):
            around.setdefault((tri[k], mesh.normals[3 * t + k]), []).append(middle)
    small = 5.0 * grid.cell
    floods = {i: (foot, reach) for first, end, foot, reach in mesh.floods for tri in mesh.triangles[first:end] for i in tri}
    shades = {}
    for key, middles in around.items():
        (x, y, z), n = mesh.positions[key[0]], key[1]
        count = float(len(middles))
        inward = [(m[0] - x, m[1] - y, m[2] - z) for m in middles]
        if max(abs(d[0]) + abs(d[1]) + abs(d[2]) for d in inward) < small:  # a small part: one look for all of it
            inward = [tuple(sum(d[k] for d in inward) / count for k in range(3))]
            steps = ((0.4,), (0.9,))
        elif count > 3:
            steps = ((0.35,), (0.7,), (1.0,))
        else:
            steps = ((0.15, 0.5), (0.8,), (1.0,))
        shade = glow = weight = 0.0
        for spots in steps:  # further in only if there is nothing to see closer by
            for dx, dy, dz in inward:
                for t in spots:
                    seen = grid.look((x + dx * t, y + dy * t, z + dz * t), n)
                    if seen:
                        shade, glow, weight = shade + seen[0], glow + seen[1], weight + 1.0
            if weight:
                break
        shade, glow = (shade / weight, glow / weight) if weight else (1.0, 0.0)
        if key[0] in floods:
            glow += _flooded(z, n, *floods[key[0]])
        glow = min(1.0, glow + _pools((x, y, z), n, mesh.pools))
        shades[key] = (round(shade * STEPS) / STEPS, round(glow * STEPS) / STEPS)
    return [shades[(tri[k], mesh.normals[3 * t + k])] for t, tri in enumerate(mesh.triangles) for k in range(3)]


def _ground(bounds, grid):
    """The shade that the model lays on the ground around it, as a picture seen from above."""
    lo, hi = bounds
    if hi[2] < 0.3:  # paving, a floe: too flat to shade anything
        return None
    margin = min(grid.reach, 0.25 + 1.2 * hi[2])
    x0, y0 = lo[0] - margin, lo[1] - margin
    wide, deep = hi[0] + margin - x0, hi[1] + margin - y0
    cell = max(0.05, math.sqrt(wide * deep / 3000.0))
    nx, ny = int(math.ceil(wide / cell)), int(math.ceil(deep / cell))
    up = (0.0, 0.0, 1.0)
    values = bytearray()
    for j in range(ny):
        for i in range(nx):
            total = 0.0
            for dx, dy in ((0.25, 0.25), (0.75, 0.75)):
                x, y = x0 + (i + dx) * cell, y0 + (j + dy) * cell
                z = grid.floor(x, y)
                seen = None if z is None else grid.look((x, y, z + 0.02), up)
                total += seen[0] if seen else 1.0
            values.append(int(round(total * 0.5 * STEPS)))
    if max(values) < 2:
        return None
    return {"x": round(x0, 4), "y": round(y0, 4), "cell": round(cell, 5), "wide": nx, "deep": ny, "steps": STEPS,
            "shade": base64.b64encode(bytes(values)).decode("ascii")}


def bake(meshes, palette, ground=True):
    """Give meshes their `_SHADE` and `ground`. Meshes given together stand together: they shade each other."""
    bounds = [m.bounds() for m in meshes]
    lo = tuple(min(b[0][k] for b in bounds) for k in range(3))
    hi = tuple(max(b[1][k] for b in bounds) for k in range(3))
    parts = [_solids(mesh, palette) for mesh in meshes]
    triangles = [t for solid, _ in parts for t in solid] + [t for _, lamps in parts for t in lamps]
    grid = Grid(triangles, (lo, hi), RANGE)
    for mesh in meshes:
        mesh.corner_attributes[NAME] = ("FLOAT2", _corners(mesh, grid))
    picture = _ground((lo, hi), grid) if ground else None
    if picture:
        meshes[0].extras["ground"] = picture
    return meshes
