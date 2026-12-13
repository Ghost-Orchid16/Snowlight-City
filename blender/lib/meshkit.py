"""MeshBuilder: build one mesh from simple pieces with palette UVs and per-vertex attributes.

Conventions (see blender/README.md):
- 1 unit = 1 metre, Z up, the asset's front faces -Y, origin at the base centre.
- Objects keep identity transforms: geometry is placed in mesh space, so attribute values that
  hold positions (pivots) line up with the exported vertex positions.
- Custom attributes are POINT-domain and named with a leading underscore (_WINDOW, _PART, ...),
  which the glTF exporter writes as custom vertex attributes (three.js sees them lowercased).
- Values holding positions must be given in glTF space (x, z, -y): the exporter converts vertex
  positions from Z-up to Y-up but cannot know that a custom attribute is a position.
"""

import math

import bmesh
import bpy

from . import scene as scene_utils

ATTRIBUTE_SIZES = {"FLOAT": 1, "FLOAT2": 2, "FLOAT_VECTOR": 3, "FLOAT_COLOR": 4}
ATTRIBUTE_FOREACH = {"FLOAT": "value", "FLOAT2": "vector", "FLOAT_VECTOR": "vector", "FLOAT_COLOR": "color"}

# Box faces as corner indices, all wound counter-clockwise seen from outside (normals outward).
# Corners: 0..3 bottom (-x-y, +x-y, +x+y, -x+y), 4..7 the same on top.
BOX_QUADS = (
    (0, 3, 2, 1),  # bottom  -Z
    (4, 5, 6, 7),  # top     +Z
    (0, 1, 5, 4),  # front   -Y
    (1, 2, 6, 5),  # right   +X
    (2, 3, 7, 6),  # back    +Y
    (3, 0, 4, 7),  # left    -X
)


def to_gltf_space(v):
    """Blender (x, y, z), Z up  ->  glTF (x, z, -y), Y up. Same conversion the exporter applies."""
    return (float(v[0]), float(v[2]), -float(v[1]))


def add_vec(a, b):
    return tuple(float(x) + float(y) for x, y in zip(a, b))


class MeshBuilder:
    """Collects pieces into one bmesh, tracking per-vertex attribute values.

    Call set_attr() before adding a piece: every vertex created afterwards takes the current
    value, so each piece (a window pane, an arm) carries constant values. Pieces are separate
    shells and vertices are never merged, so the value lists stay aligned with the mesh.
    """

    def __init__(self, name, palette, materials):
        self.name = name
        self.palette = palette
        self.materials = list(materials)
        self.material_index = 0
        self.bm = bmesh.new()
        self.uv_layer = self.bm.loops.layers.uv.new("UVMap")
        self.attr_types = {}
        self.attr_values = {}
        self.attr_current = {}
        self.extra_uv = {}
        self.vertex_count = 0

    # -- attributes ------------------------------------------------------------------------

    def add_attribute(self, name, data_type, default):
        size = ATTRIBUTE_SIZES[data_type]
        value = (float(default),) if size == 1 else tuple(float(c) for c in default)
        if len(value) != size:
            raise ValueError("%s: default needs %d values" % (name, size))
        self.attr_types[name] = data_type
        self.attr_values[name] = [value] * self.vertex_count
        self.attr_current[name] = value

    def set_attr(self, name, value):
        size = ATTRIBUTE_SIZES[self.attr_types[name]]
        value = (float(value),) if size == 1 else tuple(float(c) for c in value)
        if len(value) != size:
            raise ValueError("%s: needs %d values, got %d" % (name, size, len(value)))
        self.attr_current[name] = value

    def add_uv_map(self, name, default=(0.0, 0.0)):
        """An extra UV map (exported as TEXCOORD_n). Faces get the current value set below."""
        self.extra_uv[name] = [self.bm.loops.layers.uv.new(name), tuple(default)]

    def set_uv_value(self, name, value):
        self.extra_uv[name][1] = (float(value[0]), float(value[1]))

    def use_material(self, index):
        if not 0 <= index < len(self.materials):
            raise IndexError("material slot %d does not exist" % index)
        self.material_index = index

    # -- geometry ------------------------------------------------------------------------------

    def _vert(self, co):
        vert = self.bm.verts.new(co)
        for name, values in self.attr_values.items():
            values.append(self.attr_current[name])
        self.vertex_count += 1
        return vert

    def _paint(self, faces, swatch):
        uv = self.palette.uv(swatch)
        for face in faces:
            face.material_index = self.material_index
            for loop in face.loops:
                loop[self.uv_layer].uv = uv
                for layer, value in self.extra_uv.values():
                    loop[layer].uv = value

    def box(self, center, size, swatch):
        """Axis-aligned box around `center` with edge lengths `size` (x, y, z)."""
        cx, cy, cz = (float(c) for c in center)
        hx, hy, hz = (float(s) / 2.0 for s in size)
        corners = (
            (cx - hx, cy - hy, cz - hz),
            (cx + hx, cy - hy, cz - hz),
            (cx + hx, cy + hy, cz - hz),
            (cx - hx, cy + hy, cz - hz),
            (cx - hx, cy - hy, cz + hz),
            (cx + hx, cy - hy, cz + hz),
            (cx + hx, cy + hy, cz + hz),
            (cx - hx, cy + hy, cz + hz),
        )
        verts = [self._vert(c) for c in corners]
        faces = [self.bm.faces.new([verts[i] for i in quad]) for quad in BOX_QUADS]
        self._paint(faces, swatch)
        return faces

    # -- finishing -----------------------------------------------------------------------------

    def finish(self, bevel=None, bevel_segments=2):
        """Write the mesh and attributes, create the object and optionally add a bevel modifier."""
        mesh = bpy.data.meshes.new(self.name)
        self.bm.to_mesh(mesh)
        self.bm.free()
        if len(mesh.vertices) != self.vertex_count:
            raise RuntimeError(
                "%s: mesh has %d vertices but %d attribute values were tracked"
                % (self.name, len(mesh.vertices), self.vertex_count)
            )
        for material in self.materials:
            mesh.materials.append(material)
        _activate_uv_map(mesh, "UVMap")

        if any(t == "FLOAT_COLOR" for t in self.attr_types.values()):
            # A plain colour attribute first, so it (not a custom FLOAT_COLOR attribute such as
            # _PART) becomes the mesh's active/render colour, which the exporter treats as COLOR_0.
            _add_placeholder_color(mesh)

        for name, data_type in self.attr_types.items():
            attribute = mesh.attributes.new(name=name, type=data_type, domain="POINT")
            flat = [c for value in self.attr_values[name] for c in value]
            attribute.data.foreach_set(ATTRIBUTE_FOREACH[data_type], flat)

        _set_shading(mesh, smooth=bevel is not None)
        mesh.update()

        obj = bpy.data.objects.new(self.name, mesh)
        scene_utils.link(obj)
        if bevel:
            add_bevel(obj, bevel, bevel_segments)
        return obj


