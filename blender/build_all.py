"""Snowlight City asset build: the single entry point for Blender.

Runs on the laptop with Blender 5.3.1, never in the cloud. Usually started by blender/build.ps1;
it can also be run directly from the repository folder:

    blender --background --factory-startup --python-exit-code 1 --python blender/build_all.py -- --out blender/export

Options after "--" (relative paths are relative to the repository folder):
    --out DIR         where GLB files go (default blender/export)
    --previews DIR    where preview PNGs go (default blender/previews)
    --only a,b        build only these families (default: all)
    --no-preview      skip the preview renders (faster)
    --list            list the families and stop

Everything is written to blender/build_log.txt, which the laptop commits so the cloud session can
read exactly what happened. Exit code 0 means every family built cleanly; 1 means something failed.
"""

import argparse
import datetime
import importlib
import os
import platform
import shutil
import sys
import tempfile
import time

BLENDER_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.dirname(BLENDER_DIR)
if sys.path[:1] != [BLENDER_DIR]:
    sys.path.insert(0, BLENDER_DIR)

import bpy  # noqa: E402

import lib  # noqa: E402

if os.path.dirname(os.path.abspath(lib.__file__)) != os.path.join(BLENDER_DIR, "lib"):
    raise ImportError("Imported a different 'lib' package (%s); expected blender/lib." % lib.__file__)

from lib import export, preview  # noqa: E402
from lib import scene as scene_utils  # noqa: E402
from lib.log import BuildLog  # noqa: E402
from lib.palette import Palette  # noqa: E402

# Asset families, in build order. Each is a module in blender/assets/ with build(ctx). After the
# Phase 0 pipeline test come the catalogue families (blender/assets/catalogue.json, built by the kit).
FAMILIES = ["pipeline_test", "rowhouses", "houses", "shops", "civic", "towers", "apartments", "street", "people", "trees", "trees_far", "water"]

EXPECTED_BLENDER = (5, 3)
DEV_BRANCH = "claude/compassionate-sagan-xpx6ti"
LOG_PATH = os.path.join(BLENDER_DIR, "build_log.txt")
PALETTE_PATH = os.path.join(BLENDER_DIR, "palette.json")


class BuildContext:
    """What a family's build(ctx) gets: the palette, shared materials, export and preview."""

    def __init__(self, log, palette, out_dir, previews_dir, tmp_dir, previews_enabled):
        self.log = log
        self.palette = palette
        self.out_dir = out_dir
        self.previews_dir = previews_dir
        self.tmp_dir = tmp_dir
        self.previews_enabled = previews_enabled
        self.glbs = []
        self.previews = []
        self.preview_failures = 0
        self._palette_material = None
        self._snow_material = None
        self._cutout_material = None

    def new_scene(self):
        """Start from an empty scene. Families that export several assets call this before each."""
        scene_utils.reset_scene()
        self._palette_material = None
        self._snow_material = None
        self._cutout_material = None

    def palette_material(self):
        """M_Palette: the shared atlas material (created once per scene)."""
        if self._palette_material is None:
            image = self.palette.build_image(self.tmp_dir)
            self._palette_material = self.palette.material(image)
        return self._palette_material

    def snow_material(self):
        """M_Snow: flat snow material for snow caps (no texture)."""
        if self._snow_material is None:
            self._snow_material = self.palette.flat_material("M_Snow", "snow", roughness=0.75)
        return self._snow_material

    def cutout_material(self):
        """M_Cutout: palette colours on cut-out cards. Only the browser cuts them to shape (it draws the
        shapes, src/world/masks.ts), so a Blender preview shows whole cards."""
        if self._cutout_material is None:
            self._cutout_material = self.palette.material(self.palette_material().node_tree.nodes["Palette"].image, name="M_Cutout")
            self._cutout_material.use_backface_culling = False  # exported as double-sided
        return self._cutout_material

    def export(self, name, objects):
        """Export `objects` to <out>/<name>.glb and log what was really written."""
        path = os.path.join(self.out_dir, name + ".glb")
        started = time.time()
        size = export.export_glb(path, objects, self.log)
        self.log.info("  wrote %s (%.1f kB, %.1fs)" % (self.log.rel(path), size / 1024.0, time.time() - started))
        triangles = export.mesh_report(objects, self.log)
        self.log.info("  %s: %d triangles in total" % (name, triangles))
        export.inspect_glb(path, self.log)
        self.glbs.append(path)
        return path

    def preview(self, name, objects):
        """Render <previews>/<name>.png. Call after export(): preview helpers are never exported."""
        if not self.previews_enabled:
            self.log.info("  preview skipped (--no-preview)")
            return None
        try:
            path = preview.render_preview(
                name, objects, self.palette, self._palette_material, self.previews_dir, self.log
            )
        except Exception:
            self.preview_failures += 1
            self.log.exception("Preview render failed for %s (the GLB itself was written)" % name)
            return None
        self.previews.append(path)
        return path


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    parser = argparse.ArgumentParser(prog="build_all.py", description="Build Snowlight City assets.")
    parser.add_argument("--out", default="blender/export")
    parser.add_argument("--previews", default="blender/previews")
    parser.add_argument("--only", default="")
    parser.add_argument("--no-preview", action="store_true")
    parser.add_argument("--list", action="store_true")
    return parser.parse_args(argv)


def repo_path(path):
    return path if os.path.isabs(path) else os.path.normpath(os.path.join(REPO_ROOT, path))


def text(value):
    return value.decode("utf-8", "replace") if isinstance(value, bytes) else str(value)


