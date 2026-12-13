"""The shared palette atlas (blender/palette.json).

The palette becomes a small texture with one texel per colour swatch. Every face of every asset
gets UVs at the centre of its swatch's texel, so the whole city can share a few materials and be
batched and instanced. Texel layout: swatch i sits at column i % size, row i // size counted from
the TOP of the image (glTF/three.js convention). Unused texels are magenta so wrong UVs stand out.
"""

import json
import os

import bpy

from . import scene as scene_utils

UNUSED_TEXEL_SRGB = (1.0, 0.0, 1.0)


def srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


class Palette:
    def __init__(self, json_path):
        with open(json_path, "r", encoding="utf-8") as handle:
            data = json.load(handle)
        self.size = int(data["size"])
        self.swatches = data["swatches"]
        if len(self.swatches) > self.size * self.size:
            raise ValueError("palette.json has more swatches than a %dx%d texture holds" % (self.size, self.size))
        self.index = {}
        for i, swatch in enumerate(self.swatches):
            if swatch["name"] in self.index:
                raise ValueError("palette.json lists '%s' twice" % swatch["name"])
            self.index[swatch["name"]] = i

    def _swatch_index(self, name):
        try:
            return self.index[name]
        except KeyError:
            raise KeyError("Unknown palette swatch '%s' (add it to blender/palette.json)" % name) from None

    def srgb(self, name):
        """Swatch colour as sRGB floats 0-1."""
        hex_value = self.swatches[self._swatch_index(name)]["hex"].lstrip("#")
        return tuple(int(hex_value[i:i + 2], 16) / 255.0 for i in (0, 2, 4))

    def linear(self, name):
        """Swatch colour in Blender's linear scene space (for material colour inputs)."""
        return tuple(srgb_to_linear(c) for c in self.srgb(name))

    def uv(self, name):
        """Blender UV (origin bottom-left) of the centre of the swatch's texel.

        The glTF exporter flips V (v_gltf = 1 - v_blender), which lands on the same texel in the
        exported PNG, whose first row is the top row.
        """
        i = self._swatch_index(name)
        col = i % self.size
        row_from_top = i // self.size
        return ((col + 0.5) / self.size, 1.0 - (row_from_top + 0.5) / self.size)

    def build_image(self, tmp_dir, name="palette"):
        """Create the palette image and save it as a PNG the glTF exporter can embed."""
        size = self.size
        image = bpy.data.images.new(name, width=size, height=size, alpha=False)
        pixels = []
        # Blender image pixels start at the bottom-left; build rows bottom-up.
        for row_from_bottom in range(size):
            row_from_top = size - 1 - row_from_bottom
            for col in range(size):
                i = row_from_top * size + col
                if i < len(self.swatches):
                    r, g, b = self.srgb(self.swatches[i]["name"])
                else:
                    r, g, b = UNUSED_TEXEL_SRGB
                pixels.extend((r, g, b, 1.0))
        image.pixels.foreach_set(pixels)
        image.update()
        path = os.path.join(tmp_dir, name + ".png")
        image.filepath_raw = path
        image.file_format = "PNG"
        image.save()
        return image

    def material(self, image, name="M_Palette"):
        """The shared palette material: base colour from the atlas, nearest ('Closest') sampling."""
        material = bpy.data.materials.new(name)
        tree = scene_utils.ensure_node_tree(material)
        bsdf = scene_utils.principled_bsdf(tree)
        texture = tree.nodes.new("ShaderNodeTexImage")
        texture.name = "Palette"
        texture.label = "Palette"
        texture.image = image
        texture.interpolation = "Closest"
        texture.location = (-420, 220)
        tree.links.new(texture.outputs["Color"], scene_utils.find_input(bsdf, ("Base Color",)))
        scene_utils.set_input(bsdf, ("Roughness",), 0.82)
        scene_utils.set_input(bsdf, ("Metallic",), 0.0)
        scene_utils.set_input(bsdf, ("Specular IOR Level", "Specular"), 0.3)
        return material

    def flat_material(self, name, swatch, roughness=0.9):
        """A texture-free material with one palette colour (e.g. M_Snow for snow caps)."""
        material = bpy.data.materials.new(name)
        tree = scene_utils.ensure_node_tree(material)
        bsdf = scene_utils.principled_bsdf(tree)
        r, g, b = self.linear(swatch)
        scene_utils.set_input(bsdf, ("Base Color",), (r, g, b, 1.0))
        scene_utils.set_input(bsdf, ("Roughness",), roughness)
        scene_utils.set_input(bsdf, ("Metallic",), 0.0)
        try:
            material.diffuse_color = (r, g, b, 1.0)
        except Exception:
            pass
        return material
