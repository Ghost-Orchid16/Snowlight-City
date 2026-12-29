"""The light sources of a model, listed once by the kit (look steps 11 and 12).

The browser lights the snow round street lamps, lit shop windows and strings of bulbs without one real
lamp of its own (src/world/lamps.ts). For that it has to know where light comes from. Nobody writes that
down by hand: find() looks for the colours that glow and the panes that are lit (blender/palette.json,
"surfaces": `glow`, `lit`), and puts what belongs together into one source.

`lights` in the object's extras is a list of sources, in the model's own space (Blender's axes, metres):
- kind   "lamp" (a globe or lantern), "bulbs" (a cluster of small ones), "sign" (the slim lamp over a sign
         board), "board" (a sign lit from inside), or what lies behind a lit window: "home", "shop",
         "cafe"... ("upstairs": the higher windows of a front, taken together)
- at     its middle
- power  how much light it gives; the globe of a street lamp is about 1
- colour lamps and bulbs: three numbers from 0 to 1 (linear light)
- half   windows and signs: half their width, the light comes from all along it
- tall   windows near the ground: half their height, for the shaft of light that falls out of them
- way    windows and lamps under a roof: where they shine; without it, all round
"""

import math

from .shade import is_lit

LAMP_REACH = 0.5  # metres: glowing faces nearer than this to a lamp's middle belong to it
BULB_REACH = 1.3  # the same for strings of bulbs
LOW = 4.2  # metres: windows below this light the ground one by one, those above it together
WIDEST = 4.4  # metres of window that one source stands for
SHARES = {"home": 0.4, "plain": 0.22, "office": 0.5, "cafe": 0.85, "hall": 0.8, "stained": 0.7, "shop": 1.0, "garden": 0.8, "lantern": 0.22, "board": 0.5}  # light per square metre
MOST = 28  # sources a model may have; the weakest go first
SIGN_LAMP = "sign_lamp"  # the colour of the lamps over sign boards
LIT_BOARD = "sign_lit"  # the colour of boards that are lit from inside
FLOOD_LAMP = "flood_lamp"  # the colour of floodlights. They are no sources: kit/shade.py bakes what they shine on


def _faces(mesh, wanted):
    """(first corner, swatch, middle, normal, area, corners) of the triangles whose swatch is in `wanted`."""
    for t, tri in enumerate(mesh.triangles):
        swatch = mesh.tri_swatch[t]
        if swatch not in wanted:
            continue
        a, b, c = (mesh.positions[i] for i in tri)
        u = [b[k] - a[k] for k in range(3)]
        v = [c[k] - a[k] for k in range(3)]
        n = (u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0])
        size = math.sqrt(n[0] * n[0] + n[1] * n[1] + n[2] * n[2])
        if size > 1e-12:
            yield tri[0], swatch, tuple((a[k] + b[k] + c[k]) / 3.0 for k in range(3)), tuple(x / size for x in n), 0.5 * size, (a, b, c)


def _clusters(faces, reach):
    """Groups of faces: each round a middle that settles where most of its area is."""
    left = sorted(faces, key=lambda f: f[2][2])
    while left:
        middle = left[-1][2]
        for _ in range(4):
            near = [f for f in left if math.dist(f[2], middle) <= reach]
            area = sum(f[4] for f in near)
            middle = tuple(sum(f[2][k] * f[4] for f in near) / area for k in range(3))
        near = [f for f in left if math.dist(f[2], middle) <= reach] or [left[-1]]
        taken = {id(f) for f in near}
        left = [f for f in left if id(f) not in taken]
        yield middle, near


def _lamps(mesh, palette):
    swatches = palette.surfaces["swatches"]
    glowing = {name: s["glow"] for name, s in swatches.items() if s.get("glow") and name in palette.index and name not in (SIGN_LAMP, LIT_BOARD, FLOOD_LAMP)}
    faces = list(_faces(mesh, glowing))
    for kind, reach in (("lamp", LAMP_REACH), ("bulbs", BULB_REACH)):
        for middle, near in _clusters([f for f in faces if (kind == "bulbs") == f[1].startswith("bulb_")], reach):
            light = [sum(palette.linear(f[1])[k] * glowing[f[1]] * f[4] for f in near) for k in range(3)]
            area = sum(f[4] for f in near)
            size = [max(p[k] for f in near for p in f[5]) - min(p[k] for f in near for p in f[5]) for k in range(3)]
            source = {"kind": kind, "at": middle, "power": area ** 0.6, "colour": [c / area for c in light]}
            if kind == "lamp" and size[2] < 0.4 * min(size[0], size[1]):  # a flat lens under the head of a tall lamp
                source["way"] = (0.0, 0.0, -1.0)
            yield source


def _strips(mesh, swatch):
    """Slim things of one colour on a wall, without a back: (their middle (x, y), bottom, top, half the width, the way they look, area)."""
    strips = []  # (corners, faces) of each: what touches belongs together
    for face in _faces(mesh, {swatch}):
        corners, faces = set(face[5]), [face]
        for strip in [s for s in strips if s[0] & corners]:
            strips.remove(strip)
            corners |= strip[0]
            faces += strip[1]
        strips.append((corners, faces))
    for corners, faces in strips:
        area = sum(f[4] for f in faces)
        fx, fy = (sum(f[3][k] * f[4] for f in faces) for k in range(2))  # it has no back, so this looks at the street
        size = math.hypot(fx, fy)
        if size < 1e-6 * area:
            continue  # a box that shines all round, as on the roof of a taxi
        fx, fy = fx / size, fy / size
        across = [-fy * p[0] + fx * p[1] for p in corners]
        out = sum(fx * p[0] + fy * p[1] for p in corners) / len(corners)
        middle, half = 0.5 * (min(across) + max(across)), 0.5 * (max(across) - min(across))
        yield (fx * out - fy * middle, fy * out + fx * middle), min(p[2] for p in corners), max(p[2] for p in corners), half, (fx, fy), area


