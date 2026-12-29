"""Suburban wood-frame houses: siding over a stone foundation, cased windows with shutters, a door
with a pediment or a porch, side- or front-gable roofs (dormers, a cross-gable wing), an end
chimney, Christmas lights, and a snowy front yard with a shovelled path and a picket fence.
"""

import math

from . import parts, roofs, shapes
from .building import Building
from .mesh import m_rotate, m_translate
from .rowhouses import dormer
from .shapes import box_between as cube

SHUTTER = 0.25  # how wide each shutter is


def _side_windows(block, side, floors_z, count, width, height):
    rects = []
    u0, u1 = block.span(side)
    for f, z0 in enumerate(floors_z):
        for c in range(count):
            xc = u0 + (u1 - u0) * (c + 0.5) / count
            rect = (xc - width / 2.0, xc + width / 2.0, z0, z0 + height)
            block.hole(side, *rect)
            rects.append(rect)
    return rects


def _clear_of_door(xs, door_x, shutter, lanterns):
    """Move the windows outwards until their casings, or their shutters, stand clear of the door's own
    surround, of the lanterns beside it and of each other."""
    reach = 0.6 + shutter  # half a window, its casing and one shutter
    placed = []
    for side in (-1.0, 1.0):
        nearest = 0.82 + (0.24 if lanterns else 0.06) + reach
        for away in sorted(side * (xc - door_x) for xc in xs if side * (xc - door_x) > 0.0):
            away = max(away, nearest)
            placed.append(door_x + side * away)
            nearest = away + 2.0 * reach + 0.06
    return placed


