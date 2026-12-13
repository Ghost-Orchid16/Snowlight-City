# SNOWLIGHT CITY: Master Build Prompt for Claude Code

> Working title: **Snowlight City**. I may rename it, so keep the name in one constant (`src/config/game.ts → GAME_NAME`).

You are the lead developer, technical artist and game designer for this project. I'm building it for fun, for friends and family, for Christmas and New Year 2026→2027. Today is **13 December 2026**. Read this whole document before you do anything.

---

## 0. FIRST THINGS TO DO (Phase 0)

1. Save this entire document unchanged as `docs/SPEC.md`. That file is the source of truth for every later session.
2. Create a short `CLAUDE.md` in the project root that holds the rules future sessions must always follow: tech stack, folder structure, performance budgets, the "anti-slop" rules, the checkpoint rule, and a pointer to `docs/SPEC.md`.
3. Create `docs/PROGRESS.md` and update it at the end of every work session with what's done, what's next, known bugs and the decisions we made.
4. Check the machine with `node -v`, `npm -v` and `git --version`, then find Blender. Try `blender --version`, and on Windows also look in `C:\Program Files\Blender Foundation\`. Note the Blender version and adapt the Python API calls to it. If you can't find Blender, tell me and continue with in-code placeholder models so nothing is blocked.
5. Run `git init`, create a proper `.gitignore`, scaffold the project (see §3) and commit.
6. Start in **plan mode**: show me your plan for Phase 0 and Phase 1 before writing code.

### How to work with me
- Keep explanations short and plain. When I need to do something, give me the exact command to copy.
- Work phase by phase (§13). At the end of each phase: run it, take screenshots, check the console for errors, then tell me what's done, how to run it and what to look at.
- **Hard checkpoint:** after Phase 1 (the street corner), STOP and wait for my approval of the look before you build the rest of the city.
- Commit to git after every working step, with clear messages.
- **Ask me before** you change an agreed design decision, add a paid service or account, delete my files, add a large dependency or cut a feature.
- If time gets tight, **cut games before cutting graphics**. Three great games beat eight weak ones. Ask me before cutting; the suggested cut order is Ice Skating first, then Sleigh Delivery.
- If skills or plugins are available in this environment, use them where they fit: **taste-skill** and **ui-ux-pro-max** for UI and visual design; **gsap-skills** for UI and camera animation; **gamedev** for game feel and audio; **web-engines/three.js** skills for rendering; and **better-motion**, **better-accessibility**, **better-colors** and **viewport-audit** (jakubkrehel/skills). If two skills give conflicting style advice, this spec wins.
- If I put reference images in `/references`, look at them before any visual work.

---

## 1. THE VISION

A living, snowy **American city at night**, seen from above like a handcrafted **miniature model or tabletop diorama** photographed with a tilt-shift lens. It looks "2D yet 3D": a high, angled top-down view with real depth, warm glowing windows against deep blue snow, cars and people moving, snowploughs clearing roads in real time, a giant Christmas tree in the central square, and Santa's toy factory glowing on a snowy hill.

Players explore the city and play **8 winter mini-games**. Games earn points, and points **unlock new regions of the city**. Each unlock switches that region's lights on, street by street, and opens its game. The finale lights the star on top of the giant tree. Real-time countdowns lead to live **Christmas** and **New Year** midnight shows with music and fireworks.

**Audience:** friends and family of all ages, playing on a laptop first. Phone support comes later but must be planned from day one.
**Mode:** single-player, against computer opponents where a game needs one. No logins.

---

## 2. QUALITY BAR AND ANTI-SLOP RULES

This must look handcrafted and intentional. Nothing should look generic or AI-generated.

**Art direction**
- Style: a detailed miniature model city. Chunky, slightly toy-like proportions, softly bevelled edges, warm windows, soft snow, slightly toy-like people. **Not** pixel art, **not** photorealistic, **not** flat-shaded low-poly that looks like a demo.
- Spirit references (for feel only, never copy their assets): the charm of Townscaper, the clarity of Mini Motorways, the polish of Monument Valley.
- Light: night. Deep blue-navy ambient moonlight, warm amber windows (with varied tones; some windows dark, a few flickering TVs), pools of street-lamp light on the snow, glints of snow sparkle, soft height fog, gentle bloom on light sources, and tilt-shift blur at the top and bottom of the screen that gets stronger as you zoom in.
- Starting palette (refine it, but keep the idea): midnight navy `#0E1630`, cold slate `#2B3A5C`, snow `#E8EEF7` with blue shadows `#AFC3DD`, warm window amber `#FFB45C`, lamp gold `#FFD27A`, brick red `#8E3B2E`, pine green `#1F4D3A`, star gold `#E8C15A`, plough orange `#F28A1E`.
- Colour grade: cold blue shadows, warm highlights, and tone mapping that keeps the snow from looking grey.