def _activate_uv_map(mesh, name):
    """The palette UVs must be the active render UV map: the exporter writes it as TEXCOORD_0."""
    layer = mesh.uv_layers.get(name)
    if layer is None:
        return
    try:
        mesh.uv_layers.active = layer
        layer.active_render = True
    except Exception:
        pass


def _set_shading(mesh, smooth):
    """Smooth shading for bevelled meshes (hardened normals keep the flat faces flat)."""
    try:
        if smooth:
            mesh.shade_smooth()
        else:
            mesh.shade_flat()
    except AttributeError:  # Blender before 4.1
        for polygon in mesh.polygons:
            polygon.use_smooth = smooth


def _add_placeholder_color(mesh):
    try:
        color = mesh.color_attributes.new(name="Col", type="BYTE_COLOR", domain="CORNER")
        color.data.foreach_set("color", [1.0] * (len(mesh.loops) * 4))
        mesh.color_attributes.active_color = color
        mesh.color_attributes.render_color_index = mesh.color_attributes.find("Col")
    except Exception:
        pass


def add_bevel(obj, width, segments=2, angle_deg=35.0):
    """Soft bevels on visible edges (applied at export). Hardened normals keep flat faces flat."""
    modifier = obj.modifiers.new(name="Bevel", type="BEVEL")
    modifier.width = float(width)
    modifier.segments = int(segments)
    modifier.limit_method = "ANGLE"
    modifier.angle_limit = math.radians(angle_deg)
    for prop, value in (
        ("use_clamp_overlap", True),
        ("harden_normals", True),
        ("profile", 0.5),
        ("miter_outer", "MITER_ARC"),
    ):
        try:
            setattr(modifier, prop, value)
        except Exception:
            pass
    return modifier


def add_marker(name, marker_type, location):
    """A named empty that marks a point for the browser (bulbs, lamp heads...).

    The glTF exporter writes it as a node; its custom property becomes node extras {"marker": type}.
    Name markers MK_<type>_<nnn>.
    """
    obj = bpy.data.objects.new(name, None)
    obj.empty_display_type = "SPHERE"
    obj.empty_display_size = 0.08
    obj.location = tuple(float(c) for c in location)
    obj["marker"] = marker_type
    scene_utils.link(obj)
    return obj
