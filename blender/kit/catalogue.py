"""The asset catalogue: every building, street piece and person listed in
blender/assets/catalogue.json, built by its archetype and grouped into families (one GLB each).

The same code runs in the cloud (python3 blender/draft.py writes draft GLBs) and in Blender on the
laptop (blender/assets/catalogue_family.py copies the meshes 1:1 and exports them), so both agree.
"""

import json
import os

from . import civic, houses, ironwork, lights, people, rowhouses, shade, shops, street, towers, trees, water

CATALOGUE_PATH = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "assets", "catalogue.json")

ARCHETYPES = {
    "rowhouse": rowhouses.rowhouse,
    "painted": rowhouses.painted,
    "house": houses.house,
    "shop": shops.shop,
    "cafe": shops.cafe,
    "restaurant": shops.restaurant,
    "diner": shops.diner,
    "bank": civic.bank,
    "firehouse": civic.firehouse,
    "church": civic.church,
    "library": civic.library,
    "cinema": civic.cinema,
    "deco_tower": towers.deco_tower,
    "office_tower": towers.office_tower,
    "apartment": towers.apartment,
    "hotel": towers.hotel,
    "streetlight_classic": street.streetlight_classic,
    "streetlight_twin": street.streetlight_twin,
    "streetlight_cobra": street.streetlight_cobra,
    "pavement_straight": street.pavement_straight,
    "pavement_corner": street.pavement_corner,
    "road": street.road,
    "hydrant": street.hydrant,
    "mailbox": street.mailbox,
    "bench": street.bench,
    "traffic_light": street.traffic_light,
    "stop_sign": street.stop_sign,
    "street_sign": street.street_sign,
    "trash_can": street.trash_can,
    "snowman": street.snowman,
    "garland_span": street.garland_span,
    "string_lights_span": street.string_lights_span,
    "wall_lantern": street.wall_lantern,
    "fence_iron": ironwork.fence_iron,
    "fence_picket": ironwork.fence_picket,
    "fence_post": ironwork.fence_post,
    "gate_iron": ironwork.gate_iron,
    "streetlight_snowflake": ironwork.streetlight_snowflake,
    "snowflake_span": ironwork.snowflake_span,
    "person": people.person,
    "tree": trees.tree,
    "fir": trees.fir,
    "shrub": trees.shrub,
    "quay_straight": water.quay_straight,
    "ice_floe": water.ice_floe,
    "rocks": water.rocks,
    "reeds": water.reeds,
}


def load(path=CATALOGUE_PATH):
    """The catalogue. An entry with "far_of" is the light version of another asset, for seeing it from afar:
    it takes everything from that entry, so the two always stay the same tree."""
    with open(path, "r", encoding="utf-8") as handle:
        data = json.load(handle)
    by_id = {entry["id"]: entry for entry in data["assets"]}
    data["assets"] = [dict(by_id[entry["far_of"]], far=True, **entry) if "far_of" in entry else entry for entry in data["assets"]]
    return data


def families(catalogue):
    """Family names in catalogue order."""
    seen = []
    for entry in catalogue["assets"]:
        if entry["family"] not in seen:
            seen.append(entry["family"])
    return seen


def build_asset(entry, palette):
    """(mesh, markers) for one catalogue entry. Archetypes return a mesh, or (mesh, markers)."""
    maker = ARCHETYPES[entry["archetype"]]
    result = maker(entry, palette)
    if isinstance(result, tuple):
        return result
    return result, []


def build_family(catalogue, family, palette):
    """All meshes of a family with their soft shade (kit/shade.py) and light sources (kit/lights.py), and their markers (children of their
    object, numbered per family)."""
    meshes, markers = [], []
    counters = {}
    for entry in catalogue["assets"]:
        if entry["family"] != family:
            continue
        mesh, local = build_asset(entry, palette)
        shade.bake([mesh], palette)
        lights.attach([mesh], palette)
        meshes.append(mesh)
        for marker in local:
            kind = marker["type"]
            n = counters.get(kind, 0)
            counters[kind] = n + 1
            markers.append({"name": "MK_%s_%03d" % (kind, n), "location": tuple(marker["location"]),
                            "extras": {"marker": kind}, "parent": mesh.name})
    return meshes, markers
