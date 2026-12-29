"""Tall buildings for downtown: Art Deco setback towers, glass curtain-wall offices, brick apartment
blocks with fire escapes and water towers, and hotels with marquees, blade signs and flags.

Windows are cheaper here than on the low buildings (hundreds per tower): deco towers use one deep
slot per bay with glass and spandrel panels inside, offices a curtain wall of glass panels, and
apartments simple punched windows, with full sills and lintels on the street front only.
"""

import math
from contextlib import nullcontext

from . import decks, letters, parts, roofs, shapes
from .building import SIDES, Building
from .mesh import m_translate
from .shapes import box_between as cube

IRON = "iron_black"


def lamp_line(k, x0, x1, y0, y1, z):
    """A slim line of floodlights round the foot of walls (x0 to x1, y0 to y1). Put the walls inside k.floodlit()."""
    out, high = 0.1, 0.16
    for lo, hi, back in (((x0, y0 - out, z), (x1, y0, z + high), "+y"), ((x0, y1, z), (x1, y1 + out, z + high), "-y"),
                         ((x0 - out, y0, z), (x0, y1, z + high), "+x"), ((x1, y0, z), (x1 + out, y1, z + high), "-x")):
        k.put(cube(lo, hi, 0.0, (back,)), "flood_lamp")


def flood_breaks(foot, reach):
    """Where floodlit walls need corners, because the light on them does not fade evenly (kit/shade.py)."""
    return tuple(foot + reach * t for t in (0.18, 0.45, 1.0))


def upright(k, x0, x1, out, z0, z1, swatch, breaks=()):
    """A pier or a post on a wall, in lengths from break to break."""
    ends = [z0] + [z for z in breaks if z0 + 0.2 < z < z1 - 0.2] + [z1]
    for a, b in zip(ends, ends[1:]):
        k.put(cube((x0, -out, a), (x1, 0.0, b), 0.0, ("+y",) + (() if a == z0 else ("-z",)) + (() if b == z1 else ("+z",))), swatch)


def simple_window(k, x0, x1, z0, z1, seed, *, recess=0.16, frame="wood_white", reveal="brick_red", sill=None):
    """A light punched window: reveals, glass, a frame top and bottom, a meeting rail and a plain sill."""
    k.put(shapes.reveal(x0, x1, z0, z1, recess, parts.WALL_FRAME, "lrtb"), reveal)
    k.glass(x0, x1, z0, z1, recess, seed)
    with k.b.using(swatch=frame):
        k.b.add(cube((x0, recess - 0.04, z1 - 0.07), (x1, recess, z1), 0.0, ("+y", "+z", "-x", "+x")))
        k.b.add(cube((x0, recess - 0.04, z0), (x1, recess, z0 + 0.09), 0.0, ("+y", "-z", "-x", "+x")))
        zm = (z0 + z1) / 2.0
        k.b.add(cube((x0, recess - 0.035, zm - 0.025), (x1, recess, zm + 0.025), 0.0, ("+y", "-x", "+x")))
    if sill:
        k.put(cube((x0 - 0.06, -0.08, z0 - 0.07), (x1 + 0.06, 0.0, z0), 0.0, ("+y",)), sill)


def slots(B, block, side, z0, z1, bays, slot_w, storey, seeds, *, reveal, spandrel, mullion="steel", pier=None, recess=0.3, breaks=(), hall=False):
    """Deco vertical slots: one deep recess per bay from z0 to z1, glass and spandrel panels inside
    floor by floor, a mullion down the middle, and projecting piers between the slots. seeds: who sits
    behind which window (Building.tenants). hall: the top floor is one lit hall."""
    k = B.k
    u0, u1 = block.span(side)
    floors = int(round((z1 - z0) / storey))
    with B.facade(block, side):
        for c in range(bays):
            xc = u0 + (u1 - u0) * (c + 0.5) / bays
            a, b = xc - slot_w / 2.0, xc + slot_w / 2.0
            if shapes.COARSE == 2:
                k.put(shapes.wall(a, b, z0, z1, ((0.0, -0.01, 0.0), (1.0, 0.0, 0.0), (0.0, 0.0, 1.0)), breaks_v=breaks), spandrel)
            else:
                k.put(shapes.reveal(a, b, z0, z1, recess, parts.WALL_FRAME, "lrtb"), reveal)
            for f in range(floors):
                fz = z0 + f * storey
                if shapes.COARSE != 2:
                    k.put(shapes.quad((a, recess, fz), (b, recess, fz), (b, recess, fz + 0.95), (a, recess, fz + 0.95)), spandrel)
                with k.panes("glass_hall" if hall and f == floors - 1 else k.pane):
                    k.glass(a, b, fz + 0.95, fz + storey, recess, seeds(side, f, c))
            k.put(cube((xc - 0.03, recess - 0.06, z0), (xc + 0.03, recess, z1), 0.0, ("+y", "-z", "+z")), mullion)
            if pier and c < bays - 1:
                xp = u0 + (u1 - u0) * (c + 1) / bays
                upright(k, xp - 0.24, xp + 0.24, 0.2, z0 - 0.2, z1 + 0.35, pier, breaks)
        if pier:  # stronger ones at the corners
            for x in (u0, u1):
                upright(k, max(u0, x - 0.4) - 0.12 * (x == u0), min(u1, x + 0.4) + 0.12 * (x == u1), 0.12, z0 - 0.4, z1 + 0.4, pier, breaks)