**UI direction**
- The UI belongs to the world: festive enamel street signs, ticket stubs, wooden plaques, ornament-shaped buttons and hand-lettered titles.
- Fonts: a characterful display serif for titles (e.g. Fraunces) and a rounded, friendly sans for text (e.g. Nunito). Both are open-licensed. Self-host them.
- Use one custom SVG icon set, drawn consistently.

**Never do these**
- Purple-pink gradients, gradient blobs, generic glassmorphism cards, or "card soup" layouts
- Emoji used as icons, default system fonts or Inter used everywhere, lorem ipsum
- Linear tweens or animations without purpose. Every motion must be eased and meaningful.
- Real brands, logos, trademarks or copyrighted characters, or any copyrighted music or recordings
- Making the city feel empty or overcrowded

**The test:** if a screenshot could be mistaken for a generic three.js demo or a template site, it isn't done.

---

## 3. TECH STACK AND STRUCTURE

- **Vite + TypeScript + Three.js** with `WebGLRenderer` (not WebGPU), for compatibility with older laptops and phones
- **pmndrs `postprocessing`**: bloom, tilt-shift, vignette and colour grade; optionally N8AO for ambient occlusion
- **GSAP**: UI, camera flights and unlock sequences
- **Tone.js**: music and sound synthesis (see §10)
- **lil-gui + stats**: dev panel only
- glTF models (`.glb`) built by Blender scripts, then optimised with `@gltf-transform/cli` (meshopt compression; KTX2 textures if used). Check the CLI flags with `--help`.
- No backend. Save game data in `localStorage`. Deploy as a static site to **Netlify**.

```
snowlight-city/
  CLAUDE.md
  docs/        SPEC.md, PROGRESS.md, CREDITS.md
  references/  (my reference images, if any)
  blender/     build_all.py, assets/*.py, previews/*.png, README.md
  public/      models/, fonts/, textures/
  src/
    main.ts
    config/    game.ts (name, points, thresholds, timings), quality.ts
    core/      renderer, loop, input, camera, time, audio, save, events, assets
    world/     layout, roads, buildings, snow, traffic, pedestrians, ploughs,
               lights, fireworks, regions, square, santaHill, parks, surprises
    ui/        loading, startScreen, hud, minimap, timers, toasts, settings, finale
    games/     dance/ snowball/ gingerbread/ plough/ factory/ fireworks/ skating/ sleigh/
    dev/       devPanel.ts
```

**The mini-game contract** (each game is lazy-loaded as its own chunk):
```ts
interface MiniGame {
  id: GameId;
  load(ctx: GameContext): Promise<void>;   // assets, scene
  start(options: { easy: boolean }): void;
  update(dt: number): void;
  pause(): void; resume(): void;
  dispose(): void;
  onFinish: (result: { score: number; won: boolean; stars: 0|1|2|3 }) => void;
}
```
Games render their own scene through the shared renderer, using the same art style as the city. While a game runs, pause the city simulation and keep it dimmed and blurred behind any 2D game UI.

---

## 4. THE BLENDER PIPELINE

Blender builds all the main 3D assets, using **Python scripts run headless**, so every asset can be rebuilt:

```
blender --background --python blender/build_all.py -- --out public/models
```

