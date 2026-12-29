# Snowlight City: rules for every session

A snowy American city at night, seen like a tilt-shift miniature diorama, with 8 winter mini-games. It's for friends and family, Christmas and New Year 2026→2027.

- **Source of truth:** `docs/SPEC.md`. Read it fully before starting a phase. If anything here conflicts with it, the spec wins.
- **Progress, decisions and known bugs:** `docs/PROGRESS.md`. Update it at the end of every work session.
- **Approved plan for Phase 0 and Phase 1:** `docs/PLAN.md`.
- **Reference images:** `references/`. Look at them before any visual work.

## Stack (pinned exactly: ask before changing a version)

- **Build:** Vite 7.3.8 and TypeScript 5.9.3. Not Vite 8 or TypeScript 7.
- **Runtime:** three 0.187 (`WebGLRenderer`, never WebGPU), postprocessing 6.39, gsap 3.15, tone 15.1.
- **Dev only:** lil-gui and stats-gl, loaded only with `?dev` in dev builds.
- **Models:** `@gltf-transform/*` 4.5 with meshoptimizer.
- **Versions:** exact versions in `package.json` (`.npmrc` has `save-exact`), lockfile committed. Use `npm ci` on the laptop. Node `^20.19 || >=22.12`.
- **No backend:** saves go in `localStorage`, and the game ships as a static site (Netlify, at release).
- **Fonts:** Fraunces for display and Nunito for text, self-hosted in `public/fonts` (run `npm run fonts` to refresh).

## Folder map

| Path | What |
| --- | --- |
| `src/config/` | `game.ts`: name, unlock and points tables, timings. `quality.ts`: Low/Medium/High/Extreme presets, and what Auto does |
| `src/core/` | renderer, loop, input, `camera.ts` (pan, zoom, turn, Home), time (`?now=`, speed), events, `save.ts` (what the browser keeps), `meter.ts` (how fast it runs), assets (GLB loader with placeholder fallback), the start (`files.ts`: which models come first; `early.ts` asks for them before all else; `compile.ts` builds shaders in the background), and the way from the drawn city to the screen: `post.ts` puts together `occlusion.ts`, `tiltShift.ts` and `grade.ts`; `mirror.ts` |
| `src/world/`, `src/ui/`, `src/games/<id>/` | city, interface, one folder per mini-game (each lazy-loaded). **The map is data:** `layout.ts` (the plan of all streets and blocks as a text drawing, and what stands along the streets), `heart.ts`, `park.ts` and `landmarks.ts` (places made by hand), `districts.ts` and `yards.ts` (all other blocks, by rules: houses, then what is behind them), `lots.ts` and `cells.ts` (how much room things take), `houses.ts` and `blocks.ts` (all of it put together), `land.ts` (ground, river, lake, hills, woods); `city.ts` puts it up. **Drawing it:** `stock.ts` draws all copies of all models in one call per material, `chunks.ts` chooses how light each one may be, `paints.ts` gives them other colours. **Drawn once at the start, then only looked up:** `finishes.ts` (what things are made of, drifts, tracks, ice), `rooms.ts` (what is behind the windows), `lamps.ts` (the light of all lamps, a 3-D picture of the air). **What moves:** `lanes.ts`, `traffic.ts`, `walkers.ts` and `skaters.ts` work out who is where (no drawing in there, so `check:city` can run them), `life.ts` puts them on the stage with `movers.ts` and `roadLight.ts`. **Snow on the streets:** `snowMap.ts`, `clearing.ts`, `banks.ts`. The night's look is in `night.ts`, `moon.ts`, `lamps.ts`, `shade.ts`, `water*.ts`, `shore.ts`, `wind.ts`, `snowfall.ts`, `spray.ts`, `veil.ts` (mist, haze in the streets, light in the air); every file explains itself at its top |
| `src/dev/devPanel.ts` | the `?dev` panel (dev builds only; `check-dist` fails the build if it leaks) |
| `blender/` | Blender scripts (`build_all.py`, `lib/`, `assets/`), the pure-Python geometry kit (`kit/`, also run in the cloud by `npm run draft`), `palette.json`, `masks.json` (layout of the cut-out sheet), and the laptop's generated files |
| `public/models/` | the models that ship: optimised GLBs and `manifest.json`, written by `npm run draft && npm run models`. Commit them only when models have changed, once at the end (30 MB each time; the build packs them to 11) |
| `scripts/` | Node tooling: `draft`, `shoot`, `models`, `verify-models`, `check:blender`, `check:gaps`, `check:masks`, `check:textures`, `check:water`, `check:city`, `check:camera`, `check:settings`, `check-dist`, `fonts` |
| `tests/pipeline/`, `tests/gaps/`, `tests/camera/`, `tests/settings/` | browser pages used by `verify-models`, `check:gaps`, `check:camera` and `check:settings` (not part of the game build) |