def panels(block, side, wide):
    """How many panes of a curtain wall lie side by side."""
    u0, u1 = block.span(side)
    return max(1, int(round((u1 - u0) / wide)))


def curtain(B, block, side, z0, z1, storey, panel, seeds, *, spandrel="glass_spandrel", band=0.9, mullion="steel", parapet=0.9, plant=()):
    """A curtain wall on one side: per floor a spandrel band and a row of glass panels, with
    mullions and transoms standing proud. It is the wall itself (the block draws no wall here).
    seeds: who sits behind which pane (Building.tenants). plant: floors for machines, with louvres and a ledge
    that catches snow."""
    k = B.k
    u0, u1 = block.span(side)
    n = panels(block, side, panel)
    floors = int(round((z1 - z0) / storey))
    with B.facade(block, side):
        if shapes.COARSE == 2:
            k.put(shapes.quad((u0, 0.0, z0), (u1, 0.0, z0), (u1, 0.0, z1 + parapet), (u0, 0.0, z1 + parapet)), spandrel)
            for f in range(floors):
                if f in plant:
                    _louvres(k, u0, u1, z0 + f * storey, storey, mullion, B.iseed + f)
                    continue
                for p in range(n):
                    k.glass(u0 + (u1 - u0) * p / n, u0 + (u1 - u0) * (p + 1) / n, z0 + f * storey + band, z0 + (f + 1) * storey, 0.0, seeds(side, f, p))
            return
        for f in range(floors):
            fz = z0 + f * storey
            high = band
            if f in plant:
                _louvres(k, u0, u1, fz, storey, mullion, B.iseed + f)
                high = storey
            k.put(shapes.quad((u0, 0.0, fz), (u1, 0.0, fz), (u1, 0.0, fz + high), (u0, 0.0, fz + high)), spandrel)
            for p in range(n if f not in plant else 0):
                a = u0 + (u1 - u0) * p / n
                b = u0 + (u1 - u0) * (p + 1) / n
                k.glass(a, b, fz + band, fz + storey, 0.0, seeds(side, f, p))
            k.put(cube((u0, -0.07, fz + band - 0.04), (u1, 0.0, fz + band + 0.04), 0.0, ("+y", "-x", "+x")), mullion)
            # A strip behind the joint of this floor's band with the panes below, where hairlines could show.
            k.put(shapes.quad((u0, 0.05, fz - 0.06), (u1, 0.05, fz - 0.06), (u1, 0.05, fz + 0.06), (u0, 0.05, fz + 0.06)), spandrel)
        k.put(shapes.quad((u0, 0.05, z1 - 0.06), (u1, 0.05, z1 - 0.06), (u1, 0.05, z1 + 0.06), (u0, 0.05, z1 + 0.06)), spandrel)
        for p in range(n + 1):
            x = u0 + (u1 - u0) * p / n
            k.put(cube((x - 0.05, -0.1, z0), (x + 0.05, 0.0, z1), 0.0, ("+y", "-z")), mullion)
        if parapet:
            k.put(shapes.quad((u0, 0.0, z1), (u1, 0.0, z1), (u1, 0.0, z1 + parapet), (u0, 0.0, z1 + parapet)), spandrel)
        k.put(cube((u0 - 0.02, -0.12, z1 - 0.3), (u1 + 0.02, 0.0, z1), 0.0, ("+y",)), mullion)


