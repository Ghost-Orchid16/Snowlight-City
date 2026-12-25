"""Rowhouses and painted Victorian townhouses for the residential streets.

rowhouse(): a raised-basement rowhouse (brick, brownstone, painted or limestone) with a stoop or a
ground-level entrance, three bays, lintels and sills, a bracketed or simple cornice over a flat
roof (or a dormered gable roof), chimneys and an areaway fence; options for a canted bay window
and a front fire escape.
painted(): a bright Victorian townhouse: foundation, full-height bay window, a hooded entrance up
a few steps, trim bands and casings, and either a bracketed cornice with a pediment or a gable front.
"""

import math

from . import parts, roofs, shapes
from .building import PROFILES, Building
from .mesh import m_rotate, m_translate
from .rears import Rear
from .shapes import box_between as cube

IRON = "iron_black"


def _bars(k, x0, x1, z0, z1, y=-0.03):
    """Iron bars over a basement window."""
    count = max(3, int((x1 - x0) / 0.14))
    for i in range(1, count):
        x = x0 + (x1 - x0) * i / count
        k.put(cube((x - 0.012, y - 0.012, z0), (x + 0.012, y + 0.012, z1), 0.0, ("-z", "+z")), IRON)
    for z in (z0 + 0.1, z1 - 0.1):
        k.put(cube((x0, y - 0.015, z - 0.015), (x1, y + 0.015, z + 0.015), 0.0, ("-x", "+x")), IRON)


def dormer(k, xc, y_front, z_floor, width, *, pitch_main, wall, trim, roof, sash, seed):
    """A gabled dormer whose front wall stands at y_front on a roof sloping up towards +y."""
    h = 1.25
    depth = 2.4
    x0, x1 = xc - width / 2.0, xc + width / 2.0
    k.put(cube((x0, y_front, z_floor - 0.6), (x1, y_front + depth, z_floor + h), 0.015, ("-z", "+y")), wall)
    ww = width - 0.5
    k.glass(xc - ww / 2.0, xc + ww / 2.0, z_floor + 0.25, z_floor + h - 0.2, y_front - 0.02, seed)
    with k.b.using(swatch=sash):
        k.b.add(cube((xc - ww / 2.0 - 0.07, y_front - 0.05, z_floor + 0.18), (xc + ww / 2.0 + 0.07, y_front, z_floor + 0.25), 0.0, ("+y",)))
        k.b.add(cube((xc - ww / 2.0 - 0.07, y_front - 0.05, z_floor + h - 0.2), (xc + ww / 2.0 + 0.07, y_front, z_floor + h - 0.13), 0.0, ("+y",)))
        for x in (xc - ww / 2.0 - 0.07, xc + ww / 2.0):
            k.b.add(cube((x, y_front - 0.05, z_floor + 0.25), (x + 0.07, y_front, z_floor + h - 0.2), 0.0, ("+y",)))
        k.b.add(cube((xc - 0.015, y_front - 0.04, z_floor + 0.25), (xc + 0.015, y_front, z_floor + h - 0.2), 0.0, ("+y",)))
    with k.b.at(m_translate((xc, 0.0, 0.0)), m_rotate("z", 90.0)):
        roofs.gable_roof(k, y_front, y_front + depth, -width / 2.0, width / 2.0, z_floor + h, 40.0, swatch=roof, wall=wall,
                         trim=trim, overhang=0.12, gable_over=0.12, thick=0.1, seed=seed, gable_walls=(True, False), icicles=False)