- One script per asset family: `houses.py`, `brownstones.py`, `shops.py`, `skyscrapers.py`, `vehicles.py`, `plough.py`, `people.py`, `tree.py`, `santa_hill.py`, `playground.py`, `props.py` (lamps, hydrants, mailboxes, benches, traffic lights, signs, fences, snowmen, inflatables)
- **Modelling rules:** 1 unit = 1 metre. Origin at the base centre. Small bevels on visible edges. Exaggerated, chunky proportions. Separate snow caps on roofs, ledges and cars. Keep poly counts modest, because thousands of instances must run at 60 fps.
- **Materials:** use a small shared palette (a palette texture atlas or vertex colours), so most of the city shares a few materials and can be instanced and batched. Windows get their own emissive channel or attribute (with a per-window random seed) so the shader can switch them on and off, vary their warmth and make some flicker. Mark Christmas-light positions along roof eaves as point lists or empties, and export them so the browser can instance glowing bulbs.
- **People:** build them from tagged parts (body, left and right arm, left and right leg, head) with pivots stored as vertex attributes, so a **vertex-shader walk cycle** can animate 100+ instanced people cheaply. Vary coats, hats and scarves with colour variants.
- **Optional:** bake ambient occlusion into a vertex colour attribute. If that's slow or flaky, use AO in the browser instead.
- **After building each asset, render a preview PNG** to `blender/previews/` (a nice three-quarter night view) and **look at it** before moving on. Fix anything that looks generic.
- Export to `.glb`, then run gltf-transform to optimise.
- **Fallback:** if a Blender script fails, keep the game working with an in-code placeholder and log it in `PROGRESS.md`.

---

## 5. THE CITY

**Size:** big but not too big. Crossing the whole map with keyboard panning at default zoom should take about **25–35 seconds**. Lay it out on a US-style street grid, with traffic driving on the right.

**Districts (= unlockable regions)**

| # | Region | Where | Character |
|---|---|---|---|
| 1 | **Town Square** | Centre | Giant tree, crowd, New Year countdown, shops around the edge |
| 2 | **Park** | West of centre | Playground (swings, slide, see-saw), snowmen, benches, a snowball field, small fireworks group |
| 3 | **Bakery Street** | East of centre | Main street: red-brick shops with awnings, bakery, diner, toy shop, bookshop, garlands across the street, chimney smoke |
| 4 | **Downtown** | North-east | Skyscrapers, office lights, rooftop water towers, wider avenues, busiest traffic |
| 5 | **Santa's Toy Factory + Santa's Home** | Snowy hill on the north edge | Glowing factory with chimneys, cosy cottage, **Christmas countdown above it**, visible from far away |
| 6 | **Riverside** | Along a river on the south edge | Bridges, promenade, lamps reflected in water, fireworks launch area |
| 7 | **Frozen Lake** | South-west | Frozen lake, skaters, cabins, pier, lantern-lit path |
| 8 | **Santa's Runway** | On the hill beyond the factory | A lantern-lit runway where Santa's sleigh takes off |

Fill the gaps with **US-style residential streets**: brownstone rows with fire escapes and stoops, wooden suburban houses with porches, gabled roofs and picket fences, Christmas lights on the eaves, wreaths on doors, inflatable lawn decorations, a basketball hoop in a driveway, snow-covered cars at the kerbs, fire hydrants, mailboxes, stop signs, crosswalk stripes, traffic lights on mast arms, street-name signs, a fire station and a parked yellow school bus with no branding. Use generic shop names only (e.g. "Maple Street Bakery", "Holly's Diner", "Evergreen Toys", "Pine & Page Books").

**Locked regions** are visible but **dark and sleepy**: no lit windows, no traffic, dim lamps, a soft frosty haze and a floating sign showing the lock icon and the points needed. They are never hidden. Implement this with a per-region `litAmount` (0–1) uniform in the shared materials. **Unlocking** plays a sequence: the camera flies there, the lights sweep on street by street from the region's entrance (GSAP), a chime plays, traffic and people appear, and the region's game marker starts glowing.