def _louvres(k, u0, u1, z, storey, frame, seed):
    """A floor full of machines: dark slats from corner to corner between two ledges, and snow on those."""
    k.put(shapes.quad((u0, -0.105, z + 0.3), (u1, -0.105, z + 0.3), (u1, -0.105, z + storey - 0.1), (u0, -0.105, z + storey - 0.1)), "roof_slate")
    for i in range(int((storey - 0.7) / 0.32)):
        k.put(cube((u0, -0.14, z + 0.5 + 0.32 * i), (u1, -0.105, z + 0.56 + 0.32 * i), 0.0, ("+y", "-x", "+x")), frame)
    for low in (z, z + storey - 0.1):
        k.put(cube((u0 - 0.15, -0.15, low), (u1 + 0.15, 0.0, low + 0.3), 0.0, ("+y",)), frame, keep=True)
        k.snow(shapes.snow_sill(u0 - 0.14, u1 + 0.14, 0.0, -0.15, low + 0.3, 0.1, droop=0.05, seed=seed, sides=4, step=0.8))


def _crown(B, x0, x1, y0, y1, z, *, stone, gold):
    """The top of a deco tower: steps that grow smaller, with metal fins, a line of lamps along the foot of each and
    snow on their edges, and a spire."""
    k = B.k
    x, y = 0.5 * (x0 + x1), 0.5 * (y0 + y1)
    half = 0.5 * min(x1 - x0, y1 - y0)
    count = 3 if half < 3.0 else 4 if half < 5.0 else 5
    foot = z
    for i in range(count):
        inset = 0.3 + (half - 1.3) * i / (count - 1.0) * 0.92
        a, b, c, d = x0 + inset, x1 - inset, y0 + inset, y1 - inset
        high = (3.0 + 1.35 * half) * (1.55 - i / (count - 1.0)) / (1.05 * count)
        with k.floodlit(foot, 1.6 * high):  # a line of lamps at the foot of every step
            k.put(cube((a, c, foot), (b, d, foot + high), 0.03, ("-z",)), gold if i == count - 1 else stone)
            for side in range(4):
                u0, u1, face = ((a, b, c), (c, d, b), (a, b, d), (c, d, a))[side]
                fins = max(1, int((u1 - u0) / 1.9))
                for n in range(fins if i < count - 1 else 0):
                    u = u0 + (u1 - u0) * (n + 0.5) / fins
                    s = -1.0 if side in (0, 3) else 1.0
                    lo, hi = sorted((face, face + 0.26 * s))
                    tall = foot + high + (0.55 if n * 2 + 1 == fins else 0.25)
                    k.put(cube((u - 0.13, lo, foot), (u + 0.13, hi, tall), 0.02) if side in (0, 2) else cube((lo, u - 0.13, foot), (hi, u + 0.13, tall), 0.02), gold)
        lamp_line(k, a, b, c, d, foot + 0.1)
        foot += high
        inner = 0.3 + (half - 1.3) * (i + 1) / (count - 1.0) * 0.92
        above = (lambda px, py, i=inner: x0 + i + 0.3 < px < x1 - i - 0.3 and y0 + i + 0.3 < py < y1 - i - 0.3) if i < count - 1 else None
        k.snow(shapes.snow_field(a - 0.05, b + 0.05, c - 0.05, d + 0.05, foot, 0.12, cell=0.45, seed=B.iseed + i, skip=above))
    with k.floodlit(foot, 10.0):
        k.put(shapes.lathe([(0.55, 0.0), (0.45, 3.0), (0.06, 9.0), (0.0, 9.1)], 8, (x, y, foot), smooth=False), gold)
    roofs.beacon(k, x, y, foot + 9.15)