def rowhouse(spec, palette):
    B = Building(spec, palette)
    k = B.k
    w, d = spec["w"], spec["d"]
    floors = spec.get("floors", 3)
    wall = B.colour("wall", "brick_red")
    stone = B.colour("stone", "limestone")
    base_c = B.colour("base", stone)
    sash = B.colour("sash", "wood_white")
    door_c = B.colour("door", "door_green")
    cornice_c = B.colour("cornice", "brownstone_dark")
    lintel = spec.get("lintel", "keystone")
    stoop = spec.get("stoop", True)
    roof_kind = spec.get("roof", "flat")
    x0, x1, y0, y1 = -w / 2.0, w / 2.0, -d / 2.0, d / 2.0
    base_h = spec.get("base", 1.9 if stoop else 0.75)
    parlour, upper = 3.3, 3.1
    floor_z = [base_h] + [base_h + parlour + upper * i for i in range(floors - 1)]
    z_top = base_h + parlour + upper * (floors - 1) + 0.35
    profile = {"bracketed": "crown", "crown": "crown", "simple": "simple", "deco": "deco"}[spec.get("cornice", "bracketed")]
    c_scale = 1.0 if profile == "crown" else 1.2
    c_h = max(v for _, v in PROFILES[profile]) * c_scale
    z_par = z_top + c_h if roof_kind == "flat" else z_top + 0.32
    bays = [x0 + w * (i + 0.5) / 3.0 for i in range(3)]
    door_bay = spec.get("door_bay", 0)
    bay_window = spec.get("bay_window", False)

    base = B.block(x0, x1, y0, y1, 0.0, base_h, base_c)
    main = B.block(x0, x1, y0, y1, base_h, z_par, wall)
    plans = []  # (kind, rect, floor index, bay)
    for i, xc in enumerate(bays):
        for f, fz in enumerate(floor_z):
            if bay_window and i > 0 and f >= 0:
                continue
            if i == door_bay and f == 0:
                rect = (xc - 0.62, xc + 0.62, fz if stoop else 0.12, fz + 2.95)
                plans.append(("door", rect, f, i))
            elif f == 0:
                rect = (xc - 0.56, xc + 0.56, fz + 0.45, fz + 2.95)
                plans.append(("window", rect, f, i))
            else:
                top = fz + (2.55 if f == floors - 1 else 2.7)
                rect = (xc - 0.52, xc + 0.52, fz + 0.65, top)
                plans.append(("window", rect, f, i))
        if stoop and i != door_bay:
            plans.append(("basement", (xc - 0.5, xc + 0.5, 0.55, base_h - 0.38), -1, i))
    for kind, rect, f, i in plans:
        base.hole("front", *rect)
        main.hole("front", *rect)
    rear = Rear(B, (base, main), floor_z, 3, door=2)
    B.walls(base)
    B.walls(main)

    with B.facade(main, "front"):
        # Rusticated base and the belt course.
        z = 0.32
        while z < base_h - 0.2:
            parts.band(k, x0, x1, z, 0.05, 0.03, base_c)
            z += 0.34
        parts.band(k, x0 - 0.02, x1 + 0.02, base_h - 0.1, 0.14, 0.09, stone)
        for kind, (a, c, z0, z1), f, i in plans:
            if kind == "door":
                door_h = z1 - z0
                parts.door(k, a, c, z0, z1, colour=door_c, wall=wall, leaves=2, transom=B.window_seed(), transom_h=0.45,
                           surround="pediment" if spec.get("pediment") else "pilasters", surround_swatch=stone,
                           wreath_on=True, step=not stoop, step_swatch=stone)
            elif kind == "basement":
                parts.window(k, a, c, z0, z1, B.window_seed(), recess=0.16, bars="fixed", sash_swatch=sash, reveal=base_c,
                             sill_swatch=stone, lintel="flat", lintel_swatch=stone)
                _bars(k, a, c, z0, z1)
            elif f == 0 and spec.get("arched"):
                parts.arched_window(k, a, c, z0, z1, B.window_seed(), recess=0.22, sash_swatch=sash, wall=wall, arch_swatch=stone)
            else:
                style = lintel if f == 0 or lintel != "hood" else "keystone"
                if f == 0 and lintel in ("keystone", "flat") and spec.get("parlour_hood", True):
                    style = "hood"
                parts.window(k, a, c, z0, z1, B.window_seed(), recess=0.2, bars=spec.get("bars", "2/2"), sash_swatch=sash,
                             reveal=stone if spec.get("stone_reveals", True) else wall, sill_swatch=stone,
                             lintel=style, lintel_swatch=stone, sill_kind="corbel" if f == 0 else "plain",
                             icicles=(i + f) % 2 == 0, shutters=B.colours.get("shutters"), box=spec.get("boxes", False) and f == 1,
                             shutter_w=min((c - a) / 2.0, w / 6.0 - (c - a) / 2.0 - 0.13))  # not past the party wall
        if stoop:
            xd = bays[door_bay]
            parts.stoop(k, xd - 0.78, xd + 0.78, base_h, swatch=stone if base_c == stone else base_c, rail=IRON, seed=B.iseed)
        if spec.get("fire_escape"):
            parts.fire_escape(k, bays[1] - 0.9, bays[2] + 0.9, [fz for fz in floor_z[1:]], B.iseed + 3)
    if bay_window:
        with B.facade(main, "front"):
            xc = (bays[1] + bays[2]) / 2.0
            floors_w = [(fz + 0.55, fz + 2.6) for fz in floor_z]
            parts.bay_window(k, xc, 2.0, 0.75, base_h, z_top - 0.25, floors_w, B.iseed + 11, wall=wall, trim=stone,
                             sash_swatch=sash, base_swatch=stone)
    # Crown.
    blocks = []
    if roof_kind == "flat":
        B.cornice(main, z_top, sides=("front",), profile=profile, scale=c_scale, swatch=cornice_c, returns=0.7,
                  brackets=1.05 if spec.get("cornice", "bracketed") == "bracketed" else 0.0, dentils=spec.get("dentils", False),
                  icicles=8)
        for cx, cy in ((x0 + 0.55, -1.2), (x1 - 0.55, 2.2)):
            blocks.append(roofs.chimney(k, cx, cy, 0.7, 1.0, z_top - 0.2, z_par + 1.1, swatch=wall, cap=stone, seed=B.iseed + int(cy * 10)))
        if spec.get("hatch", True):
            blocks.append(roofs.bulkhead(k, 0.3, 1.5, 0.8, 2.2, z_top - 0.2, 2.3, swatch=wall, seed=B.iseed + 5))
        roofs.flat_roof(k, x0, x1, y0, y1, z_top - 0.2, z_par, wall=wall, coping=stone, blocks=blocks, seed=B.iseed,
                        coping_sides="blr")
    else:
        B.cornice(main, z_top, sides="all", profile="simple", scale=1.0, swatch=cornice_c, snow=False)
        z_eave = z_par
        pitch = spec.get("pitch", 38.0)
        z_ridge = roofs.gable_roof(k, x0, x1, y0, y1, z_eave, pitch, swatch=B.colour("roof", "shingle_grey"), wall=wall,
                                   trim=cornice_c, seed=B.iseed, lights=spec.get("lights"))
        tan = math.tan(math.radians(pitch))
        for i, xc in enumerate((bays[0] + 0.2, bays[2] - 0.2)):
            yf = y0 + 0.9
            dormer(k, xc, yf, z_eave + (yf - y0) * tan - 0.05, 1.25, pitch_main=pitch, wall=wall, trim=cornice_c,
                   roof=B.colour("roof", "shingle_grey"), sash=sash, seed=B.window_seed())
        for cx in (x0 + 0.35, x1 - 0.35):
            roofs.chimney(k, cx, 0.0, 0.6, 1.1, z_ridge - 1.2, z_ridge + 0.9, swatch=wall, cap=stone, seed=B.iseed + int(cx * 10))
    if stoop:
        xs1 = bays[door_bay] + 0.8
        fy = y0 - 1.75
        parts.picket_fence(k, [(xs1 + 0.05, fy), (x1 - 0.08, fy), (x1 - 0.08, y0 - 0.06)], height=0.95, swatch=IRON,
                           seed=B.iseed + 9, gap=0.13)
    rear.build(wall=wall, frame=sash, sill=stone, colour=door_c)
    return B.finish()


