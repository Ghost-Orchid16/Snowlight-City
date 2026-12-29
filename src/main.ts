/**
 * Snowlight City entry point: puts up the city (src/world/city.ts) and runs it. The review views below show
 * single models or a small table of them instead.
 *
 * URL options:
 *   ?dev                     dev panel (dev server only, never in the production build)
 *   ?quality=low|medium|high|extreme|auto   without it, what the settings say (src/ui/settings.ts)
 *   ?fps                     how fast it runs, on which quality level, and how long it took to load
 *   ?now=2026-12-24T23:55:00&speed=10   fake clock (see src/core/time.ts)
 *   ?view=city-<place>       the city from a fixed place (src/world/city.ts lists them)
 *   ?view=hero|right|front|game   review views of the hero pipeline asset (no UI overlay)
 *   ?clay                    clay materials under studio light, for form reviews (src/world/clay.ts)
 *   ?view=cat-<family>-<n>   the asset catalogue: page n of a family GLB in a row (src/world/catalogue.ts);
 *                            cat-<family>-<n>-<i> frames item i of that page close up; add yaw=, pitch= and
 *                            fov= to look from another angle (yaw=45&pitch=55 is the game camera);
 *                            cat-samples-<n> shows a sample of every finish (src/world/sampleBoard.ts)
 *   ?view=table[-game|-near|-street|...]   the night table: a small diorama for the look steps 6 to 12 (src/world/table.ts)
 *   ?studio                  studio light on a review view (colours and surfaces read true)
 *   ?flat                    plain colours: no relief or textures (to compare with look steps 2 and 5)
 *   ?shade                   only the shade and window light that the kit has stored in the models (look step 7)
 *   ?contact                 only the fine contact shade that High adds (night views)
 *   ?veil                    only the mist and the light in the air, four times as bright (night views)
 *   ?lit=0.5                 how much of the city's own light is on (0 to 1), at night
 *   ?off=shade,lights        leave parts of the look out, for pictures with and without them: shade, contact,
 *                            lights, bloom, tilt, reflection, flow, snowfall, spray, mist, volume
 *   ?shoot&t=20              for scripts/shoot.mjs: draw one moment (in seconds), then stop
 */
import './core/early';
import './ui/fonts.css';
import './ui/base.css';
import {
  Box3,
  MathUtils,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  Vector3,
  type Material,
  type Object3D,
} from 'three';
import { CAMERA } from './config/game';
import { AUTO_QUALITY, parseQualitySetting, QUALITY_PRESETS, resolveQuality, stepsOf, type QualityPreset, type QualitySetting } from './config/quality';
import { Assets, type LoadedModel } from './core/assets';
import { CameraRig, placeCamera } from './core/camera';
import { events } from './core/events';
import { Input } from './core/input';
import { Loop } from './core/loop';
import { cardName, measure } from './core/meter';
import { Mirror } from './core/mirror';
import { Post } from './core/post';
import { Renderer, type FrameStats } from './core/renderer';
import { loadSettings, saveSettings } from './core/save';
import { GameClock } from './core/time';
import { showFps } from './ui/fps';
import { showHint } from './ui/hint';
import { endLoading, showLoaded } from './ui/loading';
import { addSettings } from './ui/settings';
import { OVERVIEW_ROWS, detailBox, fitCamera, labelItems, layoutRow, layoutRows, parseCatalogueView } from './world/catalogue';
import { applyClay, STUDIO_FLOOR, studioBackdrop, studioLights } from './world/clay';
import { gatherLamps, layLamps, setCityTime, setLitAmount } from './world/lamps';
import { applyCutouts } from './world/masks';
import { moonlit, type Moon } from './world/moon';
import { Night } from './world/night';
import { CITY_VIEWS, makeCity, MIST_FIELD, SHADE_FIELD, type City } from './world/city';
import { PLAIN, ROAM } from './world/land';
import { Life } from './world/life';
import { applySurfaces } from './world/surfaces';
import { swatchColor } from './world/palette';
import { drawFinishes, showFinishes } from './world/finishes';
import { drawRooms } from './world/rooms';
import { layGroundShade, setWindowGlow } from './world/shade';
import { Snowfall } from './world/snowfall';
import { findEdges, makeSpray, setPuffView } from './world/spray';
import { stockOf, type Placed } from './world/stock';
import { setSwitches } from './world/switches';
import type { Table } from './world/table';
import { registerPlaceholders } from './world/placeholders';
import { Veil } from './world/veil';
import { setCalm } from './world/wind';