def house(spec, palette):
    B = Building(spec, palette)
    k = B.k
    w, d = spec["w"], spec["d"]
    floors = spec.get("floors", 2)
    siding = B.colour("wall", "paint_white")
    trim = B.colour("trim", "paint_white")
    found = B.colour("base", "granite")
    door_c = B.colour("door", "door_red")
    shutters = B.colours.get("shutters")
    roof_c = B.colour("roof", "shingle_grey")
    bars = spec.get("bars", "6/6")
    roof_kind = spec.get("roof", "side")  # side | front
    pitch = spec.get("pitch", 38.0)
    porch_kind = spec.get("porch", "none")  # none | full | centre
    lights = spec.get("lights")
    x0, x1, y0, y1 = -w / 2.0, w / 2.0, -d / 2.0, d / 2.0
    fb = 0.5
    storey = 2.9
    z_eave = fb + storey * floors
    floors_z = [fb + storey * f for f in range(floors)]
    door_x = spec.get("door_x", 0.0)

    base = B.block(x0, x1, y0, y1, 0.0, fb, found)
    main = B.block(x0, x1, y0, y1, fb, z_eave, siding)
    # Front openings: the door and windows round it, then the upper floors.
    cols = spec.get("columns", 4)
    span = w - 1.2
    xs = [x0 + 0.6 + span * (c + 0.5) / cols for c in range(cols)]
    over_door = [xc for xc in xs if abs(xc - door_x) < 1.0]
    beside = _clear_of_door([xc for xc in xs if xc not in over_door], door_x, SHUTTER if shutters else 0.0, porch_kind == "none")
    front = []
    for f, fz in enumerate(floors_z):
        for xc in sorted(beside + (over_door if f else [])):
            front.append((xc - 0.5, xc + 0.5, fz + 0.8, fz + 2.3))
    if spec.get("wing"):  # no windows where the wing stands
        front = [r for r in front if r[1] < x1 - 3.8 - 0.1]
    door_rect = (door_x - 0.5, door_x + 0.5, fb, fb + 2.15)
    for rect in front + [door_rect]:
        main.hole("front", *rect)
    sides_w = []
    for side in ("left", "right", "back"):
        count = 2 if side != "back" else max(2, cols - 1)
        sides_w.append((side, _side_windows(main, side, floors_z, count, 0.95, 1.4)))
    wing = None
    if spec.get("wing"):
        wx0, wx1 = x1 - 3.8, x1 + 0.0
        wing = B.block(wx0, wx1, y0 - 2.2, y0, fb, z_eave, siding, sides=("front", "right", "left"))
        wbase = B.block(wx0, wx1, y0 - 2.2, y0, 0.0, fb, found, sides=("front", "right", "left"))
        for f, fz in enumerate(floors_z):
            wing.hole("front", (wx0 + wx1) / 2.0 - 0.6, (wx0 + wx1) / 2.0 + 0.6, fz + 0.8, fz + 2.3)
        B.walls(wbase)
        B.walls(wing)
    B.walls(base)
    B.walls(main)

    lip = 0.05 if not shapes.COARSE else 0.015  # of the board at the foot: with few corners the windows' light runs all along it

    def cased_window(rect, seed, front=True):
        a, c, z0, z1 = rect
        parts.window(k, a, c, z0, z1, seed, recess=0.12, bars=bars if front else "1/1", sash_swatch=trim, reveal=trim,
                     sill_swatch=trim, lintel="cap", lintel_swatch=trim, shutters=shutters if front else None, shutter_w=SHUTTER,
                     box=front and spec.get("boxes", False) and z0 < 2.0)

    with B.facade(main, "front"):
        for a, c in ((x0, x0 + 0.15), (x1 - 0.15, x1)):
            k.put(cube((a, -0.04, fb), (c, 0.0, z_eave), 0.0, ("+y", "-z")), trim)
        parts.band(k, x0, x1, z_eave - 0.22, 0.22, 0.04, trim)
        parts.band(k, x0 - 0.02, x1 + 0.02, fb - 0.05, 0.08, lip, trim)
        for rect in front:
            cased_window(rect, B.window_seed())
        surround = "pediment" if porch_kind == "none" else "casing"
        parts.door(k, *door_rect, colour=door_c, wall=trim, leaves=1, glazed=spec.get("glazed_door", False),
                   seeds=(B.window_seed(),), transom=B.window_seed() if spec.get("transom", True) else None, transom_h=0.32,
                   surround=surround, surround_swatch=trim, wreath_on=True, step=False, lanterns=porch_kind == "none")
        if porch_kind == "none":
            parts.stoop(k, door_x - 0.75, door_x + 0.75, fb, depth_per_step=0.32, swatch=found, rail=trim, seed=B.iseed + 2)
        else:
            px0, px1 = (x0 + 0.1, x1 - 0.1) if porch_kind == "full" else (door_x - 1.6, door_x + 1.6)
            if wing is not None:
                px1 = min(px1, x1 - 3.8 - 0.05)
            n_cols = max(2, int((px1 - px0) / 2.2) + 1)
            columns = [px0 + 0.12 + (px1 - px0 - 0.24) * i / (n_cols - 1) for i in range(n_cols)]
            columns = [c for i, c in enumerate(columns) if abs(c - door_x) > 0.85 or i in (0, n_cols - 1)]
            roof_z = fb + (2.6 if floors > 1 or roof_kind == "front" else 2.25)
            parts.porch(k, px0, px1, 2.1, fb, roof_z, B.iseed + 4, columns=columns, deck=trim, post=trim, roof_swatch=roof_c,
                        steps_at=(door_x - px0 - 0.65) / max(0.1, (px1 - px0 - 1.3)),
                        lights=lights if (roof_kind == "front" or porch_kind == "full") else None)
    for side, rects in sides_w:
        with B.facade(main, side):
            for rect in rects:
                cased_window(rect, B.window_seed(), front=False)
            u0, u1 = main.span(side)
            parts.band(k, u0, u1, z_eave - 0.22, 0.22, 0.04, trim)
            parts.band(k, u0 - 0.02, u1 + 0.02, fb - 0.05, 0.08, lip, trim)
    if wing is not None:
        with B.facade(wing, "front"):
            wx = (wing.x0 + wing.x1) / 2.0
            for f, fz in enumerate(floors_z):
                cased_window((wx - 0.6, wx + 0.6, fz + 0.8, fz + 2.3), B.window_seed())
            for a, c in ((wing.x0, wing.x0 + 0.15), (wing.x1 - 0.15, wing.x1)):
                k.put(cube((a, -0.04, fb), (c, 0.0, z_eave), 0.0, ("+y", "-z")), trim)

    # Roof.
    if roof_kind == "side":
        z_ridge = roofs.gable_roof(k, x0, x1, y0, y1, z_eave, pitch, swatch=roof_c, wall=siding, trim=trim, seed=B.iseed,
                                   lights=lights)
        for i in range(spec.get("dormers", 0)):
            n = spec["dormers"]
            xc = x0 + w * (i + 0.5) / n
            yf = y0 + 1.1
            tan = math.tan(math.radians(pitch))
            dormer(k, xc, yf, z_eave + (yf - y0) * tan - 0.05, 1.3, pitch_main=pitch, wall=siding, trim=trim, roof=roof_c,
                   sash=trim, seed=B.window_seed())
        chim_x = x0 - 0.32 if spec.get("chimney", "end") == "end" else 0.0
        if spec.get("chimney", "end") == "end":
            roofs.chimney(k, chim_x, 0.0, 0.8, 1.3, 0.0, z_ridge + 0.7, swatch="brick_red", seed=B.iseed + 7)
        else:
            roofs.chimney(k, 0.0, 0.5, 0.7, 0.9, z_ridge - 1.6, z_ridge + 0.8, swatch="brick_red", seed=B.iseed + 7)
    else:
        with B.b.at(m_rotate("z", 90.0)):
            z_ridge = roofs.gable_roof(k, y0, y1, -x1, -x0, z_eave, pitch, swatch=roof_c, wall=siding, trim=trim,
                                       overhang=0.4, gable_over=0.3, seed=B.iseed)
        ga = z_eave + 0.4
        with B.facade(main, "front"):
            k.put(cube((-0.48, -0.06, ga - 0.08), (0.48, 0.0, ga + 1.05), 0.01, ("+y",)), trim)
            k.glass(-0.36, 0.36, ga + 0.04, ga + 0.93, -0.065, B.window_seed())
            k.put(cube((-0.015, -0.08, ga + 0.04), (0.015, -0.06, ga + 0.93), 0.0, ("+y",)), trim)
            k.put(cube((-0.58, -0.13, ga - 0.14), (0.58, 0.0, ga - 0.06), 0.01, ("+y",)), trim)
            k.snow(shapes.snow_sill(-0.56, 0.56, 0.0, -0.14, ga - 0.06, 0.04, droop=0.02, seed=B.iseed + 8))
        tan = math.tan(math.radians(pitch))
        roofs.chimney(k, x0 + 0.9, 1.5, 0.6, 0.8, z_ridge - (w / 2.0 - 0.9) * tan - 0.6, z_ridge + 0.6, swatch="brick_red",
                      seed=B.iseed + 7)
    if wing is not None:
        with B.b.at(m_rotate("z", 90.0)):
            roofs.gable_roof(k, wing.y0, wing.y1 + 2.4, -wing.x1, -wing.x0, z_eave, pitch + 4.0, swatch=roof_c, wall=siding,
                             trim=trim, overhang=0.3, gable_over=0.28, seed=B.iseed + 13, gable_walls=(True, False))

    # Front yard: snow blanket with a shovelled path, flagstones and a picket fence with a gate.
    yard_front = y0 - spec.get("yard", 4.6)
    lx0, lx1 = x0 - 1.2, x1 + 1.2
    porch_d = 2.1 + 0.9 if porch_kind != "none" else 1.0
    wing_box = (wing.x0 - 0.1, wing.x1 + 0.1, wing.y0 - 0.1) if wing is not None else None

    def yard_shape(x, y):
        k_path = 1.0 - 0.92 * math.exp(-((x - door_x) / 0.55) ** 4)
        return max(0.08, k_path)

    def yard_skip(x, y):
        if y > y0 - porch_d - 0.3 and abs(x - door_x) < 1.0:
            return True
        if porch_kind != "none" and y > y0 - 2.25:
            return True
        if wing_box and wing_box[0] < x < wing_box[1] and y > wing_box[2]:
            return True
        return False

    k.snow(shapes.snow_field(lx0, lx1, yard_front + 0.12, y0 - 0.02, 0.0, 0.2, cell=0.5, seed=B.iseed + 17, noise=0.35,
                             scale=1.3, shape=yard_shape, skip=yard_skip, edges={"+y": "wall"}))
    flags = int((y0 - porch_d - yard_front) / 0.65)
    for i in range(flags):
        yf = yard_front + 0.2 + i * 0.65
        k.put(cube((door_x - 0.45, yf, -0.02), (door_x + 0.45, yf + 0.55, 0.04), 0.012, ("-z",)), "concrete_light")
    gate = (door_x - 0.6, door_x + 0.6)
    fence_c = B.colour("fence", "paint_white")
    if spec.get("fence", True):
        parts.picket_fence(k, [(lx0, yard_front), (gate[0], yard_front)], swatch=fence_c, seed=B.iseed + 21)
        parts.picket_fence(k, [(gate[1], yard_front), (lx1, yard_front)], swatch=fence_c, seed=B.iseed + 22)
    return B.finish()
