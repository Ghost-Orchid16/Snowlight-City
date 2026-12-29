# Approved plan: Phase 0 and Phase 1

Approved by the user on 13 Dec 2026 (the final hybrid version). Kept here so later sessions can follow it. `docs/SPEC.md` still wins on any conflict, and `docs/PROGRESS.md` records later decisions.

## Direction from 22 Dec 2026 (user): an asset catalogue first, then 12 look steps

This replaces the earlier visual-pass Stages 2 to 4 (colour, texture, light). Phase 1 waits until the user says so.

**What the user asked for**
- **50 more buildings** in the same detailed miniature style as the hero brownstone, with bright colour combinations:
  - house types, tall buildings, banks, cafes and restaurants
- **Separate assets**, to be placed on the map later: street lights, pavement, roads, buildings, lights and people.
- **The prototype from Blender first**, before Phase 1.
- **Then 12 look steps, in this order**, each one shown with renders and then a stop for approval. **All 12 are done and approved (user, 25 Dec).** The browser column is what was made; since 22 Dec nothing is built in Blender, so the Blender column stayed undone for steps 5 to 12.
- **Steps 6 to 12 in one go (user, 24 Dec):** "do step 5 to 12 at once but dont compromise on the work take ur time". No stops between them, at full quality, then one stop for approval after step 12. The 12 steps:

| # | Step | Browser (three.js) | Blender preview |
|---|---|---|---|
| 1 | Baseline: the first draft | The catalogue in palette colours under studio light | Lineup renders of each family |
| 2 | Displacement mapping | Procedural relief per material (brick and mortar, stone blocks, siding, shingles, snow) as normal and parallax mapping; real displacement only on dense meshes such as snow | The same patterns driving Bump/Displacement nodes |
| 3 | Fractal trees | Recursive branching trees from the kit (trunk, limbs, branches, twigs; seeded) with snow along the upper side of the branches; street trees, park trees, small firs | Same meshes |
| 4 | Alpha masking | Cut-out cards for fine twigs, distant railings and fences, curtains and blinds, snowflake sprites (`alphaTest` with alpha-to-coverage) | Alpha-clip materials |
| 5 | Procedural textures | Paints, brick, stone, wood, snow (blue shadows, sparkle), asphalt and slush, all generated in shaders from code (no downloaded images) | Node versions of the same rules |
| 6 | Soft shadows | One moon shadow that follows the camera, soft-filtered | Soft sun lamp |
| 7 | Ambient occlusion | AO baked per vertex by the kit (`_SHADE`: reveals, cornices, crevices), plus SSAO on High | Cycles AO |
| 8 | Planar reflection | One reflective surface at a time (frozen pond or river, icy road patches), three's `Reflector` from the three package itself, on Medium and High | Glossy surfaces |
| 9 | Flow map | A half-frozen river with flow-map water and drifting ice floes; mist drifting along it | Same, as a still |
| 10 | Particles | Snowfall in 2 or 3 parallax layers (GPU points), low mist, spray (snow blown off roofs in gusts) | Preview-only flakes |
| 11 | Volumetric lighting | Soft light cones under lamps with lit snowflakes, window light shafts, moon glow (additive cones, god rays on High) | Volume scatter |
| 12 | Emissive and bloom | Windows (warm, varied, some dark, a few TV flickers), lamps, signs and Christmas bulbs glow, with selective bloom and tone mapping that keeps the snow white | Emission and glare |

**How the catalogue is built**
- **Code:** everything comes from the pure-Python geometry kit (`blender/kit`), listed in `blender/assets/catalogue.json`. The same code runs in the cloud (draft GLBs and browser renders) and in Blender on the laptop (`lib/kitmesh.py` copies meshes 1:1).
- **Files:** one GLB per family (rowhouses, houses, shops, civic, towers, apartments, street, people, trees, trees_far, water). Each object keeps its own origin at its base centre, so the map can place it anywhere.
- **Variety:** buildings come from archetypes (rowhouse, painted townhouse, house, shop, cafe, restaurant, diner, bank, firehouse, church, library, cinema, deco tower, office tower, apartment, hotel), each with its own measurements, details and colours.
- **Pipeline conventions:** windows carry `_WINDOW`, people carry `_PART` and its probes, lamps carry `MK_bulb_nnn` markers as children of their object.
- **Kept as they are:** the Phase 0 pipeline test and every one of its checks.

**Budgets**

