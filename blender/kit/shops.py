"""Shops and places to eat: mixed-use storefront buildings (bakery, toys, books, pharmacy, florist,
deli, barber, hardware...), small cafes with tables out front, an Italian restaurant with arched
windows and a canopy, and a stainless-steel railcar diner. Generic names only, no brands.
"""

import math

from . import letters, parts, roofs, shapes, trees
from .building import PROFILES, Building
from .mesh import m_rotate, m_translate
from .rears import Rear
from .shapes import box_between as cube

IRON = "iron_black"


def _upper_windows(B, block, side, floor_z, bays, width, heights):
    rects = []
    u0, u1 = block.span(side)
    for f, fz in enumerate(floor_z):
        for c in range(bays):
            xc = u0 + (u1 - u0) * (c + 0.5) / bays
            rect = (xc - width / 2.0, xc + width / 2.0, fz + heights[0], fz + heights[1])
            block.hole(side, *rect)
            rects.append(rect)
    return rects


def barber_pole(k, x, z, seed):
    """A striped barber pole on a wall bracket (stacked red, white and blue rings, a glass cap)."""
    y = -0.28
    k.put(cube((x - 0.04, y, z + 0.2), (x + 0.04, 0.0, z + 0.3), 0.0, ("+y",)), IRON)
    colours = ("bulb_red", "paint_white", "mailbox_blue", "paint_white")
    for i in range(10):
        k.put(shapes.cylinder((x, y, z + i * 0.09), 0.09, 0.09, segments=10, caps=(None, None)), colours[i % 4])
    k.put(shapes.cylinder((x, y, z - 0.08), 0.11, 0.08, segments=10), "chrome")
    k.put(shapes.ellipsoid((x, y, z + 0.92), (0.1, 0.1, 0.1), 10, 6), "bulb_warm")
    k.snow(shapes.ellipsoid((x, y, z + 1.0), (0.07, 0.07, 0.03), 6, 3))


