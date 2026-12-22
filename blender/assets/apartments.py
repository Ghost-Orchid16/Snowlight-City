"""Catalogue family "apartments": built by the geometry kit from blender/assets/catalogue.json, exported to
apartments.glb (one object per asset, each at its own origin) and previewed as a lineup."""

from assets import kit_family


def build(ctx):
    kit_family.build_family(ctx, "apartments")