## Two machines (the hybrid workflow)

- **Since 22 Dec 2026 (user):** models are built in the cloud by the pure-Python kit and reviewed in browser renders. There are no laptop builds; the laptop steps below only matter if the user asks for one. The commands are in `blender/README.md`.
- **Cloud (Claude):** the TypeScript and three.js app, docs, the Blender *scripts*, Playwright screenshots, and the model tools.
  - **Never install Blender, `bpy` or any Blender dependency in the cloud.**
  - Cloud WebGL is software-only (SwiftShader), so screenshots, console output and draw calls are valid there, but FPS is not.
- **Laptop (the user, Windows, Blender 5.3.1):** runs `powershell -ExecutionPolicy Bypass -File blender\build.ps1`, pushes the generated files, and measures real FPS.
- **Asset ownership:**
  - The laptop commits only `blender/export/`, `blender/previews/` and `blender/build_log.txt`.
  - The cloud never hand-edits those files, and owns everything else.
- **After "assets pushed":**
  1. Fetch and merge, then read `blender/build_log.txt`.
  2. Look at every preview PNG.
  3. Run `npm run models` and `npm run verify-models`, then wire in, screenshot and commit.
  - The full round trip is in `blender/README.md`.

## Branch safety

- Work only on `claude/compassionate-sagan-xpx6ti`.
- Never commit to, merge into or push to `main`. Never force-push.
- Before every push:

  ```bash
  git fetch origin claude/compassionate-sagan-xpx6ti && git merge --no-edit FETCH_HEAD
  git push -u origin claude/compassionate-sagan-xpx6ti
  ```

## Budgets (SPEC §12)

- **60 fps** at 1080p on Medium with integrated graphics, measured on the laptop.
- **Draw calls:** fewer than about 300 in the city view. **Initial download:** under about 15 MB, with games lazy-loaded.
- **Rendering:**
  - Everything repeated is instanced and static geometry is merged: `src/world/stock.ts` does both, one mesh per material for the whole city.
  - One moon shadow that follows the camera, and fake light pools instead of point lights.
  - Pixel ratio capped at 2 (1.5 on phones).
- **Every quality level shows all twelve look steps** (user, 28 Dec). Low and Medium share all shaders and differ in numbers only; a shader reads at most 14 pictures there. Extreme (user, 29 Dec) is High with larger numbers.
- **Auto quality:** if FPS stays below 45 for 5 s, go one step down (`AUTO_STEPS` in `quality.ts`: the picture gets smaller, then the level lower). While the rest of the city still comes in, only half of that counts as too slow. A level that somebody chose in the settings stays.
- **What a picture costs:** the settings (Esc) and `?fps` show it, also in the released game. Three rules keep it low (29 Dec):
  - **Nothing is painted twice:** `stock.ts` draws the depth of what stands first, and then colours only what can be seen.
  - **No detail finer than a pixel:** how far a model is drawn in full follows the size of the picture (`REACH` in `city.ts`, `reach` in `quality.ts`), and from high up patterns are their mean (`showFinishes`).
  - **The moon's shadows are drawn again only when the view leaves what they cover.** Nothing that moves may change them (`moon.ts`).
- **Loading:** what stands near the start must be in the first files (`files.ts`; `check:city` checks it).

## Anti-slop rules (SPEC §2)

- **Style:** a handcrafted miniature: chunky, softly bevelled, warm varied windows, soft blue snow. Not pixel art, not photoreal, not demo-style flat low-poly.
- **Colours:** come from `blender/palette.json`, and the same file feeds the code. It is append-only, because reordering it moves every UV.
- **Never:**
  - purple-pink gradients, blobs, glassmorphism or card soup
  - emoji as icons, system fonts or Inter, lorem ipsum
  - linear or purposeless tweens
  - real brands, logos, copyrighted characters or music
  - an empty or overcrowded city
- **The test:** if a screenshot could pass for a generic three.js demo or a template site, it isn't done.

## Working rules

- Keep explanations short and plain, and give the user exact commands to copy.
- **Write code by the Karpathy guidelines** (user, 25 Dec; the skill `karpathy-guidelines` from github.com/multica-ai/andrej-karpathy-skills, MIT):
  1. **Think first:** say what you assume, name what is unclear, and ask when the answer changes the work.
  2. **Simplicity:** the least code that does what was asked. Nothing speculative, no options nobody asked for.
  3. **Surgical changes:** every changed line serves the task. Clean up your own leftovers, and leave the rest alone.
  4. **Goals:** give every step a check that can fail, and go on until it passes.
- Commit after every working step.
- **Ask first** before:
  - changing an agreed design decision
  - adding a paid service or account
  - deleting user files
  - adding a large dependency
  - cutting a feature