/** Hook for automated screenshots (scripts/shoot.mjs) and the dev panel. */
export interface DebugHook {
  readonly ready: boolean;
  readonly frames: number;
  stats(): FrameStats;
  quality(): string;
  models(): Record<string, LoadedModel['source']>;
  /** Stop drawing (the last frame stays on screen while its picture is taken), or go on. */
  hold(on: boolean): void;
}

declare global {
  interface Window {
    __snowlight?: DebugHook;
  }
}

interface ReviewView {
  /** Look-at point in three.js space (Blender x, z, -y). */
  readonly target: readonly [number, number, number];
  readonly yaw: number;
  readonly pitch: number;
  readonly distance: number;
  readonly fov: number;
}

/** Review views of the hero brownstone (visual-quality pass). "game" uses the real game angles. */
const REVIEW_VIEWS: Record<string, ReviewView> = {
  // Fitted to the draft diorama (building, figure and display base) with a small margin.
  hero: { target: [0.08, 5.22, 5.23], yaw: -32, pitch: 16, distance: 39.8, fov: 30 },
  right: { target: [-0.6, 5.27, 4.9], yaw: 38, pitch: 22, distance: 42.3, fov: 30 },
  front: { target: [-0.35, 5.6, 4.81], yaw: 0, pitch: 6, distance: 35.1, fov: 30 },
  game: { target: [-0.19, 5.49, 3.98], yaw: CAMERA.yawDeg, pitch: CAMERA.pitchDeg, distance: 49.5, fov: CAMERA.fovDeg },
  figure: { target: [-3.55, 1.0, 8.7], yaw: -28, pitch: 7, distance: 6.2, fov: 30 },
  figureback: { target: [-3.55, 1.0, 8.7], yaw: -140, pitch: 10, distance: 6.2, fov: 30 },
};

/** Metres: from further off nobody could see the shadows of people and cars, and from this far on what their legs and wheels do in shadows and mirrors. */
const SHADOWS_SEEN = 260;
const LEGS_SEEN = 60;

/** The part of the ground that a camera sees: x and z of two corners. */
function groundInView(camera: PerspectiveCamera): [number, number, number, number] {
  camera.updateMatrixWorld();
  const out: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
    const ray = new Vector3(x, y, 0.5).unproject(camera).sub(camera.position);
    const far = ray.y < 0 ? Math.min(-camera.position.y / ray.y, camera.far / ray.length()) : camera.far / ray.length();
    const at = ray.multiplyScalar(far).add(camera.position);
    out[0] = Math.min(out[0], at.x);
    out[1] = Math.min(out[1], at.z);
    out[2] = Math.max(out[2], at.x);
    out[3] = Math.max(out[3], at.z);
  }
  return out;
}

function enableShadows(root: Object3D): void {
  root.traverse((object) => {
    const { isMesh, material } = object as Mesh;
    if (isMesh && (material as Material).colorWrite !== false) {
      object.castShadow = true;
      object.receiveShadow = true;
    }
  });
}

