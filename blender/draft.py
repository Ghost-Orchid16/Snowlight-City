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
from concurrent.futures import ProcessPoolExecutor

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)

from kit import catalogue  # noqa: E402
from kit.glb import write_glb  # noqa: E402
from kit.palette import Palette  # noqa: E402
from kit.scene import MATERIALS, build_pipeline_test  # noqa: E402


SLOWEST_FIRST = ("skyline", "shops", "flats", "stores", "apartments", "trees", "landmarks", "rowhouses", "lofts", "houses", "towers", "civic", "people", "vehicles", "bridges", "skyline_far", "flats_far", "shops_far", "apartments_far", "stores_far")


def build(name, out):
    """Build and write one family; returns its lines for the log."""
    start = time.time()
    palette = Palette()
    if name == "pipeline_test":
        with open(os.path.join(HERE, "assets", "pipeline_test.json"), "r", encoding="utf-8") as handle:
            meshes, markers = build_pipeline_test(json.load(handle), palette)
    else:
        meshes, markers = catalogue.build_family(catalogue.load(), name, palette)
    lines, total = [], 0
    for entry in write_glb(os.path.join(out, name + ".glb"), meshes, palette, MATERIALS, markers):
        lo, hi = entry["bounds"]
        size = tuple(round(h - l, 2) for l, h in zip(lo, hi))
        lines.append("  %-24s %6d triangles  size %s m" % (entry["name"], entry["triangles"], size))
        total += entry["triangles"]
    lines.append("draft: %s.glb  %d objects, %d triangles, %d markers, %.2f s" % (name, len(meshes), total, len(markers), time.time() - start))
    return "\n".join(lines)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", default=os.path.join(os.path.dirname(HERE), ".cache", "draft", "export"))
    parser.add_argument("--only", default="", help="comma-separated families (pipeline_test, rowhouses, ...)")
    args = parser.parse_args()
    only = {name.strip() for name in args.only.split(",") if name.strip()}
    os.makedirs(args.out, exist_ok=True)
    names = ["pipeline_test"] + catalogue.families(catalogue.load())
    names = [name for name in names if not only or name in only]
    order = sorted(names, key=lambda n: SLOWEST_FIRST.index(n) if n in SLOWEST_FIRST else len(SLOWEST_FIRST))
    with ProcessPoolExecutor() as pool:  # one process per core
        jobs = {name: pool.submit(build, name, args.out) for name in order}
        for name in names:
            print(jobs[name].result())


if __name__ == "__main__":
    main()