The kit tests enforce triangle budgets per family:

| Family | Budget per asset |
|---|---|
| houses | 16k |
| rowhouses | 13k |
| shops | 14k |
| civic and towers | 20k |
| apartments | 26k |
| street | 2.5k |
| people | 4.5k |
| trees | 21k |
| trees_far | 1.5k |
| water | 2k |

- **City-wide limits:** SPEC 12 still holds (60 fps on Medium with integrated graphics, under about 300 draw calls, under about 15 MB initial download).
- **Before the full city:** lighter far-zoom LODs and instancing come in Phase 2.
- **Every look effect gets a quality gate:** Low, Medium or High. FPS is measured on the laptop.

**Schedule:** this work comes before Phase 1, so the 24 Dec release is out. Which games to cut, if any, is the user's call. The spec's order is Ice Skating first, then Sleigh Delivery.

## Context
The repo `Ghost-Orchid16/Snowlight-City` holds only `README.md`. The user's master spec asks for a snowy miniature-diorama city built in Three.js, with Blender-scripted assets. Phase 0 sets up the project and proves the asset pipeline. Phase 1 builds one intersection at full visual quality, and then I **stop at the hard checkpoint for the user's approval**.

**The work is split between two machines:**
- **The cloud (Claude Code)** does TypeScript, Three.js, app code, docs, Playwright screenshots, and writes the Blender Python scripts.
- **The user's Windows laptop** runs Blender 5.3.1 for all modelling, GLB exports and preview renders. It's also where real FPS and graphics performance get tested.

**Not installed in the cloud:** Blender, `bpy`, or any other Blender-related dependency.

## Environment facts
- **Cloud machine:** Node 22.23, npm 10.9, Git 2.43, Python 3.13 (used only for `py_compile` syntax checks), Chrome 158 and Playwright 1.63, 4 CPUs, 15 GiB RAM and 61 GB of disk.
- **Cloud WebGL** works only through SwiftShader, which renders in software:
  - **Valid in the cloud:** screenshots, console checks and draw-call counts.
  - **Laptop only:** FPS and other performance checks.
- **Netlify:** the Netlify host isn't on the network allowlist, so deploying waits for the release phase.
- **Not available:** the skills the spec names aren't installed in this session.
- **References:** there is no `/references` folder yet. I'll check it before any visual work.

## Branch safety (checked)
- **Current branch:** `claude/compassionate-sagan-xpx6ti`. It's a separate branch on origin that currently points at the same commit as `main` (`3232753`), with nothing on it yet. It doesn't track `main` (no upstream is set).
- **Cloud side:**
  - The first push sets the upstream with `git push -u origin claude/compassionate-sagan-xpx6ti`. Every push names that branch explicitly.
  - Before each push: `git fetch origin claude/compassionate-sagan-xpx6ti && git merge --no-edit FETCH_HEAD`.
  - I never force-push, rebase shared history, check out and commit to `main`, or push to `main`.
- **Laptop side:**
  - `blender/build.ps1` **refuses to run unless the current branch is `claude/compassionate-sagan-xpx6ti`**.
  - The laptop push steps below fetch and merge the remote development branch first, then push explicitly to that branch.
- **Optional extra safety (a GitHub setting the user controls):** turn on branch protection for `main` under Settings → Branches.
- **Asset ownership:**
  - The laptop commits only generated files: `blender/export/`, `blender/previews/`, `blender/build_log.txt`.
  - The cloud never hand-edits those files and owns everything else.
- **`.gitattributes`:**
  - `*.glb`, `*.png` and `*.blend` are binary.
  - Text files (`*.py`, `*.ts`, `*.md`, `*.json`, `*.ps1`) use `eol=lf`.

## Toolchain (stable and pinned to exact versions)
- **Build tooling:** **Vite 7.3.8 and TypeScript 5.9.3**. I'm not using Vite 8 (new Rolldown bundler) or TypeScript 7 (the new native compiler), and I won't switch versions during implementation.
- **Runtime:** three 0.187, postprocessing 6.39 (it includes `TiltShiftEffect`), gsap 3.15 and tone 15.1.
- **Dev only:** lil-gui, stats-gl, and `@gltf-transform/cli` plus `@gltf-transform/core` for optimising and checking models. These are Node tools, not Blender.
- **Fonts:** Fraunces and Nunito from `@fontsource-variable`, self-hosted in `public/fonts`.
- **Lockfile:** `package-lock.json` is committed. The laptop always uses `npm ci`.
- **Node on the laptop:** Vite 7 needs Node 20.19 or newer, or 22.12 or newer. `package.json` sets `engines` so a wrong version fails loudly.