async function boot(): Promise<void> {
  const params = new URLSearchParams(window.location.search);
  const clay = params.has('clay');
  const tableView = params.get('view')?.startsWith('table') ? await import('./world/table') : null;
  const catalogue = parseCatalogueView(params.get('view'));
  const fixed = REVIEW_VIEWS[params.get('view') ?? ''] ?? tableView?.TABLE_VIEWS[params.get('view') ?? ''];
  /** The game itself, unless something else is asked for. */
  const inCity = !fixed && !catalogue;
  const view = fixed ?? (catalogue ? undefined : CITY_VIEWS[params.get('view') ?? 'city'] ?? CITY_VIEWS.city!);
  const studio = clay || params.has('studio') || (catalogue !== null && !params.has('night'));
  const surfaces = !clay && !params.has('flat');
  const off = new Set((params.get('off') ?? '').split(','));
  const saved = loadSettings();
  let qualitySetting: QualitySetting = parseQualitySetting(params.get('quality')) ?? saved.quality;
  let { maxFps } = saved;

  const canvas = document.querySelector<HTMLCanvasElement>('#scene');
  const ui = document.querySelector<HTMLElement>('#ui');
  if (!canvas || !ui) throw new Error('index.html is missing #scene or #ui');

  const renderer = new Renderer(canvas, resolveQuality(qualitySetting), studio);
  const clock = GameClock.fromParams(params);
  const input = new Input(canvas);
  const loop = new Loop(renderer);
  const assets = new Assets();
  registerPlaceholders(assets);
  // Half the lights are for loading, some for putting the city together, and the rest for its shaders. All of it goes on at once.
  const done = { files: 0, city: 0, shaders: 0 };
  const show = (news: Partial<typeof done>): void => {
    Object.assign(done, news);
    showLoaded(0.5 * done.files + 0.25 * done.city + 0.25 * done.shaders);
  };
  events.on('assets:progress', ({ loaded, total }) => show({ files: loaded / total }));
  const reached = (share: number): Promise<void> => {
    show({ city: share });
    return new Promise((go) => window.setTimeout(go, 20)); // the page needs a moment to show it, and to unpack what has come in
  };

  // --- Scene: a quiet snowy night ---------------------------------------------------------
  const scene = new Scene();

  const camera = new PerspectiveCamera(view?.fov ?? CAMERA.fovDeg, 1, 0.5, 6000);
  const target = view ? new Vector3(...view.target) : new Vector3(0.8, 1.6, 0);
  placeCamera(
    camera,
    target,
    view?.yaw ?? CAMERA.yawDeg,
    view?.pitch ?? CAMERA.pitchDeg,
    view?.distance ?? 30,
  );
  renderer.onResize((width, height) => {
    camera.aspect = width / Math.max(height, 1);
    camera.updateProjectionMatrix();
  });

  const night = studio ? null : new Night(scene);
  const moon: Moon = night ? night.moon : studioLights(scene);
  const post = night ? new Post(renderer.three, scene, camera, { tilt: !off.has('tilt'), bloom: !off.has('bloom') }) : null; // the studio shows things as they are
  const veil = night ? new Veil() : null;
  if (veil) post?.hang(veil, params.has('veil'));
  const mirror = night && (tableView || inCity) ? new Mirror() : null;
  // Who asks their computer for less motion gets fewer flakes, and no gusts.
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  setCalm(calm);
  /** In the game the player looks around. The views that can be asked for stand still, and so does a picture. */
  const rig = inCity && !params.has('view') && !params.has('shoot') ? new CameraRig(camera, target, input, ROAM, calm) : null;
  const snowfall = night && !off.has('snowfall') ? new Snowfall() : null;
  if (snowfall) scene.add(snowfall.points);
  renderer.onResize((width, height) => {
    const ratio = renderer.three.getPixelRatio();
    post?.setSize(width, height);
    mirror?.setSize(width * ratio, height * ratio);
  });

  const wide = studio ? 400 : 3600; // at night it fades into the haze long before it ends
  const ground = new Mesh(
    new PlaneGeometry(wide, wide).rotateX(-Math.PI / 2),
    new MeshStandardMaterial({ color: studio ? STUDIO_FLOOR : swatchColor('snow'), roughness: 0.95, metalness: 0 }),
  );
  // Models stand right on the ground: keep it behind them in depth, also at a flat angle.
  Object.assign(ground.material, { polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 4 });
  ground.receiveShadow = true;
  ground.renderOrder = 5; // it lies under the whole city: painted first, nearly all of it would be covered again
  if (!studio && surfaces) {
    ground.material.name = 'M_Snow';
    applySurfaces(ground);
  } else {
    moonlit(ground.material);
  }
  scene.add(ground);

  // The switches of all shaders, before the first of them is made. The studio shows things by its own light: there the city's stays off.
  const lit = studio || off.has('lights') ? 0 : MathUtils.clamp(Number(params.get('lit') ?? 1), 0, 1);
  setSwitches({ SHADE: off.has('shade') ? 0 : params.has('shade') ? 2 : 1, LAMPS: lit > 0 ? 1 : 0, ...(inCity ? { CITY: 1, ROAD: 0 } : {}) }); // only the streets of the city have road on them (city.ts)
  let city: City | null = null;
  let life: Life | null = null;

  // --- Quality ----------------------------------------------------------------------------
  let step = 0; // of stepsOf(qualitySetting)
  /** What a level switches on and off in the shaders. */
  const setShaders = (preset: QualityPreset): void => {
    moon.applyPreset(preset);
    post?.setContact(preset.ambientOcclusion && !off.has('shade') && !off.has('contact'), params.has('contact'));
    const [texel, looks, beams] = preset.veil;
    veil?.setLevel(texel, looks, off.has('volume') ? 0 : beams);
  };
  const setQuality = (setting: QualitySetting, at = 0): void => {
    qualitySetting = setting;
    step = at;
    const [level, scale] = stepsOf(setting)[step]!;
    const preset = QUALITY_PRESETS[level];
    renderer.applyPreset(preset, scale);
    setShaders(preset);
    mirror?.setShare(off.has('reflection') ? 0 : preset.mirror);
    snowfall?.setCount(preset.snowflakes, calm ? 0.5 : 1);
    life?.applyPreset(preset);
    events.emit('quality:changed', { setting, level });
  };
  setQuality(qualitySetting);
  let wanted = qualitySetting;
  /** While the game runs. High has other shaders than Medium: the last picture stays until they are made. */
  const choose = async (setting: QualitySetting): Promise<void> => {
    wanted = setting;
    loop.stop();
    setShaders(resolveQuality(setting));
    await new Promise((go) => window.setTimeout(go, 50)); // the page says first what it is doing
    await Promise.all([post?.compile(scene), post?.prepare()]);
    if (setting !== wanted) return; // somebody has chosen something else meanwhile
    setQuality(setting);
    loop.start();
  };

  // Everything that can be done already goes on while the models come in.
  const early = [post?.compile(scene), post?.prepare(), ...(surfaces ? [drawFinishes(renderer.three), drawRooms(renderer.three)] : [])];

  // --- Models -----------------------------------------------------------------------------
  const sources: Record<string, LoadedModel['source']> = {};
  let ready = false;
  try {
    await assets.init();
  } catch (error) {
    console.error('[boot] Could not read the model manifest; every model will use its placeholder.', error);
  }
  const overview = catalogue?.family === 'all';
  if (catalogue?.family === 'samples') assets.registerPlaceholder('samples', (await import('./world/sampleBoard')).makeSampleBoard);
  const dress = (root: Object3D): void => {
    enableShadows(root);
    if (clay) applyClay(root);
    else applyCutouts(root);
    if (surfaces) applySurfaces(root);
  };
  const bounds = new Box3();
  let placed: readonly Placed[] = [];
  /** What moves by itself: everything follows from the time, in seconds. */
  const moves: ((time: number) => void)[] = [];
  let table: Table | null = null;
  if (tableView) {
    table = await tableView.makeTable(renderer.three, assets, dress, sources, off.has('flow'));
    scene.add(table.root);
    scene.remove(ground); // it stands on its own base
    const [x, z, wide, deep] = tableView.TABLE;
    bounds.set(new Vector3(x, -1, z), new Vector3(x + wide, table.top, z + deep));
    layGroundShade(renderer.three, table.placed, tableView.TABLE);
    placed = table.placed;
    veil?.setMist(tableView.TABLE, off.has('mist') ? 0 : 1);
    moves.push(table.update);
  } else if (inCity) {
    city = await makeCity(renderer.three, assets, dress, sources, (root) => void post?.compile(root), reached);
    scene.add(city.root);
    ground.position.y = PLAIN;
    bounds.copy(city.bounds);
    placed = city.placed;
    layGroundShade(renderer.three, placed, SHADE_FIELD);
    veil?.setMist(MIST_FIELD, off.has('mist') ? 0 : 1);
    life = new Life(renderer.three, city, renderer.quality);
    dress(life.root);
    life.root.traverse((object) => (object.castShadow = false)); // they have a shadow map of their own
    scene.add(life.root);
    renderer.onResize(() => {
      city!.chunks.setReach(renderer.reach);
      life!.setReach(renderer.reach);
    });
    renderer.three.shadowMap.autoUpdate = false;
  } else if (catalogue) {
    const testAsset = await assets.model(overview ? OVERVIEW_ROWS[0] : catalogue.family);
    sources[testAsset.name] = testAsset.source;
    dress(testAsset.root);
    // A shelf of separate assets: one page of a family in a row (or every building family in rows).
    const roots = [testAsset.root];
    if (overview) {
      for (const family of OVERVIEW_ROWS.slice(1)) {
        const model = await assets.model(family);
        sources[model.name] = model.source;
        dress(model.root);
        roots.push(model.root);
      }
    }
    const { group, items } = overview ? layoutRows(roots) : layoutRow(testAsset.root, catalogue.page, false, catalogue.item);
    if (items.length === 0) throw new Error(`Nothing to show for the view ${params.get('view')}`);
    bounds.setFromObject(group);
    if (overview && surfaces) {
      placed = [{ model: group, matrix: new Matrix4() }];
      group.updateMatrixWorld(true);
      const all = stockOf(items.map(({ object }) => ({ model: object, matrix: object.matrixWorld })), 'Overview'); // as the city does: hardly more draw calls than for one building
      enableShadows(all.group);
      scene.add(all.group);
    } else {
      scene.add(group);
    }
    ground.position.y = Math.min(0, bounds.min.y) - 0.002; // road modules sit below pavement level
    const angle = (name: string, fallback: number): number => (params.has(name) ? Number(params.get(name)) : fallback);
    camera.fov = angle('fov', 26);
    camera.updateProjectionMatrix();
    const closeUp = catalogue.item !== undefined;
    renderer.onResize((width, height) => {
      if (catalogue.detail) {
        fitCamera(camera, items.map((item) => detailBox(item.box)), angle('yaw', -30), angle('pitch', 7), 0.0);
        return;
      }
      const yaw = angle('yaw', overview ? -28 : closeUp ? -32 : -24);
      const pitch = angle('pitch', overview ? 24 : closeUp ? 12 : 16);
      fitCamera(camera, items.map((item) => item.box), yaw, pitch, overview ? 0.03 : 0.06);
      if (!overview) labelItems(ui, camera, items, width, height);
    });
  } else {
    const testAsset = await assets.model('pipeline_test');
    sources[testAsset.name] = testAsset.source;
    dress(testAsset.root);
    bounds.setFromObject(testAsset.root);
    scene.add(testAsset.root);
    // The ground sits under the model's display base, so the base's painted sides show.
    ground.position.y = Math.min(0, bounds.min.y) - 0.002;
  }
  if (!tableView && !city) {
    const at = [bounds.min.x - 4, bounds.min.z - 4, bounds.max.x - bounds.min.x + 8, bounds.max.z - bounds.min.z + 8] as const;
    if (placed.length === 0) placed = scene.children.filter((model) => model !== ground).map((model) => ({ model, matrix: new Matrix4() }));
    layGroundShade(renderer.three, placed, at);
    veil?.setMist([at[0] - 12, at[1] - 12, at[2] + 24, at[3] + 24], off.has('mist') ? 0 : 1);
  }
  const lamps = gatherLamps(placed);
  layLamps(renderer.three, lamps);
  if (!off.has('volume')) veil?.setLamps(lamps);
  if (night && !off.has('spray')) scene.add(city ? makeSpray(findEdges(city.towers, 2.4), 2.4) : makeSpray(findEdges(placed)));
  setLitAmount(lit);
  setWindowGlow(lit);
  const middle = bounds.getCenter(new Vector3());
  if (studio) renderer.onResize(() => studioBackdrop(scene, camera.position.distanceTo(middle)));

  // --- Loop -------------------------------------------------------------------------------
  if (rig) {
    const steered = showHint(ui);
    loop.onUpdate(({ dt }) => rig.update(dt) && steered());
  }
  if (!tableView && !city) bounds.min.y = ground.position.y;
  // A picture for a review is always taken at the same moment.
  const moment = params.has('shoot') ? Number(params.get('t') ?? 20) : null;
  loop.onRender(({ dt, elapsed }) => {
    const time = moment ?? elapsed;
    const away = camera.position.distanceTo(view ? target : middle);
    camera.near = 0.04 * away; // no nearer than the first flakes: snow a finger deep has to stay above its road, seen from a mile off
    camera.updateProjectionMatrix();
    setCityTime(time);
    night?.update(away, time);
    for (const move of moves) move(time);
    const seen = groundInView(camera);
    city?.update(time, seen, camera.position, renderer.reach);
    life?.update(time, camera.position, target, seen);
    post?.setFocus(away);
    veil?.setFocus(away);
    const tall = renderer.three.domElement.height;
    snowfall?.update(camera, view ? target : middle, away, time, tall);
    setPuffView(tall, camera.fov);
    if (city) {
      city.chunks.update(camera.position);
      showFinishes((2 * Math.tan(MathUtils.degToRad(0.5 * camera.fov)) * camera.position.y) / tall);
      if (rig) city.chunks.clear(camera.position, target, dt);
      if (moon.follow(camera, bounds, city.chunks.top(...seen))) renderer.three.shadowMap.needsUpdate = true;
      moon.throwMoving(renderer.three, away < SHADOWS_SEEN ? (from) => life!.drawDepth(from, away < LEGS_SEEN ? 1 : 2) : null);
    } else if (tableView) moon.follow(camera, bounds);
    else moon.cover(bounds);
    if (mirror && table) mirror.render(renderer.three, scene, camera, table.mirrorLevel, dt);
    if (mirror && city) life!.simply(away < LEGS_SEEN ? 1 : 2, () => city!.chunks.simply(() => mirror.render(renderer.three, scene, camera, city!.mirrorLevel, dt)));
    if (post) post.render(dt);
    else renderer.three.render(scene, camera);
  });
  // Auto quality (docs/SPEC.md 12): too slow for a while without a break, and it goes a step down.
  let whole = false; // the city is all there: getting it in takes time too, but only once
  let pace = 0; // seconds a frame, evened out
  let slow = 0; // seconds
  loop.onAfterRender(({ dt }) => {
    if (!whole) return;
    const floor = Math.min(AUTO_QUALITY.fpsFloor, maxFps > 0 ? AUTO_QUALITY.ofLimit * maxFps : Infinity);
    pace += 0.05 * (dt - pace);
    slow = pace > 1 / floor ? slow + dt : 0;
    const last = stepsOf(qualitySetting).length - 1;
    if (step === last || slow < AUTO_QUALITY.windowSeconds) return;
    slow = 0;
    setQuality(qualitySetting, Math.min(last, step + (pace > 2 / floor ? 2 : 1)));
  });
  const gl = renderer.three.getContext() as WebGL2RenderingContext;
  const picture = (): string => {
    const [level, scale] = stepsOf(qualitySetting)[step]!;
    return `${level} ${100 * scale} %, ${renderer.canvas.width} x ${renderer.canvas.height}`;
  };
  if (params.has('fps')) showFps(ui, loop, gl, picture);
  let frames = 0;
  loop.onAfterRender((frame) => {
    frames = frame.frame;
    if (ready || frames < 2) return;
    ready = true;
    endLoading(!params.has('shoot'));
    if (params.has('shoot')) loop.stop(); // nothing moves yet, so the picture is done (scripts/shoot.mjs)
  });
  // A picture for a review shows everything. In the game the rest comes in while the player looks round already.
  const atOnce = params.has('view') || params.has('shoot');
  if (atOnce) await city?.finish();
  await reached(1);
  await Promise.all([...early, post?.compile(scene, (share) => show({ shaders: share }))]);
  loop.start();
  if (rig) {
    loop.setLimit(maxFps);
    addSettings(ui, input, { quality: qualitySetting, maxFps }, {
      change: async (next) => {
        saveSettings(next);
        loop.setLimit((maxFps = next.maxFps));
        if (next.quality !== wanted) await choose(next.quality);
      },
      watch: (tell) => measure(loop, gl, (speed) => tell(speed, picture())),
      card: cardName(gl),
    });
  }
  if (city && !atOnce) {
    let since = 0;
    let share = 4; // milliseconds of work in every picture: a little of the time that one takes
    const finished = city.finish(async () => {
      if (performance.now() - since < share) return;
      await new Promise((go) => window.requestAnimationFrame(go));
      share = Math.max(4, 0.15 * (performance.now() - since));
      since = performance.now();
    });
    void finished.then(() => {
      renderer.three.shadowMap.needsUpdate = true;
      whole = true;
    });
  }

  // --- Debug hook (screenshots / dev only) and dev panel ------------------------------------
  if (params.has('dev') || params.has('shoot')) {
    window.__snowlight = {
      get ready() {
        return ready;
      },
      get frames() {
        return frames;
      },
      stats: () => renderer.stats(),
      quality: () => qualitySetting,
      models: () => ({ ...sources }),
      hold: (on) => (on ? loop.stop() : loop.start()),
    };
  }

  if (import.meta.env.DEV && params.has('dev')) {
    const { initDevPanel } = await import('./dev/devPanel');
    initDevPanel({
      renderer,
      loop,
      clock,
      getQuality: () => qualitySetting,
      setQuality: (setting) => void choose(setting),
    });
  }
}

boot().catch((error: unknown) => {
  console.error('[boot] Snowlight City failed to start.', error);
  endLoading(false);
  const ui = document.querySelector('#ui');
  if (ui) {
    const message = document.createElement('p');
    message.className = 'boot-error';
    message.textContent = 'Sorry, the city could not start. Please reload the page.';
    ui.append(message);
  }
});