def git_info():
    """Branch and commit, read straight from .git (no git executable needed)."""
    git_dir = os.path.join(REPO_ROOT, ".git")
    try:
        if os.path.isfile(git_dir):  # worktree: ".git" is a file pointing at the real folder
            with open(git_dir, "r", encoding="utf-8") as handle:
                git_dir = os.path.join(REPO_ROOT, handle.read().split("gitdir:", 1)[1].strip())
        with open(os.path.join(git_dir, "HEAD"), "r", encoding="utf-8") as handle:
            head = handle.read().strip()
        if not head.startswith("ref:"):
            return "(detached)", head[:12]
        ref = head[4:].strip()
        branch = ref[len("refs/heads/"):] if ref.startswith("refs/heads/") else ref
        ref_file = os.path.join(git_dir, *ref.split("/"))
        if os.path.isfile(ref_file):
            with open(ref_file, "r", encoding="utf-8") as handle:
                return branch, handle.read().strip()[:12]
        packed = os.path.join(git_dir, "packed-refs")
        if os.path.isfile(packed):
            with open(packed, "r", encoding="utf-8") as handle:
                for line in handle:
                    parts = line.strip().split(" ")
                    if len(parts) == 2 and parts[1] == ref:
                        return branch, parts[0][:12]
        return branch, "(no commits)"
    except Exception as error:  # never fail a build over this
        return "(unknown: %s)" % error.__class__.__name__, "(unknown)"


def log_header(log, args, families, out_dir, previews_dir):
    log.info("Snowlight City asset build")
    log.info("started (UTC): %s" % datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"))
    log.info(
        "blender: %s (hash %s, built %s)"
        % (bpy.app.version_string, text(bpy.app.build_hash), text(bpy.app.build_date))
    )
    log.info("python: %s | platform: %s" % (platform.python_version(), platform.platform(terse=True)))
    log.info("glTF add-on: %s" % export.gltf_addon_version())
    branch, commit = git_info()
    log.info("git: branch %s, commit %s" % (branch, commit))
    log.info("families: %s" % ", ".join(families))
    log.info("output: %s | previews: %s%s" % (
        log.rel(out_dir), log.rel(previews_dir), " (disabled)" if args.no_preview else ""))
    if tuple(bpy.app.version[:2]) != EXPECTED_BLENDER:
        log.warn(
            "These scripts target Blender %d.%d.x; this is %s. Building anyway: check the results."
            % (EXPECTED_BLENDER[0], EXPECTED_BLENDER[1], bpy.app.version_string)
        )
    if branch != DEV_BRANCH:
        log.warn("Not on the development branch %s (on %s). Do not push this build." % (DEV_BRANCH, branch))
    export.describe_exporter(log)


def run_family(name, ctx, log):
    log.section("family: %s" % name)
    started = time.time()
    glbs_before = len(ctx.glbs)
    try:
        module = importlib.import_module("assets." + name)
        if not os.path.abspath(module.__file__).startswith(os.path.join(BLENDER_DIR, "assets")):
            raise ImportError("assets.%s came from %s, not blender/assets" % (name, module.__file__))
        ctx.new_scene()
        module.build(ctx)
        written = [log.rel(p) for p in ctx.glbs[glbs_before:]]
        if not written:
            raise RuntimeError("family %s exported no GLB" % name)
        log.info("family %s OK in %.1fs: %s" % (name, time.time() - started, ", ".join(written)))
        return True
    except Exception:
        log.exception("family %s FAILED after %.1fs" % (name, time.time() - started))
        return False
    finally:
        log.flush()


def file_kb(path):
    try:
        return "%.1f kB" % (os.path.getsize(path) / 1024.0)
    except OSError:
        return "missing"


def main():
    args = parse_args()
    if args.list:
        print("Families: %s" % ", ".join(FAMILIES))
        return 0
    if not bpy.app.background:
        # Each family starts by clearing the scene, which would wipe an open file in the UI.
        print("build_all.py must run in the background (see blender/README.md). Nothing was changed.")
        return 1

    families = FAMILIES
    if args.only.strip():
        families = [f.strip() for f in args.only.split(",") if f.strip()]
        unknown = [f for f in families if f not in FAMILIES]
        if unknown:
            print("Unknown famil%s: %s. Known: %s" % (
                "y" if len(unknown) == 1 else "ies", ", ".join(unknown), ", ".join(FAMILIES)))
            return 1

    out_dir = repo_path(args.out)
    previews_dir = repo_path(args.previews)
    log = BuildLog(LOG_PATH, REPO_ROOT)
    tmp_dir = tempfile.mkdtemp(prefix="snowlight_build_")
    started = time.time()
    results = {}
    ctx = None
    try:
        log_header(log, args, families, out_dir, previews_dir)
        log.flush()
        palette = Palette(PALETTE_PATH)
        log.info("palette: %d swatches in a %dx%d atlas" % (len(palette.swatches), palette.size, palette.size))
        ctx = BuildContext(log, palette, out_dir, previews_dir, tmp_dir, previews_enabled=not args.no_preview)
        for name in families:
            results[name] = run_family(name, ctx, log)
    except Exception:
        log.exception("Build stopped before finishing")
    finally:
        shutil.rmtree(tmp_dir, ignore_errors=True)

    log.section("summary")
    for name in families:
        state = results.get(name)
        log.info("  %-20s %s" % (name, "OK" if state else ("FAILED" if state is False else "NOT RUN")))
    if ctx is not None:
        for path in ctx.glbs:
            log.info("  glb     %s (%s)" % (log.rel(path), file_kb(path)))
        for path in ctx.previews:
            log.info("  preview %s (%s)" % (log.rel(path), file_kb(path)))
    log.info("warnings: %d | errors: %d | time: %.1fs" % (log.warnings, log.errors, time.time() - started))
    ok = bool(results) and all(results.get(name) for name in families) and log.errors == 0
    log.info("RESULT: %s" % ("OK" if ok else "FAILED (see the errors above)"))
    log.flush()
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