## Phase 0: setup (13 Dec)
1. **Docs:**
   - Save the spec word for word to `docs/SPEC.md`.
   - Write a short `CLAUDE.md` with:
     - the stack and pinned versions, the folder map and the performance budgets
     - the anti-slop rules
     - the checkpoint rule, the "ask before" list and the game-cut order
     - the definition of done
     - **the hybrid workflow, branch safety and asset ownership**
     - a pointer to SPEC.md
   - Add `docs/PROGRESS.md` (environment limits and a decisions log) and `docs/CREDITS.md` (fonts with their OFL licences).
   - Add `blender/README.md` with the laptop workflow below.
2. **Project setup:**
   - Add `.gitignore` and `.gitattributes`.
   - Scaffold Vite and TypeScript at the repo root with the §3 tree.
3. **Configuration:**
   - `src/config/game.ts` holds `GAME_NAME` and the §9 unlock and points tables in typed form.
   - `src/config/quality.ts` holds the Low/Medium/High presets.
4. **Core modules:**
   - `src/core/renderer.ts` sets up WebGLRenderer, AgX tone mapping and the pixel-ratio cap.
   - `src/core/loop.ts` runs the update and render loop.
   - `src/core/time.ts` reads the real clock, or `?now=` plus the speed set in the dev panel.
   - `src/core/events.ts` is a typed event bus.
   - `src/core/input.ts` puts pointer events and the keyboard behind one layer.
   - `src/core/assets.ts` is the GLB loader with MeshoptDecoder. **If a model is missing, it falls back to the in-code placeholder.**
   - `src/dev/devPanel.ts` is loaded only with `?dev`.
5. **npm scripts:**
   - `dev`, `build`, `typecheck`
   - `models`: gltf-transform optimises `blender/export/*.glb` into `public/models/`, with meshopt compression and no simplify, so custom attributes stay intact
   - `verify-models`: see the pipeline check below
   - `shoot`: Playwright screenshots, a console log and draw calls
6. **Pipeline test asset (early validation):**
   - `blender/build_all.py`, `blender/lib/` and `blender/assets/pipeline_test.py` export `pipeline_test.glb`.
   - The model is a small bevelled block with window faces carrying `_WINDOW` (FLOAT2, point domain). A 6-part mini figure carries `_PART` (vec4 as FLOAT_COLOR, point domain). There's also one named light-marker empty.
   - It's exported with `export_attributes=True`.
   - It also renders one preview PNG.
7. **Check and push:** the empty night scene runs, `typecheck` and `build` pass, the console is clean, and all Blender scripts pass `py_compile`. Then commit and push.
8. **First laptop round trip (it gates Phase 1 asset work):** the user builds `pipeline_test` and pushes it. Then I run `verify-models`, which checks four things:
   - **(a)** With `@gltf-transform/core`: the raw GLB has `_WINDOW` and `_PART` accessors with the expected types, counts and value ranges, plus the marker node.
   - **(b)** The same checks pass **after** `npm run models` optimises the file.
   - **(c)** A Playwright page loads the optimised GLB with `GLTFLoader` and checks that `geometry.attributes._window` and `geometry.attributes._part` exist and hold the expected values. GLTFLoader lowercases custom attribute names.
   - **(d)** A test shader reads both attributes: windows glow, and one figure part animates. I check this with a screenshot.

   **If an attribute doesn't survive:** fall back to standard slots (`_WINDOW` → `TEXCOORD_1`, `_PART` → `COLOR_1` plus `TEXCOORD_2`), fix the scripts, record the decision in PROGRESS.md, and tell the user.

## The Blender synchronisation workflow
**In the repo**
- **`blender/build_all.py`** is the single entry point.
  - It reads `--out` (default `blender/export`) and `--only <family>[,…]` (to rebuild a single family).
  - It warns if `bpy.app.version` isn't 5.3.x.
