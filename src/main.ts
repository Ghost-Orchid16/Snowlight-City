/**
 * Snowlight City entry point.
 *
 * Phase 0: an empty night scene that proves the core systems run (renderer, loop, clock, input,
 * asset loading with placeholder fallback) and shows the Blender pipeline test asset, or its
 * in-code placeholder until the laptop has built it. Phase 1 replaces this scene with the street corner.
 *
 * URL options:
 *   ?dev                     dev panel (dev server only, never in the production build)
 *   ?quality=low|medium|high|auto
 *   ?now=2026-12-24T23:55:00&speed=10   fake clock (see src/core/time.ts)
 *   ?view=hero|right|front|game   review views of the hero pipeline asset (no UI overlay)
 *   ?clay                    clay materials under studio light, for form reviews (src/world/clay.ts)
 *   ?view=cat-<family>-<n>   the asset catalogue: page n of a family GLB in a row (src/world/catalogue.ts);
 *                            cat-<family>-<n>-<i> frames item i of that page close up; add yaw=, pitch= and
 *                            fov= to look from another angle (yaw=45&pitch=55 is the game camera);
 *                            cat-samples-<n> shows a sample of every finish (src/world/sampleBoard.ts)
 *   ?studio                  studio light on a review view (colours and surfaces read true)
 *   ?flat                    plain colours: no relief or textures (to compare with look steps 2 and 5)
 */
import './ui/fonts.css';
import './ui/base.css';
import {
  Box3,
  DirectionalLight,
  FogExp2,
  HemisphereLight,
  MathUtils,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  Vector3,
  type Object3D,
} from 'three';
import { CAMERA, GAME_NAME } from './config/game';
import { parseQualitySetting, resolveQuality, type QualitySetting } from './config/quality';
import { Assets, type LoadedModel } from './core/assets';
import { events } from './core/events';
import { Input } from './core/input';
import { Loop } from './core/loop';
import { Renderer, type FrameStats } from './core/renderer';
import { GameClock } from './core/time';
import { OVERVIEW_ROWS, detailBox, fitCamera, labelItems, layoutRow, layoutRows, parseCatalogueView } from './world/catalogue';
import { applyClay, clayLights, STUDIO_FLOOR, studioBackdrop } from './world/clay';
import { applyCutouts } from './world/masks';
import { applySurfaces, setSurfaceLevel } from './world/surfaces';
import { swatchColor } from './world/palette';
import { registerPlaceholders } from './world/placeholders';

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

/** Phase 0 frames the small test asset; the city camera distance (CAMERA.defaultDistance) arrives in Phase 1. */
const PHASE0_CAMERA_DISTANCE = 30;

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

function placeCamera(camera: PerspectiveCamera, target: Vector3, yawDeg: number, pitchDeg: number, distance: number): void {
  const yaw = MathUtils.degToRad(yawDeg);
  const pitch = MathUtils.degToRad(pitchDeg);
  const horizontal = Math.cos(pitch) * distance;
  camera.position.set(
    target.x + Math.sin(yaw) * horizontal,
    target.y + Math.sin(pitch) * distance,
    target.z + Math.cos(yaw) * horizontal,
  );
  camera.lookAt(target);
}

function enableShadows(root: Object3D): void {
  root.traverse((object) => {
    if ((object as Mesh).isMesh) {
      object.castShadow = true;
      object.receiveShadow = true;
    }
  });
}

