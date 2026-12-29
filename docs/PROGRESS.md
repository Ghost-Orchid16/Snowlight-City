# Progress

Updated at the end of every work session. Newest entries first.

## Status: 29 Dec 2026, an even frame rate, and settings (waiting for the user)

**Asked by the user on 29 Dec,** with the `?fps` line of the laptop (44 fps, Medium 80 %): "when it is at rest it went to 70 fps at medium but as i play it and move it arround the fps get lower and gets to low from medium quality but it load fast now … check all te code and fix it for fps and quality … my laptop is good enough to get high qualty at 100 fps ig … add a settings panel which i can choose the max fps and quality i want low medium high extreme".

**Next:** the user looks at it on the laptop and reads the numbers in the settings. [Pull request 4](https://github.com/Ghost-Orchid16/Snowlight-City/pull/4) into `main` is open (asked for by the user on 29 Dec), with a preview at `https://deploy-preview-4--snowlight-city.netlify.app`. Merging it is up to the user, and Phase 2 still waits for the user's word.

### What was wrong (found by reading the whole way of a picture through the code)

- **While moving:** a house that sinks out of the way moved its shadow with it. So the moon's shadows of the whole view were drawn again up to 60 times a second, with all their triangles. Now a sunk house keeps its shadow, and they are drawn again two or three times a second, when the view leaves what they cover.
- **At rest:** the city's shader, by far the dearest part, also ran for things that something nearer then covered. Now the depth of what stands is drawn first, and colours only where they stay. On average it runs 1.7 times for a pixel at the start.
- **Detail that nobody could see:** how far off things were drawn in full did not ask how large the picture is, and bricks, boards and ripples in the snow were still looked up from so high that a pixel holds several of them. Now detail follows the size of the picture, and from high up those patterns are their mean.
- **High** paid much for little: every pixel looked 29 times into the moon's shadows, also where no edge of a shadow is near, and cars and people had a shadow map as large as the city's, emptied and drawn for every picture.
- **Auto** judged the speed while the rest of the city was still coming in, and went from Medium to Low in two large steps. Now half the limit counts until the city is whole, and there are four sizes of Medium before Low.
- **One shader** was still being made in the middle of the game (the river's shadow, which nobody sees). It is gone.

**In motion, on Medium at 1920 by 912** (the size of the laptop's picture):

| | Before | Now | At rest |
| --- | --- | --- | --- |
| Moon's shadows drawn, a second | 20 to 60 | 2 to 3 | 0 |
| Triangles a picture, at the start | 0.90 to 0.99 million | 0.46 to 0.51 million | 0.46 million |
| Triangles a picture, downtown | 1.38 to 1.53 million | 0.67 to 0.83 million | 0.67 million |
| Data sent to the graphics card, a picture | 0.8 to 1.4 MB | 0.16 to 0.19 MB | 0.16 MB |

**What a picture costs** (milliseconds of drawing in software here, both versions measured in turn; only the shares count):

| At 1920 by 912 | Before | Now | Saved |
| --- | --- | --- | --- |
| Medium, at the start | 2,719 | 1,809 | 33 % |
| Medium, downtown | 3,998 | 2,682 | 33 % |
| Medium, from 620 m | 3,196 | 2,330 | 27 % |
| Medium, from 1,000 m | 3,813 | 2,863 | 25 % |
| Medium, the whole town (2,000 m) | 3,142 | 2,481 | 21 % |
| High, at the start | 4,480 | 2,327 | 48 % |
| High, downtown | 5,956 | 3,159 | 47 % |

High costs less now than Medium did before.

### Settings (done)

- **A sign** that hangs from the button at the top right, or from Esc. The city goes on behind it, so everybody sees at once what a choice does.
- **Quality:** Auto, Low, Medium, High and Extreme (new, by the user's word). A level that somebody chose stays; only Auto steps down.
- **Max FPS:** 30, 60, 90, 120, 144 or no limit. It keeps the pictures evenly spaced on every screen, and saves heat and battery.
- **What it shows:** pictures a second, the time that our code and the graphics card take for one, the size of the picture, and **which graphics card the browser uses**. Laptops with two of them often give the browser the weaker one.
- **Kept in the browser** for the next visit (`localStorage`, `snowlight-save-v1`). `?quality=` in the address still wins.
- **Not yet in it:** sound, reduced motion, "Reset progress" and the rest of SPEC 11 come with what they belong to.

### What each quality level shows

| | Low | Medium | High | Extreme |
|---|---|---|---|---|
| All twelve look steps | yes | yes | yes | yes |
| Largest picture, against the screen's pixels | 1 | 1.5 | 2 | 1.25 times the screen's own, at most 2 |
| Moon shadows | even blur, 1536 | even blur, 2048 | sharp at the foot, softer further away, 4096 | as High |
| Soft shade | in the models and on the ground | same | plus fine contact shade | as High |
| Mirror in ice, water and road | a third of the size | same | half the size | full size |
| Mist, light in the air | yes | yes | plus moonbeams | plus moonbeams, and finer |
| Full detail reaches (a picture 1,000 pixels high) | 52 m | 69 m | 94 m | 146 m |
| Snowflakes | 1,500 | 4,000 | 7,000 | 10,000 |
| Cars, people | 200, 500 | 330, 850 | 420, 1,000 | 420, 1,000 |
| Cost at the start, against Medium | 1 (its picture is a third smaller on the laptop) | 1 | 1.3 | 2.6 |

**Auto** begins on Medium. Below 45 pictures a second for 5 s (or below three quarters of the limit that somebody set) it goes one step down: Medium at 90, 80 and 70 % of the size, then Low at 80 and 65 %. While the rest of the city still comes in, only half of that counts as too slow.

### Found and fixed on the way

- **Numbers corrected:** the data sent to the graphics card while moving was 0.8 to 1.4 MB a picture, not the 7.6 MB first reported.
- **Stripes in the snow on roofs** on High, coarse shadows on snow: the soft shadow's looks lie on one spiral now.
- **Lit firs and the chapel's tower** kept their lights in the lighter models.
- **Tried and left out,** because it gained too little for the code it needed: another order for land and streets, and a fourth, still lighter version of every model for the view from high above. The mean of the rooms behind the windows was taken back, too: it made the winter gardens look tiled.

### Check results (29 Dec, cloud)

- **`npm run typecheck` and `npm run build`:** passed. The build is 14.12 MB in 75 files (budget 15 MB).
- **`npm run verify-models`:** 1,162 checks passed, 0 failed, 90 warnings (the known ones: colours read a little beside the middle of their field).
- **`npm run check:gaps`:** 717 models, no see-through holes. It found one in the new lightest quay wall, whose edge stones are too thin for that version. It is closed.
- **`npm run check:blender`:** 67 kit tests in 7 files passed. **`check:masks`**, **`check:textures`**, **`check:water`**, **`check:city`** (420 cars and ploughs, 771 people, half an hour) and **`check:camera`** (16 checks): OK.
- **`npm run check:settings`** (new): 21 checks OK. Every limit holds on screens from 60 to 240 Hz, the sign works with mouse and keys and has room on small screens, and the next visit finds the same choice.
- **Pictures, finished build:** all 23 views on Medium at 1366 by 768, ten on High, two on Extreme and two on Low at 1920 by 1080. No console problem in any of them. 39 to 61 draw calls on Medium, 50 to 67 on High. Laid beside the approved pictures: the same look, and the dark blotches in the snow of a roof on High are gone.
- **The start** (finished build, line of 30 Mbit/s, without drawing): 4.3 s until one can play.
- **Auto in the finished build,** left to itself on this slow machine: Medium 100 %, 80 %, Low 80 %, 65 %, without an error, the first step 12 s after the start. Afterwards the whole town is there.

### Not verified, and honest notes

- **High at 100 pictures a second on the laptop is the aim, not a result.** This machine has no graphics card. If the 70 of the laptop came from the graphics card alone, the shares above make 75 to 105 on Medium and 55 to 80 on High on the same card (the lower numbers if the 70 was reached at 80 % of the size, as in the user's picture). So 100 on High most likely needs the stronger card of a laptop with two.
- **Which card the browser uses** is shown in the settings. If it is the weaker one: Windows Settings, System, Display, Graphics, add the browser, Options, High performance, then start the browser again.

### Simplifications (each to be restored or decided)

- **Detail further away** follows the size of the picture now, so small pictures and low levels show less of it than on 28 Dec. Thin things (cables, bars, posts) far away throw a weaker shadow or none, because their lighter models do.
- **A house that sinks out of the way** keeps its shadow.
- **Shadows and mirror images of cars and people** come from their lighter models, and their shadow map has at most 2,048 pixels each way.
- **From high up** (it begins between 420 and 590 m on the laptop's picture) bricks, boards and ripples in the snow are their mean colour, and snow crystals do not flash. Side by side it cannot be told apart.
- **Snowbanks** have fewer corners, and the blur of the tilt-shift fewer looks where it is small. Neither can be seen.
- **The mist on High** is drawn as coarse as on Medium, with more looks. Extreme has the fine one.

## Status: 29 Dec 2026, high-rises, speed and loading (merged)

**Asked by the user on 28 Dec,** with a picture of downtown from above: "wait all these high rise buildings doesnt follow the rules i told for a good look which were those 12 keywords … also its very laggy and it take alot of time just to load so fix it that fully loads fast and is smooth while playing then i will tell if to start phase 2".

**What the picture showed:** the game had dropped to Low because the laptop was too slow, and Low switched off shadows, mirrors, mist, light in the air, relief and tilt-shift. On top of that, the lightest models of the towers, which one sees from up there, had windows lit at random and bare roofs.

**Merged by the user on 29 Dec** ([pull request 3](https://github.com/Ghost-Orchid16/Snowlight-City/pull/3)). On the laptop it loads fast now (4.6 s), but it slowed down while playing: see above.

### High-rises with all twelve look steps (done)

- **Offices are lit by floor and tenant,** not window by window: rows of one to four rooms share their light, some floors work late and a few are dark. Every tenant has lamps of another colour.
- **Every tower has a top worth looking at** (`blender/kit/decks.py`, new): stepped crowns with lines of lamps, winter gardens with palms, landing pads, cooling towers that steam, roof terraces with firs, bare trees and strings of bulbs, a glowing snowflake. Hotels, flats, trade houses and lofts have furnished roofs too, and a lamp at the door to the roof.
- **The same from afar:** the lightest models kept their floors, crowns and gardens, because those are what one sees from above.
- **Floodlight fades** up the wall as real light does. Lamps on roofs are baked into the models (`Kit.lamplit`).
- **Glass mirrors** the lamp-lit street and the sky.
- **Warm haze between the houses,** lit by the street lamps, as one sees it from high above, and **powder snow off the towers,** where some wind always blows.

### Smooth while playing (done, but only the laptop can tell)

- **What was worked out for every pixel in every picture is drawn once now,** before the first picture: the light of all lamps (a 3-D picture of the city's air), what things are made of, the rooms behind the windows, drifts, tracks and ice (`lamps.ts`, `finishes.ts`, `rooms.ts`).
- **The moon's shadows stay** until the view leaves what they cover. What moves has a small shadow map of its own.
- **Every level shows all twelve look steps.** Low and Medium share their shaders, so the game can step down while somebody plays without stopping the picture. It also makes the picture smaller, in steps, before it gives up detail.

| Usual view, Medium | Before | Now |
| --- | --- | --- |
| Triangles | 1.08 million | 0.52 million |
| Draw calls (single draws inside them) | 73 (750) | 52 to 57 (about 340) |
| Script for one picture, here | 9.2 ms | 6.4 ms |

### Loading (done)

- **In two waves:** the first picture needs 33 files. The rest comes in while the player looks round already, a few milliseconds of work at a time. Until a model has come in, its lightest version stands for it.
- **Everything at once:** the files are asked for before the map is worked out, and the shaders are built in the background from the first moment on.

| Start of the finished build, at 30 Mbit/s, without the drawing | Before | Now |
| --- | --- | --- |
| Time until the game shows | 11.3 s | 4.7 s |
| Files for it | 58 (12.2 MB) | 33 (5.6 MB) |

This machine is about two to three times slower than a laptop, but it also leaves out the graphics card's part.

**For testing:** `?fps` at the end of the address shows pictures a second, the quality level and how long the start took.

### What each quality level shows

| | Low | Medium | High |
|---|---|---|---|
| All twelve look steps | yes | yes | yes |
| Largest picture, against the screen's pixels | 1 | 1.5 | 2 |
| Moon shadows | even blur, 1536 | even blur, 2048 | sharp at the foot, softer further away, 4096 |
| Soft shade | in the models and on the ground | same | same, plus fine contact shade |
| Mirror in ice, water and road | a third of the size | same | half the size |
| Mist, light in the air | yes | yes | finer, plus moonbeams |
| Full detail reaches | 70 % as far | as usual | 130 % as far |
| Snowflakes | 1,500 | 4,000 | 7,000 |
| Cars, people | 200, 500 | 330, 850 | 420, 1,000 |

**Auto** begins on Medium. Below 45 pictures a second for 5 s it goes one step down: Medium at 80 % of the size, Low at 80 %, Low at 65 %.

### Found and fixed on the way

- **All 22 views were laid beside the approved pictures.** That showed three things the faster drawing had spoiled: the market's glass roof looked tiled (it has its own kind of glass now, `glass_lantern`), high lamps and roof signs no longer lit the snow around them (baked in now), and the new haze turned the river brown.
- **Two kinds of towers** had become a few centimetres too wide for their lots.

### Check results (29 Dec, cloud)

- **`npm run typecheck` and `npm run build`:** no errors. The whole game is 14.03 MB in 73 files (limit: 15 MB).
- **`npm run verify-models`:** 1,126 passed, 0 failed, 90 warnings (window panes whose UVs span their texel, on purpose).
- **`npm run check:blender`:** 67 kit tests in 7 files passed. **`check:gaps`:** 698 models from up to 24 sides, no see-through holes. **`check:masks`** and **`check:textures`:** no problems. **`check:water`:** no floe touches anything.
- **`npm run check:city`:** nothing stands in another's way, also with the wider towers. In half an hour of full traffic (420 cars and ploughs, 771 people) nobody is run over and no car drives into another. It also checks that what stands near the start is in the first files.
- **`npm run check:camera`:** 16 checks passed.
- **`npm run shoot -- --prod`, 23 views:** on High at 1920x1080 and on Medium at 1366x768, all looked at, and downtown on Low. No errors or warnings in the console, 37 to 63 draw calls (limit: 300).
- **Stepping down,** tried in the finished build: left to itself on this slow machine it goes from Medium to Low while it runs, without an error and with the whole look.

### Not verified, and honest notes

- **Pictures a second, the time to load and the smoothness on the laptop:** this machine has no graphics card. `?fps` shows the real numbers.
- **The graphics driver** still has to prepare the shaders on the first start. They are shorter now, and later starts reuse them.
- **The sloping glass roofs** of the winter gardens look a little olive from very far away.

### Simplifications (each to be restored or decided)

- **Light of the street lamps** ends 12 m above the ground, and a surface shows one glint from the middle of the lamps near it, not one for each. Lamps higher up are baked into the models instead, all in one warm colour.
- **Finishes:** no parallax in joints and no worn edges any more, and round things take their pattern from one side.
- **Rooms** are pictures from one slant. They do not shift with the view any more, and things in lit rooms look grey in street light.
- **Snow and ice:** no prints of strayed tyres, snow takes its drifts from one side, and the white walls of cracks in ice are drawn for one slant. Water looks three instead of five times into the mirror.
- **The mirror** shows the lightest models without the ground, in every other picture. As before it shows no falling snow, powder or mist, and rests when the camera is higher than 130 m.
- **Glass mirrors** the light of the street and the sky, not the houses across it.
- **Shadows:** those of people and cars only show when the camera is nearer than 260 m. Low and Medium look 4 instead of 9 times for soft edges. Ice floes throw none. As before, houses throw none into the mist and snowbanks none on the road.
- **People outside the picture** take one long step in four, and what moves is only drawn within 25 m of the picture.
- **While it starts,** families further off show their lightest models until the second wave is in.
- **The warm haze** shows from high above only. Near the ground it washed out the streets, and there the light of every lamp shows in the air anyway. Powder blows off the towers only, not off other houses in the city (it does on the night table).
- **The shafts of light from shop windows** still end 300 m away.
- **The night table** (review view only): the tyre tracks on its road look blotchier than before.
- **Still to come in their own phases:** as listed on 28 Dec.

## Status: 28 Dec 2026, Phase 1, second round: ten times bigger (approved)

**Approved by the user on 28 Dec:** "phase 1 approved but first create pr dont start with phase 2". The user merged [pull request 2](https://github.com/Ghost-Orchid16/Snowlight-City/pull/2) into `main` on 28 Dec, so all of Phase 1 is there. **Next:** Phase 2, but not before the user says so.

**Netlify is connected to the repository now:** it builds a preview of every pull request (`https://deploy-preview-<number>--snowlight-city.netlify.app`), and may publish `main` when something is merged.

The user did not approve the first round: "its still too small i want its to 10x the size it has now … without any compromisation in the content and code so make it".

### Ten times the city (done)

| | First round | Now |
| --- | --- | --- |
| Size | 320 by 209 m | 902 by 778 m (10.5 times the area) |
| Blocks | 12 | 120 cells of the plan: 102 blocks, some of them two or six cells large |
| Streets | 2.3 km | 17.9 km, 152 crossings, 42 of them with traffic lights |
| Buildings | 140 | 1,338, from 84 models in 506 looks |
| Trees and shrubs | 200 | 7,718 |
| Street lamps | 227 | 1,856 |
| Parked cars | 76 | 854 |
| Driving (High) | 47 cars, 3 ploughs | 395 cars, 25 ploughs |
| People (High) | 120 | 1,000: 771 walk, 185 stand about, 44 skate |

- **The plan is a drawing in text** at the top of `src/world/layout.ts`: every pair of letters is a block, every line a street. Changing a letter changes the city.
- **Every district of SPEC 6 is there:** Town Square, the park (six blocks), Bakery Street, Downtown with a plaza and its rink under the tallest towers, Riverside with four bridges, promenades, old brick lofts and a market hall, the Frozen Lake, Santa's snowy hill, and between them streets of wooden houses, brownstones and flats, with city hall, a playhouse, a school, two churches and small greens.
- **The heart is still made by hand** (`heart.ts`, `park.ts`, `landmarks.ts`). The other blocks are laid out by rules (`districts.ts`, `yards.ts`): houses along every side, and behind them gardens with fences, driveways with the family's car, sheds, climbing frames, lit firs, courts under strings of bulbs.
- **No copies side by side:** a building comes in up to six colour schemes, swapped left to right (`paints.ts`), and with other curtains. Two houses of the same look are never nearer than 16 m to each other.
- **New models, all from the kit:** 104 more, 265 in all. 34 of them are buildings: eight towers with a top of their own, blocks of flats, brick lofts, shops, city hall, school, chapel, playhouse, market hall. Then bridges, the bandstand, a carousel, a frozen fountain, a playground, cabins and boats at the lake, a rink.
- **Skaters** (`skaters.ts`) on the lake, the pond and the rink.
- **Round the town** fir woods come up to the last gardens, and the river freezes over far out.

### Drawing that scales (done)

- **What is far away costs next to nothing.** `stock.ts` draws all copies of a material in one call, and only those in view. Every model has three steps of lightness (as it is, light, lightest), and small things are left out where nobody could see them.
- **Result:** 45 to 83 draw calls (limit: 300). Through the game's camera, Medium draws 0.6 to 1.8 million triangles, and 2.7 million for the whole town at once.
- **The download shrank although there is ten times more:** 12.6 MB (limit: 15), because the build packs the models with gzip and the loader unpacks them.

### Getting about (done)

- **Zoom out to the whole town** (2,000 m): all of it fits the picture, from every side. The wheel zooms to what the pointer is on, so one can go straight from above to any street.
- **Home flies back** in a bow over the town when it is far away.
- **Crossing the town** still takes 25 to 36 s (SPEC 5).
- **Any house higher than 17 m sinks** while it hides what one looks at, and its smoke goes with it.
- **The string of lights on the loading screen** follows the whole start, also while the city is put together. The letters on the controls sign are larger.

### Found and fixed on the way

- **Two ploughs met at a crossing,** and people waited for each other for ever: the traffic rules are better now, and half an hour of it passes without a touch.
- **Holes in new models:** the stripes of the carousel faced inwards, the frozen fountain had no ice, the fishing hut a slit under its roof, and letters hung in the air beside the playhouse. `check:gaps` now looks at the lightest models too.
- **The lake** had a hole in its middle, and its ice repeated one pattern.
- **Garden fences** let the moonlight through at their joints.
- **The market's glass roof** showed a tiled floor in every pane and looked like a chessboard. It glows like a lantern now.
- **The river** ended in two points like a blade, and thin lines shone through its water from far away. It freezes over in bays and pools now.
- **`check:camera`** depended on how busy the computer was. It does not any more.

### Check results (27 Dec, cloud)

- **`npm run typecheck` and `npm run build`:** no errors. The whole game is 12.61 MB in 72 files (limit: 15 MB).
- **`npm run verify-models`:** 1,124 passed, 0 failed, 90 warnings (window panes whose UVs span their texel, on purpose).
- **`npm run check:blender`:** 67 kit tests in 7 files passed. **`check:gaps`:** 698 models from up to 24 sides, no see-through holes. **`check:masks`** and **`check:textures`:** no problems. **`check:water`:** no floe touches anything.
- **`npm run check:city`:** 1,338 buildings and 23,359 things, none in another's way. In half an hour of full traffic (420 cars and ploughs, 771 people) nobody is run over, no car drives into another, and the longest waits are 136 s for a car and 74 s for a person.
- **`npm run check:camera`:** 16 checks passed. One is new: every corner of the town has to be in the picture at the farthest zoom.
- **`npm run shoot -- --prod`, 22 views:** on High at 1920x1080 and on Medium at 1366x768, all looked at. No errors or warnings in the console. Eight more places at random, seen through the game's camera, too.

### Not verified, and honest notes

- **FPS is the big open question,** as this machine has no graphics card. Near the ground it draws 0.6 to 1.8 million triangles, over the whole town 2.7 million. If the laptop is too slow there, the moon's shadow can be drawn less often from far away.
- **How long the first start takes on the laptop** is not known either: the graphics driver has to prepare about 40 shaders. It keeps them, so later starts are faster.
- **Shimmer and smoothness in motion** can only be judged on the laptop, too.
- **The country beyond the town** is plain snow between the woods.
- **A small flaw, seen only very close up:** a thin dark line behind the parapet of a flat roof.

### Simplifications (each to be restored or decided)

- **The mirror** in ice, water and wet road does not show falling snow, powder, mist or the glow round lamps, and it rests when the camera is higher than 130 m, where nobody can tell.
- **Houses throw no shadow into the mist,** and snowbanks throw none on the road. Further off, shadows come from the lighter models.
- **The shafts of light from shop windows** end 300 m away.
- **No powder blows off the roofs in the city yet** (it does on the night table).
- **Still to come in their own phases:** the mini map and the lit and dark districts (Phase 2); the giant tree with its crowd and countdown on the Town Square, Santa's factory, home and runway on the hill, which is bare until then, and the final loading screen and controls sign (Phase 3). Home leads to the start until the tree stands.

## Status: 25 Dec 2026, Phase 1: a piece of city (first round: too small for the user)

**The user's go on 25 Dec:** "ok start phase 1 but i dont want a small city u showed in ur screenshots i want a bit city ok but not too big that its endless it should be big enough to go around a bit". The street corner of the plan now stands in the middle of a town, at the size of the final city. **Next:** nothing before the user's approval. Then Phase 2.

### The map (done)

- **12 blocks between 5 streets by 4, and a ring road:** 320 by 209 m, 140 buildings, 200 trees and shrubs, 227 lamps, 76 parked cars, about 1,700 things in all. The map is plain data (`src/world/layout.ts`, `blocks.ts`), so moving a house means changing one line.
- **What is where:** wooden houses, flats and a hotel, Downtown with its towers, the park with the frozen pond, Town Square (snow and firs until the giant tree comes in Phase 3), the shops of Maple Street, painted townhouses, brownstones, the church, and a promenade along the river.
- **Round it** (`land.ts`): snowy hills with fir woods, and the half-frozen river, which bends away behind them. The camera stops at the edge of the town.
- **The start:** the four corners of the plan, where Maple Street crosses Pine Avenue. Three rowhouses with a stoop, fire escapes and wreaths; Maple Street Bakery with its striped awning; the wooden house with porch, eave lights, picket fence and snowman; the lot with the snowed-in car, bench, hydrant and firs.
- **New models** (all from the kit, 161 in the catalogue now): 16 vehicles (sedans, wagons, pickups, vans, a taxi, a school bus, a car buried in snow, the orange snowplough), 12 m wide roads, long pavements, street-name signs, arches of lights over the streets, and backs for the houses, because one can now walk round them.
- **Light versions for far away:** 9 families have a second set of models with a fraction of the triangles. `chunks.ts` swaps them by distance, and leaves out small things that nobody could see.

### The camera (done)

- **WASD, arrow keys or dragging** to look around, the **wheel or + and -** to zoom from 26 m (faces) to 600 m (the whole town), **Q and E** for a quarter turn, **Home** back to the start. On a phone: drag and pinch.
- **Crossing the town** with one key takes 35 s, with two keys 25 s (SPEC 5 asks for 25 to 35).
- **High-rises step aside:** a tower that stands between the player and the street sinks into the snow and comes back once it is out of the way. Otherwise Downtown would hide itself.
- **It begins 100 m away** (before: 70), so that all four corners are in the picture.

### Snow that is cleared and comes back (done)

- **One map of the snow on all streets** (`snowMap.ts`): how deep it lies, how loose it is, the bank at the kerb, and salt. Road, banks and pavements are all drawn from it.
- **Three snowploughs on their rounds** clear their lane down to the asphalt while one looks on: snow piles up at the blade, sprays on to the bank, and salt flies out behind. The amber beacons light the snow round them.
- **Cars press two tracks** into fresh snow, and people leave the prints of their boots.
- **It snows over again** within 4 minutes. A street is mostly snowy, with one freshly cleared lane here and there.

### Life (done)

- **Traffic** (`traffic.ts`): up to 47 cars that keep their distance, stop at red, stop at stop signs, give way to whoever crosses, and turn at random. Headlights, brake lights and the colours of the signals shine on the snow.
- **People** (`walkers.ts`): up to 103 walk along the pavements and through the park, wait at the kerb and cross when it is their turn. 17 stand about, talking or waiting.
- **Six crossings with traffic lights** on mast arms, with lights for people on foot. They turn green one after the other along the main streets.
- **Smoke** from the chimneys, leaning with the wind.

### Also new

- **A loading screen** (a string of bulbs that light up one by one) and **a small enamel sign** with the controls, which goes away once somebody has used them. Both are simple and get their final form in Phase 3.
- **Auto quality:** if the picture stays below 45 frames a second for 5 s, the game goes down one level (Phase 2 in the plan, but the first thing that a slow laptop needs).
- **The models ship with the game:** `npm run draft && npm run models` puts them into `public/models` (14.1 MB). A laptop needs neither Python nor Blender.

### Found and fixed on the way

- **The river's ice floes** drifted against two rocks and piled up there. Two of their lanes moved, and `check:water` now looks at the city's river too.
- **The first download was too big** (17.7 MB). Positions are rounded to a millimetre now, which nobody can see: 14.1 MB.
- **The pond's ice:** skates had cut rings into it that looked stamped, and its snow drifts repeated every 3 m.
- **People who were run over,** cars that jumped, touched or waited for each other for ever: `check:city` now lets half an hour of full traffic pass and fails if any of this happens.
- **A warning on every frame, but only on laptops:** most graphics chips allow a shader fewer textures than this machine does. `npm run shoot` now pretends to have a laptop's limits, and fails above them.
- **Flicker on steep snowy roofs and on the river when the camera was turned:** six textures took a pixel for smaller than it is, on slopes and at angles where two numbers cancelled out. The same helper (`surfWider`) serves all of them now.
- **Snowbanks looked like little tents,** and the moon's glitter on the river lay in neat rows. The banks are round heaps now, and the ripples bend.
- **Moonbeams on High** drew pale streaks on the black river, like scratches. There are none above water now, and they fade with the distance.

### Check results (25 Dec, cloud)

- **`npm run typecheck` and `npm run build`:** no errors. The whole game is 14.88 MB in 35 files (limit: 15 MB).
- **`npm run verify-models`:** 416 passed, 0 failed, 28 warnings (window panes whose UVs span their texel, on purpose). All drafts: 436 passed, 0 failed. The synthetic pipeline asset: 85 passed, 0 failed.
- **`npm run check:blender`:** 67 kit tests in 7 files passed. **`check:gaps`:** 288 models from up to 24 sides, no see-through holes. **`check:masks`** and **`check:textures`:** no problems.
- **`npm run check:city`:** 140 buildings and about 1,700 things, none in another's way. In half an hour of full traffic (50 cars and ploughs, 103 people) nobody is run over, no car drives into another, and the longest waits are 105 s for a car and 35 s for a person.
- **`npm run check:camera`:** 12 checks passed. **`check:water`:** no floe touches another one, a rock or a bank, in the city either.
- **`npm run shoot`, 14 views, dev and production:** no errors or warnings in the console, 34 (Low) to 72 (High) draw calls (limit: 300), 0.4 to 7.0 million triangles.

### Not verified, and honest notes

- **FPS is still the big open question,** as this machine has no graphics card. This is the first version that can be measured on the laptop. If it is too slow there, the next step is to redraw the moon's shadow less often when one looks from far away.
- **Shimmer and smoothness in motion** can only be judged on the laptop, too.
- **The download is close to its limit** (14.9 of 15 MB). If later phases need room, the light models load first and the detailed ones while one is already playing.
- **Small flaws, seen only very close up:** a thin dark line behind the parapet of a flat roof.

### Simplifications (each to be restored or decided)

- **The mirror** in ice, water and wet road does not show falling snow, powder, mist or the glow round lamps, and it rests when the camera is higher than 130 m, where nobody can tell.
- **Houses throw no shadow into the mist,** and snowbanks throw none on the road.
- **No powder blows off the roofs in the city yet** (it does on the night table).
- **Home leads to the start** until the giant tree stands (Phase 3).
- **Loading screen and controls sign** are plain until Phase 3.

## Status: 25 Dec 2026, look steps 6 to 12 (approved)

**Approved by the user on 25 Dec.** With that, all 12 look steps are approved.

**The user's decision on 24 Dec:** "do step 5 to 12 at once but dont compromise on the work take ur time". Step 5 is approved. Steps 6 to 12 followed without stops in between. **Next:** Phase 1. The user gave the word on 25 Dec, and asked for a bigger city than one corner (see the decisions log and `docs/PLAN.md`).

### Step 6: soft shadows (done)

- **One moon, one shadow map** (`src/world/moon.ts`). It covers what the camera sees and follows it, in whole steps of its own texels: over 400 small camera moves it never moved by a part of a texel, so edges do not crawl. At the game's default zoom one texel is about 2 cm on High and 4 cm on Medium.
- **High:** a shadow is sharp where a thing touches the ground and blurs with the distance from it (9 looks to find what stands in the light, then 20 soft ones). **Medium:** an even, smooth blur in 9 looks. **Low:** no shadows, as planned.
- **No dots in folds and under cables any more:** the filter follows the slope of the snow that a shadow falls on.
- **The night table** (`?view=table`, `src/world/table.ts`): a small stretch of street with a park, a frozen pond and a river, set up from the separate models on a painted base. Steps 6 to 12 are judged on it. It is a test scene only, not the map and not the Phase 1 street corner.
- **New family `water`** (11 pieces, all separate assets): a granite quay wall with icicles and a mooring ring, five ice floes, snowy rocks and dry reeds. Three new colours (ice, rock, straw).
- **Few draw calls:** `src/world/batch.ts` puts all models of a scene into one mesh per material. The whole night table (about 90 models) takes 17 draw calls with its shadows.
- **Fixed on the way:** four shader blends had their limits the wrong way round. That is undefined in GLSL and could look different on another graphics card.

### Step 7: ambient occlusion (done)

- **Every model carries its own soft shade** (`blender/kit/shade.py`, stored per corner in `_SHADE`). The kit fills a fine grid with the model and looks 36 ways from every corner: under cornices, in window reveals, between branches, under a coat.
- **The second number is warm light:** how much of a model's own lit windows shines on what is right beside them.
- **Things stand on the snow:** every model also brings a small picture of the shade it lays on the ground around it. The browser puts them together once, on one map of the ground (`src/world/shade.ts`). This works on every quality level, also on Low, which has no shadows.
- **High adds contact shade** from the picture's depth (`src/core/occlusion.ts`): fine dark lines at kerbs, sills and boots, at half size, smoothed without crossing edges. It is our own pass, so there is no new package.
- **The night picture now goes through its own chain** (`src/core/post.ts`): drawn in more colours than a screen can show, then shaded, then graded. Steps 8 to 12 build on it.
- **Look at it alone:** `?shade` shows only the stored shade, `?contact` only High's. `?off=shade,contact` takes them away.
- **Cost:** 3 extra draw calls on High, none on Low and Medium. The models grew by about 15% to 10.9 MB for all 126 of them (budget: 15 MB for the first download).
- **New checks:** 7 kit tests, and `npm run verify-models -- --draft` checks every draft: 238 passed, 0 failed. Its 14 warnings are the window panes, whose UVs span their texel on purpose.
- **Fixed on the way:** rows of dark dots along the slush and the tyre prints when seen from afar.

### Step 8: planar reflection (done)

- **One mirror at a time** (`src/core/mirror.ts`, three's own `Reflector`): the water where there is some in view, the wet road elsewhere. The two fade into each other. It draws the city once more from below, at half the picture's size on High and a third on Medium. Low has none.
- **The frozen pond:** dark, clear ice with milky patches, long cracks, skate marks and drifts of blown snow.
- **The road:** wet wheel tracks and frozen puddles show the shop windows and lamps.
- **What is mirrored** bends on ripples and blurs on frost, so lamps in the river turn into long soft streaks.

### Step 9: flow map (done)

- **A river that knows its current** (`src/world/shore.ts`): a few points for the banks and rocks are enough. From them the code works out, for every place, how far the shore is and which way the water runs, also round the rocks.
- **Half frozen:** broken plates of ice along the banks, open dark water in the middle. Ripples, slush and mist all follow the flow map.
- **31 ice floes** (`src/world/floes.ts`) drift down three lanes. New check, `npm run check:water`: no floe ever touches another one, a rock or a bank.

### Step 10: particles (done)

- **Falling snow** (`src/world/snowfall.ts`): three layers, one behind the other, in one draw call: 1,500 flakes on Low, 4,000 on Medium, 7,000 on High. Moonlight makes them pale blue, and they light up gold where they pass a lamp or a shop window. There are fewer when the camera is far away, and half as many for players who ask for reduced motion.
- **One wind for everything** (`src/world/wind.ts`), with a gust every 16 seconds (none with reduced motion).
- **Low mist** (`src/world/veil.ts`, Medium and High): knee-deep in the streets, thicker over the river, where it drifts with the water. It takes the light of the lamps near it.
- **Powder off the roofs** (`src/world/spray.ts`): when a gust comes, snow blows off high edges. The code finds these edges by itself, on any building.

### Step 11: volumetric lighting (done)

- **Lamps and shop windows shine into the frosty air** (`src/world/beams.ts`, Medium and High): a soft bell of light under every street lamp, a shaft out of every window near the ground. They end at walls, and what stands in front of them stays dark.
- **Moonbeams** (`src/world/moonbeams.ts`, High): they slant down through the haze and stop where a house stands in their way.
- **The moon** itself, with a soft corona. No round spots of light are painted over the picture.
- **Look at it alone:** `?veil` shows only the mist and the light in the air.

### Step 12: emissive and bloom (done)

- **Every light is a real one in the models:** the kit lists the light sources of each model (`blender/kit/lights.py`, 669 in all 126 models): lamps, bulbs, signs and lit windows with their size and colour.
- **They light the city** (`src/world/lamps.ts`): snow, walls, trees, people, flakes and mist. There is no lamp object in the scene. The lights are entered on a chart, and a pixel looks at the 4, 8 or 12 strongest near it (Low, Medium, High). Where a light is left out, it fades instead of ending at an edge.
- **Windows** glow in many warm tones. Some are dark, a few show a television, and there are candles and paper stars.
- **Shop signs:** a slim lamp under the cap of every sign board lights its letters. The signs of the diner and the hotels glow by themselves, and the cinema's marquee is lit from inside. Christmas bulbs shimmer slowly, each in its own time.
- **The skyline:** floodlights shine up the tops of the three Art Deco towers, and every tower has a red light on its tip. The floodlight is baked into the models, so it costs nothing and also shows on Low.
- **Bloom only where there is light:** only what is brighter than lit snow can be gets a glow.
- **A lens blur for the tilt-shift** (`src/core/tiltShift.ts`, Medium and High): lamps out of focus turn into round spots, as in a photograph of a model.
- **The colour grade** (`src/core/grade.ts`): snow under a lamp stays white, and the night stays the spec's navy.
- **`litAmount`** switches the city on, one light after the other (`?lit=0` to `?lit=1`). Locked regions will use it.

### What each quality level shows

| Effect | Low | Medium | High |
|---|---|---|---|
| Moon shadows | none | even blur | sharp at the foot, softer further away |
| Soft shade | in the models and on the ground | same | same, plus fine contact shade |
| Mirror in ice, water and road | none | a third of the size | half the size |
| River, ice and floes | yes | yes | yes |
| Snowflakes | 1,500 | 4,000 | 7,000 |
| Mist, light in the air | none | yes | yes, plus moonbeams |
| Lights that a pixel looks at | 4 | 8 | 12 |
| Glints of lamps | on ice and water | on everything wet or icy | same |
| Relief | textures only | bump, simple parallax | steep parallax |
| Bloom and colour grade | yes | yes | yes |
| Tilt-shift | none | yes | yes |
| **Draw calls, night table** | 30 | 57 | 63 |

### Found and fixed on the way

- **Buildings were missing in night views without a mirror**, from step 8 until step 11: a shader switch had no value there. All switches now start with one (`src/world/switches.ts`).
- **On Low the moon shone straight down**, so walls were almost black. It now shines from its place.
- **Hard vertical edges on walls on Low**, where the list of the nearest lamps changed.
- **Light shone through the snow on parapets**, and lamps in the river were dots instead of streaks.
- **The darkest blues were too pure.** They now move towards the spec's navy.
- **The overview of all 50 buildings** (`?view=cat-all-0`) took 323 draw calls at night. It now goes through the same batches as the city will: 37.

### Check results (25 Dec, cloud)

- `npm run typecheck`, `npm run build` (check-dist OK, 1.26 MB without the models; all 126 draft models together are 10.9 MB) and `npm run check:blender` (60/60 compile; 64/64 kit tests) pass.
- `npm run check:gaps`: 126 models from 24 sides, 0 holes, 17 open on purpose. `check:textures`: 154 colours, 37 finishes, 0 problems. `check:masks`: 26 shapes, 0 problems. `check:water`: OK, the closest two floes ever come is 8 cm.
- `npm run verify-models -- --draft`: 238 passed, 0 failed, 14 harmless warnings (see step 7). `-- --self-test`: 85 passed, 0 failed.
- `npm run shoot` in dev and `--prod`, all hero views, all 29 catalogue pages by day and 21 at night, and the 8 views of the night table on all three levels, at 1366×768 and 1920×1080 (the night catalogue on Low at the smaller size only): 187 pictures, 71 draw calls at most, console clean everywhere.
- No broken pixels in the mirror.

### Not verified, and honest notes

- **FPS is the big open question.** This machine has no graphics card. In software, one frame of the night table takes 1.2 s on Low, 2.2 s on Medium and 3.4 s on High: that shows how the levels compare, not how fast they run. Shader compile time and shimmer while the camera moves are also for the laptop.
- **Blender versions of steps 6 to 12 are not made.** The plan lists them, but nothing has been built in Blender since 22 Dec.
- **The traffic light shows red, yellow and green at once** until the game switches it.
- **Small flaws, seen only very close up:** a thin line where two pieces of snow meet on a roof, and shade that smears a little under the corner of a cornice. On Low, damp pavement looks patchy.
- **None of the skills the user named** (game dev, Impeccable, UI UX Pro Max, GSAP) is installed in this session. Their public sources were read as reference; none of their code is in the project.

### Simplifications (temporary; each must be restored)

- **The snow on roads is a fixed picture for now** (`roadDepth()` in `src/world/roads.ts`), until the city's snow-depth map (SPEC §6) replaces it.
- **The mirror does not show** falling snow, blown powder, mist or the glow round lamps.
- **Houses throw no shadow into the mist,** and moonbeams show only in the haze: the ground under them is lit evenly.

## Status: 24 Dec 2026, look step 5 (procedural textures)

**Approved by the user on 24 Dec.** Step 4 was approved on 23 Dec.

### Done in step 5
- **Every colour is made of something now:** 148 colours, 37 finishes, no image files. Everything is mixed from one sheet of noise that the code draws when the game loads (0.2 s in the cloud).

  | What | Finishes |
  |---|---|
  | walls | brick (each brick its own tone, grey mortar), brownstone, limestone, sandstone, granite, concrete, wooden siding with board ends |
  | roofs and wood | shingles, slate, tar, green copper, planks, wood grain |
  | paint and metal | brushed paint, car paint, iron, steel, chrome, brass and bronze |
  | people | wool, knitting with stitches, fleece, denim, canvas, leather, hair, skin |
  | trees | bark with snow blown onto one side, birch, needles |

- **Snow:** blue in the shade and in hollows, soft drifts and wind ripples, fine grains up close, and a few crystals that flash as the view moves.
- **Roads:** clean wheel tracks with streaks of slush, packed snow between them, a bank along the kerb, and here and there the print of a tyre. Pavements are shovelled, damp in places.
- **Windows:** frost in the corners.
- **How it is set up:** `surfaces` in `blender/palette.json` gives every colour a finish and every finish a recipe. `src/world/surfaceShader.ts`, `snow.ts` and `roads.ts` draw them. How to add one is in `blender/README.md`.
- **Quality:** Low shows the textures without relief (before: plain colours). Medium and High keep their relief from step 2.
- **Sample board:** `?view=cat-samples-0` to `-5` shows 36 finishes side by side.
- **New check, `npm run check:textures`:** the noise has no seams and is even on average, every colour has a finish, no finish is out of range, and road pieces have the sizes that their wheel tracks need.

### Colours stay true (measured on the sample board against the plain palette)
- Walls, roofs, wood and cloth come out up to 15% darker, because joints and stitches lie in shadow. Glossy paint, steel and brass come out up to 18% lighter, because they mirror the sky.
- Bigger changes, on purpose: black iron and leather boots show a sheen, bark carries snow, and fir trees come out 28% darker, from the gaps between their needles.

### Found and fixed on the way
- **Models:** the bench's arm rests floated in the air, and the snowman's scarf and the hair under some hats had gaps.
- **Road pieces did not meet at the intersection.** Its border now runs into all four roads. Checked by laying five pieces end to end.
- **`npm run shoot` failed** when a run with drafts and one without started together. Each has its own cache now.

### Cost
The new surfaces take 1.7 to 1.9 times as long to draw as step 4's in software rendering (the first version took 2.8 to 3.6 times). **That is not FPS.** FPS on a real graphics card is still unmeasured, and this is the first thing to measure on the laptop.

### Check results (24 Dec, cloud)
- `npm run typecheck`, `npm run build` (check-dist OK, 1.04 MB) and `npm run check:blender` (54/54 compile; 46/46 kit tests) pass.
- `npm run check:textures`: 0 problems. It caught every fault planted to test it (a seam, a missing and an unknown finish, a number out of range, wrong road sizes).
- `npm run check:masks`: 26 shapes, 0 problems. `npm run check:gaps`: 115 models from 24 sides, 0 holes, 17 open on purpose.
- `npm run verify-models -- --self-test`: 85 passed, 0 failed.
- `npm run shoot` in dev and `--prod` at both sizes: 49 draw calls, as in step 4. All 21 catalogue pages at both sizes: 7 to 37 draw calls. Console clean everywhere.
- Before and after compared for 24 views, and Low, Medium, High and night looked at.

### Not verified, and honest notes
- **FPS, shader compile time, and shimmer while the camera moves** can only be judged on the laptop.
- **Blender shows plain colours.** The plan also listed Blender versions of the finishes. They are not made, because nothing has been built in Blender since 22 Dec.
- **Steel and chrome** still look a little flat. Reflections (step 8) will help them.
- **Snow dusted on the foot of walls** is left for the map, where walls meet pavements.

### Simplifications (temporary; each must be restored)
- **The snow on roads is a fixed picture for now** (`roadDepth()` in `src/world/roads.ts`). The city's snow-depth map (SPEC §6) replaces it, so that ploughs and cars really clear it.

## Status: 23 Dec 2026, look step 4 (alpha masking)

**Approved by the user on 23 Dec.** Step 3 was approved on 23 Dec, too.

### Done in step 4
- **One sheet of 26 shapes, drawn by code when the game loads** (0.5 to 0.7 s in the cloud; no image files): twigs, fir needles, park railings, a gate, a picket fence, 4 snowflakes, lace, and 12 pictures for windows and shops. `npm run check:masks -- --png` draws it to `shots/masks/sheet.png`.
- **Cut-out cards** (new material `M_Cutout`): flat pieces cut to a shape, with smooth edges, shadows of the same shape, rounded light and snow on whatever looks up.
- **Trees:** the finest twigs and the fir needles are cards now (118k triangles for all 12 trees, before 141k). **12 light versions for zooming out** (`trees_far`): 309 to 1,376 triangles each, about 18 times lighter.
- **Windows:** something real behind every pane, at its own depth, so it shifts as the view moves:
  - homes: curtains, blinds, lace, cats, candles, little trees, lamps, paper stars
  - shops: a display that fits the shop (cakes, toys, books, jars, flowers); cafes: chequered half curtains
  - offices, halls (banks, library, cinema), and stained glass for the church
- **Street pieces, 28 now (7 new):** iron fence and post, iron gate with brick piers and wreaths, picket fence and post, a lamp with a snowflake, a string of snowflakes across the street. The garland and every wreath are made of needles.

### Found and fixed on the way
- **House windows and shutters ran into doors** and into each other on 4 houses. They keep clear now, and a new kit test checks every building.
- **Roof snow:** bare patches at ridges and dormers, dark corners, ridge ends poking out, and red flicker along the gables. Snow now goes over the ridge in one sheet and lies against the edge boards.
- **Snow hidden inside** the library dome, the church pinnacles, the firehouse tower and the lamps lies on top of them now.
- **Far-away cut-outs:**
  - iron bars vanished; they fade evenly now (mean error against a picture drawn four times larger: 4.6 before, 2.6 now, for the gate)
  - big twig cards were half white and half dark; twigs count as round now, so their snow no longer depends on how a card is turned
  - stray dots at card edges are gone
- **Tried and dropped:** evening out the twigs too. It measured best but turned them into a lavender fog, so twigs keep crisp outlines.

### Check results (23 Dec, cloud)
- `npm run typecheck`, `npm run build` (check-dist OK, 1.01 MB) and `npm run check:blender` (54/54 compile; 46/46 kit tests) pass.
- `npm run check:masks`: 26 shapes, 0 problems. `npm run check:gaps`: 115 models from 24 sides, 0 holes, 17 open on purpose.
- `npm run verify-models -- --self-test`: 85 passed, 0 failed.
- `npm run shoot` in dev and `--prod` at both sizes: 49 draw calls. All 21 catalogue pages at both sizes: 7 to 37 draw calls. Console clean everywhere.
- All families together are 8.7 MB optimised, of the 15 MB budget.

### Not verified, and honest notes
- **FPS and shader compile time** are unmeasured (software WebGL). The window shader is the heaviest so far; Low keeps the rooms flat. Whether fine twigs shimmer while the camera moves can also only be seen on the laptop.
- **Blender would show whole cards:** the shapes are cut out in the browser only. Nothing depends on Blender previews since 22 Dec.
- **Rooms are dark on purpose:** their light comes with step 12.
- **For step 6 (soft shadows):** tiny shadow dots along some snow folds, seen only when zoomed in far.
- **For step 12 (post-processing):** smooth cut-out edges need a multisampled render target in the effect chain.

### Tools
- `npm run shoot` loads each view once for all sizes and stops drawing while it takes the picture: all pages at both sizes take 2 minutes instead of 5. The pictures are identical.
- Each tool has its own Vite cache, so checks can run side by side.

### Simplifications (temporary; each must be restored)
None.

## Status: 22 Dec 2026, look step 3 (fractal trees with snow)

**Approved by the user on 23 Dec.** Step 2 was approved on 22 Dec.

### Done in step 3
- **12 trees**, a new family `trees` in `blender/assets/catalogue.json`, each a separate asset (141k triangles in all, 1.84 MB optimised):

  | Kind | Assets |
  |---|---|
  | street trees | one in an iron tree guard, one with warm lights wound round trunk and limbs, a plane tree, a staked sapling |
  | park trees | an oak with wide limbs, a maple, a three-stemmed birch with white bark, a snowy shrub |
  | firs | small, medium and tall, and a garden fir with coloured lights and a star |

- **How they grow (`blender/kit/trees.py`):** one rule, applied again and again. Every branch splits into two or more thinner, shorter ones, 5 or 6 levels deep from trunk to twig. Each species has its own numbers (angles, lengths, crookedness, how far it reaches for light), and a seed picks the individual tree.
- **Snow:** it lies along the upper side of every branch, thicker where the branch is flatter and gone where it stands up, with a cushion where thick limbs part and a drift at the foot. Fir boughs carry a quilt of snow with needles showing at the edge.
- **`src/world/surfaces.ts`:** bark, birch and needle patterns, and snow blown onto one side of thick trunks.
- **`blender/palette.json`:** 7 appended swatches (3 barks, 3 fir greens, kerb granite). UVs do not move.
- **Review options:** `yaw=` and `pitch=` turn the catalogue views (`yaw=45&pitch=55` is the game's angle), and the studio has a sky backdrop.
- **Tools:** `npm run draft -- --only trees`; `npm run shoot -- --sizes 1920x1080 --jobs 4`.

### Found and fixed on the way: holes in the earlier models
- **New check, `npm run check:gaps`:** the game draws only the front of each face, so a missing face shows as a hole. The check draws every model from 24 sides and fails on any hole.
- **What it found:** 63 of the 84 earlier models had at least one, mostly behind parapets and copings, round shopfronts, porches and signs, and inside the people's collars. All are closed.
- **Upside-down snow:** two roof edges and the chimney shoulders of the hero brownstone and the snow over four pediment doors were built upside down. The snow helper now always puts it on top, and a kit test checks every model.
- **Blank pavements:** the pavement modules were covered with snow edge to edge. They are rebuilt: paving with snowy joints, a granite kerb in long stones, a shovelled bank along the kerb, a drift at the wall, a heap at the corner. Any two modules join up.

### Check results (22 Dec, cloud)
- `npm run typecheck`, `npm run build` (check-dist OK) and `npm run check:blender` (50/50 compile; 39/39 kit tests, 10 of them new) pass.
- `npm run check:gaps`: 96 models from 24 sides, 0 holes. 10 are open on purpose: 8 trees (snow on a branch has no underside), the wall lantern (hangs on a wall) and the display base (stands under its building).
- `npm run verify-models -- --self-test`: 85 passed, 0 failed.
- `npm run shoot` in dev and `--prod`, and the tree and catalogue views with `--draft`: console clean.
- FPS is still unmeasured (software WebGL).

### Honest notes
- **The big trees are heavy:** 14k to 20k triangles each. That is fine up close, but the map needs lighter versions for the far zoom. Step 4's cut-out twigs are the natural way to make them.
- **At night the trees look dim**, because the night view still has the plain placeholder light. Steps 6 to 12 bring the moon shadow, glow and lit bulbs.

### Simplifications (temporary; each must be restored)
None.

## Status: 22 Dec 2026, look step 2 (displacement mapping: surface relief)

**Step 2 is ready for review. Stopped for the user's approval before step 3 (fractal trees).** Step 1 (baseline) was approved on 22 Dec.

### The user's decision on 22 Dec: scripts in the cloud, not the laptop
- **What the user said:** "do blender in scripts like u did not from my computer".
- **What it means here:** models come from the geometry kit's scripts in the cloud, with renders from the browser. Blender is still not installed in the cloud, per the standing rule.
- **The laptop round trip is no longer a gate.** The Blender scripts stay in the repo, unused unless the user wants a laptop build. They have never run.
- **Shipping models:** the kit-built models are the real assets. Moving them from `.cache/draft` into `public/models` is due when the map work starts.

### Done in step 2
- **`src/world/surfaces.ts`:** procedural surface relief in the browser shader, generated from code with no image files.

  | Pattern | Detail |
  |---|---|
  | brick | running bond, slightly enlarged for the miniature style |
  | stone | dressed blocks in courses |
  | siding | clapboard boards lapping |
  | shingle, slate | staggered rows laid up the roof slope |
  | planks | vertical boards |
  | grain | concrete, asphalt and paint |
  | snow | soft wind undulations |

- **How the shader works:**
  - patterns sit in each model's own space: along walls, up roof slopes, or from above on flat surfaces
  - the relief bends the normals, darkens joints and grooves, and shifts with the view
  - parallax: 1 step on Medium, an 8-step steep parallax on High
  - the relief fades out where the pattern gets too small on screen (no shimmer)
  - curved surfaces such as columns keep courses but drop vertical joints
  - per-swatch roughness is read from the same table
- **`blender/palette.json`:** a new `surfaces` table (pattern, relief, scale, roughness per swatch) and 10 appended swatches (`siding_*`, `brick_butter`), so wood houses get siding while painted trim stays smooth. UVs do not move.
- **Quality:** `relief` per preset: Low off, Medium 1, High 2.
- **New URL options:** `?flat` turns the relief off for comparison; `?studio` lights a review view; `?view=cat-<family>-<page>-<item>-d` gives close-up detail shots.

### Check results (22 Dec, cloud)
- `npm run typecheck`, `npm run build` (check-dist OK) and `npm run check:blender` (46/46 compile; 29/29 kit tests OK) pass.
- `npm run shoot -- --draft --query quality=high`: overview, family pages, 9 detail close-ups and the hero at both sizes. Console clean.
- FPS of the 8-step parallax cannot be measured in the cloud. High is the only preset that uses it.

### Simplifications (temporary; each must be restored)
None.

## Status: 22 Dec 2026, asset catalogue, look step 1 (baseline)

**Step 1 (baseline) is ready: 50 buildings, 21 street pieces and 10 people, each a separate asset, in bright palette colours. Stopped for the user's approval before step 2 (displacement mapping).**

The user's direction of 22 Dec (`docs/PLAN.md`): an asset catalogue before Phase 1, then 12 look steps, one at a time. Stage 1 (form) counts as approved, because the user asked for more buildings "in the same realistic way".

### Done in step 1
- **50 buildings** in `blender/assets/catalogue.json`, built by the kit, 535k triangles in all:

  | Family | Count | What |
  |---|---|---|
  | rowhouses | 11 | brick, brownstone, painted, limestone with a bay, brick with a fire escape, a Federal house with dormers; 5 painted Victorian townhouses (teal, coral, butter, sage, sky), flat-topped or gable-fronted |
  | houses | 7 | colonial, Cape Cod with dormers, farmhouse with a porch, bungalow, folk Victorian, an L-shaped cross-gable and a cottage, each with a snowy yard, a shovelled path, a picket fence, a wreath and Christmas lights |
  | shops | 14 | Maple St Bakery, Evergreen Toys, Pine & Page Books, Corner Pharmacy (blade sign), Flowers, Corner Deli, Barber Shop (striped pole), Hardware, Pizzeria, three cafes with tables, parasols and string lights, a trattoria with arched windows and a canopy, and Holly's Diner (a stainless railcar) |
  | civic | 6 | two banks (temple front with pediment; six columns with an attic), a firehouse with a hose tower, a stone church with a steeple and rose window, a domed public library, the Starlight cinema with a bulb-lit marquee |
  | towers | 6 | three Art Deco setback towers with spires; three offices (glass curtain wall, glass on a stone podium, ribbon windows) |
  | apartments | 6 | four brick apartment blocks with fire escapes, water towers and entrance canopies; two hotels with marquees, blade signs, flags and rooftop letters |

- **21 street pieces:**
  - lamps: classic acorn lamp (plain, with a wreath, with a banner), twin lantern, cobra-head; each with an `MK_bulb` marker
  - pavement: straight and corner modules (granite kerb, flags, shovelled snow)
  - roads: straight with a double yellow line, crosswalk, intersection (no snow: the browser's snow-depth system adds it)
  - furniture: hydrant, mailbox, bench, traffic light with a street name, stop sign, corner street sign, trash can, snowman
  - lights: a garland span with bows and bulbs, a string-light span, a wall lantern
- **10 people:** 7 adults and 3 children. Each has a coat, hat (bobble, beanie, flat cap or earmuffs), scarf and mittens, in different skin and hair tones; two hold cocoa and one carries a shopping bag. They are built by the same code as the pipeline-test figure, with the same 6 pivoted parts.
- **Palette:** 63 new swatches, appended only: paints, bricks and stones, roofs and metals, awnings, bulbs, people, street colours.
- **New kit modules:** `parts.py` (facade parts), `roofs.py`, `building.py` (massing and facades), `letters.py` (block letters for signs), and one module per family. `catalogue.py` groups the assets into families.
- **Cloud drafts:** `npm run draft` writes one GLB per family.
- **Review views:** `?view=cat-<family>-<page>` shows a lineup with name tags; `?view=cat-all-0` shows all 50 buildings in rows.
- **Laptop build:** `blender/lib/kitmesh.py` copies kit meshes into Blender 1:1. One module per family in `blender/assets/` exports `<family>.glb` and renders a lineup preview. `build_all.py` builds them after the pipeline test.

### Check results (22 Dec, cloud)
- `npm run check:blender`: 46/46 scripts compile as Python 3.11; 29/29 kit tests pass, 7 of them new catalogue tests:
  - unique ids and 50 buildings
  - triangle budgets and origins
  - no flipped or degenerate faces on any of the 81 assets (the first run found 3 assets with problems; all are fixed)
  - window glass, seeds and probes
  - the people's parts and pivots
  - lamp markers inside their lamps
  - markers parented in the family GLB
- `npm run draft`: 8 family GLBs, 5.9 MB after optimisation in total. Biggest: apartments 1.36 MB, shops 1.24 MB.
- **Shots:** `npm run shoot -- --draft` (catalogue pages and the overview, at both sizes): console clean. The 50-building overview is 201 draw calls with shadows. That view is for review only, not a city view.
- `npm run typecheck`, `npm run build` and `npm run verify-models -- --self-test` were re-run before the commit (see the commit).

### Not done yet, and honest notes
- **Blender has not run any of this.** The adapter and family scripts compile but are untested until the laptop build. That build is the "prototype from Blender" the user asked to see; commands are in `blender/README.md`.
- **The baseline is deliberately plain:** flat palette colours, studio light, no texture, no glow. Steps 2 to 12 add those.
- **Not on any map yet:** the buildings are separate assets. Placing them is Phase 1 and Phase 2 work, as asked.
- **The verifier still only knows the Phase 0 pipeline test in detail.** Catalogue GLBs get its general checks (validator, meshopt, float positions, attributes) when they arrive from the laptop.

### Simplifications (temporary; each must be restored)
None.

## Status: 21 Dec 2026, Phase 0 visual-quality pass, Stage 1 (form)

**Stage 1 (form, clay) is ready for review. Stopped for the user's approval before Stage 2 (colour).**

The pass follows the approved plan in four stages: form, colour, texture, then light. Each stage ends with renders and a stop. Phase 1 still waits for the three Phase 0 conditions below.

### Done in Stage 1
- **Geometry kit `blender/kit/`:** pure Python with the standard library only, written for Python 3.11 (Blender's). It outputs final triangles with explicit corner normals, UVs, attributes and material slots, so the cloud draft and the later Blender build can be identical.
  - `mesh.py` holds mesh data and the builder; `shapes.py` holds the shapes; `palette.py` builds the atlas; `glb.py` writes the cloud draft.
  - The models are `brownstone.py`, `figure.py` and `plinth.py`, with `scene.py` putting them together.
- **Hero brownstone** (21.5k triangles), an Italianate rowhouse:
  - a rusticated basement with barred windows, and a stoop with iron railings and newels; the left newel's lantern holds `MK_bulb_000`
  - the areaway fence; a panelled door with a transom, pilasters, a hood and a wreath
  - recessed sash windows with sills on corbels; bracketed hoods on the parlour floor and keystone lintels above
  - a bracketed cornice with scroll volutes, dentils and frieze panels
  - a roof with parapets, chimneys, a hatch, a skylight and vents
  - side walls with chimney breasts carried up as stacks, 4 small lot-line windows, downspouts and tie-rod stars
  - soft snow on every ledge, drifts on the roof, and icicles
- **Character** (3.8k triangles): toy-like proportions with a bobble hat, scarf, duffle coat, mittens and fur-cuffed boots. It keeps the same 6 parts, ids and pivots, with `_PART` and the probes on every vertex.
- **Display base** (3.9k triangles): a painted plinth with pavement flags, a granite kerb, stone curbs at the side yards, snowy yards, and a road with tyre ruts and a plough bank. It is not a street corner.
- **Layout source:** `blender/assets/pipeline_test.json` has a new `hero` section with the openings, seeds, figure parts, base and marker. The original keys are unchanged byte for byte, so the existing pipeline test and verifier are untouched.
- **Cloud drafts:** `npm run draft` builds `.cache/draft/export/pipeline_test.glb` with the kit, then optimises it with the same `buildModels` as `npm run models`. `npm run shoot -- --draft` serves the drafts in place of `public/models`.
  - Drafts are never committed or shipped.
- **Review views in the app:** `?clay` shows clay materials under studio light. `?view=hero|right|front|game|figure|figureback` gives fixed cameras, fitted to the diorama with a small margin; `game` uses the real game angles. The ground now sits under the display base.
- **Tests:** `npm run check:blender` compiles every Blender script as Python 3.11 and runs 22 kit unit tests:
  - closed shells, volumes and normals
  - window glass inside its declared rectangles, with the right seeds, outward normals and glass-texel UVs
  - `_WINDOW` zero off the glass, and the `UVWindow` probe matching it
  - the figure's part ids, pivots and regions, and its feet on the pavement
  - the marker inside the lantern, and the base bounds
  - no flipped or degenerate faces, and triangle budgets

### Check results (21 Dec, cloud)
- `npm run typecheck`: pass. `npm run build`: pass; check-dist OK, 0.96 MB.
- `npm run check:blender`: 23/23 scripts compile as Python 3.11; 22/22 kit tests OK.
- `npm run verify-models -- --self-test`: 85 passed, 0 failed. Unchanged checks, still green.
- `npm run draft`: 29,208 triangles (Brownstone 21,478, Figure 3,838, DisplayBase 3,892). The GLB optimises from 1.34 MB to 252 kB.
- `npm run shoot -- --draft --query clay`: 6 views at 1366×768 and 1920×1080. Every shot has 11 draw calls (shadow passes included) and 0 console problems.
- **The kit tests found one real bug, now fixed:** snow ridges folded over on the inside of sharp bends at the cornice corners.

### Stage 1 review notes (honest)
- **Reads well:** the base, shaft and crown; the stoop and entrance; the cornice brackets; the snow on the ledges.
- **Still blank:** the big side walls. The brick pattern in Stage 3 and the lit side windows in Stages 3 and 4 are meant to carry them.
- **Empty sides in the hero frames:** the tall building leaves the sides of the 16:9 frame empty. Stage 4's navy backdrop, moon and snowfall are meant to fill that space.
- **The character** is deliberately simple and toy-like. Its colours come in Stage 2.
- **Over budget:** the brownstone is about 7% over the plan's ~20k target. That is fine for one hero building; a lighter far-zoom version is planned for Phase 2.

### Next
1. **The user:** reviews the Stage 1 clay renders and approves them or redirects.
2. **Stage 2, colour:**
   - append the new swatches to `blender/palette.json` (append-only)
   - restrained colours, with one accent: the red coat against the green door
3. **Then Stage 3 (texture, materials, windows and `_SHADE`) and Stage 4 (light, post-processing, snowfall and camera).** Each stage gets renders and a stop.
4. **Then the switch-over** (not yet done; the old pipeline test is still the one that is verified):
   - the Blender adapter (`blender/lib/meshkit.py`) copies kit meshes 1:1
   - the verifier reads window rectangles from the hero JSON, including the side-wall windows
   - the cloud-vs-laptop parity check
   - **one laptop build:** exact commands will be given then

### Known bugs and open questions
- **No Blender preview of the new models yet.** It needs the adapter and the laptop build in step 4 above. Until then, the clay renders come from the browser.
- **Remote Control:** the laptop's Snowlight-City folder was not listed for this session (21 Dec). Blender work stays on the laptop.
- **Schedule:** far behind the spec's dates. Phase 1 was due 15 Dec and the release is 24 Dec. Raised with the user at this stop. The spec says to cut games before graphics, and to ask first.

### Simplifications (temporary; each must be restored)
None.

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
- **29 Dec, settings with Extreme and max FPS (user):** "add a settings panel which i can choose the max fps and quality i want low medium high extreme". SPEC 11 lists Auto, Low, Medium and High; Extreme and the limit come on top of that. The rest of SPEC 11 (sound, motion, reset) comes with what it belongs to.
- **29 Dec, detail follows the size of the picture:** how far off a model is drawn in full is a share of the picture's height in pixels. A small laptop does not pay for what only a large screen can show.
- **29 Dec, depth first:** what stands is drawn twice, first only how deep it is, then its colours. The extra triangles cost far less than the colours that would be covered again.
- **29 Dec, Auto is patient:** four sizes of Medium come before Low, and while the city still comes in only a really slow computer (below half the limit) is judged. It first waited until the city was whole, but then a slow computer had no help for half a minute.
- **28 Dec, every quality level shows all twelve look steps (user):** the laptop had dropped to Low, which left most of them out. Low now differs in sizes and numbers only, and shares its shaders with Medium.
- **28 Dec, auto quality goes down in smaller steps** than SPEC §12 says ("drop one quality level"): it first makes the picture smaller, then changes the level. The limit stays the same: 45 pictures a second for 5 s.
- **28 Dec, draw once and look it up:** light, finishes, rooms and snow are drawn into pictures when the game starts, instead of being worked out for every pixel in every picture. Everything still comes from code; there are no image files.
- **28 Dec, loading in two waves:** what stands near the start comes first. `check:city` fails if something there is not in the first files.
- **29 Dec, offices are lit by tenant:** a run of windows on a floor shares its seed. Towers have furnished tops by type, listed under `roof` in `catalogue.json`.
- **29 Dec, `?fps` is in the released game,** so that the user can report real numbers. It loads nothing extra.
- **25 Dec, ten times bigger (user):** "i dont approve phase 1 its still too small i want its to 10x the size it has now". Read as ten times the area (120 blocks instead of 12), because ten times in every direction would be endless.
- **26 Dec, our own drawing class** (`stock.ts`) in place of three's `BatchedMesh`: each copy needs its own look, colours and curtains, and shadows need another choice of looks than the picture. It uses the same browser feature.
- **26 Dec, blocks by rules, landmarks by hand:** what everybody passes is made by hand, the streets between follow rules with seeds that belong to the place, so the city is the same on every computer.
- **27 Dec, packed models:** the build gzips every GLB. Meshopt alone left 30 MB.
- **28 Dec, Phase 1 approved (user):** first a pull request into `main`, and no Phase 2 before the user says so.
- **25 Dec, how code is written (user):** "use karpathy skills plugin and follow it too". The four rules (think first, keep it simple, change only what the task needs, give every step a check that can fail) stand in `CLAUDE.md`. The plugin is not on the user's account; its text comes from github.com/multica-ai/andrej-karpathy-skills (MIT).
- **25 Dec, high-rises sink out of the view** instead of fading: see-through walls would show that buildings are hollow, and they would need sorting.
- **25 Dec, the game begins at 100 m instead of 70:** from 70 m the first picture was mostly road.
- **25 Dec, positions are rounded to a millimetre** (1/1024 m) when a model is shipped. They stay floats in metres, so pivots still match.
- **25 Dec, traffic and people are simulated apart from the drawing,** so that a check can let half an hour of it pass in a few seconds.
- **25 Dec, Phase 1 starts, with a bigger city (user):** "ok start phase 1 but i dont want a small city u showed in ur screenshots i want a bit city ok but not too big that its endless it should be big enough to go around a bit ok start making give ur best". The corner of the plan stands in the middle of 12 blocks with a ring road, a park, shops, Downtown and the river. The size is the final city's (SPEC 5: 25 to 35 seconds from one side to the other), so later phases only add to it.
- **25 Dec, two corners of the plan swap places:** the wooden house stands at the south-west corner, the lot with the snowed-in car at the south-east one. The game looks from the south-east, and would otherwise only see the back of the porch.
- **25 Dec, the night's blue:** a dark colour too pure for a screen moves towards grey at the same brightness, instead of losing its red. The sky now shows as about `#0A1A32`, close to the spec's navy `#0E1630`.
- **25 Dec, shop signs:** lit by a slim lamp under the cap, not by swan-neck lamps in front of them. From the game's camera those would hide the letters.
- **24 Dec, steps 6 to 12 in one go (user):** "do step 5 to 12 at once but dont compromise on the work take ur time use the game dev skills ,impeccable, ui ux pro max, gsap skill for refrence". One stop for approval, after step 12.
- **24 Dec, no real lamps in the scene:** the kit lists the light sources, the browser puts them on a chart, and a pixel adds up the few strongest near it. A thousand lamps cost no more than a dozen, and nothing has to be baked again when the map changes.
- **24 Dec, our own passes instead of packages:** contact shade, mist, light in the air, tilt-shift and grade are small shaders of our own. The pinned packages did not change, and the first download stays small (1.26 MB without the models).
- **24 Dec, one batch per material:** `BatchedMesh` does what the budget rules ask of instancing and merging at the same time, and it still skips models that are out of view.
- **23 Dec, cut-outs:** all shapes share one sheet drawn by code (`src/world/maskShapes.ts`, laid out in `blender/masks.json`), and all cards share one material. That keeps draw calls low and needs no image files. Edges use alpha test with alpha-to-coverage, never blending, so nothing needs sorting.
- **23 Dec, windows are drawn, not modelled:** what stands behind the glass is worked out in the shader, so it costs no triangles. The swatch says what kind of room it is, the seed in `_WINDOW` picks the curtains and ornaments. `_WINDOW` itself is unchanged.
- **23 Dec, the hero brownstone stays as it is:** it is the pipeline test asset, so it keeps its modelled wreath and its old geometry.
- **22 Dec, first merge (user):** the user merged pull request 1 into `main` on GitHub, so `main` holds everything up to step 2. Step 3 is on the development branch only and needs a new pull request, which Claude opens only when asked.
- **22 Dec, trees are real geometry:** every twig and its snow is modelled, so trees cast true branching shadows. Lighter far-zoom versions come with step 4 (cut-out cards).
- **22 Dec, a gap check for every model:** `npm run check:gaps` is part of "done" from now on. A hole of up to 16 of 400 x 400 pixels is allowed, for slivers where two rounded pieces meet.
- **22 Dec, cloud scripts only (user):** models are made by the kit's scripts in the cloud and reviewed in browser renders; no laptop builds. Blender stays off the cloud. The Phase 1 condition "first laptop round trip passes verify-models" falls away with this; the kit-built GLBs become the shipped assets when the map starts.
- **22 Dec, step 2 surfaces:** relief is procedural in the shader per swatch (a palette-aligned properties texture), not baked textures. Bricks are drawn 1.5x real size so they read at miniature scale; wood houses use new `siding_*` swatches.
- **22 Dec, direction (user):** before Phase 1, build 50 more buildings (houses, tall buildings, banks, cafes, restaurants) in the hero's detailed style with bright colours, and make street lights, pavement, roads, buildings, lights and people separate assets for the map later. Show the Blender prototype first, then go through 12 look steps in order. This replaces visual-pass Stages 2 to 4. Phase 1 is not started.
- **22 Dec, how the 50 are made:** 16 archetypes in the kit, each with its own measurements, details and colour scheme per entry, rather than 50 one-off scripts. This keeps them consistent, testable and identical in cloud drafts and Blender.
- **22 Dec, roads:** road modules carry no snow geometry; the snow-depth system (SPEC 6) draws and clears it in the browser.
- **13 Dec, visual-quality pass (user):** one hero brownstone only, made exceptionally detailed; the two variants come in Phase 1. Add a lightweight pure-Python geometry kit with no dependencies, giving the same geometry in cloud drafts and Blender exports. No pipeline test is weakened.
- **13 Dec, stage gates (user):** after each visual stage, show the rendered previews and stop for approval.
- **21 Dec, side walls:** the plain party walls made the three-quarter views look empty, so they got:
  - chimney breasts carried up as stacks, with downspouts and tie-rod stars
  - 4 small lot-line windows, declared in the hero JSON with `"wall": "left"|"right"` and `"y"`
  - **Consequence:** the verifier switch-over must check windows on the side walls too.
- **21 Dec, review cameras:** fixed numbers in `src/main.ts`, fitted offline to the draft geometry. Stage 4 moves the presentation camera into the shared JSON, so Blender and the browser frame it the same way.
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