- If time runs short, **cut games before graphics** (Ice Skating first, then Sleigh Delivery), and ask before cutting.
- Only secondary dynamic effects may be simplified, and only temporarily. Log each simplification in `docs/PROGRESS.md` and report it. Never simplify silently.

## Checkpoints

- **Before Phase 1 (user, 22 Dec):** the 12 look steps in `docs/PLAN.md`. All of them are done and approved (user, 25 Dec).
- **Phase 1:** done and approved (user, 28 Dec), in its second round: the first city of 12 blocks was too small, now it has 120 (see "Not approved on 25 Dec 2026" in `docs/PLAN.md`).
- **Now:** in `main` are Phase 1 (pull request 2, merged by the user on 28 Dec) and the high-rises with all look steps, speed and loading (pull request 3, merged on 29 Dec; "Asked on 28 Dec 2026" in `docs/PLAN.md`). Since then, on the branch and in pull request 4 (open): an even frame rate and the settings for quality and max FPS ("Asked on 29 Dec 2026"). **STOP:** Phase 2 waits for the user's word (28 Dec: "then i will tell if to start phase 2").

## Definition of done (every phase)

1. `npm run typecheck` and `npm run build` pass with zero errors.
2. `npm run verify-models` passes on every committed GLB. `npm run check:blender`, `npm run check:masks`, `npm run check:textures`, `npm run check:water`, `npm run check:city`, `npm run check:camera` and `npm run check:settings` pass, and `npm run check:gaps` finds no see-through holes (`npm run draft` first).
3. `npm run shoot` (and `-- --prod`) produces screenshots at 1366×768 and 1920×1080. **Look at them critically** against SPEC §2.
4. The console has no errors or warnings. Check draw calls in the busiest view, and FPS on the laptop.
5. Update `docs/PROGRESS.md`, then commit and push to the development branch.

## Asset conventions (details in `blender/README.md`)

- **Space:** metres, Z up in Blender, the front faces −Y, origin at the base centre, identity object transforms.
- **Window attribute:** `_WINDOW` (FLOAT2) = (glass mask, per-window seed).
- **Part attribute:** `_PART` (FLOAT_COLOR vec4) = (part id, pivot in glTF space).
- **Shade attribute:** `_SHADE` (FLOAT2) = (soft shade, warm light from the model's own windows and floodlights), 0 to 1, written by `blender/kit/shade.py`. The object's `ground` extra is the shade that it lays on the ground around it.
- **In three.js:** GLTFLoader lowercases custom attribute names, so these arrive as `_window`, `_part` and `_shade`.
- **Lights:** the object's `lights` extra lists its light sources, written by `blender/kit/lights.py`, laid out for the shaders by `src/world/lamps.ts`. A colour with `glow` in `palette.json` shines by itself, and `sign_lamp` lights the board under it. Floodlights (`Kit.floodlit`) and lamps higher than 12 m (`Kit.lamplit`) are baked into `_SHADE`. Never add a point light.
- **Cut-out cards:** material `M_Cutout`, with their place on the mask sheet in the UV layer `UVMask`, always the last UV layer. `src/world/maskShapes.ts` draws the sheet, `src/world/masks.ts` is the material.
- **Finishes:** every colour is made of something (brick, wool, brass; `surfaces` in `palette.json`), drawn from code by `src/world/finishes.ts` and looked up by `surfaces.ts`. No image files. A new colour needs an entry there. `?view=cat-samples-0` to `-5` shows them all.
- **Glass:** the pane's swatch says what is behind it (`surfaces` in `palette.json`), the seed in `_WINDOW` varies it, `src/world/rooms.ts` draws the rooms once, and `windows.ts` hangs them behind the glass. Offices take their seeds by floor and tenant (`tenants` in `kit/building.py`), so whole runs are lit together.
- **Tops of towers:** `blender/kit/decks.py` has gardens, winter gardens (`glass_garden`; a glass roof that just glows is `glass_lantern`), landing pads, cooling towers and terraces. `src/world/spray.ts` blows powder off them.
- **Smoke:** the object's `smoke` extra lists its chimneys, written by `roofs.chimney`.
- **Seen from afar:** the families under `light` in `catalogue.json` get two lighter models each (`<family>_far` and `<family>_least`), built from the same entry. `chunks.ts` swaps them. The order and the number of `window_seed()` calls must be the same in all three, or lit windows go out on the way.
- **Markers:** empties named `MK_<type>_<nnn>` with the custom property `marker`. They arrive as node extras, and as `userData.marker` in three.js.
- **`npm run models`** never quantizes positions, so pivots stay in mesh space. It rounds them to a millimetre (1/1024 m), and they stay floats, like the custom attributes.
