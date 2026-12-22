# Blender assets

Every 3D asset in Snowlight City is built by the Python scripts in this folder. Nothing is modelled by hand.
The scripts run **only on the laptop**, with Blender 5.3.1. The cloud session writes them but cannot run Blender.

## Who owns what

| Path | Written by | Committed by |
| --- | --- | --- |
| `build_all.py`, `build.ps1`, `lib/`, `assets/`, `palette.json` | the cloud (Claude) | the cloud |
| `export/*.glb`, `previews/*.png`, `build_log.txt` | Blender on the laptop | the laptop |

The cloud never hand-edits generated files. The laptop commits only generated files.

## On the laptop

### First time only

```powershell
git clone https://github.com/Ghost-Orchid16/Snowlight-City.git
cd Snowlight-City
git switch claude/compassionate-sagan-xpx6ti
```

### Every build

```powershell
git switch claude/compassionate-sagan-xpx6ti
git pull origin claude/compassionate-sagan-xpx6ti
powershell -ExecutionPolicy Bypass -File blender\build.ps1
```

- To rebuild one family, add `-Only pipeline_test`. Use commas for several families.
- To skip the preview renders, add `-NoPreview`.
- If Blender is not in `C:\Program Files\Blender Foundation\Blender 5.3\`, add `-Blender "D:\path\to\blender.exe"`.

`build.ps1` refuses to run on any branch other than `claude/compassionate-sagan-xpx6ti`.

### Then commit and push only the generated files

```powershell
git add blender/export blender/previews blender/build_log.txt
git commit -m "assets: Blender build"
git fetch origin claude/compassionate-sagan-xpx6ti
git merge --no-edit origin/claude/compassionate-sagan-xpx6ti
git push origin claude/compassionate-sagan-xpx6ti
```

- Push the log even when the build fails, because it is how Claude sees what went wrong.
- Never use `--force`, and never push to `main`.
- If the merge reports a conflict, stop and tell Claude.

Then tell Claude "assets pushed".

### Running Blender directly (optional)

From the repository folder:

```powershell
& "C:\Program Files\Blender Foundation\Blender 5.3\blender.exe" --background --factory-startup --python-exit-code 1 --python blender/build_all.py -- --out blender/export
```

- `--factory-startup` ignores your personal Blender settings and add-ons, so every build is the same.
- `--python-exit-code 1` makes a Python error fail the run.
- Options after `--`: `--out DIR`, `--previews DIR`, `--only a,b`, `--no-preview`, `--list`.

The script refuses to run inside the Blender window, because it clears the scene.

## The asset catalogue (22 Dec)

`build_all.py` now builds the 8 catalogue families after the pipeline test: rowhouses, houses, shops, civic, towers, apartments, street and people.
- **Source:** the geometry kit (`blender/kit`, pure Python, the same code the cloud uses for its drafts), driven by `assets/catalogue.json`.
- **Copying into Blender:** `lib/kitmesh.py` copies each mesh 1:1, with the same triangles, normals, UVs, `_WINDOW` and `_PART` attributes, and markers.
- **Output:**
  - `export/<family>.glb`, one object per asset, each at its own origin
  - `previews/<family>.png`, a lineup of the family
- **The commands do not change** (see "Every build" above).
- **Time:** expect the build to take several minutes; it renders 8 more previews.
- **One family only:** add `--only rowhouses` to the Blender command (see "Running Blender directly").

## In the cloud, after "assets pushed"

```bash
npm run models          # optimise blender/export/*.glb into public/models/ (meshopt)
npm run verify-models   # check attributes, markers and palette, raw and optimised, then in a browser
```

## Conventions

- **Units and axes:** 1 unit = 1 metre. Z is up, the asset's front faces −Y, and the origin is at the base centre. The exporter converts to glTF's Y-up.
- **Transforms:** objects keep identity transforms. Geometry is placed in mesh space, so attribute values line up with the vertex positions.
- **Custom vertex attributes:** point domain, with names starting with `_`. The exporter writes them as glTF attributes with the same name, and three.js sees them lowercased (`_WINDOW` becomes `geometry.attributes._window`).
  - `_WINDOW` (FLOAT2): x = 1 on window glass and 0 elsewhere; y = a random seed per window (warmth, dark windows, TV flicker).
  - `_PART` (FLOAT_COLOR, read as a vec4): x = part id; y, z, w = that part's pivot in glTF space (x, z, −y), for shader animation.
  - A position stored in an attribute must be written in glTF space. The exporter converts vertex positions but cannot know that an attribute holds one.
- **Markers:** empties named `MK_<type>_<nnn>`, with the custom property `marker = "<type>"`. They are exported as nodes with `extras.marker`. They mark bulbs, lamp heads and other light points for the browser.
- **Palette:** `palette.json` lists the swatches. They become a 16×16 texture with one texel per swatch, and faces get UVs at their swatch's texel centre. **Only append new swatches**: reordering them moves every UV. Unused texels are magenta, so a wrong UV stands out.
- **Materials:** `M_Palette` (the atlas, sampled with Closest) and `M_Snow` (flat white for snow caps). The whole city uses about 3 or 4 materials.
- **Bevels:** a Bevel modifier applied at export gives small soft edges, with hardened normals so flat faces stay flat.
- **Previews:** a night three-quarter view like the game camera, rendered with Cycles on the CPU. The ground, lights, camera and window glow are added after the export, so they never end up in a GLB.

## Adding an asset family

1. Add `assets/<family>.py` with `build(ctx)`. It builds meshes with `lib.meshkit.MeshBuilder`, then calls `ctx.export(name, objects)` and `ctx.preview(name, objects)`.
2. If the family exports several assets, call `ctx.new_scene()` before each one.
3. Add the family's name to `FAMILIES` in `build_all.py`.

## Troubleshooting

- **"blender.exe was not found":** pass `-Blender "full\path\to\blender.exe"`, or set the `BLENDER` environment variable.
- **"git is on branch ...":** run `git switch claude/compassionate-sagan-xpx6ti`, then try again.
- **The build failed:** commit and push `blender/build_log.txt` anyway, and tell Claude. The log holds the error and the Blender and add-on versions, with personal folders masked.
- **The preview step is slow:** use `-NoPreview` while iterating. Previews are still needed before a checkpoint.