def shop(spec, palette):
    B = Building(spec, palette)
    k = B.k
    w, d = spec["w"], spec["d"]
    uppers = spec.get("floors", 2)
    wall = B.colour("wall", "brick_red")
    stone = B.colour("stone", "limestone")
    frame = B.colour("frame", "paint_navy")
    sash = B.colour("sash", "wood_white")
    cornice_c = B.colour("cornice", stone)
    x0, x1, y0, y1 = -w / 2.0, w / 2.0, -d / 2.0, d / 2.0
    ground = 4.3
    storey = 3.1
    floor_z = [ground + storey * i for i in range(uppers)]
    z_top = ground + storey * uppers + 0.2
    profile = spec.get("cornice", "simple")
    c_scale = 1.2 if profile == "simple" else 1.0
    z_par = z_top + max(v for _, v in PROFILES[profile]) * c_scale
    main = B.block(x0, x1, y0, y1, 0.0, z_par, wall)
    upstairs = uppers >= 1 and spec.get("upstairs_door", True) and w >= 7.0
    sx0 = x0 + 0.45
    sx1 = (x1 - 1.55) if upstairs else (x1 - 0.45)
    shop_top = 3.35
    main.hole("front", sx0, sx1, 0.05, shop_top)
    if upstairs:
        main.hole("front", x1 - 1.3, x1 - 0.35, 0.05, 2.75)
    bays = spec.get("bays", 3)
    fronts = _upper_windows(B, main, "front", floor_z, bays, 1.0 if bays == 3 else 0.9, (0.75, 2.55))
    side_rects = {}
    for side in ("left", "right"):
        if spec.get("side_windows", True):
            side_rects[side] = _upper_windows(B, main, side, floor_z, 2, 0.85, (0.8, 2.45))
    rear = Rear(B, (main,), [0.35] + floor_z, 3, door=1)
    B.walls(main)
    lintel = spec.get("lintel", "flat")
    with B.facade(main, "front"):
        parts.storefront(k, sx0, sx1, 0.05, shop_top, B.window_seed(), display=spec["display"], frame=frame, wall=wall,
                         door_at=spec.get("door_at", 0.5), sign=spec.get("sign"), sign_board_swatch=B.colour("sign", frame),
                         letters_swatch=B.colour("letters", "gold_trim"), sign_h=0.78,
                         awning_colours=spec.get("awning"), awning_depth=1.3, wreath_on=spec.get("wreath", True))
        if upstairs:
            parts.door(k, x1 - 1.3, x1 - 0.35, 0.05, 2.75, colour=B.colour("door", frame), wall=wall, recess=0.2,
                       transom=B.window_seed(), transom_h=0.35, surround="casing", surround_swatch=stone, step=True,
                       step_swatch=stone)
        parts.band(k, x0, x1, ground - 0.25, 0.25, 0.08, stone)
        for a, c, z0, z1 in fronts:
            parts.window(k, a, c, z0, z1, B.window_seed(), recess=0.18, bars=spec.get("bars", "2/2"), sash_swatch=sash,
                         reveal=wall, sill_swatch=stone, lintel=lintel, lintel_swatch=stone,
                         box=spec.get("boxes", False) and z0 < ground + 1.5, shutters=B.colours.get("shutters"))
        if spec.get("fire_escape"):
            parts.fire_escape(k, x0 + 0.6, x0 + (x1 - x0) * 0.62, floor_z, B.iseed + 5)
        if spec.get("blade"):
            parts.blade_sign(k, x0 + 0.35, ground + 0.4, spec["blade"], board=B.colour("blade", "awning_red"),
                             letters_swatch="bulb_warm", out=0.75, seed=B.iseed + 9)
        if spec.get("barber"):
            barber_pole(k, sx1 + 0.35, 1.2, B.iseed)
    for side, rects in side_rects.items():
        with B.facade(main, side):
            for a, c, z0, z1 in rects:
                parts.window(k, a, c, z0, z1, B.window_seed(), recess=0.16, bars="1/1", sash_swatch=sash, reveal=wall,
                             sill_swatch=stone, lintel="flat", lintel_swatch=stone, snow=True)
    B.cornice(main, z_top, sides=("front",), profile=profile, scale=c_scale, swatch=cornice_c,
              returns=0.5, brackets=0.95 if spec.get("brackets") else 0.0, dentils=spec.get("dentils", False), icicles=6)
    blocks = [roofs.ac_unit(k, x0 + 1.6, 2.0, z_top - 0.1, seed=B.iseed + 1),
              roofs.vent(k, x1 - 1.2, -1.5, z_top - 0.1),
              roofs.chimney(k, x1 - 0.55, 3.2, 0.6, 0.9, z_top - 0.2, z_par + 1.0, swatch=wall, cap=stone, seed=B.iseed + 3)]
    roofs.flat_roof(k, x0, x1, y0, y1, z_top - 0.1, z_par, wall=wall, coping=stone, blocks=blocks, seed=B.iseed,
                    coping_sides="blr")
    rear.build(wall=wall, frame=sash, sill=stone, colour=frame, duct=spec.get("kitchen", False))
    return B.finish()