def painted(spec, palette):
    B = Building(spec, palette)
    k = B.k
    w, d = spec["w"], spec["d"]
    floors = spec.get("floors", 2)
    body = B.colour("wall", "paint_teal")
    trim = B.colour("trim", "paint_white")
    accent = B.colour("accent", "paint_mustard")
    found = B.colour("base", "brownstone_dark")
    sash = B.colour("sash", trim)
    x0, x1, y0, y1 = -w / 2.0, w / 2.0, -d / 2.0, d / 2.0
    base_h = 0.9
    fh = 3.2
    floor_z = [base_h + fh * i for i in range(floors)]
    z_top = base_h + fh * floors + 0.2
    gable = spec.get("roof", "flat") == "gable"
    z_wall = z_top if gable else z_top + 0.46
    found_b = B.block(x0, x1, y0, y1, 0.0, base_h, found)
    main = B.block(x0, x1, y0, y1, base_h, z_wall, body)
    xd = x0 + 1.25
    bay_c = x1 - 1.6
    for f, fz in enumerate(floor_z):
        if f == 0:
            main.hole("front", xd - 0.55, xd + 0.55, fz, fz + 2.7)
        else:
            main.hole("front", xd - 0.47, xd + 0.47, fz + 0.6, fz + 2.6)
    rear = Rear(B, (found_b, main), floor_z, 3, door=0)
    B.walls(found_b)
    B.walls(main)
    with B.facade(main, "front"):
        # Corner boards and floor-line bands.
        for a, c in ((x0, x0 + 0.16), (x1 - 0.16, x1)):
            k.put(cube((a, -0.05, base_h), (c, 0.0, z_top), 0.0, ("+y", "-z")), trim)
        for fz in floor_z[1:]:
            parts.band(k, x0, x1, fz - 0.12, 0.16, 0.06, trim)
        parts.band(k, x0 - 0.02, x1 + 0.02, base_h - 0.06, 0.1, 0.07, trim)
        for f, fz in enumerate(floor_z):
            if f == 0:
                parts.door(k, xd - 0.55, xd + 0.55, fz, fz + 2.7, colour=accent, wall=body, leaves=1, transom=B.window_seed(),
                           transom_h=0.42, surround="hood", surround_swatch=trim, wreath_on=True, step=False)
            else:
                parts.window(k, xd - 0.47, xd + 0.47, fz + 0.6, fz + 2.6, B.window_seed(), recess=0.14, bars="1/1",
                             sash_swatch=sash, reveal=trim, sill_swatch=trim, lintel="cap", lintel_swatch=trim,
                             box=(f == 1 and spec.get("boxes", True)))
        parts.stoop(k, xd - 0.62, xd + 0.62, base_h, depth_per_step=0.3, swatch=found, rail=trim, seed=B.iseed)
        bay_top = z_top - 0.35 if not gable else z_top - 0.3
        floors_w = [(fz + 0.55, fz + 2.6) for fz in floor_z]
        parts.bay_window(k, bay_c, 1.35, 0.72, base_h, bay_top, floors_w, B.iseed + 5, wall=body, trim=trim,
                         sash_swatch=sash, base_swatch=found)
    if not gable:
        B.cornice(main, z_top, sides=("front",), profile="crown", scale=0.85, swatch=trim, returns=0.5, brackets=0.75,
                  icicles=6)
        # Brackets in the accent colour and a little pediment over the middle.
        with B.facade(main, "front"):
            half, peak = 1.55, 0.85
            tri = [(-half, 0.0), (half, 0.0), (0.0, peak)]
            k.put(shapes.prism(tri, 0.24, ((0.0, -0.24, z_top + 0.39), (1.0, 0.0, 0.0), (0.0, 0.0, 1.0), (0.0, 1.0, 0.0)), centered=False), trim)
            with B.b.at(m_translate((0.0, -0.24, z_top + 0.66)), m_rotate("x", 90.0)):  # a roundel facing -y
                k.put(shapes.lathe([(0.0, 0.0), (0.2, 0.0), (0.2, 0.04), (0.0, 0.05)], 12), accent)
            for s in (-1.0, 1.0):
                path = [(s * (half - 0.02), -0.12, z_top + 0.4), (0.0, -0.12, z_top + 0.39 + peak + 0.02)]
                if s > 0:
                    path.reverse()
                k.snow(shapes.snow_ridge(path, (0.0, -1.0, 0.0), 0.08, 0.1, 0.045, droop=0.01, seed=B.iseed + int(s * 3),
                                         ends=(s < 0, s > 0)))
        blocks = [roofs.chimney(k, x0 + 0.5, 1.5, 0.6, 0.9, z_top, z_wall + 1.0, swatch="brick_red", seed=B.iseed + 3)]
        roofs.flat_roof(k, x0, x1, y0, y1, z_top + 0.05, z_wall, wall=body, coping=trim, blocks=blocks, seed=B.iseed,
                        coping_sides="blr")
    else:
        pitch = spec.get("pitch", 42.0)
        with B.b.at(m_rotate("z", 90.0)):
            z_ridge = roofs.gable_roof(k, y0, y1, -x1, -x0, z_top, pitch, swatch=B.colour("roof", "shingle_grey"), wall=body,
                                       trim=trim, overhang=0.35, gable_over=0.32, seed=B.iseed, lights=spec.get("lights"))
        # A small attic window proud of the front gable, and a sunburst roundel above it.
        ga = z_top + 0.45
        with B.facade(main, "front"):
            k.put(cube((-0.5, -0.06, ga - 0.08), (0.5, 0.0, ga + 1.12), 0.01, ("+y",)), trim)
            k.glass(-0.38, 0.38, ga + 0.04, ga + 1.0, -0.065, B.window_seed())
            k.put(cube((-0.015, -0.08, ga + 0.04), (0.015, -0.06, ga + 1.0), 0.0, ("+y",)), trim)
            k.put(cube((-0.6, -0.14, ga - 0.14), (0.6, 0.0, ga - 0.06), 0.01, ("+y",)), trim)
            k.snow(shapes.snow_sill(-0.58, 0.58, 0.0, -0.15, ga - 0.06, 0.04, droop=0.02, seed=B.iseed + 8))
        roofs.chimney(k, x1 - 0.7, 2.5, 0.6, 0.8, z_ridge - 2.8, z_ridge + 0.6, swatch="brick_red", seed=B.iseed + 4)
    rear.build(wall=trim, frame=sash, sill=trim, colour=accent)
    return B.finish()
