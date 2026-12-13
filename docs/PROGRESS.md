# Progress

Updated at the end of every work session. Newest entries first.

## Status: 13 Dec 2026, Phase 0 (setup)

**The cloud part of Phase 0 is done. Waiting for the first laptop Blender round trip.**

Phase 1 starts only after all three of these:
1. The Phase 0 checks pass. ✅
2. The first laptop round trip passes `npm run verify-models` on the real `pipeline_test.glb`. ⏳
3. The user approves Phase 1. ⏳

### Done
- `docs/SPEC.md` (the spec, word for word), `CLAUDE.md`, this file, `docs/CREDITS.md`, `blender/README.md`.
- A Vite 7.3.8 + TypeScript 5.9.3 scaffold at the repo root with exact pins. `npm ci` works from the lockfile, which includes the Windows binaries.
- **Core modules:**
  - renderer (AgX, pixel-ratio cap, frame stats)
  - loop
  - clock with `?now=` and speed
  - typed event bus
  - pointer and keyboard input
  - GLB loader with meshopt and an in-code placeholder fallback
- **Config:** `game.ts` (name, the §9 unlock and points tables, timings) and `quality.ts` (Low/Medium/High).
- **An empty night scene with the pipeline test placeholder.** The `?dev` panel (lil-gui + stats-gl, a fake clock, quality) is in dev builds only.
- **Blender pipeline:**
  - `build_all.py` is the entry point, with `lib/` for the log, scene, palette atlas, mesh builder, export and preview.
  - `assets/pipeline_test.py` builds the pipeline test asset.
  - `build.ps1` is the laptop helper. It refuses any branch but the development branch, and it finds `blender.exe`.
- **Tooling:**
  - `npm run models`: meshopt optimiser and manifest.
  - `npm run verify-models`: static checks on the raw and optimised GLB, then a browser check with GLTFLoader and a test shader. `--self-test` runs it all on a synthetic GLB.
  - `npm run check:blender`: Python syntax check of the Blender scripts.
  - `npm run shoot`: screenshots, console and draw calls.
  - `check-dist`: fails the build if dev code leaks into production.

### Check results (13 Dec, cloud)
| Check | Result |
| --- | --- |
| `npm run typecheck` | ✅ 0 errors |
| `npm run build` | ✅ 961 kB total (budget about 15 MB); no dev-only code in `dist` |
| `npm run check:blender` | ✅ 10/10 Blender scripts compile (syntax only; `bpy` calls are checked by the laptop build) |
| `npm run verify-models -- --self-test` | ✅ 85 passed, 0 failed, 0 warnings. The deliberately broken copy is caught on all 4 planted faults and nothing else. |
| `npm run verify-models` | nothing to verify yet (no laptop export) |
| `npm run shoot` (dev) | ✅ 1366×768 and 1920×1080: 49 draw calls, 10,370 triangles, console clean |
| `npm run shoot -- --prod` | ✅ the same numbers, console clean |
| `npm run shoot -- --query dev` | ✅ dev panel loads, console clean |

**About these results:**
- "Console clean" excludes 4 known container messages ("GPU stall due to ReadPixels"); see the decisions below.
- FPS can't be measured in the cloud (software WebGL, about 8 fps). It is measured on the laptop.
- **Honest look check:** the Phase 0 scene is a working scaffold, not the look. It reads as dusk-grey rather than deep navy night, and the windows are pale. Bloom, the window shader, fog, the colour grade and tilt-shift are Phase 1 work.

### Next
1. **Laptop:** the first round trip (commands below). Push the GLB, the preview and the build log, then say "assets pushed".
2. **Cloud:**
   - Read `blender/build_log.txt` and look at `blender/previews/pipeline_test.png`.
   - Run `npm run models` and `npm run verify-models` on the real export.
   - Record which encodings survived.
   - If `_WINDOW` or `_PART` did not survive, switch to the fallback that the probes proved, update the scripts, record it here and tell the user.
3. **The user:** approves Phase 1.

### Known bugs and open questions
- **Unknown until the round trip:**
  - whether Blender 5.3.1's exporter writes `_PART` (a FLOAT_COLOR attribute) as a custom attribute or leaves it out
  - whether it converts the axes of FLOAT_VECTOR custom attributes such as `_PARTPIVOT`
  - **What covers it:** the verifier detects both cases, and the probes give ready fallbacks.
- **`npm audit` reports 4 moderate issues.** They are in dev-only tooling: glob and minimatch inside `@gltf-transform/cli`. They are not fixed, because `npm audit fix --force` would downgrade the CLI to 3.x.
- `blender/build.ps1` has not run on Windows yet. It is written for PowerShell 5.1 and ASCII only, and the first round trip will test it.

### Simplifications (temporary; each must be restored)
None.

## First laptop round trip (pipeline_test)