def cafe(spec, palette):
    """A one- or two-storey cafe: a full-width shopfront under a striped awning, tables and a closed
    parasol out front, potted firs by the door and string lights to two posts."""
    B = Building(spec, palette)
    k = B.k
    w, d = spec["w"], spec["d"]
    wall = B.colour("wall", "paint_cream")
    trim = B.colour("trim", "paint_white")
    frame = B.colour("frame", "paint_teal")
    x0, x1, y0, y1 = -w / 2.0, w / 2.0, -d / 2.0, d / 2.0
    upper = spec.get("floors", 0)
    z_top = 4.2 + 3.0 * upper
    z_par = z_top + 0.55
    main = B.block(x0, x1, y0, y1, 0.0, z_par, wall)
    sx0, sx1 = x0 + 0.4, x1 - 0.4
    main.hole("front", sx0, sx1, 0.05, 3.3)
    fronts = _upper_windows(B, main, "front", [4.2 + 3.0 * i for i in range(upper)], 2, 1.1, (0.6, 2.3)) if upper else []
    side = _upper_windows(B, main, "right", [0.0], 2, 1.1, (1.0, 2.7))
    rear = Rear(B, (main,), [0.35] + [4.2 + 3.0 * i for i in range(upper)], 3, door=1, high=2.2)
    B.walls(main)
    with B.facade(main, "front"):
        parts.storefront(k, sx0, sx1, 0.05, 3.3, B.window_seed(), display=spec["display"], frame=frame, wall=wall, mullions=3, bulkhead=0.45,
                         sign=spec.get("sign"), sign_board_swatch=B.colour("sign", frame), letters_swatch=B.colour("letters", "paint_white"),
                         sign_h=0.72, awning_colours=spec.get("awning", ["awning_red", "awning_cream"]), awning_depth=1.5)
        for a, c, z0, z1 in fronts:
            parts.window(k, a, c, z0, z1, B.window_seed(), recess=0.15, bars="cross", sash_swatch=trim, reveal=trim,
                         sill_swatch=trim, lintel="cap", lintel_swatch=trim, box=True)
        # Two tables with chairs, a closed parasol, potted firs and string lights to two posts.
        for i, tx in enumerate((x0 + 1.5, x1 - 1.5)):
            ty = -2.4
            k.put(shapes.cylinder((tx, ty, 0.0), 0.05, 0.72, segments=6, caps=(None, None)), IRON)
            k.put(shapes.cylinder((tx, ty, 0.72), 0.38, 0.04, segments=12), IRON)
            k.snow(shapes.lathe([(0.36, 0.0), (0.3, 0.05), (0.15, 0.08), (0.0, 0.09)], 12, (tx, ty, 0.76)))
            for s in (-1.0, 1.0):
                cx = tx + s * 0.6
                k.put(cube((cx - 0.2, ty - 0.2, 0.44), (cx + 0.2, ty + 0.2, 0.48), 0.0), IRON)
                for lx in (-0.17, 0.17):
                    for ly in (-0.17, 0.17):
                        k.put(cube((cx + lx - 0.015, ty + ly - 0.015, 0.0), (cx + lx + 0.015, ty + ly + 0.015, 0.44), 0.0, ("-z", "+z")), IRON)
                bx = cx + s * 0.18
                k.put(cube((bx - 0.015, ty - 0.2, 0.48), (bx + 0.015, ty + 0.2, 0.9), 0.0, ("-z",)), IRON)
                k.snow(shapes.snow_sill(cx - 0.19, cx + 0.19, ty + 0.19, ty - 0.19, 0.48, 0.05, droop=0.0, seed=B.iseed + i * 7 + int(s), sides=4, step=0.4))
            if i == 0:
                k.put(shapes.cylinder((tx, ty, 0.76), 0.025, 1.6, segments=5, caps=(None, None)), "wood_brown")
                k.put(shapes.lathe([(0.0, 0.0), (0.14, 0.12), (0.06, 1.0), (0.0, 1.05)], 8, (tx, ty, 1.2)), B.colour("parasol", "awning_green"))
                k.snow(shapes.ellipsoid((tx, ty, 2.28), (0.05, 0.05, 0.03), 6, 3))
        for px in (sx0 + 0.1, sx1 - 0.1):
            k.put(shapes.cylinder((px, -0.45, 0.0), 0.24, 0.45, segments=10), "terracotta")
            k.snow(shapes.ellipsoid((px, -0.45, 0.45), (0.225, 0.225, 0.05), 10, 4))
            with k.b.at(m_translate((px, -0.45, 0.43))):
                trees.light_fir(k, 1.35, [(0.06, 0.46), (0.42, 0.36), (0.85, 0.22), (1.22, 0.07)], 4, ("fir_green", "fir_light"), B.iseed + int(10 * px))
        posts = [(x0 + 0.3, -3.6), (x1 - 0.3, -3.6)]
        for px, py in posts:
            k.put(shapes.cylinder((px, py, 0.0), 0.04, 2.9, segments=6), IRON)
            k.snow(shapes.ellipsoid((px, py, 2.92), (0.05, 0.05, 0.02), 6, 3))
        lights = spec.get("lights", ["bulb_warm"])
        parts.string_lights(k, [(x0 + 0.3, -3.6, 2.85), (x0 + 0.6, -0.05, 3.85)], lights, sag=0.25, spacing=0.35, seed=B.iseed)
        parts.string_lights(k, [(x1 - 0.3, -3.6, 2.85), (x1 - 0.6, -0.05, 3.85)], lights, sag=0.25, spacing=0.35, seed=B.iseed + 1)
        parts.string_lights(k, [(x0 + 0.3, -3.6, 2.85), (x1 - 0.3, -3.6, 2.85)], lights, sag=0.35, spacing=0.35, seed=B.iseed + 2)
    with B.facade(main, "right"), k.panes(spec["display"]):
        for a, c, z0, z1 in side:
            parts.window(k, a, c, z0, z1, B.window_seed(), recess=0.15, bars="cross", sash_swatch=trim, reveal=trim,
                         sill_swatch=trim, lintel="cap", lintel_swatch=trim)
    B.cornice(main, z_top, sides="all", profile="simple", scale=1.0, swatch=trim, icicles=5)
    blocks = [roofs.vent(k, x1 - 1.0, 1.5, z_top - 0.1), roofs.chimney(k, x0 + 0.8, 2.0, 0.6, 0.8, z_top - 0.2, z_par + 0.9, swatch="brick_red", seed=B.iseed)]
    roofs.flat_roof(k, x0, x1, y0, y1, z_top - 0.1, z_par, wall=wall, coping=trim, blocks=blocks, seed=B.iseed, coping_sides="")
    rear.build(wall=trim, frame=trim, sill=trim, colour=frame, duct=True)
    return B.finish()