**Life in the city** (performance-friendly: instanced, pooled, simple agents)
- **Cars:** about 30–50 moving cars (sedans, SUVs, pickups, yellow taxis) following a lane graph, keeping a following distance and stopping at red lights (each intersection runs a traffic-light cycle). Headlights and tail lights are emissive, with fake light cones on the road. Some parked cars are half-buried in snow.
- **Pedestrians:** about 80–120 people on the pavements, walking a pavement graph and using crosswalks when cars have a red light. Mix in dog walkers, carolers, kids sledding and couples with cocoa.
- **Snowploughs:** 3–4 orange municipal plough trucks with angled blades, flashing amber beacons and salt-spreader particles. They drive road to road, covering the network, and **clear the snow in real time, pushing it into banks at the kerbs**.
- **Parks:** animated kids on swings, slides and see-saws. Small **fireworks groups** (2–3 spots) set off small rockets and fountains every 20–40 seconds.
- **Ambient detail:** chimney smoke, twinkling Christmas lights, street lamps with light pools, working traffic lights and window life.

---

## 6. THE SNOW SYSTEM (the signature effect)

- **Always snowing:** light and slow, never hiding the map. Use GPU particles in two or three parallax layers. **Density drops as you zoom out**, and Low quality uses fewer flakes.
- **Snow on the roads:** a top-down **snow-depth mask** covers the whole city (a GPU ping-pong render target is preferred). The road shader blends asphalt → slush → packed snow → fresh snow based on depth, with subtle sparkle and tyre tracks.
- **Ploughs write to the mask:** a "clear" brush under the blade and an "add" brush along the kerbs build **snowbanks** (kerb-strip meshes whose height is read from the mask in the vertex shader).
- **Snow slowly returns:** cleared roads fill back in over roughly 3–5 minutes, so the ploughs always have work.
- Roofs, ledges, trees and parked cars keep permanent snow caps.
- The Snowplough Rescue game reuses this same system.

---

## 7. CAMERA, CONTROLS AND NAVIGATION

**Camera:** perspective with a narrow FOV (about 25–30°), pitched about 50–60° down, default yaw 45°. Panning is smooth and damped, clamped to the city bounds. Zoom ranges from a close street view (people readable) to the whole city.

**Laptop controls**
| Action | Input |
|---|---|
| Move around | WASD / arrow keys, or click-and-drag |
| Zoom | Mouse wheel, or + / − |
| Rotate view | Q / E (smooth 90° steps) |
| Back to the tree | Home key or on-screen button |
| Open a game | Click its glowing marker (or press Enter when near it) |
| Mini map large/small | M |
| Pause / settings | Esc |

**Phone (Phase 6, but design for it now):** one-finger drag to pan, pinch to zoom, tap markers, on-screen buttons in the games. No hover-only interactions anywhere. Put all input behind one abstraction (pointer events).

**Game markers:** glowing, gently bobbing markers over each unlocked game location. Show **one extra-bright "play next" marker** at a time.

---

## 8. TOWN SQUARE, THE TREE AND SANTA'S HILL

**The giant tree:** the centrepiece. It's tall and layered, with thousands of instanced twinkling bulbs (warm white plus colour), ornaments in red, gold and silver, and a spiralling garland. **The big star on top stays unlit (dull gold) until the finale.**

**The crowd:** about 40–60 people around the tree (kids on shoulders, people taking photos, carolers, cocoa cups). Keep it lively but **don't overdo it**.

**The New Year countdown:** a big, festive in-world display in the square counting down to midnight on 1 January in the player's **local time**. It shows "Happy New Year 2027!" after midnight and keeps showing until 7 January.

**Santa's hill:** the toy factory and Santa's home glow on the northern hill. Above them is a **big Christmas countdown sign** ("Christmas in 11d 04h 22m 10s") that is **always visible, even while the region is locked**. At midnight on 25 December it changes to "Merry Christmas!", which stays until New Year.

At far zoom levels, also show both countdowns as small chips in the HUD so they stay readable.

---

## 9. POINTS, UNLOCKS AND THE 8 MINI-GAMES

