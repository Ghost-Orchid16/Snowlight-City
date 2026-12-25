"""Copy geometry-kit meshes (blender/kit) into Blender 1:1, so Blender exports exactly what the cloud
draft shows: the same triangles in the same order, the kit's corner normals as custom split
normals, its UV layers, material slots, point attributes (_WINDOW, _PART, ...), corner attributes
(_SHADE) and extras (as custom properties). No modifiers,
no auto smooth, no re-triangulation.

Markers come as empties named MK_<type>_<nnn> with the custom property `marker`, parented to their
object when the kit says so (the glTF exporter writes them as child nodes with extras).
"""

import bpy

from . import scene as scene_utils

ATTRIBUTE_FOREACH = {"FLOAT": "value", "FLOAT2": "vector", "FLOAT_VECTOR": "vector", "FLOAT_COLOR": "color"}


def to_blender(kit_mesh, materials, log=None):
    """A new object holding `kit_mesh`. materials: {material name: bpy material} for its slots."""
    mesh = bpy.data.meshes.new(kit_mesh.name)
    mesh.from_pydata([tuple(p) for p in kit_mesh.positions], [], [tuple(t) for t in kit_mesh.triangles])
    mesh.update(calc_edges=True)
    if len(mesh.polygons) != len(kit_mesh.triangles) or len(mesh.loops) != 3 * len(kit_mesh.triangles):
        raise RuntimeError("%s: Blender changed the triangles (%d faces, %d loops for %d triangles)"
                           % (kit_mesh.name, len(mesh.polygons), len(mesh.loops), len(kit_mesh.triangles)))
    for name in kit_mesh.materials:
        if name not in materials:
            raise KeyError("%s: no material named %s" % (kit_mesh.name, name))
        mesh.materials.append(materials[name])
    mesh.polygons.foreach_set("material_index", [int(i) for i in kit_mesh.tri_material])
    for layer in kit_mesh.uv_order:
        uv = mesh.uv_layers.new(name=layer)
        uv.data.foreach_set("uv", [c for value in kit_mesh.uvs[layer] for c in value])
    mesh.uv_layers.active = mesh.uv_layers["UVMap"]
    try:
        mesh.uv_layers["UVMap"].active_render = True
    except Exception:
        pass
    for name in kit_mesh.attribute_order:
        data_type, values = kit_mesh.attributes[name]
        attribute = mesh.attributes.new(name=name, type=data_type, domain="POINT")
        attribute.data.foreach_set(ATTRIBUTE_FOREACH[data_type], [float(c) for value in values for c in value])
    for name, (data_type, values) in kit_mesh.corner_attributes.items():
        attribute = mesh.attributes.new(name=name, type=data_type, domain="CORNER")
        attribute.data.foreach_set(ATTRIBUTE_FOREACH[data_type], [float(c) for value in values for c in value])
    mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
    try:
        mesh.normals_split_custom_set([tuple(n) for n in kit_mesh.normals])
    except Exception as error:  # older or newer API: say so loudly, the shading would differ
        if log is not None:
            log.warn("%s: could not set the kit's normals (%s: %s)" % (kit_mesh.name, error.__class__.__name__, error))
    mesh.update()
    obj = bpy.data.objects.new(kit_mesh.name, mesh)
    for key, value in kit_mesh.extras.items():
        obj[key] = value
    scene_utils.link(obj)
    return obj


def add_marker(marker, parents):
    """An empty for a kit marker {"name", "location", "extras", "parent"?}; parents: {name: object}."""
    obj = bpy.data.objects.new(marker["name"], None)
    obj.empty_display_type = "SPHERE"
    obj.empty_display_size = 0.08
    obj.location = tuple(float(c) for c in marker["location"])
    for key, value in (marker.get("extras") or {}).items():
        obj[key] = value
    scene_utils.link(obj)
    parent = marker.get("parent")
    if parent:
        obj.parent = parents[parent]  # parents keep identity transforms, so the location stays local
    return obj