- **Error handling:** each family runs inside a try/except block. One failure doesn't stop the others.
- **Build log:** everything is written to `blender/build_log.txt` (Blender version, timings, triangle counts, errors and tracebacks). I read this file to debug.
- **`blender/build.ps1`** is a small Windows helper:
  - It checks the branch first.
  - It finds `blender.exe` from the `BLENDER` environment variable, then `C:\Program Files\Blender Foundation\Blender 5.3\`, then anywhere under that folder.
  - It runs the build and prints a summary.

**Each round trip**
1. **Cloud:** I commit the scripts to `claude/compassionate-sagan-xpx6ti`, push, and tell the user which families changed.
2. **Laptop, first time only:** clone the repo:
   ```powershell
   git clone https://github.com/Ghost-Orchid16/Snowlight-City.git
   cd Snowlight-City
   git switch claude/compassionate-sagan-xpx6ti
   ```
3. **Laptop, every build:**
   ```powershell
   git switch claude/compassionate-sagan-xpx6ti
   git pull origin claude/compassionate-sagan-xpx6ti
   powershell -ExecutionPolicy Bypass -File blender\build.ps1
   ```
   To rebuild one family, add `-Only brownstones`. The helper runs this command (it can also be run directly):
   ```powershell
   & "C:\Program Files\Blender Foundation\Blender 5.3\blender.exe" --background --python blender/build_all.py -- --out blender/export
   ```
4. **Laptop, commit and push only the generated files.** Fetch and merge the latest remote development branch first:
   ```powershell
   git add blender/export blender/previews blender/build_log.txt
   git commit -m "assets: Blender 5.3.1 build"
   git fetch origin claude/compassionate-sagan-xpx6ti
   git merge --no-edit origin/claude/compassionate-sagan-xpx6ti
   git push origin claude/compassionate-sagan-xpx6ti
   ```
   Never use `--force`, and never push to `main`. If the merge reports a conflict, stop and tell me rather than resolving it.
5. **Laptop:** the user tells me "assets pushed".
6. **Cloud:**
   - I fetch and merge, then read `build_log.txt`.
   - I **look at every preview PNG**.
   - I run `npm run models` and `npm run verify-models`, then wire the models in, take screenshots, and commit and push.
   - If an asset needs fixing, I update its script and the round trip starts again.

I'll push all the Phase 1 asset families in one batch to keep round trips down, then iterate only on the families that need fixing.

## Phase 1: the street corner (by 15 Dec). The requirements are unchanged.

### Approved on 25 Dec 2026, and bigger: a piece of city instead of one corner

**The user's words:** "ok start phase 1 but i dont want a small city u showed in ur screenshots i want a bit city ok but not too big that its endless it should be big enough to go around a bit".

So the corner below is built as planned, at full quality, but it stands in the middle of a real piece of city. **The size is that of the final city** (SPEC 5: crossing it with the keyboard takes 25 to 35 seconds), so later phases only add to it.

| | |
|---|---|
| **Streets** | A grid of 5 streets by 4, with a ring road round the outside so that traffic can circle: 6 crossings with traffic lights, 10 junctions with stop signs, 4 bends. 12 m wide, with parking at the kerb |
| **Blocks** | 12 (4 by 3), each 56 by 44 m inside its pavements. The town is about 320 by 210 m |
| **North row** | Wooden houses, apartments and a hotel, and Downtown with its towers in the north-east, where they are the skyline and hide nothing |
| **Middle row** | The park with the frozen pond, Town Square (snow and firs for now, the giant tree is Phase 3), the shops of Maple Street, painted townhouses |
| **South row** | Wooden houses, brownstone rows, the church |
| **South edge** | A promenade with lamps and benches along the river |
| **Round it** | Snowy hills and fir woods that fade into the haze. The camera stops at the edge: it is not endless |
| **The start view** | The corner of this plan, where Maple Street crosses Pine Avenue |

**Two corners swap places:** the wooden house now stands at the south-west corner and the lot with the snowed-in car at the south-east one. The game looks from the south-east, so the porch, its lights and the snowman would otherwise face away from the player.

**It comes earlier than planned (from Phase 2):** the street grid, more cars and people, and light far-away versions of every model, which a city of this size needs. **It still waits for its own phase:** the mini map, the regions with their lit and dark states, the playground, fireworks, the giant tree, Santa's hill, sound.

**All of it is built (25 Dec) and waits for the user's approval.** What there is now stands in `docs/PROGRESS.md`. The requirements below stay as approved. This is where they stood after the 12 look steps, before Phase 1 began:

| Part of Phase 1 | State |
|---|---|
| Brownstones, bakery, wooden house, street lamps, traffic light, signs, fences, trees, snowman | Models done |
| Night light, lit windows, bloom, tilt-shift, colour grade, falling snow, mist | Done, judged on the night table |
| Road and pavement | Surfaces done. The road pieces are 7.2 m wide; the 12 m below, with parking at the kerb, need wider ones |
| People | 10 models with parts that can move. They stand still so far |
| Car, snow-buried car, snowplough | **Missing** |
| The map: one intersection and its four corners | **Missing** |
| Camera: pan, zoom, rotate, Home key | Input is ready, the camera is **missing** |
| Snow-depth map, and the plough that clears it | **Missing**. The snow on the road is a fixed picture (`roadDepth()`) |
| Traffic light cycle, moving car, walking people, chimney smoke | **Missing** |

**Order of work**
1. **Models:** cars in several shapes and colours, a sedan buried in snow, the orange snowplough with its angled blade, amber beacon and salt spreader, wide road pieces, and a light far-away version of every building. All from the kit, with the same checks as every other model.
2. **Map and camera:** the layout as data, the streets, the four corners and the blocks round them, then pan, zoom, rotate and Home.
3. **Snow:** the depth map with ploughed lanes, banks at the kerb, tyre tracks, and snow that slowly comes back.
4. **Life:** the traffic light cycle, cars that stop at red and give way, people walking and crossing, the plough on its round, chimney smoke.
5. **Checks,** pictures at three zoom levels, a series of pictures of the plough at work, and the steps for the laptop. Then **STOP**.

**What differs from the text below**
- The kit builds all models in the cloud (user, 22 Dec), so there is no laptop build. The checkpoint shows browser renders of the models instead of Blender previews.
- The models that the corner uses go into `public/models`. The laptop then only needs `npm ci` and `npm run dev`, and FPS can be measured for the first time.
- Everything is drawn in batches (`src/world/batch.ts`) instead of `InstancedMesh`.
- N8AO is not needed: our own contact shade does its job on High.

**Dates:** 24 Dec has passed and 30 Dec is the next release. Which games fit until then is a question for the user after this checkpoint.

### Not approved on 25 Dec 2026: ten times bigger

**The user's words:** "use gamedev skills karpathy skills ui ux pro max impeccable and i dont approve phase 1 its still too small i want its to 10x the size it has now according to the screenshot you have shown without any compromisation in the content and code so make it".

**What that means here** (said to the user before building): ten times the *area*, so about 120 blocks instead of 12 and well over 1,000 buildings instead of 140. Not ten times in every direction: "not too big that its endless" still holds.

| | |
|---|---|
| **Streets** | A plan drawn in text at the top of `src/world/layout.ts`: 13 lines by 13, with long blocks, missing corners and staggered streets where a real town has them, traffic lights where main streets cross, stop signs elsewhere |
| **Districts** | All of SPEC 6 at their proper size: Town Square, a park of six cells with playground and snowball field, Bakery Street, Downtown in the north-east, the riverside with bridges, a frozen lake in the south-west, Santa's hill in the north, and residential streets between them |
| **What stays** | The heart round the starting crossing stays as it was made by hand. The other blocks are laid out by rules, with seeds that belong to the place, and checked by `npm run check:city` |
| **No copies side by side** | Buildings come in several colour schemes and swapped left to right, and there are new models |
| **Life** | Cars, people and ploughs grow with the streets, so the city is neither empty nor crowded |

**Budgets stay as they are:** under about 300 draw calls, under about 15 MB before the first picture (what is far away loads after it), 60 fps on Medium with integrated graphics. That is the work: only what is near may cost time and memory.

**It comes earlier than planned (Phase 2 and 3):** the full street layout, every district, the park with its playground, the bridges and the lake. **It still waits for its own phase:** the mini map, the regions with their lit and dark states, fireworks, the giant tree with its countdowns, sound, the games.

**Order of work:** the map (seen from above first), drawing that scales, traffic and people, new models, camera and loading, then all checks and pictures. Then **STOP** again for the user's approval.

**Built by 27 Dec:** 120 blocks, 1,338 buildings (what exactly stands in `docs/PROGRESS.md`). **Approved by the user on 28 Dec.**

### Asked on 28 Dec 2026, before Phase 2: high-rises, speed and loading

**The user's words,** with a picture of downtown from above: "wait all these high rise buildings doesnt follow the rules i told for a good look which were those 12 keywords … make the changes required to make it as i want also its very laggy and it take alot of time just to load so fix it that fully loads fast and is smooth while playing then i will tell if to start phase 2".

| | Done when |
|---|---|
| **High-rises** | From the angle and distance of the user's picture, each of the twelve look steps can be seen, on every quality level |
| **Smooth** | The usual view on Medium has at most 0.6 million triangles, no shader reads more than 14 pictures, and stepping down never takes a look step away |
| **Loading** | The first picture waits only for what one sees in it; everything else comes in while the player looks round |

**Done on 29 Dec** (what exactly stands in `docs/PROGRESS.md`). Only the user's laptop can tell how fast it really runs. **STOP:** Phase 2 waits for the user's word.

### Asked on 29 Dec 2026, before Phase 2: an even frame rate, and settings

**The user's words,** with the `?fps` line of the laptop ("44 fps, medium 80 %"): "when it is at rest it went to 70 fps at medium but as i play it and move it arround the fps get lower and gets to low from medium quality but it load fast now so check the whole code fisrt understand what is does where is the defect … fix it for fps and quality and my laptop is good enough to get high qualty at 100 fps ig … add a settings panel which i can choose the max fps and quality i want low medium high extreme".

| | Done when |
|---|---|
| **The defect** | Found by reading the whole way of a picture through the code, and shown by numbers: moving costs hardly more than standing still |
| **Speed** | A picture costs clearly less than before at every distance, on Medium and High, and looks the same beside the approved ones |
| **Settings** | A sign (button at the top right, or Esc) with Quality (Auto, Low, Medium, High, Extreme) and Max FPS, kept for the next visit, that also shows the speed and the graphics card |

**Done on 29 Dec** (what exactly stands in `docs/PROGRESS.md`). The aim is High at 100 pictures a second on the user's laptop: only the laptop can tell. **STOP:** Phase 2 waits for the user's word.

### Order of work: the core look and architecture come first
1. The layout data, the road, kerb and pavement geometry, and the camera (pan, zoom, clamp).
2. **The look:** night lighting, fake lamp pools, the window shader, bloom, tilt-shift, vignette, colour grade, snowfall. Placeholders stand in until the GLBs arrive.
3. **The snow system:** the mask, the road blend, the plough "clear" brush, kerb snowbanks and regrowth.
4. Write all the asset scripts, then the laptop round trip, then wire in the GLBs and iterate on how they look.
5. **Life:** the moving car with the traffic-light cycle, 4 to 6 walking people, and the plough with its beacon.
6. Polish until the screenshots pass the §2 test.

### Simplification rule (nothing is removed silently)
If time gets tight, I may **temporarily simplify** only the secondary details below. The checkpoint visuals don't change.
- **Candidates:**
  - tyre tracks as a static texture instead of a mask channel
  - minimal salt-spreader particles
  - simpler chimney smoke
  - headlight cones as simple decals
  - people walking a simple pavement loop with timed crossings
  - Q/E rotation done without the full easing polish
- N8AO is already deferred to Phase 2 under the spec.
- **Never simplified for the checkpoint:**
  - the building, prop and vehicle assets
  - the lighting, windows, bloom, tilt-shift and grade
  - the falling snow
  - the snowy road with **the plough clearing it in real time**
  - the moving car and the 4 to 6 people
  - pan and zoom
- **Reporting:** every simplification gets an entry in PROGRESS.md and a line in the checkpoint report, with the plan to restore it in Phase 2.

### Layout (`src/world/layout.ts`, data-driven so the full city reuses it)
- **The corner:** about 90×90 m, with one four-way intersection on a US-style grid. Traffic drives on the right.
- **Roads:** 12 m wide (2 lanes plus parking strips), kerbs, 3 m pavements, crosswalk stripes and stop lines.
- **The four corners:**
  - **North-west:** 2 brownstones (different heights and colours) with stoops, fire escapes and wreaths.
  - **North-east:** "Maple Street Bakery", a red-brick shop with a striped awning, a glowing display window, a garland and chimney smoke.
  - **South-east:** a wooden suburban house with a porch, gabled roof, eave lights, picket fence and a snowman.
  - **South-west:** a lot with a car half-buried in snow, a hydrant, a mailbox, a bench and a pine tree.
- **Street furniture:** 4 to 6 street lamps, one traffic light on a mast arm with a working cycle, a stop sign and street-name signs.

### Blender asset scripts (they run on the laptop)
- **Scripts:**
  - `brownstones.py` (2 variants), `shops.py` (bakery) and `houses.py` (suburban house)
  - `vehicles.py` (sedan, plus a snow-buried variant), `plough.py` and `people.py`
  - `props.py` for lamp, traffic-light mast, hydrant, mailbox, stop sign, street sign, fence, bench, pine and snowman
- **Modelling rules:** metres, origin at the base centre, chunky shapes and small bevels on visible edges, separate snow caps and modest triangle counts.
- **Materials:** one shared palette atlas texture, so the corner uses about 3 or 4 materials.
- **Custom attributes:** `_WINDOW` and `_PART`, using the format the pipeline test proved.
- **Light markers:** named empties mark the eave lights and lamp heads.
- **Previews:** each asset gets a three-quarter night preview PNG.

### Rendering and look
- **Camera:**
  - Perspective with a 28° FOV, pitched 55° down, yaw 45°.
  - Pan with WASD, the arrow keys or drag. Zoom with the wheel or +/−. Rotate 90° with Q/E, eased with GSAP. Press Home to return to the start.
  - Movement is damped and clamped to the corner.
- **Lighting:**
  - A navy hemisphere fill plus one moon directional light, with one shadow that follows the camera.
  - No point lights. A shared shader chunk adds fake lamp-light pools.
- **Materials:** `MeshStandardMaterial` with `onBeforeCompile` patches:
  - `litAmount` per region
  - window emission: varied amber, about 20% dark and a few flickering "TV" windows
  - snow sparkle
- **Instancing:** props, bulbs, people and snowflakes are all `InstancedMesh`.
- **Post-processing** with pmndrs:
  - bloom with a luminance threshold
  - `TiltShiftEffect`, which gets stronger as you zoom in
  - vignette
  - a custom colour grade: cold shadows, warm highlights, and the snow stays white
  - SMAA
- **Snowfall:** GPU points in 3 parallax layers, with fewer flakes as you zoom out and on Low quality.
- **Chimney smoke:** instanced billboard puffs.

### Snow system (`src/world/snow.ts`, built city-ready)
- **The mask:** a ping-pong render target (512² for the corner).
- **Brushes:**
  - a "clear" brush under the plough blade
  - an "add" brush at the kerb on the discharge side
  - a tyre-track channel
- **Regrowth:** cleared road refills in about 4 minutes (set in `game.ts`).
- **Road shader:** asphalt → slush → packed → fresh snow, with sparkle and tracks.
- **Snowbanks:** kerb-strip meshes raised by the mask's bank channel in the vertex shader.

### Life
- **One moving car:**
  - It drives a loop through the intersection on a lane graph and stops at red lights.
  - Its headlights and tail lights are emissive, with fake cones on the road.
- **4 to 6 people:** instanced, with a vertex-shader walk cycle. They walk the pavements and cross at the crosswalks.
- **One snowplough:** it has an angled blade, a flashing amber beacon and salt particles, and clears the road in real time, pushing snow into the kerb banks.
- **Placeholders:** every asset has an in-code placeholder until its GLB arrives. Any Blender failure is logged in PROGRESS.md.

## Verification
**In the cloud, at the end of each phase**
1. `npm run typecheck` and `npm run build` finish with zero errors.
2. `npm run verify-models` passes on every committed GLB.
3. `npm run shoot` takes screenshots at 1366×768 and 1920×1080.
   - For Phase 1 it shoots **three zoom levels**: close (people readable), mid and the whole corner.
   - It reports zero console errors or warnings, and draw calls well under 300.
4. I review every screenshot and Blender preview against the §2 test, and keep iterating until they pass.
5. I capture a frame sequence that shows the plough clearing the road and the snow refilling.
6. PROGRESS.md gets updated. Then fetch, merge, commit, and push to the development branch only.

**On the laptop (the user)**
- Run the app:
  ```powershell
  git switch claude/compassionate-sagan-xpx6ti
  git pull origin claude/compassionate-sagan-xpx6ti
  npm ci
  npm run dev
  ```
- Open `http://localhost:5173/?dev` and read the FPS and draw-call overlay at 1080p on Medium. The target is 60 fps.
- This needs Node 20.19 or newer, or 22.12 or newer.

**Hard checkpoint:** after Phase 1, I send:
- the screenshots at three zoom levels and the Blender previews
- the laptop test steps
- a list of any temporary simplifications

Then I **STOP** and wait for approval before Phase 2.