### Unlock order (keep every number in `src/config/game.ts`)
| Order | Points | Region | Game unlocked |
|---|---|---|---|
| 1 | Open | Town Square | Dance Battle |
| 2 | 100 | Park | Snowball Fight |
| 3 | 250 | Bakery Street | Gingerbread Maker |
| 4 | 450 | Downtown | Snowplough Rescue |
| 5 | 700 | Santa's Toy Factory | Toy Factory Rush (on unlock, Santa's sleigh flies over the city) |
| 6 | 1,000 | Riverside | Fireworks Maker |
| 7 | 1,300 | Frozen Lake | Ice Skating |
| 8 | 1,600 | Santa's Runway | Sleigh Delivery |
| Finale | 2,000 | Whole city | **The tree's star lights up** |

### Scoring rules (starting values, tune them through testing)
- Each run earns **15–100 points** based on performance. **Losing still earns at least 15**, so kids never get stuck.
- A game's **first win gives a +75 bonus**, and its first 3-star result gives **+50**. Players never need to grind a single game.
- Each **hidden surprise** found earns +5 the first time.
- Unlocked games stay open for replay.
- **Pacing target:** a new player reaches the finale in about **30–45 minutes**. Tune the numbers to hit that.
- Every game has an **Easy mode** toggle for young kids, and nothing has a "game over" screen without a friendly "Play again".

