"""The shared palette (blender/palette.json) without Blender: names, colours, texel UVs, PNG bytes.

Texel layout (same as blender/lib/palette.py and the browser): swatch i sits at column i % size and
row i // size counted from the TOP of the image. Unused texels are magenta so wrong UVs stand out.
UVs returned here are Blender UVs (origin bottom-left); glTF writers flip V.
"""

import json
import os
import struct
import zlib

UNUSED_TEXEL_SRGB = (255, 0, 255)
DEFAULT_PATH = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "palette.json")


def srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


class Palette:
    def __init__(self, json_path=DEFAULT_PATH):
        with open(json_path, "r", encoding="utf-8") as handle:
            data = json.load(handle)
        self.size = int(data["size"])
        self.swatches = data["swatches"]
        self.surfaces = data["surfaces"]
        if len(self.swatches) > self.size * self.size:
            raise ValueError("palette.json has more swatches than a %dx%d texture holds" % (self.size, self.size))
        self.index = {}
        for i, swatch in enumerate(self.swatches):
            if swatch["name"] in self.index:
                raise ValueError("palette.json lists '%s' twice" % swatch["name"])
            self.index[swatch["name"]] = i

    def index_of(self, name):
        try:
            return self.index[name]
        except KeyError:
            raise KeyError("Unknown palette swatch '%s' (add it to blender/palette.json)" % name) from None

    def glows(self, name):
        """Whether this colour is a lamp, a bulb or a pane of glass that shines at night."""
        surface = self.surfaces["swatches"][name]
        return bool(surface.get("glow")) or surface["pattern"] == "glass"

    def srgb8(self, name):
        hex_value = self.swatches[self.index_of(name)]["hex"].lstrip("#")
        return tuple(int(hex_value[i:i + 2], 16) for i in (0, 2, 4))

    def srgb(self, name):
        """Swatch colour as sRGB floats 0-1."""
        return tuple(c / 255.0 for c in self.srgb8(name))

    def linear(self, name):
        return tuple(srgb_to_linear(c) for c in self.srgb(name))

    def texel(self, name):
        """(column, row from the top) of the swatch's texel."""
        i = self.index_of(name)
        return i % self.size, i // self.size

    def uv(self, name):
        """Blender UV of the centre of the swatch's texel."""
        col, row = self.texel(name)
        return ((col + 0.5) / self.size, 1.0 - (row + 0.5) / self.size)

    def texel_rect(self, name, inset=0.0):
        """(u0, u1, v0, v1) Blender UV bounds of the swatch's texel, shrunk by `inset` texels."""
        col, row = self.texel(name)
        s = float(self.size)
        return ((col + inset) / s, (col + 1.0 - inset) / s, 1.0 - (row + 1.0 - inset) / s, 1.0 - (row + inset) / s)

    def swatch_at_uv(self, u, v):
        """Name of the swatch whose texel holds Blender UV (u, v), or None for an unused texel."""
        col = min(self.size - 1, max(0, int(u * self.size)))
        row = min(self.size - 1, max(0, int((1.0 - v) * self.size)))
        i = row * self.size + col
        return self.swatches[i]["name"] if i < len(self.swatches) else None

    def pixels(self):
        """sRGB 8-bit rows, top row first."""
        rows = []
        for row in range(self.size):
            line = []
            for col in range(self.size):
                i = row * self.size + col
                line.append(self.srgb8(self.swatches[i]["name"]) if i < len(self.swatches) else UNUSED_TEXEL_SRGB)
            rows.append(line)
        return rows

    def png_bytes(self):
        """The palette atlas as an 8-bit RGB PNG (what Blender's exporter embeds, pixel for pixel)."""
        raw = bytearray()
        for line in self.pixels():
            raw.append(0)  # filter: none
            for r, g, b in line:
                raw.extend((r, g, b))

        def chunk(kind, data):
            body = kind + data
            return struct.pack(">I", len(data)) + body + struct.pack(">I", zlib.crc32(body) & 0xFFFFFFFF)

        header = struct.pack(">IIBBBBB", self.size, self.size, 8, 2, 0, 0, 0)
        return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", header) + chunk(b"IDAT", zlib.compress(bytes(raw), 9)) + chunk(b"IEND", b"")
