"""People for the pavements: the pipeline-test character's build, dressed in different coats, hats
and scarves, at adult or child size, some with a cup of cocoa or a shopping bag.

Each person is its own object with the six pivoted parts (_PART, _PARTID, _PARTPIVOT) exactly as
the pipeline test checks them, so the same vertex-shader walk cycle animates every one.
"""

from .figure import Figure
from .mesh import Builder, Mesh, m_scale

PIVOTS = {0: (0.0, 0.0, 0.86), 1: (0.0, 0.0, 1.43), 2: (-0.205, 0.0, 1.33), 3: (0.205, 0.0, 1.33),
          4: (-0.085, 0.0, 0.86), 5: (0.085, 0.0, 0.86)}
# What their clothes are made of, unless the catalogue says otherwise: fleece on cuffs and bobbles, knitted scarves.
CLOTHES = {"knit": "fleece_cream", "scarf": "knit_cream"}
NAMES = {0: "body", 1: "head", 2: "arm_l", 3: "arm_r", 4: "leg_l", 5: "leg_r"}


def person(spec, palette):
    scale = float(spec.get("scale", 1.0))
    parts = [{"id": i, "name": NAMES[i], "pivot": [c * scale for c in PIVOTS[i]]} for i in PIVOTS]
    mesh = Mesh(spec["id"], ["M_Palette"])
    b = Builder(mesh, palette)
    b.attribute("_PART", "FLOAT_COLOR", (0.0, 0.0, 0.0, 0.0))
    b.attribute("_PARTID", "FLOAT", 0.0)
    b.attribute("_PARTPIVOT", "FLOAT_VECTOR", (0.0, 0.0, 0.0))
    b.paint("coat_red")
    figure = Figure(b, {"parts": parts}, (0.0, 0.0, 0.0), colours=dict(CLOTHES, **spec.get("colours", {})), hat=spec.get("hat", "bobble"),
                    extras=spec.get("extras", ()))
    with b.at(m_scale((scale, scale, scale))):
        figure.build()
    mesh.check()
    return mesh
