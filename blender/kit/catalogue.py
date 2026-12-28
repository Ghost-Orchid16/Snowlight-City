"""The asset catalogue: every building, street piece and person listed in
blender/assets/catalogue.json, built by its archetype and grouped into families (one GLB each).

The same code runs in the cloud (python3 blender/draft.py writes draft GLBs) and in Blender on the
laptop (blender/assets/catalogue_family.py copies the meshes 1:1 and exports them), so both agree.
"""

import json
import os

from . import avenue, bridges, civic, flats, grounds, houses, ironwork, landmarks, lights, people, rears, rowhouses, shade, shapes, shops, skyline, street, towers, trees, vehicles, water
from .mesh import v_cross, v_norm, v_sub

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
    "swings": grounds.swings,
    "slide": grounds.slide,
    "seesaw": grounds.seesaw,
    "climber": grounds.climber,
    "roundabout": grounds.roundabout,
    "snow_fort": grounds.snow_fort,
    "sledge": grounds.sledge,
    "picnic_table": grounds.picnic_table,
    "cocoa_kiosk": grounds.cocoa_kiosk,
    "bandstand": grounds.bandstand,
    "fountain_frozen": grounds.fountain_frozen,
    "street_clock": grounds.street_clock,
    "carousel": grounds.carousel,
    "rink": grounds.rink,
    "hoop": grounds.hoop,
    "shed": grounds.shed,
    "fence_board": grounds.fence_board,
    "air_snowman": grounds.air_snowman,
    "air_penguin": grounds.air_penguin,
    "deer_lights": grounds.deer_lights,
    "candy_canes": grounds.candy_canes,
    "woodpile": grounds.woodpile,
    "cabin": grounds.cabin,
    "pier_wood": grounds.pier_wood,
    "ice_hut": grounds.ice_hut,
    "boat": grounds.boat,
    "lantern_post": grounds.lantern_post,
    "bridge_stone": bridges.bridge_stone,
    "bridge_truss": bridges.bridge_truss,
    "bridge_cables": bridges.bridge_cables,
    "city_hall": landmarks.city_hall,
    "school": landmarks.school,
    "chapel": landmarks.chapel,
    "playhouse": landmarks.playhouse,
    "market_hall": landmarks.market_hall,
    "courtyard": flats.courtyard,
    "walkup": flats.walkup,
    "loft": flats.loft,
    "office_house": flats.office_house,
    "pier_tower": skyline.pier_tower,
    "pyramid_tower": skyline.pyramid_tower,
    "round_tower": skyline.round_tower,
    "slant_tower": skyline.slant_tower,
    "terrace_tower": skyline.terrace_tower,
    "streetlight_classic": street.streetlight_classic,
    "streetlight_twin": street.streetlight_twin,
    "streetlight_cobra": street.streetlight_cobra,
    "pavement_straight": street.pavement_straight,
    "pavement_corner": street.pavement_corner,
    "road": street.road,
    "avenue_straight": avenue.avenue_straight,
    "avenue_crosswalk": avenue.avenue_crosswalk,
    "avenue_crossing": avenue.avenue_crossing,
    "avenue_bend": avenue.avenue_bend,
    "street_arch": avenue.street_arch,
    "festoon_post": avenue.festoon_post,
    "name_sign": street.name_sign,
    "name_blade": street.name_blade,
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
    "wall_windows": rears.wall_windows,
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
    "sedan": vehicles.sedan,
    "wagon": vehicles.wagon,
    "pickup": vehicles.pickup,
    "van": vehicles.van,
    "school_bus": vehicles.school_bus,
    "snowplough": vehicles.snowplough,
}


# Metres: what light versions leave out, by level or for a family: pieces shorter than the first number, or
# thinner than the second.
TINY = {1: (0.2, 0.03), "people_far": (0.12, 0.02), "vehicles_far": (0.14, 0.02),
        2: (1.0, 0.25), "people_least": (0.1, 0.02), "vehicles_least": (0.5, 0.15), "trees_least": (0.3, 0.1)}


def load(path=CATALOGUE_PATH):
    """The catalogue, with the light versions of its assets, for seeing them from afar.

    Every asset of the families listed under "light" gets two, <id>_far in <family>_far and <id>_least in
    <family>_least: the same code builds them, with fewer and larger faces (shapes.coarse()). Trees have their
    own way to be light: an entry with "far_of" takes everything from that entry, so they always stay the same
    tree."""
    with open(path, "r", encoding="utf-8") as handle:
        data = json.load(handle)
    by_id = {entry["id"]: entry for entry in data["assets"]}
    assets = [dict(by_id[entry["far_of"]], far=True, **entry) if "far_of" in entry else entry for entry in data["assets"]]
    data["assets"] = (assets + [dict(entry, id=entry["id"] + "_far", family=family + "_far", light=1)
                                for family in data["light"] for entry in assets if entry["family"] == family]
                      + [dict(entry, id=entry.get("far_of", entry["id"]) + "_least", family=family + "_least", light=2)
                         for family in data["light"] + ["trees"] for entry in assets if entry["family"] == (family if family != "trees" else "trees_far")])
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
    if entry.get("light"):
        with shapes.coarse(TINY.get(entry["family"], TINY[entry["light"]]), entry["light"]):
            result = maker(entry, palette)
        mesh = result[0] if isinstance(result, tuple) else result
        mesh.keep(lambda t: _seen_from_above(mesh, t))
        return mesh, []
    result = maker(entry, palette)
    if isinstance(result, tuple):
        return result
    return result, []


def _seen_from_above(mesh, t):
    """The camera never looks from below: it is always higher than 36 degrees above what lies far away."""
    a, b, c = (mesh.positions[i] for i in mesh.triangles[t])
    return v_norm(v_cross(v_sub(b, a), v_sub(c, a)))[2] > -0.8


def build_family(catalogue, family, palette):
    """All meshes of a family with their soft shade (kit/shade.py) and light sources (kit/lights.py), and their markers (children of their
    object, numbered per family)."""
    meshes, markers = [], []
    counters = {}
    for entry in catalogue["assets"]:
        if entry["family"] != family:
            continue
        mesh, local = build_asset(entry, palette)
        shade.bake([mesh], palette, ground=not entry.get("light"))
        if not entry.get("light") and not (family == "vehicles" or entry["archetype"] == "traffic_light"):  # lamps that move or change: the browser sees to their light (src/world/movers.ts)
            lights.attach([mesh], palette)
        meshes.append(mesh)
        for marker in local:
            kind = marker["type"]
            n = counters.get(kind, 0)
            counters[kind] = n + 1
            markers.append({"name": "MK_%s_%03d" % (kind, n), "location": tuple(marker["location"]),
                            "extras": {"marker": kind}, "parent": mesh.name})
    return meshes, markers
