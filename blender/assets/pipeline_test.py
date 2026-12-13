"""Phase 0 pipeline test asset.

Proves, before any real modelling, that everything the city needs survives
Blender -> GLB -> gltf-transform -> three.js:
- _WINDOW (FLOAT2, point domain) on window panes: x = 1 for glass, y = per-window random seed
- _PART (FLOAT_COLOR = vec4, point domain) on a 6-part figure: part id + pivot (glTF space)
- a named marker empty with extras {"marker": "bulb"}
- palette-atlas UVs, a second material (M_Snow), bevel modifiers applied at export
- a night preview render

Probes (diagnostics only): a second UV map "UVWindow" with the window data, and _PARTID (FLOAT) +
_PARTPIVOT (FLOAT_VECTOR) on the figure, so one round trip shows which fallback encodings work.

Geometry, seeds, pivots and marker positions come from pipeline_test.json, which the cloud checks
(scripts/verify-models.mjs, tests/pipeline) read too.
"""

import json
import os

from lib import meshkit
from lib.meshkit import add_vec, to_gltf_space

NAME = "pipeline_test"
SPEC_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "pipeline_test.json")


def load_spec():
    with open(SPEC_PATH, "r", encoding="utf-8") as handle:
        return json.load(handle)


def build_block(spec, palette, palette_material, snow_material):
    block = spec["block"]
    probes = spec["probes"]
    sx, sy, sz = block["size"]
    builder = meshkit.MeshBuilder(block["object"], palette, [palette_material, snow_material])
    builder.add_attribute("_WINDOW", "FLOAT2", (0.0, 0.0))
    builder.add_uv_map(probes["blockUvMap"], (0.0, 0.0))

    # Walls.
    builder.box((0.0, 0.0, sz / 2.0), (sx, sy, sz), block["swatch"])

    window = block["window"]
    sill = block["sill"]
    pane_w, pane_h = window["size"]
    front = -sy / 2.0
    for item in block["windows"]:
        # Glass pane, a separate shell so its attribute values do not bleed into the wall.
        builder.set_attr("_WINDOW", (1.0, item["seed"]))
        builder.set_uv_value(probes["blockUvMap"], (1.0, item["seed"]))
        pane_y = front - window["proud"] + window["depth"] / 2.0
        builder.box((item["x"], pane_y, item["z"]), (pane_w, window["depth"], pane_h), window["swatch"])

        builder.set_attr("_WINDOW", (0.0, 0.0))
        builder.set_uv_value(probes["blockUvMap"], (0.0, 0.0))
        sill_depth = sill["proud"] + 0.04
        builder.box(
            (item["x"], front - sill["proud"] + sill_depth / 2.0, item["z"] - pane_h / 2.0 - sill["height"] / 2.0),
            (sill["width"], sill_depth, sill["height"]),
            sill["swatch"],
        )

    # Snow cap on the roof: second material slot (M_Snow).
    cap = block["snowCap"]
    builder.use_material(1)
    builder.box(
        (0.0, 0.0, sz + cap["thickness"] / 2.0),
        (sx + 2.0 * cap["overhang"], sy + 2.0 * cap["overhang"], cap["thickness"]),
        "snow",
    )
    builder.use_material(0)
    return builder.finish(bevel=block["bevel"])


def build_figure(spec, palette, palette_material):
    figure = spec["figure"]
    probes = spec["probes"]
    offset = figure["offset"]
    pivots = {part["id"]: part["pivot"] for part in figure["parts"]}

    builder = meshkit.MeshBuilder(figure["object"], palette, [palette_material])
    builder.add_attribute("_PART", "FLOAT_COLOR", (0.0, 0.0, 0.0, 0.0))
    builder.add_attribute(probes["figurePartId"], "FLOAT", 0.0)
    builder.add_attribute(probes["figurePivot"], "FLOAT_VECTOR", (0.0, 0.0, 0.0))

    for piece in figure["boxes"]:
        part_id = int(piece["part"])
        pivot = to_gltf_space(add_vec(pivots[part_id], offset))
        builder.set_attr("_PART", (float(part_id), pivot[0], pivot[1], pivot[2]))
        builder.set_attr(probes["figurePartId"], float(part_id))
        builder.set_attr(probes["figurePivot"], pivot)
        builder.box(add_vec(piece["center"], offset), piece["size"], piece["swatch"])
    return builder.finish(bevel=figure["bevel"])


def build(ctx):
    spec = load_spec()
    palette_material = ctx.palette_material()
    snow_material = ctx.snow_material()

    block = build_block(spec, ctx.palette, palette_material, snow_material)
    figure = build_figure(spec, ctx.palette, palette_material)
    markers = [meshkit.add_marker(m["name"], m["type"], m["location"]) for m in spec["markers"]]

    objects = [block, figure] + markers
    glb = ctx.export(NAME, objects)
    ctx.preview(NAME, objects)
    return [glb]
