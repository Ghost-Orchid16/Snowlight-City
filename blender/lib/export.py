"""GLB export plus reports for the build log.

Exporter option names change between Blender versions, so the wanted options are checked against
the options this Blender actually has; anything missing or invalid is logged and skipped instead
of crashing the build.
"""

import json
import os
import struct

import bpy

# What we want from the glTF exporter. Validated against the running Blender before use.
WANTED_OPTIONS = {
    "export_format": "GLB",
    "use_selection": True,  # exactly the objects passed to export_glb, never preview helpers
    "export_apply": True,  # apply modifiers (bevels)
    "export_attributes": True,  # custom attributes whose names start with "_"
    "export_extras": True,  # custom properties -> extras (marker types)
    "export_yup": True,
    "export_texcoords": True,
    "export_normals": True,
    "export_tangents": False,
    "export_materials": "EXPORT",
    "export_image_format": "AUTO",
    "export_vertex_color": "NONE",  # no COLOR_0 from placeholder colour attributes
    "export_cameras": False,
    "export_lights": False,
    "export_animations": False,
    "export_skins": False,
    "export_morph": False,
}

# Options whose absence makes the export useless for this pipeline.
CRITICAL_OPTIONS = ("export_format", "export_attributes", "export_extras", "export_apply")

COMPONENT_TYPES = {5120: "i8", 5121: "u8", 5122: "i16", 5123: "u16", 5125: "u32", 5126: "f32"}


def gltf_addon_version():
    try:
        import io_scene_gltf2  # bundled with Blender

        return ".".join(str(v) for v in io_scene_gltf2.bl_info.get("version", ()))
    except Exception:
        return "unknown"


def exporter_properties():
    rna = bpy.ops.export_scene.gltf.get_rna_type()
    return {prop.identifier: prop for prop in rna.properties if prop.identifier != "rna_type"}


def describe_exporter(log):
    """Log which wanted options this Blender's glTF exporter supports (once per build)."""
    try:
        props = exporter_properties()
    except Exception:
        log.exception("Could not read the glTF exporter options")
        return
    log.info("glTF exporter: %d options available" % len(props))
    for key in sorted(WANTED_OPTIONS):
        prop = props.get(key)
        if prop is None:
            level = log.warn if key in CRITICAL_OPTIONS else log.info
            level("  %-24s MISSING in this Blender version" % key)
            continue
        detail = ""
        if prop.type == "ENUM":
            detail = " allowed=%s" % sorted(item.identifier for item in prop.enum_items)
        log.info("  %-24s ok (%s)%s" % (key, prop.type, detail))
    names = sorted(props)
    log.info("  all exporter options: %s" % ", ".join(names))


def _select_only(objects):
    view_layer = bpy.context.view_layer
    for obj in view_layer.objects:
        obj.select_set(False)
    for obj in objects:
        obj.select_set(True)
    if objects:
        view_layer.objects.active = objects[0]


def export_glb(path, objects, log):
    """Export exactly `objects` to `path` as GLB. Returns the file size in bytes."""
    folder = os.path.dirname(path)
    if folder:
        os.makedirs(folder, exist_ok=True)
    _select_only(objects)
    log.info("  exporting %d objects: %s" % (len(objects), ", ".join(o.name for o in objects)))
    wanted = dict(WANTED_OPTIONS)
    try:
        props = exporter_properties()
    except Exception:
        props = None
        log.warn("Could not read the glTF exporter options; exporting with the wanted options unchecked.")

    kwargs = {"filepath": path}
    for key, value in wanted.items():
        if props is not None:
            prop = props.get(key)
            if prop is None:
                log.warn("glTF exporter has no option '%s' here; skipped." % key)
                continue
            if prop.type == "ENUM" and value not in {item.identifier for item in prop.enum_items}:
                log.warn("glTF exporter option '%s' does not accept '%s' here; skipped." % (key, value))
                continue
        kwargs[key] = value

    result = bpy.ops.export_scene.gltf(**kwargs)
    if "FINISHED" not in result:
        raise RuntimeError("glTF export did not finish: %s" % (result,))
    if not os.path.isfile(path):
        raise RuntimeError("glTF export reported success but wrote no file")
    return os.path.getsize(path)


def mesh_report(objects, log):
    """Triangles, vertices and attributes of each mesh as exported (modifiers applied)."""
    depsgraph = bpy.context.evaluated_depsgraph_get()
    total = 0
    for obj in objects:
        if obj.type != "MESH":
            continue
        evaluated = obj.evaluated_get(depsgraph)
        mesh = evaluated.to_mesh()
        try:
            mesh.calc_loop_triangles()
            triangles = len(mesh.loop_triangles)
            total += triangles
            attributes = [
                "%s:%s:%s" % (a.name, a.domain, a.data_type)
                for a in mesh.attributes
                if not a.name.startswith(".")
            ]
            log.info(
                "  mesh %-18s %6d triangles %6d vertices | %s"
                % (obj.name, triangles, len(mesh.vertices), ", ".join(attributes))
            )
        finally:
            evaluated.to_mesh_clear()
    return total


def inspect_glb(path, log):
    """Read the GLB's JSON chunk and log what was really written (attributes, nodes, images)."""
    with open(path, "rb") as handle:
        data = handle.read()
    magic, _version, _length = struct.unpack_from("<4sII", data, 0)
    if magic != b"glTF":
        log.error("%s is not a GLB file" % log.rel(path))
        return
    chunk_length, chunk_type = struct.unpack_from("<I4s", data, 12)
    if chunk_type != b"JSON":
        log.error("%s: first chunk is not JSON" % log.rel(path))
        return
    doc = json.loads(data[20:20 + chunk_length].decode("utf-8"))
    accessors = doc.get("accessors", [])
    materials = doc.get("materials", [])

    def describe(index):
        acc = accessors[index]
        return "%s %s x%d%s" % (
            acc.get("type"),
            COMPONENT_TYPES.get(acc.get("componentType"), "?"),
            acc.get("count", 0),
            " normalized" if acc.get("normalized") else "",
        )

    log.info("  glb extensionsUsed: %s" % (doc.get("extensionsUsed") or []))
    for mesh in doc.get("meshes", []):
        for i, prim in enumerate(mesh.get("primitives", [])):
            material_index = prim.get("material")
            material_name = materials[material_index].get("name") if material_index is not None else None
            log.info("  glb mesh '%s' primitive %d (material %s):" % (mesh.get("name"), i, material_name))
            for semantic in sorted(prim.get("attributes", {})):
                log.info("      %-14s %s" % (semantic, describe(prim["attributes"][semantic])))
    for node in doc.get("nodes", []):
        log.info(
            "  glb node '%s' mesh=%s translation=%s extras=%s"
            % (node.get("name"), node.get("mesh"), node.get("translation"), node.get("extras"))
        )
    for image in doc.get("images", []):
        log.info("  glb image '%s' %s" % (image.get("name"), image.get("mimeType")))
    for sampler in doc.get("samplers", []):
        log.info("  glb sampler mag=%s min=%s" % (sampler.get("magFilter"), sampler.get("minFilter")))