def deco_tower(spec, palette):
    B = Building(spec, palette)
    k = B.k
    k.pane = "glass_office"
    w, d = spec["w"], spec["d"]
    base_c = B.colour("base", "limestone")
    brick = B.colour("wall", "brick_buff")
    trim = B.colour("trim", "terracotta")
    crown_c = B.colour("crown", "copper_green")
    gold = B.colour("gold", "gold_trim")
    storey = 3.4
    base_top = 13.0
    stages = spec.get("stages", [10, 4, 3])
    x0, x1, y0, y1 = -w / 2.0, w / 2.0, -d / 2.0, d / 2.0
    # Base: limestone with a tall portal and punched windows.
    base = B.block(x0, x1, y0, y1, 0.0, base_top, base_c)
    base.hole("front", -2.2, 2.2, 0.0, 8.4)
    punched = []
    for side in ("front", "right", "back", "left"):
        u0, u1 = base.span(side)
        bays = max(2, int((u1 - u0) / 3.2))
        for c in range(bays):
            xc = u0 + (u1 - u0) * (c + 0.5) / bays
            if side == "front" and abs(xc) < 3.4:
                continue
            for z0, z1 in ((1.2, 4.2), (5.6, 8.2), (9.6, 12.0)):
                base.hole(side, xc - 0.75, xc + 0.75, z0, z1)
                punched.append((side, (xc - 0.75, xc + 0.75, z0, z1)))
    B.walls(base)
    with B.facade(base, "front"):
        k.put(shapes.reveal(-2.2, 2.2, 0.0, 8.4, 0.9, parts.WALL_FRAME, "lrt"), base_c)
        with k.b.at(m_translate((0.0, 0.65, 0.0))):  # three doors between stone piers, deep in the portal
            for i, (a, b) in enumerate(((-2.2, -0.75), (-0.75, 0.75), (0.75, 2.2))):
                parts.door(k, a + 0.1, b - 0.1, 0.0, 3.0, colour=gold, wall=base_c, recess=0.25, glazed=True, seeds=(B.window_seed(),),
                           step=False, wreath_on=(i == 1))
            for a, b in ((-2.2, -2.1), (-0.85, -0.65), (0.65, 0.85), (2.1, 2.2)):
                k.put(cube((a, 0.0, 0.0), (b, 0.25, 3.0), 0.0, ("+y", "-z", "+z")), base_c)
        k.put(cube((-2.2, 0.6, 3.0), (2.2, 0.9, 3.4), 0.0, ("+y", "-x", "+x")), gold)
        with k.panes("glass_hall"):
            parts.glazed_grid(k, -2.2, 2.2, 3.4, 8.4, 4, 3, 0.9, B.window_seed(), gold)
        k.put(cube((-2.6, -0.25, 8.4), (2.6, 0.0, 9.0), 0.015, ("+y",)), trim)
        k.puts(letters.text_pieces(spec.get("sign", "1929"), 0.0, 8.5, 0.4, depth=0.03, y_face=-0.25), gold)
        k.snow(shapes.snow_sill(-2.58, 2.58, 0.0, -0.26, 9.0, 0.06, droop=0.03, seed=B.iseed + 1, sides=4, step=0.42))
    for side, rect in punched:
        with B.facade(base, side):
            simple_window(k, *rect, B.window_seed(), recess=0.22, frame=gold, reveal=base_c, sill=base_c)
    for side in ("front", "right", "back", "left"):
        u0, u1 = base.span(side)
        with B.facade(base, side):
            parts.band(k, u0 - 0.1, u1 + 0.1, base_top - 0.6, 0.6, 0.14, trim)
    # Shaft stages with setbacks; each roof edge carries snow.
    z = base_top
    inset = 0.0
    for n, floors in enumerate(stages):
        z1 = z + floors * storey
        bx0, bx1, by0, by1 = x0 + inset, x1 - inset, y0 + inset, y1 - inset
        blk = B.block(bx0, bx1, by0, by1, z, z1 + 0.6, brick)
        bays = max(2, int((bx1 - bx0) / 2.6))
        for side in ("front", "right", "back", "left"):
            u0, u1 = blk.span(side)
            for c in range(bays):
                xc = u0 + (u1 - u0) * (c + 0.5) / bays
                blk.hole(side, xc - 0.65, xc + 0.65, z + 0.4, z1 - 0.4)
        lit = n > 0  # lamps on every step shine up the walls above it, most of all at the top
        reach = 11.0 if n == len(stages) - 1 else 6.0
        breaks = flood_breaks(z, reach) if lit else ()
        seeds = B.tenants({side: bays for side in SIDES}, floors)
        with k.floodlit(z, reach) if lit else nullcontext():
            B.walls(blk, breaks)
            for side in ("front", "right", "back", "left"):
                slots(B, blk, side, z + 0.4, z1 - 0.4, bays, 1.3, (z1 - z - 0.8) / floors, seeds, reveal=brick, spandrel=trim, pier=brick, breaks=breaks,
                      hall=n == len(stages) - 1)
                u0, u1 = blk.span(side)
                with B.facade(blk, side):
                    parts.band(k, u0 - 0.06, u1 + 0.06, z1 + 0.25, 0.35, 0.12, trim)
        if lit:
            lamp_line(k, bx0, bx1, by0, by1, z)
        next_inset = inset + (2.2 if n < len(stages) - 1 else 0.0)
        if n < len(stages) - 1:
            above = (x0 + next_inset, x1 - next_inset, y0 + next_inset, y1 - next_inset)
            stands = decks.terrace(B, (bx0 + 0.3, bx1 - 0.3, by0 + 0.3, by1 - 0.3), above, z1)
            roofs.flat_roof(k, bx0, bx1, by0, by1, z1, z1 + 0.6, wall=brick, coping=trim, thick=0.3, blocks=stands,
                            seed=B.iseed + n)
        z = z1 + 0.6
        inset = next_inset
    # Crown: stepped fins round a lantern, a gold band and a spire.
    cx0, cx1, cy0, cy1 = x0 + inset, x1 - inset, y0 + inset, y1 - inset
    top = z
    k.put(shapes.quad((cx0, cy0, top), (cx1, cy0, top), (cx1, cy1, top), (cx0, cy1, top)), trim)
    roofs.snow_ring(k, cx0, cx1, cy0, cy1, top, 0.3, B.iseed + 15)
    _crown(B, cx0, cx1, cy0, cy1, top, stone=crown_c, gold=gold)
    return B.finish()


