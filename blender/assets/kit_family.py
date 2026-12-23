"""Build one catalogue family (blender/assets/catalogue.json) in Blender with the geometry kit.

The kit makes the meshes (the same code the cloud runs for its drafts); lib/kitmesh.py copies them
into Blender 1:1; the family is exported as <family>.glb (objects keep identity transforms, each
with its origin at its base centre), then stood in a lineup for the preview render.
"""

import time

from kit import catalogue
from kit.palette import Palette as KitPalette
from lib import kitmesh

LINEUP_PER_ROW = 6
GAP = 2.5


def build_family(ctx, family):
    log = ctx.log
    started = time.time()
    cat = catalogue.load()
    meshes, markers = catalogue.build_family(cat, family, KitPalette())
    if not meshes:
        raise RuntimeError("family %s has no assets in catalogue.json" % family)
    materials = {"M_Palette": ctx.palette_material(), "M_Snow": ctx.snow_material(), "M_Cutout": ctx.cutout_material()}
    objects = []
    for mesh in meshes:
        objects.append(kitmesh.to_blender(mesh, materials, log))
    parents = {obj.name: obj for obj in objects}
    empties = [kitmesh.add_marker(marker, parents) for marker in markers]
    triangles = sum(m.triangle_count() for m in meshes)
    log.info("  %s: %d objects, %d markers, %d kit triangles (built in %.1fs)" % (family, len(objects), len(empties), triangles, time.time() - started))
    ctx.export(family, objects + empties)
    _lineup(objects)
    ctx.preview(family, objects + empties)


def _lineup(objects):
    """Stand the objects in rows (fronts towards -Y) for the preview; the GLB is already written."""
    x = 0.0
    y = 0.0
    row_depth = 0.0
    for i, obj in enumerate(objects):
        if i and i % LINEUP_PER_ROW == 0:
            x = 0.0
            y += row_depth + GAP * 2.0
            row_depth = 0.0
        xs = [c[0] for c in obj.bound_box]
        ys = [c[1] for c in obj.bound_box]
        obj.location = (x - min(xs), y - min(ys), 0.0)
        x += max(xs) - min(xs) + GAP
        row_depth = max(row_depth, max(ys) - min(ys))