First time only, in PowerShell:
```powershell
git clone https://github.com/Ghost-Orchid16/Snowlight-City.git
cd Snowlight-City
git switch claude/compassionate-sagan-xpx6ti
```
Every build:
```powershell
git switch claude/compassionate-sagan-xpx6ti
git pull origin claude/compassionate-sagan-xpx6ti
powershell -ExecutionPolicy Bypass -File blender\build.ps1
git add blender/export blender/previews blender/build_log.txt
git commit -m "assets: Blender build"
git fetch origin claude/compassionate-sagan-xpx6ti
git merge --no-edit origin/claude/compassionate-sagan-xpx6ti
git push origin claude/compassionate-sagan-xpx6ti
```
- Push even if the build fails, because the log shows what went wrong.
- Never use `--force`. If the merge reports a conflict, stop and tell Claude.

Optional: see the app on the laptop. This needs Node 20.19+ or 22.12+.
```powershell
npm ci
npm run dev
```
Then open http://localhost:5173/?dev. The FPS panel is at the top left.

## Environment
- **Cloud:**
  - **System:** Ubuntu 24.04, 4 CPUs, 15 GiB RAM.
  - **Tools:** Node 22.23.5, npm 10.9.9, Git 2.43, Python 3.13 (used only for syntax checks), and Chromium with Playwright pre-installed.
  - **WebGL:** software only (SwiftShader). Screenshots, console output and draw calls are valid; FPS is not.
  - **Not available:**
    - **Blender:** none, by decision.
    - **Netlify:** its host isn't reachable from here, so deploying waits for the release phase.
    - **Skills:** the ones the spec names (taste-skill, gsap-skills, and so on) aren't installed in this session.
- **Laptop:** Windows with Blender 5.3.1. It runs every Blender build and does the real FPS testing.

## Decisions log
- **13 Dec, hybrid workflow (user):** Blender runs only on the laptop. No Blender or `bpy` in the cloud. The laptop commits only the generated files: `blender/export/`, `blender/previews/` and `blender/build_log.txt`.
- **13 Dec, toolchain (user):** Vite 7.3.8 + TypeScript 5.9.3, chosen for stability over Vite 8 or TypeScript 7. Exact pins and a committed lockfile; the laptop uses `npm ci`.
- **13 Dec, branch safety (user):**
  - Work happens only on `claude/compassionate-sagan-xpx6ti`, never on `main`, and nobody force-pushes.
  - `build.ps1` checks the branch.
  - Every push fetches and merges first.
  - **Correction to the plan:** the branch existed only locally, not on GitHub. The first push created it there.
  - **Checked after that push:** `main` on GitHub is unchanged at `3232753` (the initial commit).
- **13 Dec, `npm run models` uses the gltf-transform API, not `gltf-transform optimize`:**
  - **Problem 1:** the CLI's `optimize` prunes empty leaf nodes by default, which would delete the marker empties.
  - **Problem 2:** its meshopt step always quantizes positions, which moves an offset and scale onto each mesh node. Mesh space would then no longer match the `_PART` pivots.
  - **What `models` does instead:**
    - **Positions:** stay float.
    - **UVs:** 12-bit.
    - **Normals:** 8-bit octahedral.
    - **Custom attributes:** stay float.
    - **Kept:** marker nodes and extras.
  - **Result:** the synthetic test file shrinks from 34.5 kB to 13.4 kB (61% smaller).
- **13 Dec, diagnostic probes (an addition to the plan; no requirement changed):**
  - The pipeline test also exports alternative encodings:
    - the `UVWindow` UV map, which arrives as TEXCOORD_1
    - `_PARTID` (FLOAT)
    - `_PARTPIVOT` (FLOAT_VECTOR)
  - So one round trip shows which fallback works if a primary attribute doesn't survive.
- **13 Dec, Blender command flags:**
  - The laptop command adds `--factory-startup` (ignores personal add-ons and settings) and `--python-exit-code 1` (a Python error fails the run) to the plan's command.
  - The export uses `use_selection` with exactly the asset's objects, so preview helpers never end up in a GLB.
- **13 Dec, shadows:** three r187 deprecates `PCFSoftShadowMap` (it warns and falls back), so the renderer uses `PCFShadowMap`. The soft look will come from shadow radius and the fake light pools.
- **13 Dec, console noise:**
  - "GPU stall due to ReadPixels" comes from headless Chrome with SwiftShader.
  - A bare WebGL page that only clears the screen logs the same 4 warnings.
  - It is filtered in `scripts/lib/browser.mjs` and the count is still reported. It never appears with a real GPU.
- **13 Dec, Phase 0 scene:** the placeholder lighting is tuned only to read as night (hemisphere 0.38, moon 0.75, fog 0.018). The renderer uses MSAA for now; Phase 1 moves to SMAA in the post-processing chain, as planned.
