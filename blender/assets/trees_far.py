"""Catalogue family "trees_far": the light versions of the trees for seeing the city from afar, built by the
geometry kit from blender/assets/catalogue.json ("far_of" entries) and exported to trees_far.glb."""

from assets import kit_family


def build(ctx):
    kit_family.build_family(ctx, "trees_far")
