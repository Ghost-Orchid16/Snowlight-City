"""Night preview renders: a three-quarter view like the game camera (yaw 45, pitch 55, narrow lens).

Preview-only things (ground, lights, camera, window glow, marker dots) are added AFTER the GLB
export, so they never end up in the game files. Renders use Cycles on the CPU, which works the
same on every laptop.
"""

import math
import os
import time

import bmesh
import bpy
from mathutils import Vector

from . import scene as scene_utils

PREVIEW_RESOLUTION = (1200, 900)
PREVIEW_SAMPLES = 48
WINDOW_GLOW_STRENGTH = 7.0


def _bounds(objects):
    points = []
    for obj in objects:
        if obj.type != "MESH":
            continue
        for corner in obj.bound_box:
            points.append(obj.matrix_world @ Vector(corner))
    if not points:
        return Vector((-1.0, -1.0, 0.0)), Vector((1.0, 1.0, 2.0))
    lo = Vector((min(p.x for p in points), min(p.y for p in points), min(p.z for p in points)))
    hi = Vector((max(p.x for p in points), max(p.y for p in points), max(p.z for p in points)))
    return lo, hi


def _world(palette):
    world = bpy.data.worlds.new("PreviewWorld")
    bpy.context.scene.world = world
    r, g, b = palette.linear("midnight_navy")
    world.color = (r, g, b)  # used if the world has no node tree
    tree = scene_utils.ensure_node_tree(world)
    if tree is None:
        return
    background = next((node for node in tree.nodes if node.type == "BACKGROUND"), None)
    if background is None:
        background = tree.nodes.new("ShaderNodeBackground")
        output = next((node for node in tree.nodes if node.type == "OUTPUT_WORLD"), None)
        if output is None:
            output = tree.nodes.new("ShaderNodeOutputWorld")
        tree.links.new(background.outputs[0], output.inputs[0])
    scene_utils.set_input(background, ("Color",), (r, g, b, 1.0))
    scene_utils.set_input(background, ("Strength",), 1.6)


def _ground(palette, center, radius):
    material = palette.flat_material("M_PreviewGround", "snow", roughness=0.95)
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=max(radius * 8.0, 20.0))
    mesh = bpy.data.meshes.new("PreviewGround")
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(material)
    obj = bpy.data.objects.new("PreviewGround", mesh)
    obj.location = (center.x, center.y, 0.0)
    scene_utils.link(obj)


def _lights(center, radius):
    moon_data = bpy.data.lights.new("PreviewMoon", type="SUN")
    moon_data.energy = 0.7
    moon_data.color = (0.62, 0.72, 1.0)
    try:
        moon_data.angle = math.radians(4.0)
    except Exception:
        pass
    moon = bpy.data.objects.new("PreviewMoon", moon_data)
    # Light travels towards +X+Y and down: moonlight from the front-left, camera at the front-right.
    moon.rotation_euler = (math.radians(50.0), 0.0, math.radians(-30.0))
    scene_utils.link(moon)

    lamp_data = bpy.data.lights.new("PreviewLamp", type="POINT")
    lamp_data.energy = 120.0
    lamp_data.color = (1.0, 0.74, 0.42)
    try:
        lamp_data.shadow_soft_size = 0.3
    except Exception:
        pass
    lamp = bpy.data.objects.new("PreviewLamp", lamp_data)
    lamp.location = (center.x + radius * 0.55, center.y - radius * 0.95, 3.4)
    scene_utils.link(lamp)


def _camera(center, radius, aspect, yaw_deg=45.0, pitch_deg=55.0, lens=70.0):
    data = bpy.data.cameras.new("PreviewCamera")
    data.lens = lens
    data.sensor_fit = "HORIZONTAL"
    data.sensor_width = 36.0
    data.clip_start = 0.05
    data.clip_end = 2000.0
    fov_h = 2.0 * math.atan(data.sensor_width / (2.0 * lens))
    fov_v = 2.0 * math.atan(math.tan(fov_h / 2.0) / aspect)
    distance = radius / math.sin(min(fov_h, fov_v) / 2.0) * 1.08
    yaw = math.radians(yaw_deg)
    pitch = math.radians(pitch_deg)
    horizontal = math.cos(pitch) * distance
    # Front faces -Y; yaw 45 puts the camera at the front-right, like the game camera.
    offset = Vector((math.sin(yaw) * horizontal, -math.cos(yaw) * horizontal, math.sin(pitch) * distance))
    obj = bpy.data.objects.new("PreviewCamera", data)
    obj.location = center + offset
    obj.rotation_euler = (center - obj.location).to_track_quat("-Z", "Y").to_euler()
    scene_utils.link(obj)
    bpy.context.scene.camera = obj


