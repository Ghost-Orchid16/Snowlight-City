"""Scene housekeeping: start every asset family from an empty, metric scene."""

import bpy


def _remove_all(collection):
    for block in list(collection):
        try:
            collection.remove(block, do_unlink=True)
        except TypeError:
            # Some data collections take no do_unlink argument.
            try:
                collection.remove(block)
            except Exception:
                pass
        except Exception:
            pass


def reset_scene():
    """Remove every object and data block so each asset family starts clean.

    Also clears the factory startup cube, camera and light.
    """
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj, do_unlink=True)
    for collection in (
        bpy.data.meshes,
        bpy.data.materials,
        bpy.data.images,
        bpy.data.lights,
        bpy.data.cameras,
        bpy.data.worlds,
        bpy.data.collections,
    ):
        _remove_all(collection)

    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0
    scene.frame_set(1)
    return scene


def link(obj):
    """Put an object into the active scene."""
    bpy.context.scene.collection.objects.link(obj)
    return obj


def ensure_node_tree(idblock):
    """Return the node tree of a material or world, enabling nodes on Blender versions that need it."""
    tree = getattr(idblock, "node_tree", None)
    if tree is None and hasattr(idblock, "use_nodes"):
        try:
            idblock.use_nodes = True
        except Exception:
            pass
        tree = getattr(idblock, "node_tree", None)
    return tree


def find_input(node, names):
    """The first input socket of `node` whose name is in `names` (names differ across versions)."""
    for name in names:
        socket = node.inputs.get(name)
        if socket is not None:
            return socket
    return None


def set_input(node, names, value):
    socket = find_input(node, names)
    if socket is not None:
        try:
            socket.default_value = value
            return True
        except Exception:
            return False
    return False


def principled_bsdf(tree):
    """The material's Principled BSDF, created and wired to the output if missing."""
    for node in tree.nodes:
        if node.type == "BSDF_PRINCIPLED":
            return node
    bsdf = tree.nodes.new("ShaderNodeBsdfPrincipled")
    output = None
    for node in tree.nodes:
        if node.type == "OUTPUT_MATERIAL":
            output = node
            break
    if output is None:
        output = tree.nodes.new("ShaderNodeOutputMaterial")
    tree.links.new(bsdf.outputs[0], output.inputs[0])
    return bsdf
