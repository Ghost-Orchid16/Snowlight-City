"""Cloud draft GLB writer for kit meshes (no Blender).

Writes what Blender's glTF exporter writes for the same kit meshes, with the project's options
(blender/lib/export.py): Y-up, one primitive per material, vertices split where corner normals or
UVs differ, every UV layer as TEXCOORD_n in order, custom attributes (names starting with "_") as
float accessors with their values unchanged, and marker empties as nodes whose extras carry the
custom properties. Drafts are for cloud previews and checks only and are never committed.
"""

import json
import struct

FLOAT = 5126
UNSIGNED_SHORT = 5123
UNSIGNED_INT = 5125
ARRAY_BUFFER = 34962
ELEMENT_ARRAY_BUFFER = 34963
NEAREST = 9728
CLAMP_TO_EDGE = 33071
ACCESSOR_TYPES = {1: "SCALAR", 2: "VEC2", 3: "VEC3", 4: "VEC4"}


def to_gltf(v):
    """Blender (x, y, z), Z up -> glTF (x, z, -y), Y up."""
    return (v[0], v[2], -v[1])


class _Writer:
    def __init__(self):
        self.gltf = {
            "asset": {"version": "2.0", "generator": "Snowlight geometry kit (cloud draft)"},
            "scene": 0,
            "scenes": [{"name": "Scene", "nodes": []}],
            "nodes": [],
            "meshes": [],
            "materials": [],
            "accessors": [],
            "bufferViews": [],
            "buffers": [],
        }
        self.binary = bytearray()

    def view(self, data, target=None):
        while len(self.binary) % 4:
            self.binary.append(0)
        entry = {"buffer": 0, "byteOffset": len(self.binary), "byteLength": len(data)}
        if target is not None:
            entry["target"] = target
        self.binary.extend(data)
        self.gltf["bufferViews"].append(entry)
        return len(self.gltf["bufferViews"]) - 1

    def accessor(self, values, size, with_bounds=False):
        flat = [c for value in values for c in value]
        view = self.view(struct.pack("<%df" % len(flat), *flat), ARRAY_BUFFER)
        entry = {"bufferView": view, "componentType": FLOAT, "count": len(values), "type": ACCESSOR_TYPES[size]}
        if with_bounds:
            entry["min"] = [min(v[i] for v in values) for i in range(size)]
            entry["max"] = [max(v[i] for v in values) for i in range(size)]
        self.gltf["accessors"].append(entry)
        return len(self.gltf["accessors"]) - 1

    def indices(self, values):
        wide = max(values) > 65535
        fmt = "<%d%s" % (len(values), "I" if wide else "H")
        view = self.view(struct.pack(fmt, *values), ELEMENT_ARRAY_BUFFER)
        entry = {"bufferView": view, "componentType": UNSIGNED_INT if wide else UNSIGNED_SHORT, "count": len(values), "type": "SCALAR"}
        self.gltf["accessors"].append(entry)
        return len(self.gltf["accessors"]) - 1

    def glb(self):
        if self.binary:
            while len(self.binary) % 4:
                self.binary.append(0)
            self.gltf["buffers"] = [{"byteLength": len(self.binary)}]
        for key in ("materials", "meshes", "accessors", "bufferViews", "buffers"):
            if not self.gltf[key]:
                del self.gltf[key]
        text = json.dumps(self.gltf, separators=(",", ":")).encode("utf-8")
        text += b" " * ((4 - len(text) % 4) % 4)
        chunks = struct.pack("<II", len(text), 0x4E4F534A) + text
        if self.binary:
            chunks += struct.pack("<II", len(self.binary), 0x004E4942) + bytes(self.binary)
        return struct.pack("<III", 0x46546C67, 2, 12 + len(chunks)) + chunks


def _material_entries(writer, names, palette, materials):
    """Material definitions: {"M_Palette": {"texture": True, ...}, "M_Snow": {"swatch": "snow", ...}}."""
    image_index = None
    index = {}
    for name in names:
        spec = materials[name]
        pbr = {"metallicFactor": float(spec.get("metallic", 0.0)), "roughnessFactor": float(spec.get("roughness", 0.8))}
        if spec.get("texture"):
            if image_index is None:
                view = writer.view(palette.png_bytes())
                writer.gltf["images"] = [{"bufferView": view, "mimeType": "image/png", "name": "palette"}]
                writer.gltf["samplers"] = [{"magFilter": NEAREST, "minFilter": NEAREST, "wrapS": CLAMP_TO_EDGE, "wrapT": CLAMP_TO_EDGE}]
                writer.gltf["textures"] = [{"sampler": 0, "source": 0}]
                image_index = 0
            pbr["baseColorTexture"] = {"index": 0}
        else:
            r, g, b = palette.linear(spec["swatch"])
            pbr["baseColorFactor"] = [r, g, b, 1.0]
        entry = {"name": name, "pbrMetallicRoughness": pbr}
        if spec.get("cutout"):
            entry.update({"alphaMode": "MASK", "alphaCutoff": 0.5, "doubleSided": True})
        writer.gltf["materials"].append(entry)
        index[name] = len(writer.gltf["materials"]) - 1
    return index