def _office_roof(B, kind, x0, x1, y0, y1, z, *, wall, frame):
    """What stands on the flat roof of an office building: the machines at the back, and in front of them a garden, a
    winter garden or a landing pad. Gives back the footprints."""
    k, w = B.k, x1 - x0
    if kind == "pad":
        room = decks.plant_room(B, x1 - 5.6, x1 - 1.4, y1 - 6.6, y1 - 1.6, z, 3.4, wall=wall, trim=frame)
        stands = [room, decks.landing_pad(k, x0 + 5.6, y0 + 5.4, z, 4.2)]
        towers = (x0 + 2.8, x0 + 6.2)
    else:
        room = decks.plant_room(B, x0 + 1.6, x0 + 0.5 * w, y1 - 5.4, y1 - 1.6, z, 3.4, wall=wall, trim=frame)
        towers = (x0 + 0.5 * w + 2.4, x0 + 0.5 * w + 5.6)
        if kind == "garden":
            stands = [room, decks.garden(k, x0 + 2.0, x0 + 9.2, y0 + 1.8, y0 + 7.6, z, B.iseed + 31), decks.glasshouse(B, x1 - 7.4, x1 - 2.4, y0 + 2.0, y0 + 6.0, z, 1.0, 1.7, frame=frame, foot=wall)]
            stands += [decks.bare_tree(k, x1 - 9.4, y0 + 2.4 + 3.6 * i, z, 1.15, B.iseed + 41 + i) for i in range(2)]
        else:
            stands = [room, decks.glasshouse(B, x0 + 2.2, x0 + 12.4, y0 + 1.8, y0 + 7.0, z, 2.2, 1.9, frame=frame, foot=wall), decks.garden(k, x1 - 7.6, x1 - 1.8, y0 + 1.8, y0 + 6.8, z, B.iseed + 31, firs=3)]
    stands += [decks.cooling_tower(k, x, y1 - 3.3, z, seed=B.iseed + 51 + n) for n, x in enumerate(towers)]
    top = z + 3.56
    roofs.antenna(k, room[1] - 0.7, room[3] - 0.7, top, height=5.5)
    roofs.antenna(k, room[0] + 0.8, room[2] + 0.6, top, height=3.5)
    roofs.beacon(k, room[1] - 0.7, room[3] - 0.7, top + 5.6)
    return stands


