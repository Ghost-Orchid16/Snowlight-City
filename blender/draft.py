"""Cloud drafts of the geometry kit's assets: plain Python 3, no Blender.

    python3 blender/draft.py --out .cache/draft/export

Writes the same objects the laptop's Blender build exports (see kit/scene.py), so the cloud can
preview and check them. `npm run draft` runs this, then optimises the result like `npm run models`.
"""

import argparse
import json
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)

from kit import catalogue  # noqa: E402
from kit.glb import write_glb  # noqa: E402
from kit.palette import Palette  # noqa: E402
from kit.scene import MATERIALS, build_pipeline_test  # noqa: E402


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", default=os.path.join(os.path.dirname(HERE), ".cache", "draft", "export"))
    parser.add_argument("--only", default="", help="comma-separated families (pipeline_test, rowhouses, ...)")
    args = parser.parse_args()
    only = {name.strip() for name in args.only.split(",") if name.strip()}
    os.makedirs(args.out, exist_ok=True)
    palette = Palette()
    with open(os.path.join(HERE, "assets", "pipeline_test.json"), "r", encoding="utf-8") as handle:
        spec = json.load(handle)
    jobs = [("pipeline_test", lambda: build_pipeline_test(spec, palette))]
    cat = catalogue.load()
    for family in catalogue.families(cat):
        jobs.append((family, lambda family=family: catalogue.build_family(cat, family, palette)))
    for name, build in jobs:
        if only and name not in only:
            continue
        start = time.time()
        meshes, markers = build()
        path = os.path.join(args.out, name + ".glb")
        stats = write_glb(path, meshes, palette, MATERIALS, markers)
        total = 0
        for entry in stats:
            lo, hi = entry["bounds"]
            size = tuple(round(h - l, 2) for l, h in zip(lo, hi))
            print("  %-24s %6d triangles  size %s m" % (entry["name"], entry["triangles"], size))
            total += entry["triangles"]
        print("draft: %s.glb  %d objects, %d triangles, %d markers, %.2f s" % (name, len(meshes), total, len(markers), time.time() - start))


if __name__ == "__main__":
    main()