def _signs(mesh, palette):
    """The slim lamps over sign boards shine down, and back on to the board. Boards that are lit from inside
    shine out and down."""
    for (x, y), low, _, half, (fx, fy), area in _strips(mesh, SIGN_LAMP):
        yield {"kind": "sign", "at": (x, y, low), "power": area ** 0.6, "colour": list(palette.linear(SIGN_LAMP)), "half": half,
               "way": (-0.447 * fx, -0.447 * fy, -0.894)}
    for (x, y), low, high, half, (fx, fy), area in _strips(mesh, LIT_BOARD):
        yield {"kind": "board", "at": (x, y, 0.5 * (low + high)), "power": SHARES["board"] * area, "colour": list(palette.linear(LIT_BOARD)), "half": half,
               "way": (0.8 * fx, 0.8 * fy, -0.6)}


def _windows(mesh, palette):
    surfaces = palette.surfaces
    glass = {name for name, s in surfaces["swatches"].items() if s["pattern"] == "glass"}
    marks = mesh.attributes["_WINDOW"][1] if "_WINDOW" in mesh.attributes else None
    panes = {}
    for first, swatch, middle, normal, area, corners in _faces(mesh, glass):
        seed = marks[first][1] if marks else 0.0
        if marks and marks[first][0] < 0.5 or not is_lit(surfaces, swatch, seed) or abs(normal[2]) > 0.5:
            continue
        way = (round(normal[0], 2), round(normal[1], 2))
        across = [-way[1] * p[0] + way[0] * p[1] for p in corners]
        high = [p[2] for p in corners]
        depth = way[0] * middle[0] + way[1] * middle[1]
        left, right = min(across), max(across)
        count = max(1, int(math.ceil((right - left) / WIDEST)))  # glass along a whole front
        found = panes.setdefault((surfaces["swatches"][swatch].get("behind", "plain"), way), [])
        for i in range(count):
            found.append([left + (right - left) * i / count, left + (right - left) * (i + 1) / count, min(high), max(high), depth, area / count])
    upstairs = {}
    for (kind, way), found in sorted(panes.items()):
        found.sort()
        groups = []
        for pane in found:
            if 0.5 * (pane[2] + pane[3]) > LOW:
                upstairs.setdefault(way, []).append((SHARES[kind] * pane[5], pane))
                continue
            for group in groups:
                beside = pane[0] - group[1] < 0.6 and max(pane[1], group[1]) - group[0] < WIDEST + 0.01
                if beside and pane[2] - group[3] < 0.6 and group[2] - pane[3] < 0.6 and abs(pane[4] - group[4]) < 0.5:
                    total = group[5] + pane[5]
                    group[4] = (group[4] * group[5] + pane[4] * pane[5]) / total
                    group[1], group[2], group[3], group[5] = max(group[1], pane[1]), min(group[2], pane[2]), max(group[3], pane[3]), total
                    break
            else:
                groups.append(list(pane))
        for left, right, foot, head, depth, area in groups:
            yield dict(_window(kind, way, left, right, 0.5 * (foot + head), depth, SHARES[kind] * area), tall=0.5 * (head - foot))
    for way, found in sorted(upstairs.items()):
        light = sum(share for share, _ in found)
        depth = max(pane[4] for _, pane in found)
        left, right = min(pane[0] for _, pane in found), max(pane[1] for _, pane in found)
        count = max(1, int(math.ceil((right - left) / 9.0)))  # a wide front: several side by side
        for i in range(count):
            a, b = left + (right - left) * i / count, left + (right - left) * (i + 1) / count
            yield _window("upstairs", way, a, b, LOW + 1.5, depth, min(0.12 * light / count, 2.0))


def _window(kind, way, left, right, high, depth, power):
    middle = 0.5 * (left + right)
    size = math.hypot(*way) or 1.0
    wx, wy = way[0] / size, way[1] / size
    return {"kind": kind, "at": (wx * depth - wy * middle, wy * depth + wx * middle, high), "power": power, "half": 0.5 * (right - left), "way": (wx, wy, 0.0)}


def find(mesh, palette):
    """The sources of a finished mesh, the strongest first."""
    found = [s for s in list(_lamps(mesh, palette)) + list(_signs(mesh, palette)) + list(_windows(mesh, palette)) if s["power"] > (0.1 if "half" in s else 0.03)]
    found.sort(key=lambda s: -s["power"])
    for source in found[:MOST]:
        source["power"] = round(source["power"], 3)
        source["at"] = [round(v, 3) + 0.0 for v in source["at"]]
        for key in ("colour", "way"):
            if key in source:
                source[key] = [round(v, 3) + 0.0 for v in source[key]]
        for key in ("half", "tall"):
            if key in source:
                source[key] = round(source[key], 3)
    return found[:MOST]


def attach(meshes, palette):
    """Give every mesh its list, in the extras that travel with the model."""
    for mesh in meshes:
        found = find(mesh, palette)
        if found:
            mesh.extras["lights"] = found
    return meshes