def _primitives(writer, mesh, material_index):
    primitives = []
    for slot, material_name in enumerate(mesh.materials):
        tris = [t for t in range(len(mesh.triangles)) if mesh.tri_material[t] == slot]
        if not tris:
            continue
        remap = {}
        corners = []  # source (vertex, corner) per output vertex
        indices = []
        for t in tris:
            for k in range(3):
                corner = 3 * t + k
                vertex = mesh.triangles[t][k]
                key = (vertex, mesh.normals[corner]) + tuple(mesh.uvs[layer][corner] for layer in mesh.uv_order) \
                    + tuple(values[corner] for _, values in mesh.corner_attributes.values())
                out = remap.get(key)
                if out is None:
                    out = len(corners)
                    remap[key] = out
                    corners.append((vertex, corner))
                indices.append(out)
        attributes = {
            "POSITION": writer.accessor([to_gltf(mesh.positions[v]) for v, _ in corners], 3, with_bounds=True),
            "NORMAL": writer.accessor([to_gltf(mesh.normals[c]) for _, c in corners], 3),
        }
        for n, layer in enumerate(mesh.uv_order):
            values = [(mesh.uvs[layer][c][0], 1.0 - mesh.uvs[layer][c][1]) for _, c in corners]
            attributes["TEXCOORD_%d" % n] = writer.accessor(values, 2)
        for name in mesh.attribute_order:
            data_type, values = mesh.attributes[name]
            size = len(values[0]) if values else 1
            attributes[name] = writer.accessor([values[v] for v, _ in corners], size)
        for name, (_, values) in mesh.corner_attributes.items():
            attributes[name] = writer.accessor([values[c] for _, c in corners], len(values[0]))
        primitives.append({"attributes": attributes, "indices": writer.indices(indices), "material": material_index[material_name], "mode": 4})
    return primitives


def write_glb(path, meshes, palette, materials, markers=()):
    """Write meshes (kit Mesh objects, one node each) and marker empties into one GLB file.

    markers: dicts {"name": "MK_bulb_000", "location": (x, y, z) Blender space, "extras": {...}}, with an
    optional "parent" (a mesh name): the marker then becomes a child of that object's node, at the same
    location (objects keep identity transforms, so the location stays in the object's own space).
    Returns per-object stats for logs.
    """
    writer = _Writer()
    used = []
    for mesh in meshes:
        mesh.check()
        for name in mesh.materials:
            if name not in used:
                used.append(name)
    material_index = _material_entries(writer, used, palette, materials)
    stats = []
    node_of = {}
    for mesh in meshes:
        node = {"name": mesh.name}
        if mesh.triangles:  # a small thing may have nothing left in its lightest version
            writer.gltf["meshes"].append({"name": mesh.name, "primitives": _primitives(writer, mesh, material_index)})
            node["mesh"] = len(writer.gltf["meshes"]) - 1
        if mesh.extras:
            node["extras"] = mesh.extras
        writer.gltf["nodes"].append(node)
        writer.gltf["scenes"][0]["nodes"].append(len(writer.gltf["nodes"]) - 1)
        node_of[mesh.name] = len(writer.gltf["nodes"]) - 1
        stats.append({"name": mesh.name, "triangles": mesh.triangle_count(), "bounds": mesh.bounds(), "area": mesh.surface_area()})
    for marker in markers:
        node = {"name": marker["name"], "translation": list(to_gltf(marker["location"]))}
        if marker.get("extras"):
            node["extras"] = marker["extras"]
        writer.gltf["nodes"].append(node)
        index = len(writer.gltf["nodes"]) - 1
        parent = marker.get("parent")
        if parent:
            if parent not in node_of:
                raise ValueError("marker %s: no object named %s" % (marker["name"], parent))
            writer.gltf["nodes"][node_of[parent]].setdefault("children", []).append(index)
        else:
            writer.gltf["scenes"][0]["nodes"].append(index)
    data = writer.glb()
    with open(path, "wb") as handle:
        handle.write(data)
    return stats