def office_tower(spec, palette):
    B = Building(spec, palette)
    k = B.k
    k.pane = "glass_office"
    w, d = spec["w"], spec["d"]
    floors = spec.get("floors", 14)
    storey = 3.6
    spandrel = B.colour("spandrel", "glass_spandrel")
    mullion = B.colour("mullion", "steel")
    stone = B.colour("base", "granite")
    band = spec.get("band", 0.9)
    x0, x1, y0, y1 = -w / 2.0, w / 2.0, -d / 2.0, d / 2.0
    podium = spec.get("podium")
    lobby_h = 7.0
    if podium:
        px0, px1, py0, py1 = x0 - podium, x1 + podium, y0 - podium, y1 + podium
        pod = B.block(px0, px1, py0, py1, 0.0, 15.6, stone)  # up to the top of its parapet
        pod.hole("front", -3.0, 3.0, 0.0, 5.0)
        rects = []
        for side in ("front", "right", "back", "left"):
            u0, u1 = pod.span(side)
            bays = int((u1 - u0) / 3.0)
            for c in range(bays):
                xc = u0 + (u1 - u0) * (c + 0.5) / bays
                for z0, z1 in ((6.0, 8.6), (9.6, 12.2)):
                    pod.hole(side, xc - 0.9, xc + 0.9, z0, z1)
                    rects.append((side, (xc - 0.9, xc + 0.9, z0, z1)))
                if side != "front" or abs(xc) > 3.6:
                    pod.hole(side, xc - 1.1, xc + 1.1, 0.6, 4.4)
                    rects.append((side, (xc - 1.1, xc + 1.1, 0.6, 4.4)))
        B.walls(pod)
        for side, rect in rects:
            with B.facade(pod, side):
                simple_window(k, *rect, B.window_seed(), recess=0.25, frame=mullion, reveal=stone, sill=stone)
        with B.facade(pod, "front"):
            k.put(shapes.reveal(-3.0, 3.0, 0.0, 5.0, 1.2, parts.WALL_FRAME, "lrt"), stone)
            with k.panes("glass_hall"):
                parts.glazed_grid(k, -3.0, 3.0, 0.0, 5.0, 4, 2, 1.2, B.window_seed(), mullion, bar=0.1)
            k.put(cube((-3.4, -1.6, 5.0), (3.4, 0.0, 5.4), 0.02, ("+y",)), mullion)
            k.puts(letters.text_pieces(spec.get("sign", "TOWER ONE"), 0.0, 5.45, 0.42, depth=0.04, y_face=-0.2), "gold_trim")
            k.snow(shapes.snow_field(-3.38, 3.38, -1.58, -0.02, 5.4, 0.1, cell=0.35, seed=B.iseed + 3, edges={"+y": "wall"}))
        stands = decks.terrace(B, (px0 + 0.3, px1 - 0.3, py0 + 0.3, py1 - 0.3), (x0, x1, y0, y1), 15.0)
        roofs.flat_roof(k, px0, px1, py0, py1, 15.0, 15.6, wall=stone, coping=stone, thick=0.3, blocks=stands, seed=B.iseed + 1)
        z_start = 15.6
    else:
        # Lobby: a glass box set back under the tower, with columns on the facade line.
        set_back = 1.4
        lob = B.block(x0 + set_back, x1 - set_back, y0 + set_back, y1 - set_back, 0.0, lobby_h, stone)
        for side in ("front", "right", "back", "left"):
            u0, u1 = lob.span(side)
            lob.hole(side, u0 + 0.4, u1 - 0.4, 0.05, lobby_h - 0.5)
        B.walls(lob)
        for side in ("front", "right", "back", "left"):
            u0, u1 = lob.span(side)
            with B.facade(lob, side):
                k.put(shapes.reveal(u0 + 0.4, u1 - 0.4, 0.05, lobby_h - 0.5, 0.1, parts.WALL_FRAME), stone)
                with k.panes("glass_hall"):
                    parts.glazed_grid(k, u0 + 0.4, u1 - 0.4, 0.05, lobby_h - 0.5, int((u1 - u0 - 0.8) / 1.6), 1, 0.1, B.window_seed(), mullion)
        for side_x in (x0 + 0.5, x1 - 0.5):
            for side_y in (y0 + 0.5, y1 - 0.5):
                k.put(shapes.cylinder((side_x, side_y, 0.0), 0.45, lobby_h, segments=12, caps=(None, None)), stone)
        for i in range(1, 4):
            xc = x0 + w * i / 4
            k.put(shapes.cylinder((xc, y0 + 0.5, 0.0), 0.45, lobby_h, segments=12, caps=(None, None)), stone)
        k.put(shapes.quad((x0, y0, lobby_h), (x0, y1, lobby_h), (x1, y1, lobby_h), (x1, y0, lobby_h)), stone)
        with B.facade(lob, "front"):
            k.put(cube((-2.0, -2.2, 4.2), (2.0, 0.0, 4.5), 0.02), mullion)
            k.snow(shapes.snow_field(-1.98, 1.98, -2.18, -0.02, 4.5, 0.1, cell=0.35, seed=B.iseed + 3, edges={"+y": "wall"}))
        z_start = lobby_h
    tower = B.block(x0, x1, y0, y1, z_start, z_start + floors * storey, "glass_spandrel")
    panel = spec.get("panel", 1.6)
    seeds = B.tenants({side: panels(tower, side, panel) for side in SIDES}, floors)
    for side in ("front", "right", "back", "left"):
        curtain(B, tower, side, z_start, z_start + floors * storey, storey, panel, seeds, spandrel=spandrel, band=band, mullion=mullion, plant=(floors // 2,))
    z_roof = z_start + floors * storey
    blocks = _office_roof(B, spec["roof"], x0, x1, y0, y1, z_roof, wall=stone, frame=mullion)
    k.put(cube((x0, y0, z_roof - 0.02), (x1, y1, z_roof), 0.0, ("-z",)), "tar_black")
    roofs.flat_roof(k, x0, x1, y0, y1, z_roof, z_roof + 0.9, wall=mullion, coping=mullion, thick=0.2, blocks=blocks, seed=B.iseed + 9)
    return B.finish()


def apartment(spec, palette, hotel=False):
    B = Building(spec, palette)
    k = B.k
    w, d = spec["w"], spec["d"]
    floors = spec.get("floors", 7)
    wall = B.colour("wall", "brick_red")
    stone = B.colour("stone", "limestone")
    sash = B.colour("sash", "wood_white")
    cornice_c = B.colour("cornice", "brownstone_dark")
    x0, x1, y0, y1 = -w / 2.0, w / 2.0, -d / 2.0, d / 2.0
    base_floors = 2 if hotel else 1
    storey = 3.1
    ground = 4.0
    base_top = ground + storey * (base_floors - 1)
    z_top = base_top + storey * (floors - base_floors + 1) - 0.4
    z_par = z_top + 0.46
    base = B.block(x0, x1, y0, y1, 0.0, base_top, stone)
    main = B.block(x0, x1, y0, y1, base_top, z_par, wall)
    bays = spec.get("bays", 5)
    door_w = 2.2 if hotel else 1.6
    base.hole("front", -door_w / 2.0, door_w / 2.0, 0.05, 3.2)
    ground_rects = []
    for side in ("front", "right", "back", "left"):
        u0, u1 = base.span(side)
        n = bays if side in ("front", "back") else max(2, int((u1 - u0) / 3.2))
        for c in range(n):
            xc = u0 + (u1 - u0) * (c + 0.5) / n
            if side == "front" and abs(xc) < door_w / 2.0 + 0.8:
                continue
            for f in range(base_floors):
                z0 = 1.0 if f == 0 else ground + 0.7 + (f - 1) * storey
                rect = (xc - 0.75, xc + 0.75, z0, z0 + (2.2 if f == 0 else 1.9))
                base.hole(side, *rect)
                ground_rects.append((side, rect))
    rects = []
    floor_zs = [base_top + storey * f for f in range(floors - base_floors + 1)]
    for side in ("front", "right", "back", "left"):
        u0, u1 = main.span(side)
        n = bays if side in ("front", "back") else max(2, int((u1 - u0) / 3.2))
        for c in range(n):
            xc = u0 + (u1 - u0) * (c + 0.5) / n
            for fz in floor_zs:
                rect = (xc - 0.6, xc + 0.6, fz + 0.75, fz + 2.55)
                main.hole(side, *rect)
                rects.append((side, rect))
    B.walls(base)
    B.walls(main)
    for side, rect in ground_rects:
        with B.facade(base, side), k.panes("glass_hall" if hotel else k.pane):
            simple_window(k, *rect, B.window_seed(), recess=0.22, frame=sash, reveal=stone, sill=stone)
    for side, rect in rects:
        with B.facade(main, side):
            if side == "front" and rect[3] > base_top + 2.0 * storey:
                simple_window(k, *rect, B.window_seed(), recess=0.18, frame=sash, reveal=wall, sill=stone)
                k.put(cube((rect[0] - 0.1, -0.05, rect[3]), (rect[1] + 0.1, 0.0, rect[3] + 0.2), 0.0, ("+y",)), stone)
                k.snow(shapes.snow_sill(rect[0] - 0.05, rect[1] + 0.05, 0.0, -0.09, rect[2], 0.045, droop=0.02,
                                        seed=B.iseed + int(rect[2] * 10 + rect[0]), sides=4, step=0.45))
            elif side == "front":
                parts.window(k, *rect, B.window_seed(), recess=0.18, bars="2/2", sash_swatch=sash, reveal=wall, sill_swatch=stone,
                             lintel=spec.get("lintel", "flat"), lintel_swatch=stone, sill_kind="plain")
            else:
                simple_window(k, *rect, B.window_seed(), recess=0.16, frame=sash, reveal=wall, sill=stone)
    with B.facade(base, "front"):
        parts.door(k, -door_w / 2.0, door_w / 2.0, 0.05, 3.2, colour=B.colour("door", "bronze"), wall=stone, recess=0.35, leaves=2,
                   glazed=True, seeds=(B.window_seed(), B.window_seed()), transom=B.window_seed(), transom_h=0.5, step=True,
                   step_swatch=stone, wreath_on=True, lanterns=True)
        u0, u1 = base.span("front")
        parts.band(k, u0 - 0.06, u1 + 0.06, base_top - 0.3, 0.3, 0.12, cornice_c if hotel else stone)
        # Entrance canopy with the building's name on its front edge.
        reach = 3.6 if hotel else 2.4
        cw = door_w / 2.0 + (1.2 if hotel else 0.6)
        cz = 3.45
        k.put(cube((-cw, -reach, cz), (cw, 0.0, cz + 0.45), 0.03, ("+y",)), B.colour("canopy", "pine_green"))
        k.puts(letters.text_pieces(spec.get("sign", "THE ALDEN"), 0.0, cz + 0.08, 0.28, depth=0.03, y_face=-reach), "gold_trim")
        for sx in (-cw + 0.1, cw - 0.1):
            k.put(shapes.cylinder((sx, -reach + 0.15, 0.0), 0.05, cz, segments=6, caps=(None, None)), "gold_trim")
        if hotel:
            bulbs = int(2 * cw / 0.3)
            for i in range(bulbs + 1):
                parts.bulb(k, -cw + 2 * cw * i / bulbs, -reach - 0.04, cz + 0.03, i, (0.05, 0.05, 0.05), "bulb_warm")
        k.snow(shapes.snow_field(-cw + 0.03, cw - 0.03, -reach + 0.03, -0.03, cz + 0.45, 0.12, cell=0.35, seed=B.iseed + 3, edges={"+y": "wall"}))
        k.icicles(-cw + 0.15, cw - 0.15, -reach + 0.02, cz, 7, 0.26, B.iseed + 4)
    if spec.get("fire_escapes", 1):
        with B.facade(main, "front"):
            u0, u1 = main.span("front")
            for i in range(spec.get("fire_escapes", 1)):
                c = bays - 1 - i * (bays - 1)
                xc = u0 + (u1 - u0) * (c + 0.5) / bays
                parts.fire_escape(k, xc - 1.35, xc + 1.35, [fz + 0.6 for fz in floor_zs[1:]], B.iseed + 30 + i, depth=0.9)
    if hotel:
        with B.facade(main, "front"):
            u0, u1 = main.span("front")
            parts.blade_sign(k, u1 - 0.4, base_top + 1.0, spec.get("blade", "HOTEL"), board=B.colour("blade", "awning_red"),
                             letters_swatch="bulb_warm", out=1.0, seed=B.iseed + 9)
            for i, colour in enumerate(spec.get("flags", ["awning_red", "awning_green", "awning_blue"])):
                fx = -1.6 + 1.6 * i
                k.put(shapes.tube([(fx, -0.05, base_top + 0.6), (fx, -1.7, base_top + 1.7)], 0.025, segments=4), "gold_trim")
                k.put(cube((fx - 0.015, -1.6, base_top + 0.75), (fx + 0.015, -0.9, base_top + 1.6), 0.0), colour)
    B.cornice(main, z_top, sides="all", profile="crown", swatch=cornice_c, brackets=1.4 if spec.get("brackets", True) else 0.0,
              icicles=8, bracket_sides=("front",))
    blocks = []
    if spec.get("water_tower", True):
        blocks.append(roofs.water_tower(k, x1 - 3.0, y1 - 3.2, z_top + 0.05, seed=B.iseed + 5))
    blocks.append(roofs.bulkhead(k, x0 + 1.5, x0 + 4.0, 0.5, 3.0, z_top, 2.6, swatch=wall, seed=B.iseed + 6))
    blocks.append(roofs.chimney(k, x0 + 0.7, y1 - 1.5, 0.8, 1.0, z_top, z_par + 1.4, swatch=wall, cap=stone, seed=B.iseed + 7))
    # A terrace for the people who live here, and what heats the house.
    front = y0 + (3.0 if hotel else 1.4)
    blocks.append(decks.garden(k, x1 - 0.42 * w, x1 - 1.4, front, front + 4.6, z_top, B.iseed + 41, firs=3))
    blocks.append(decks.cooling_tower(k, x0 + 0.46 * w, y1 - 2.4, z_top, seed=B.iseed + 42) if hotel else roofs.ac_unit(k, x0 + 0.46 * w, y1 - 2.2, z_top, w=1.5, d=1.2, h=1.0, seed=B.iseed + 42))
    if hotel:
        text = spec.get("roof_sign", "HOTEL")
        hgt = 1.1
        tw = letters.text_width(text, hgt) + 0.8
        yy = y0 + 2.0
        for px in (-tw / 2.0 + 0.4, tw / 2.0 - 0.4):
            k.put(cube((px - 0.06, yy, z_top), (px + 0.06, yy + 0.12, z_top + 2.2), 0.0), IRON)
            k.lamplit(px, yy, z_top + 2.8, 6.0, 0.7)
        k.put(cube((-tw / 2.0, yy - 0.04, z_top + 2.2), (tw / 2.0, yy + 0.08, z_top + 2.3), 0.0), IRON)
        k.puts(letters.text_pieces(text, 0.0, z_top + 2.3, hgt, depth=0.08, y_face=yy, back=True), "bulb_warm")
        blocks.append((-tw / 2.0, tw / 2.0, yy - 0.1, yy + 0.2))
    roofs.flat_roof(k, x0, x1, y0, y1, z_top, z_par, wall=wall, coping=stone, blocks=blocks, seed=B.iseed, coping_sides="")
    return B.finish()


def hotel(spec, palette):
    return apartment(spec, palette, hotel=True)