### The games (refine the details, keep the spirit)
1. **Dance Battle (Town Square):** arrows (← ↓ ↑ →) fall down four lanes, and you hit them in time. Judgements are Perfect (±45 ms), Great (±90 ms), Good (±135 ms) and Miss, with combos. A CPU dancer battles you on stage, and both dancers react to hits and misses. Music is an original upbeat arrangement of a public-domain carol, synced through `Tone.Transport`, with note charts generated from the melody. Use arrow shapes plus colours (colour-blind safe), two difficulties, and an audio offset calibration setting.
2. **Snowball Fight (Park):** you're behind a snow fort against 3 CPU kids. Aim with the mouse, hold to charge an arcing throw and release. Press Space or right-click to duck. You carry 5 snowballs and scoop to reload while ducked. Best of 3 short rounds. Hits burst into snow puffs, and kids fall over comically.
3. **Gingerbread Maker (Bakery Street):** a 3D gingerbread cookie on a bakery table. **Pipe icing by drawing with the mouse** (it becomes 3D tube geometry), then **place toppings exactly where you click**: gumdrops, sprinkles, buttons, candy canes, eyes, smiles and a bow tie. Include undo and clear. A friendly judge (the bakery grandma) gives 1–3 stars for variety and creativity. Every finished cookie counts as a win. Finished cookies go into a "fridge gallery" saved on the device.
4. **Snowplough Rescue (Downtown):** drive a plough (WASD or arrows) through snowy streets to clear a route so a stuck ambulance (or Santa) can get through. It uses the real snow mask. Stars depend on time and how much is cleared, and parked cars are obstacles.
5. **Toy Factory Rush (Toy Factory):** toys come down a conveyor, each showing icons for the jobs it needs: paint colour, wrap, bow and the right sleigh bin. Apply the jobs with clicks or number keys before the toy reaches the end. Speed rises gradually over about 90 seconds, and mistakes are funny, never punishing.
6. **Fireworks Maker (Riverside):** design a firework by choosing a shape (peony, chrysanthemum, ring, heart, star, willow, crossette), up to three colours, a trail or glitter, size, height and sound, then launch it over the river. You can build a short 8-shot show. **Saved designs join the New Year and finale shows over the city.**
7. **Ice Skating (Frozen Lake):** momentum-based skating to collect glowing stars in 60 seconds, with gentle drifting and a spin trick (Space). Avoid snowbanks. Nothing scary, so no falling through the ice.
8. **Sleigh Delivery (Santa's Runway):** fly Santa's sleigh over the night rooftops and drop gifts down chimneys with good timing, with some wind. Score 10 houses per round and build streaks.

**The finale (2,000 points):** the camera flies to the square, the crowd cheers, the **star ignites** (big bloom, light spiralling down the tree), citywide fireworks play (including the player's own designs), and a "You lit up Snowlight City" card appears with stats and a **screenshot download** button.

### Hidden surprises (about 10, clickable)
Santa stuck in a chimney with his legs kicking, a snowman whose head falls off, a cat that knocks snow off a car roof, a raccoon peeking out of a bin, a kid's sled zooming downhill, a reindeer hiding in a downtown alley, and so on. Show a "Surprises found 3/10" counter in the menu.

---

## 10. MUSIC, SOUND AND THE MIDNIGHT SHOWS

**Rule:** only use **public-domain melodies** (Jingle Bells, Deck the Halls, We Wish You a Merry Christmas, O Christmas Tree, Silent Night, Joy to the World, Auld Lang Syne) in **our own arrangements**, made with Tone.js (warm FM bells, celesta, soft piano, sleigh bells, pizzicato, pads). **Never** use downloaded recordings. If you use instrument samples or sound effects, they must be CC0 (or CC-BY, credited in `docs/CREDITS.md`). Pre-render loops at load time (for example with `Tone.Offline`) if live synthesis is too heavy.

- **City:** soft bells and piano carols plus ambience: wind, distant traffic, a crowd murmur near the tree and plough scrapes. Mix the ambience by zoom level and position.
- **Games:** faster, upbeat arrangements.
- **Sound effects:** unlock chime, firework thumps and crackles, snow puffs, UI clicks. Synthesise them or use CC0 sounds.
- **Settings:** separate music and effects volume, plus mute. Browsers block audio until the first click, so **the Start button also starts the audio**.

**Live show schedule (player's local time):**
| When | What happens |
|---|---|
| 5 minutes before Christmas | "Jingle Bells" starts softly and builds layer by layer |
| Christmas midnight | Bells ring, Santa's sleigh takes off from the runway and flies over the city, and the timer says "Merry Christmas!" |
| 5 minutes before New Year | "We Wish You a Merry Christmas" starts (it has the "Happy New Year" line) |
| Last 10 seconds of the year | The music drops out, and huge countdown numbers appear over the square while the crowd counts. Ask me whether I want to record our own family's countdown voices. |
| New Year midnight | Citywide fireworks (with player designs), then "Auld Lang Syne"; the tree says "Happy New Year 2027!" |

- **Everyone sees the shows, even with zero points**, and even regions that are still locked light up for them.
- If the player is in a mini-game, **don't throw them out**. Show a toast saying "The countdown is starting!" with a "Go to the square" button.
- After a show's time has passed, the menu offers **"Replay the midnight show"**.

---

## 11. SCREENS AND HUD

**Loading screen:** themed (for example, the city's lights blinking on as assets load), with a real progress bar and a rotating tip.

**Start screen (must look incredible):** the real city renders live behind it. The camera drifts down from the night sky through falling snow toward the glowing tree. The title is hand-lettered, and its letters light up one by one like marquee bulbs. Below it, "How to play" appears in **4 illustrated steps**: *Explore the city → Play winter games → Earn points → Light up Snowlight City*. It includes a big **Start** button (which also starts the audio) and small Settings and Credits links.

**HUD**
- **Top left:** points, with a progress ring toward the next unlock
- **Top right:** sound, settings, help
- **Bottom left:** "Back to the tree" button and a "Next: play Snowball Fight in the Park" suggestion chip (clicking it flies the camera there)
- **Bottom right:** the **mini map**

**Mini map:** a stylised drawn map (2D canvas or SVG) generated from the same layout data, not a literal render. It shows your current view as an outline, regions shaded as locked or unlocked with the points needed, game icons, and the glowing "play next" marker. **Clicking it flies the camera there.** M switches between large and small.

**Settings:** music and effects volume, **reduced motion** (no camera shake, fewer particles, shorter flights), quality (Auto / Low / Medium / High), dance audio offset, and "Reset progress" (with confirmation).

**Saving:** save in `localStorage` under the key `snowlight-save-v1` with a versioned schema: points, unlocked regions, per-game stats (best score, wins, first-win and 3-star bonus claimed), the gingerbread gallery (stored as topping data, not big images), firework designs, surprises found and settings.

---

## 12. PERFORMANCE, ACCESSIBILITY AND TESTING

**Budgets**
- **60 fps** on a typical laptop with integrated graphics at 1080p on Medium quality
- Draw calls under about 300 for the city view (check `renderer.info`)
- Initial download under about 15 MB, with games lazy-loaded
- Use `InstancedMesh` for everything repeated (cars, people, lamps, trees, bulbs, snowflakes), merge static geometry per region chunk, add LODs for far zoom, cull by chunk, follow the camera with a single moon shadow, cap pixel ratio at 2 (1.5 on phones), and fake light pools instead of real point lights (only a handful of real lights).
- **Auto quality:** if FPS stays below 45 for 5 seconds, drop one quality level.

**Accessibility:** large click targets, keyboard-navigable menus, reduced-motion support, colour plus shape (never colour alone), readable text at every size, no flashing faster than 3 times a second (fireworks included).

**Dev mode** (`?dev`): a lil-gui panel to add points, unlock everything, **set a fake clock and its speed** (e.g. `?now=2026-12-24T23:55:00`), trigger either show, toggle stats and draw calls, and switch quality. Exclude it from the production build.

**Before calling any phase done:**
1. `npm run build` and a type check pass with zero errors.
2. Run the dev server and take screenshots at **1366×768** and **1920×1080** (Playwright if available), then **look at them critically** against §2.
3. The console shows no errors or warnings.
4. Check FPS and draw calls in the busiest view.
5. Update `PROGRESS.md` and commit.

---

## 13. BUILD PHASES AND DEADLINES

| Phase | Dates | Deliverable |
|---|---|---|
| **0. Setup** | 13 Dec | Find Blender, scaffold, `CLAUDE.md`, `SPEC.md`, git, empty scene running |
| **1. The street corner** | by **15 Dec** | One intersection at full quality: 2 brownstones, a shop with an awning, a suburban house, lamps, a traffic light, a moving car, a snow-buried parked car, 4–6 walking people, falling snow, a snowy road **with one plough clearing it in real time**, night lighting, bloom and tilt-shift, pan and zoom. **STOP: send me screenshots at three zoom levels and wait for my approval.** |
| **2. The full city** | 16–19 Dec | Full layout and every district, road graph, traffic and lights, pedestrians, ploughs and the snow mask with regrowth, parks and playground, fireworks groups, locked/unlocked region lighting, camera controls, mini map, performance pass |
| **3. Heart of the city** | 19–21 Dec | Town Square, giant tree and crowd, both countdowns, Santa's hill, time service, music and ambience, **Christmas show**, loading screen, start screen, HUD, settings, saving |
| **4. First games** | 21–23 Dec | Points and unlock system with the unlock animation, **Dance Battle, Snowball Fight, Gingerbread Maker**, hidden surprises |
| **🎄 Christmas release** | **24 Dec** | Test, build, deploy to Netlify. Regions 4–8 show **"Opens in the New Year update"** whatever the points. |
| **5. Remaining games** | 25–28 Dec | Snowplough Rescue, Toy Factory Rush, Fireworks Maker, Ice Skating, Sleigh Delivery; the finale; the **New Year show** |
| **6. Phones and polish** | 29–30 Dec | Touch controls and on-screen game buttons, phone performance (Low quality), responsive UI, bug-bash, final deploy |
| **🎆 New Year release** | **30 Dec** | Everything live |

Phase 1 matters most. If the corner doesn't look amazing, we fix the style before building anything else.

---

## 14. OUT OF SCOPE (don't build these)
- Logins, accounts, chat, online multiplayer, a backend or a database
- Walking around as a character, or entering buildings
- Ads, pop-ups, payments
- Hundreds of detailed cars and people (it would lag)
- Real brands, logos, copyrighted songs, recordings or characters

---

**Start now with Phase 0, in plan mode. Show me the plan, then build.**
