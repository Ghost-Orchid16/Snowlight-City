"""Assemble the kit's models into the objects of an asset family (cloud drafts and Blender builds)."""

from . import lights, shade
from .brownstone import build_brownstone
from .figure import build_figure
from .plinth import build_base

# Material definitions shared by the cloud draft writer and (later) the Blender adapter. M_Cutout carries
# the cut-out cards (kit/masks.py): palette colours, seen from both sides, cut by the browser's mask sheet.
MATERIALS = {
    "M_Palette": {"texture": True, "roughness": 0.82, "metallic": 0.0},
    "M_Snow": {"swatch": "snow", "roughness": 0.75, "metallic": 0.0},
    "M_Cutout": {"texture": True, "roughness": 0.85, "metallic": 0.0, "cutout": True},
}


def markers_of(spec):
    return [{"name": m["name"], "location": tuple(m["location"]), "extras": {"marker": m["type"]}} for m in spec["markers"]]


def build_pipeline_test(spec, palette):
    """The hero pipeline test: brownstone, character and display base, plus the bulb marker."""
    hero = spec["hero"]
    lantern = hero["markers"][0]["location"]
    meshes = [
        build_brownstone(hero["brownstone"], palette, lantern),
        build_figure(hero["figure"], palette),
        build_base(hero["base"], palette),
    ]
    shade.bake(meshes, palette)  # they stand together, so they shade each other
    lights.attach(meshes, palette)
    return meshes, markers_of(hero)