def _window_glow(material, palette):
    """Preview only: drive emission from the _WINDOW attribute (mask in x, warmth seed in y)."""
    tree = scene_utils.ensure_node_tree(material)
    bsdf = scene_utils.principled_bsdf(tree)
    color_in = scene_utils.find_input(bsdf, ("Emission Color", "Emission"))
    strength_in = scene_utils.find_input(bsdf, ("Emission Strength",))
    if color_in is None or strength_in is None:
        return False
    attribute = tree.nodes.new("ShaderNodeAttribute")
    attribute.attribute_type = "GEOMETRY"
    attribute.attribute_name = "_WINDOW"
    split = tree.nodes.new("ShaderNodeSeparateXYZ")
    tree.links.new(attribute.outputs["Vector"], split.inputs[0])
    ramp = tree.nodes.new("ShaderNodeValToRGB")
    amber = palette.linear("window_amber")
    gold = palette.linear("lamp_gold")
    ramp.color_ramp.elements[0].color = (amber[0], amber[1], amber[2], 1.0)
    ramp.color_ramp.elements[1].color = (gold[0], gold[1], gold[2], 1.0)
    tree.links.new(split.outputs["Y"], ramp.inputs["Fac"])
    tree.links.new(ramp.outputs["Color"], color_in)
    multiply = tree.nodes.new("ShaderNodeMath")
    multiply.operation = "MULTIPLY"
    multiply.inputs[1].default_value = WINDOW_GLOW_STRENGTH
    tree.links.new(split.outputs["X"], multiply.inputs[0])
    tree.links.new(multiply.outputs["Value"], strength_in)
    return True


def _marker_dots(markers, palette):
    """Preview only: small glowing cubes where markers are."""
    material = bpy.data.materials.new("M_PreviewMarker")
    tree = scene_utils.ensure_node_tree(material)
    bsdf = scene_utils.principled_bsdf(tree)
    r, g, b = palette.linear("lamp_gold")
    scene_utils.set_input(bsdf, ("Base Color",), (r, g, b, 1.0))
    scene_utils.set_input(bsdf, ("Emission Color", "Emission"), (r, g, b, 1.0))
    scene_utils.set_input(bsdf, ("Emission Strength",), 12.0)
    for marker in markers:
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=0.12)
        mesh = bpy.data.meshes.new("PreviewDot_" + marker.name)
        bm.to_mesh(mesh)
        bm.free()
        mesh.materials.append(material)
        dot = bpy.data.objects.new("PreviewDot_" + marker.name, mesh)
        dot.location = marker.location
        scene_utils.link(dot)


def _render(path, log):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    cycles = getattr(scene, "cycles", None)
    if cycles is not None:
        for prop, value in (
            ("device", "CPU"),
            ("samples", PREVIEW_SAMPLES),
            ("use_adaptive_sampling", True),
            ("use_denoising", True),
            ("denoiser", "OPENIMAGEDENOISE"),
        ):
            try:
                setattr(cycles, prop, value)
            except Exception:
                log.info("  (preview: Cycles option %s not available)" % prop)
    render = scene.render
    render.resolution_x, render.resolution_y = PREVIEW_RESOLUTION
    render.resolution_percentage = 100
    render.film_transparent = False
    for transform in ("AgX", "Filmic"):
        try:
            scene.view_settings.view_transform = transform
            break
        except Exception:
            continue
    try:
        scene.view_settings.exposure = 0.4
    except Exception:
        pass
    settings = render.image_settings
    for prop, value in (("file_format", "PNG"), ("color_mode", "RGB"), ("compression", 90)):
        try:
            setattr(settings, prop, value)
        except Exception:
            log.info("  (preview: image option %s not available)" % prop)
    render.filepath = path
    bpy.ops.render.render(write_still=True)


def render_preview(name, objects, palette, palette_material, previews_dir, log):
    """Render `name`.png to previews_dir. Call after the GLB export."""
    os.makedirs(previews_dir, exist_ok=True)
    bpy.context.view_layer.update()  # make sure bounds reflect the evaluated meshes
    meshes = [o for o in objects if o.type == "MESH"]
    markers = [o for o in objects if o.type == "EMPTY"]
    lo, hi = _bounds(meshes)
    center = (lo + hi) / 2.0
    radius = max((hi - lo).length / 2.0, 0.5)

    _world(palette)
    _ground(palette, center, radius)
    _lights(center, radius)
    _camera(center, radius, PREVIEW_RESOLUTION[0] / PREVIEW_RESOLUTION[1])
    if palette_material is not None and not _window_glow(palette_material, palette):
        log.warn("preview: could not wire window glow (Principled BSDF emission inputs not found)")
    _marker_dots(markers, palette)

    path = os.path.join(previews_dir, name + ".png")
    started = time.time()
    _render(path, log)
    if not os.path.isfile(path):
        raise RuntimeError("preview render finished but %s was not written" % log.rel(path))
    log.info("  preview %s (%d kB, %.1fs)" % (log.rel(path), os.path.getsize(path) // 1024, time.time() - started))
    return path