def restaurant(spec, palette):
    """A two-storey brick trattoria: arched ground-floor windows, a canopy over the door carrying the
    name, window boxes and shutters upstairs, lanterns either side of the door."""
    B = Building(spec, palette)
    k = B.k
    w, d = spec["w"], spec["d"]
    wall = B.colour("wall", "brick_orange")
    stone = B.colour("stone", "sandstone")
    accent = B.colour("accent", "pine_green")
    x0, x1, y0, y1 = -w / 2.0, w / 2.0, -d / 2.0, d / 2.0
    z_top = 7.6
    z_par = z_top + 0.46
    main = B.block(x0, x1, y0, y1, 0.0, z_par, wall)
    arches = [x0 + w * (i + 0.5) / 4.0 for i in range(4)]
    door_i = 1
    for i, xc in enumerate(arches):
        if i == door_i:
            main.hole("front", xc - 0.7, xc + 0.7, 0.05, 3.1)
        else:
            main.hole("front", xc - 0.6, xc + 0.6, 0.6, 3.3)
    fronts = _upper_windows(B, main, "front", [4.2], 4, 0.95, (0.6, 2.5))
    rears = [Rear(B, (main,), [0.35, 4.0], 4, door=2), Rear(B, (main,), [4.0], 2, side="left"), Rear(B, (main,), [4.0], 2, side="right")]
    B.walls(main)
    with B.facade(main, "front"):
        for i, xc in enumerate(arches):
            if i == door_i:
                parts.door(k, xc - 0.7, xc + 0.7, 0.05, 3.1, colour=accent, wall=wall, leaves=2, glazed=True,
                           seeds=(B.window_seed(), B.window_seed()), transom=B.window_seed(), transom_h=0.5, step=True,
                           step_swatch=stone, wreath_on=True, lanterns=True)
                cz = 3.25
                k.put(cube((xc - 1.15, -1.8, cz), (xc + 1.15, 0.0, cz + 0.4), 0.02, ("+y",)), accent)
                for sx in (xc - 1.05, xc + 1.05):
                    k.put(shapes.tube([(sx, -1.7, cz + 0.02), (sx, -0.05, cz + 1.05)], 0.02, segments=4), IRON)
                height = 0.24
                k.puts(letters.text_pieces(spec.get("sign", "TRATTORIA"), xc, cz + 0.08, height, depth=0.03, y_face=-1.8),
                       B.colour("letters", "gold_trim"))
                k.snow(shapes.snow_field(xc - 1.13, xc + 1.13, -1.78, -0.02, cz + 0.4, 0.1, cell=0.25, seed=B.iseed + 3,
                                         edges={"+y": "wall"}))
                k.icicles(xc - 1.1, xc + 1.1, -1.79, cz, 6, 0.22, B.iseed + 4)
            else:
                with k.panes("glass_cafe"):
                    parts.arched_window(k, xc - 0.6, xc + 0.6, 0.6, 3.3, B.window_seed(), recess=0.25, sash_swatch=accent, wall=wall,
                                        arch_swatch=stone)
        parts.band(k, x0, x1, 3.75, 0.18, 0.08, stone)
        for a, c, z0, z1 in fronts:
            parts.window(k, a, c, z0, z1, B.window_seed(), recess=0.16, bars="cross", sash_swatch="paint_white", reveal=wall,
                         sill_swatch=stone, lintel="flat", lintel_swatch=stone, shutters=accent, box=True)
    B.cornice(main, z_top, sides=("front",), profile="crown", scale=1.0, swatch=stone, returns=0.5, dentils=True, icicles=6)
    blocks = [roofs.chimney(k, x1 - 0.6, 2.5, 0.7, 1.0, z_top - 0.2, z_par + 1.4, swatch=wall, cap=stone, seed=B.iseed + 1),
              roofs.vent(k, x0 + 1.0, 1.0, z_top - 0.1)]
    roofs.flat_roof(k, x0, x1, y0, y1, z_top - 0.1, z_par, wall=wall, coping=stone, blocks=blocks, seed=B.iseed, coping_sides="blr")
    for n, rear in enumerate(rears):
        rear.build(wall=wall, frame="paint_white", sill=stone, colour=accent, duct=n == 0, pipe=n == 0)
    return B.finish()


