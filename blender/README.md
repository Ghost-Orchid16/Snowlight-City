# Blender assets

Every 3D asset in Snowlight City is built by the Python scripts in this folder. Nothing is modelled by hand.

**Since 22 Dec 2026 the models are built in the cloud, not on the laptop** (the user's decision). The geometry kit (`kit/`, plain Python, no Blender) makes them, and the browser renders them for review. The laptop steps further down still describe the Blender build, but nothing depends on it any more. Blender itself runs only on the laptop, never in the cloud.

## In the cloud: build, check, look

```bash
npm run draft                          # build every family into .cache/draft/ (never committed)
npm run draft -- --only trees,street   # or only some
npm run check:blender                  # every script compiles, and the kit's tests pass
npm run check:masks                    # the cut-out shapes are whole at every size (-- --png draws them)
npm run check:textures                 # every colour has a finish, and the noise has no seams (-- --png draws it)
npm run check:gaps                     # no model has a see-through hole
npm run check:water                    # no ice floe ever touches another one, a rock or a bank
npm run check:city                     # every house fits its lot, nothing stands in the way, half an hour of traffic
npm run check:camera                   # pan, zoom, turns and Home, with real keys and a mouse
npm run verify-models -- --draft       # attributes, markers, palette and soft shade of every draft
npm run shoot -- --draft --views cat-trees-0,cat-trees-1-0-d --query "yaw=45&pitch=55"
```

**To ship them with the game:** `npm run draft && npm run models` writes `public/models` (all but the pipeline test), and `npm run verify-models` checks what is in there. Positions are rounded to a millimetre on the way.

**The city:** `city` is the game's start, `city-whole` the whole town, and `city-near`, `-half`, `-square`, `-park`, `-shops`, `-rows`, `-homes`, `-downtown`, `-towers`, `-rink`, `-hall`, `-church`, `-chapel`, `-school`, `-river`, `-bridges`, `-lofts`, `-market`, `-lake`, `-street` and `-roofs` its parts (`src/world/city.ts`). `t=20` shows the 20th second.

**While working on the map:** `npm run check:city -- --plan` leaves the traffic out (5 seconds), and `--map file.json` writes down where everything stands.

- **Views:** `cat-<family>-<page>` is a lineup of 6, `cat-<family>-<page>-<item>` one asset, and `-d` after that a close-up. `cat-all-0` shows all 84 buildings, and `cat-samples-0` to `cat-samples-5` one sample of every finish.
- **The night table:** `table` is a small street with a park, a pond and a river, set up from the separate models. `table-game` shows it as the game does; `table-street`, `-shops`, `-near`, `-pond`, `-river` and `-roofs` go closer. It is for judging the look only, not the city map (`src/world/table.ts`).
- **Query options:** `yaw=` and `pitch=` turn the view (45 and 55 are the game's angles), `fov=` changes the lens, `night` uses the night light, `quality=high` the best surfaces, `flat` plain colours without relief or textures, `clay` no colour.
- **At night also:** `lit=0.5` half of the city's lights, `t=8` the moment in seconds (20 is in the middle of a gust). `shade`, `contact` and `veil` show one effect alone. `off=` takes effects away, several with commas: `shade`, `contact`, `lights`, `bloom`, `tilt`, `reflection`, `flow`, `snowfall`, `spray`, `mist`, `volume`.
- **`shoot` options:** `--sizes 1920x1080`, `--scale 2` (sharp pictures for people), `--jobs 4`, `--label name`. Pictures go to `shots/<label>/`.
- **A hole found?** `npm run check:gaps -- --only shops --show diner_holly@13,32,3` saves that view to `shots/gaps/` with the hole in red.

### Adding an asset to the catalogue

1. Add an entry to `assets/catalogue.json`: an `id`, a `family`, an `archetype`, a `seed` between 0 and 1, and that archetype's options.
2. A new archetype is a function `f(spec, palette)` in a kit module that returns a mesh (or a mesh and its markers). List it in `ARCHETYPES` in `kit/catalogue.py`.
3. Run the commands above and look at the pictures.

### Light versions for far away

`"light"` at the top of `catalogue.json` lists the families that get two simpler models for every entry: `<family>_far` from about 100 m, `<family>_least` from about 300 m (walls, roofs, snow and lit windows only). How far exactly depends on the size of the picture and the quality level (`REACH` in `src/world/city.ts`). They are built from the same entry by the same code, only coarser: `shapes.COARSE` is 1 or 2 while they are made, so a kit function can leave out what nobody sees from there. Pieces that are too small are dropped by themselves (`TINY` in `kit/catalogue.py`); `keep=True` holds on to one.
- **Ask for the same `window_seed()`s in the same order** at every level, or a window changes its light on the way.
- **A model may have no `_least` geometry at all** if nobody could see it. The browser then draws nothing.
- Trees have their own `_far` (`far_of` in their entry). `npm run check:blender` holds all of them to a triangle budget.

### Vehicles and streets

- **Vehicles** (`kit/vehicles.py`): sedan, wagon, pickup, van, school bus and the snowplough. Their wheels are parts that turn (`_PART`), and `snowed_in` buries one in snow.
- **More kit modules:** `skyline.py` (tall towers), `flats.py` (blocks of flats, lofts, offices), `landmarks.py`, `bridges.py`, `grounds.py` (park, gardens and lake).
- **What stands on flat roofs** (`kit/decks.py`): roof gardens with planks, firs and strings of bulbs, winter gardens, landing pads, cooling towers that steam, terraces, a glowing snowflake. Three towers choose theirs with `"roof"` in `catalogue.json` (`garden`, `pad`, `winter garden`).
- **Office windows** take their seeds from `building.tenants`: neighbours on a floor share one, so they are lit together.
- **Streets** (`kit/avenue.py`): the 12 m wide road with parking at the kerb, its crosswalk, crossing and bend, and 56 m long pavements. The snow on them is not in the models: the browser draws it.
- **Traffic light:** every lamp is a part of its own, and the browser says which one is on.
- **Backs of houses** (`kit/rears.py`, `wall_windows_*`): plain back walls with a few lit windows, because one can walk round a block.
- **Smoke:** every chimney from `roofs.chimney` is listed in the model's `smoke` extra, and the browser lets it smoke.

### Trees (`kit/trees.py`)

- `grow(species, seed)` makes the skeleton by one repeated rule: a branch splits into two or more thinner, shorter ones. `SPECIES` holds the numbers for each kind.
- `tree`, `fir` and `shrub` are the archetypes. Options for `tree`: `species`, `scale`, `stems`, `bark`, `twig`, `guard`, `stake`, `lights`. For `fir`: `height`, `radius`, `tiers`, `boughs`, `lights`, `star`.
- Another seed gives another tree of the same kind.
- The finest twigs and the needles are cut-out cards (next section). The family `trees_far` holds a light version of every tree (300 to 1,400 triangles) for the far zoom, made from the same skeleton.

### Cut-out cards (`kit/masks.py`)

A card is a flat piece whose outline comes from a sheet of shapes: twigs, needles, railings, snowflakes.
- **The sheet:** `masks.json` says where each shape sits. `src/world/maskShapes.ts` draws the shapes in the browser, from code. Both sides read the same file, so change the layout only there.
- **In a model:** `masks.card` and `masks.folded` add cards. They use the third material slot, `M_Cutout`, and the UV layer `UVMask`, which must stay the **last** UV layer: the browser looks there. `masks.tidy` drops both again if a model has no card.
- **Snow and light:** the browser (`src/world/masks.ts`) rounds the shape and lays snow on whatever looks up. Shapes marked `"round": true` (twigs) must fill the top rows of the sheet.
- **A new shape:** add its rectangle to `masks.json` and its drawing to `DRAW` in `maskShapes.ts`, then run `npm run check:masks -- --png` and look at `shots/masks/sheet.png`.
- **Blender shows whole cards.** Only the browser cuts them out.

### Finishes (what a colour is made of)

`surfaces` in `palette.json` gives every colour a pattern (`swatches`) and every pattern a recipe (`recipes`). The browser draws them from code, so a change shows at once, without building the models again. There are no image files.
- **Where:** `src/world/noise.ts` draws the sheet of noise that everything is mixed from, `surfaceShader.ts` the finishes, `snow.ts` the snow, `roads.ts` asphalt and slush.
- **A new colour:** append it to `swatches`, and give it an entry in `surfaces.swatches`. The game refuses to start without one.
- **A new finish:** add a recipe. The notes at the top of `surfaces` explain every number.
- **Then** run `npm run check:textures` and look at the sample board (`cat-samples-0` to `cat-samples-5`).
- **Cloth:** a knitted hat and a wool coat of the same colour are two swatches (`knit_navy`, `coat_blue`), because the swatch decides the finish.
- **Blender shows plain colours.** Only the browser draws the finishes.

### Soft shade (`kit/shade.py`)

Light from the sky does not get everywhere. The kit works that out for every model when it is built, so nobody has to do anything for a new asset.
- **On the model:** `_SHADE` on every corner (see Conventions).
- **On the ground:** `ground` in the object's extras, a small picture of the shade around the model's foot. `src/world/shade.ts` lays them all on one map.
- **Look at it:** add `shade` to a view's query. Black corners in the open mean that a face lies inside another part.
- **Lit windows** glow onto what is beside them. Which window is lit follows from its seed and from `surfaces.lit` in `palette.json`, by the same rule in the kit and in the browser.

### Light (`kit/lights.py`)

Nobody places lamps for the browser. When a model is built, the kit finds everything on it that gives light and lists it in the object's extras (`lights`).
- **What gives light:** colours with a `glow` in `palette.json` (a street lamp's globe is 1, a Christmas bulb 2) and lit windows (`surfaces.lit` says how many of a kind are). `surfaces.light` holds the colour of each kind of window.
- **A source** has a `kind`, a place (`at`), a `power` and a `colour`, or for windows and signs half their width (`half`) and which way they shine (`way`). Windows near the ground also have half their height (`tall`): only these throw a shaft of light on to the pavement. At most 24 for each model.
- **Sign boards:** `parts.sign_board` hides a slim lamp in the colour `sign_lamp` under its cap, so every sign made with it is lit. Letters in `bulb_warm` glow by themselves (diner, hotels, cinema). A board in the colour `sign_lit` is lit from inside (the cinema's marquee).
- **Floodlights:** build a wall inside `with k.floodlit(foot, reach):` and it is lit from its foot upwards. `towers.lamp_line` puts the lamps there (colour `flood_lamp`). This light is baked into `_SHADE`, so it costs nothing while the game runs.
- **Lamps high up:** the browser lights the first 12 m above the ground only. For a lamp on a roof, `k.lamplit(x, y, z, reach, power)` bakes its pool of light in as well.
- **Anything tall** gets a red `roofs.beacon` on its tip.
- **In the browser**, `src/world/lamps.ts` lights everything near a source, and `beams.ts` makes its light show in the air.

### Windows

- **What is behind the glass** comes from the pane's swatch: `window_glass` a home, `glass_office`, `glass_cafe`, `glass_hall`, `glass_stained`, `glass_plain` (nothing), or a shop display such as `glass_bakery`. The table is `surfaces` in `palette.json`; the drawing is `src/world/windows.ts`.
- **A shop's display** is the entry's `"display"` in `assets/catalogue.json`.
- **Curtains, colours and ornaments** follow from the window's seed in `_WINDOW`.
- **Pane sizes** are rounded up to whole decimetres in the UVs (`shapes.pane_uv`), because the shader works the size out from them.

### Rules that keep models whole

- The game draws front faces only. A face left out because "it is hidden" must really be hidden from every side.
- Snow along an edge (`snow_ridge`) is open underneath, so it must rest on something at least as wide.
- Close the ends of anything that stops short of a wall.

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

`build_all.py` builds these families after the pipeline test: rowhouses, houses, shops, civic, towers, apartments, street, people, trees, trees_far and water. Those of Phase 1 (vehicles, skyline, flats, lofts, landmarks, bridges, park, yard, lake, stores, and all lighter versions) are only built in the cloud.
- **Source:** the geometry kit (`blender/kit`, pure Python, the same code the cloud uses for its drafts), driven by `assets/catalogue.json`.
- **Copying into Blender:** `lib/kitmesh.py` copies each mesh 1:1, with the same triangles, normals, UVs, `_WINDOW` and `_PART` attributes, and markers.
- **Output:**
  - `export/<family>.glb`, one object per asset, each at its own origin
  - `previews/<family>.png`, a lineup of the family
- **The commands do not change** (see "Every build" above).
- **Time:** expect the build to take several minutes; it renders 11 more previews.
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
  - `_SHADE` (FLOAT2): x = soft shade, 0 in the open to 1 where no light gets in; y = warm light from the model's own lit windows and floodlights, 0 to 1. The kit writes it (`kit/shade.py`).
  - A position stored in an attribute must be written in glTF space. The exporter converts vertex positions but cannot know that an attribute holds one.
- **Markers:** empties named `MK_<type>_<nnn>`, with the custom property `marker = "<type>"`. They are exported as nodes with `extras.marker`. They mark bulbs, lamp heads and other light points for the browser.
- **Palette:** `palette.json` lists the swatches. They become a 16×16 texture with one texel per swatch, and faces get UVs at their swatch's texel centre. **Only append new swatches**: reordering them moves every UV. Unused texels are magenta, so a wrong UV stands out.
- **Materials:** `M_Palette` (the atlas, sampled with Closest), `M_Snow` (flat white for snow caps) and `M_Cutout` (cards cut to a shape). The whole city uses about 3 or 4 materials.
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