async function boot(): Promise<void> {
  const params = new URLSearchParams(window.location.search);
  const clay = params.has('clay');
  const view = REVIEW_VIEWS[params.get('view') ?? ''];
  const catalogue = parseCatalogueView(params.get('view'));
  const studio = clay || params.has('studio') || (catalogue !== null && !params.has('night'));
  const surfaces = !clay && !params.has('flat');
  let qualitySetting: QualitySetting = parseQualitySetting(params.get('quality')) ?? 'auto';

  const canvas = document.querySelector<HTMLCanvasElement>('#scene');
  const ui = document.querySelector<HTMLElement>('#ui');
  if (!canvas || !ui) throw new Error('index.html is missing #scene or #ui');

  const renderer = new Renderer(canvas, resolveQuality(qualitySetting));
  const clock = GameClock.fromParams(params);
  const input = new Input(canvas);
  const loop = new Loop(renderer);
  const assets = new Assets();
  registerPlaceholders(assets);

  // --- Scene: a quiet snowy night ---------------------------------------------------------
  const scene = new Scene();
  scene.background = swatchColor('midnight_navy');
  scene.fog = new FogExp2(swatchColor('midnight_navy'), 0.018);

  const camera = new PerspectiveCamera(view?.fov ?? CAMERA.fovDeg, 1, 0.5, 600);
  const target = view ? new Vector3(...view.target) : new Vector3(0.8, 1.6, 0);
  placeCamera(
    camera,
    target,
    view?.yaw ?? CAMERA.yawDeg,
    view?.pitch ?? CAMERA.pitchDeg,
    view?.distance ?? PHASE0_CAMERA_DISTANCE,
  );
  renderer.onResize((width, height) => {
    camera.aspect = width / Math.max(height, 1);
    camera.updateProjectionMatrix();
  });

  let moon: DirectionalLight;
  if (studio) {
    moon = clayLights(scene);
  } else {
    // Moonlit sky fill: cool slate from above, deep navy bounce from below.
    scene.add(new HemisphereLight(swatchColor('snow_shadow'), swatchColor('midnight_navy'), 0.38));
    moon = new DirectionalLight(swatchColor('snow_shadow'), 0.75);
    moon.position.set(-14, 26, 18);
    moon.target.position.copy(target);
    moon.castShadow = true;
    moon.shadow.mapSize.set(2048, 2048);
    moon.shadow.camera.left = -14;
    moon.shadow.camera.right = 14;
    moon.shadow.camera.top = 14;
    moon.shadow.camera.bottom = -14;
    moon.shadow.camera.near = 1;
    moon.shadow.camera.far = 80;
    moon.shadow.bias = -0.0004;
    moon.shadow.normalBias = 0.02;
    scene.add(moon, moon.target);
  }

  const ground = new Mesh(
    new PlaneGeometry(400, 400).rotateX(-Math.PI / 2),
    new MeshStandardMaterial({ color: studio ? STUDIO_FLOOR : swatchColor('snow'), roughness: 0.95, metalness: 0 }),
  );
  // Models stand right on the ground: keep it behind them in depth, also at a flat angle.
  Object.assign(ground.material, { polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 4 });
  ground.receiveShadow = true;
  if (!studio && surfaces) {
    ground.material.name = 'M_Snow';
    applySurfaces(ground);
  }
  scene.add(ground);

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
  const testAsset = await assets.model(catalogue && !overview ? catalogue.family : overview ? OVERVIEW_ROWS[0] : 'pipeline_test');
  sources[testAsset.name] = testAsset.source;
  const dress = (root: Object3D): void => {
    enableShadows(root);
    if (clay) applyClay(root);
    else applyCutouts(root);
    if (surfaces) applySurfaces(root);
  };
  dress(testAsset.root);
  if (catalogue) {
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
    scene.add(group);
    const bounds = new Box3().setFromObject(group);
    ground.position.y = Math.min(0, bounds.min.y) - 0.002; // road modules sit below pavement level
    const size = bounds.getSize(new Vector3());
    const reach = Math.max(size.x, size.z) / 2 + 8;
    moon.target.position.copy(bounds.getCenter(new Vector3()));
    moon.position.copy(moon.target.position).add(new Vector3(-22, 30, 26).normalize().multiplyScalar(reach * 2.5));
    Object.assign(moon.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, far: reach * 6 });
    moon.shadow.camera.updateProjectionMatrix();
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
    scene.add(testAsset.root);
    // The ground sits under the model's display base, so the base's painted sides show.
    ground.position.y = Math.min(0, new Box3().setFromObject(testAsset.root).min.y) - 0.002;
  }
  if (studio) renderer.onResize(() => studioBackdrop(scene, camera.position.distanceTo(moon.target.position)));

  // --- Temporary Phase 0 label ------------------------------------------------------------
  const tag = document.createElement('header');
  tag.className = 'scaffold-tag';
  const title = document.createElement('p');
  title.className = 'scaffold-tag__title';
  title.textContent = GAME_NAME;
  const note = document.createElement('p');
  note.className = 'scaffold-tag__note';
  note.textContent =
    testAsset.source === 'glb'
      ? 'Phase 0 · Blender pipeline test asset loaded from GLB'
      : 'Phase 0 · in-code placeholder (waiting for the laptop Blender build)';
  tag.append(title, note);
  if (!view && !catalogue) ui.append(tag);

  // --- Quality ----------------------------------------------------------------------------
  const setQuality = (setting: QualitySetting): void => {
    qualitySetting = setting;
    const preset = resolveQuality(setting);
    renderer.applyPreset(preset);
    moon.castShadow = preset.shadows;
    setSurfaceLevel(preset.relief);
    events.emit('quality:changed', { setting, level: preset.level });
  };
  setQuality(qualitySetting);

  // --- Loop -------------------------------------------------------------------------------
  loop.onUpdate(() => {
    // Phase 0 has no camera controls yet; drain gestures so they never pile up.
    input.consume();
  });
  loop.onRender(() => {
    renderer.three.render(scene, camera);
  });
  let frames = 0;
  loop.onAfterRender((frame) => {
    frames = frame.frame;
    if (ready || frames < 2) return;
    ready = true;
    if (params.has('shoot')) loop.stop(); // nothing moves yet, so the picture is done (scripts/shoot.mjs)
  });
  loop.start();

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
      setQuality,
    });
  }
}

boot().catch((error: unknown) => {
  console.error('[boot] Snowlight City failed to start.', error);
  const ui = document.querySelector('#ui');
  if (ui) {
    const message = document.createElement('p');
    message.className = 'boot-error';
    message.textContent = 'Sorry, the city could not start. Please reload the page.';
    ui.append(message);
  }
});