def diner(spec, palette):
    """A stainless-steel railcar diner: a skirted base, banded steel sides with a ribbon of windows,
    a low barrel roof, an entrance vestibule and a big rooftop sign."""
    B = Building(spec, palette)
    k = B.k
    w, d = spec["w"], spec["d"]
    steel = "steel"
    stripe = B.colour("stripe", "awning_red")
    skirt = B.colour("base", "paint_teal")
    x0, x1, y0, y1 = -w / 2.0, w / 2.0, -d / 2.0, d / 2.0
    base_h, z_win0, z_win1, z_top = 0.7, 1.55, 2.6, 3.4
    body = B.block(x0, x1, y0, y1, base_h, z_top, steel)
    skirt_b = B.block(x0 - 0.05, x1 + 0.05, y0 - 0.05, y1 + 0.05, 0.0, base_h, skirt)
    panes = int((w - 1.2) / 0.85)
    vest = (-1.2, 1.2)
    rects = []
    for side in ("front", "back"):
        u0, u1 = body.span(side)
        for i in range(panes):
            a = u0 + 0.6 + (u1 - u0 - 1.2) * i / panes
            c = u0 + 0.6 + (u1 - u0 - 1.2) * (i + 1) / panes
            if side == "front" and c > vest[0] and a < vest[1]:
                continue
            rect = (a + 0.04, c - 0.04, z_win0, z_win1)
            body.hole(side, *rect)
            rects.append((side, rect))
    for side in ("left", "right"):
        u0, u1 = body.span(side)
        for i in range(3):
            a = u0 + 0.8 + (u1 - u0 - 1.6) * i / 3
            c = u0 + 0.8 + (u1 - u0 - 1.6) * (i + 1) / 3
            rect = (a + 0.05, c - 0.05, z_win0, z_win1)
            body.hole(side, *rect)
            rects.append((side, rect))
    B.walls(skirt_b)
    k.put(shapes.quad((x0 - 0.05, y0 - 0.05, base_h), (x1 + 0.05, y0 - 0.05, base_h), (x1 + 0.05, y1 + 0.05, base_h), (x0 - 0.05, y1 + 0.05, base_h)), "chrome")
    B.walls(body)
    for side in ("front", "right", "back", "left"):
        u0, u1 = body.span(side)
        with B.facade(body, side):
            for z, h, sw in ((1.0, 0.07, stripe), (1.2, 0.07, stripe), (z_win0 - 0.08, 0.08, "chrome"), (z_win1, 0.08, "chrome"),
                             (z_win1 + 0.3, 0.06, stripe), (z_top - 0.12, 0.12, "chrome")):
                parts.band(k, u0 - 0.03, u1 + 0.03, z, h, 0.03, sw)
            for s, (a, c, z0, z1) in rects:
                if s != side:
                    continue
                k.put(shapes.reveal(a, c, z0, z1, 0.08, parts.WALL_FRAME, "lrtb"), "chrome")
                with k.panes("glass_cafe"):
                    k.glass(a, c, z0, z1, 0.08, B.window_seed())
    # Barrel roof along x, with snow following its curve.
    arc_pts = []
    r_y = d / 2.0 + 0.25
    rise = 0.75
    for i in range(13):
        t = -1.0 + 2.0 * i / 12
        arc_pts.append((t * r_y, z_top + rise * (1.0 - t * t)))
    outline = [(y, z) for y, z in arc_pts] + [(y, z + 0.08) for y, z in reversed(arc_pts)]
    frame = ((x0 - 0.3, 0.0, 0.0), (0.0, 1.0, 0.0), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0))
    k.put(shapes.prism(outline, w + 0.6, frame, centered=False, smooth_angle=40.0), steel)
    # End walls up under the arch of the roof.
    for xe, outward in ((x0, (-1.0, 0.0, 0.0)), (x1, (1.0, 0.0, 0.0))):
        ys = [y0 + (y1 - y0) * i / 10 for i in range(11)]
        pts = [(xe, y, z_top + rise * (1.0 - (y / r_y) ** 2)) for y in ys] + [(xe, y1, z_top - 0.01), (xe, y0, z_top - 0.01)]
        pts = [(xe, y0, z_top - 0.01)] + pts[:-1]
        piece = shapes.Piece(pts)
        shapes._emit(piece, list(range(len(pts))), [outward] * len(pts), outward)
        k.put(piece, steel)
    snow_outline = [(y * 0.97, z + 0.09) for y, z in arc_pts] + [(y * 0.97, z + 0.11 + 0.14 * (1.0 - (y / r_y) ** 4)) for y, z in reversed(arc_pts)]
    k.snow(shapes.prism(snow_outline, w + 0.4, ((x0 - 0.2, 0.0, 0.0), (0.0, 1.0, 0.0), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0)), centered=False, smooth_angle=50.0))
    # Entrance vestibule with a glazed door.
    vy = y0 - 1.3
    vest_b = B.block(vest[0], vest[1], vy, y0, 0.0, 3.0, steel, sides=("front", "right", "left"))
    vest_b.hole("front", -0.55, 0.55, 0.05, 2.4)
    B.walls(vest_b)
    with B.facade(vest_b, "front"):
        parts.door(k, -0.55, 0.55, 0.05, 2.4, colour="chrome", wall="chrome", recess=0.12, glazed=True, seeds=(B.window_seed(),),
                   step=True, step_swatch="concrete_light", wreath_on=True)
    k.put(cube((vest[0] - 0.15, vy - 0.15, 3.0), (vest[1] + 0.15, y0, 3.18), 0.02), stripe)
    k.snow(shapes.snow_field(vest[0] - 0.13, vest[1] + 0.13, vy - 0.13, y0 - 0.02, 3.18, 0.1, cell=0.25, seed=B.iseed + 2, edges={"+y": "wall"}))
    # Rooftop sign on two posts.
    text = spec.get("sign", "DINER")
    sz = z_top + rise + 0.3
    height = 0.62
    width = letters.text_width(text, height) + 0.8
    for px in (-width / 2.0 + 0.4, width / 2.0 - 0.4):
        k.put(cube((px - 0.05, -0.15, z_top + rise - 0.1), (px + 0.05, -0.05, sz), 0.0), IRON)
    k.put(cube((-width / 2.0, -0.2, sz), (width / 2.0, 0.0, sz + height + 0.36), 0.02), stripe)
    k.puts(letters.text_pieces(text, 0.0, sz + 0.18, height, depth=0.05, y_face=-0.2), "bulb_warm")
    k.snow(shapes.snow_sill(-width / 2.0 + 0.02, width / 2.0 - 0.02, 0.0, -0.2, sz + height + 0.36, 0.06, droop=0.02, seed=B.iseed + 8, sides=4, step=0.4))
    return B.finish()
