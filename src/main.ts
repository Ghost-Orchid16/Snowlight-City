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
 */
import './ui/fonts.css';
import './ui/base.css';
import {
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
import { swatchColor } from './world/palette';
import { registerPlaceholders } from './world/placeholders';

/** Read-only hook for automated screenshots (scripts/shoot.mjs) and the dev panel. */
export interface DebugHook {
  readonly ready: boolean;
  readonly frames: number;
  stats(): FrameStats;
  quality(): string;
  models(): Record<string, LoadedModel['source']>;
}

declare global {
  interface Window {
    __snowlight?: DebugHook;
  }
}

/** Phase 0 frames the small test asset; the city camera distance (CAMERA.defaultDistance) arrives in Phase 1. */
const PHASE0_CAMERA_DISTANCE = 30;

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

  const camera = new PerspectiveCamera(CAMERA.fovDeg, 1, 1, 600);
  const target = new Vector3(0.8, 1.6, 0);
  placeCamera(camera, target, CAMERA.yawDeg, CAMERA.pitchDeg, PHASE0_CAMERA_DISTANCE);
  renderer.onResize((width, height) => {
    camera.aspect = width / Math.max(height, 1);
    camera.updateProjectionMatrix();
  });

  // Moonlit sky fill: cool slate from above, deep navy bounce from below.
  scene.add(new HemisphereLight(swatchColor('snow_shadow'), swatchColor('midnight_navy'), 0.38));
  const moon = new DirectionalLight(swatchColor('snow_shadow'), 0.75);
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

  const ground = new Mesh(
    new PlaneGeometry(400, 400),
    new MeshStandardMaterial({ color: swatchColor('snow'), roughness: 0.95, metalness: 0 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  // --- Models -----------------------------------------------------------------------------
  const sources: Record<string, LoadedModel['source']> = {};
  let ready = false;
  try {
    await assets.init();
  } catch (error) {
    console.error('[boot] Could not read the model manifest; every model will use its placeholder.', error);
  }
  const testAsset = await assets.model('pipeline_test');
  sources[testAsset.name] = testAsset.source;
  enableShadows(testAsset.root);
  scene.add(testAsset.root);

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
  ui.append(tag);

  // --- Quality ----------------------------------------------------------------------------
  const setQuality = (setting: QualitySetting): void => {
    qualitySetting = setting;
    const preset = resolveQuality(setting);
    renderer.applyPreset(preset);
    moon.castShadow = preset.shadows;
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
    if (!ready && frames >= 3) ready = true;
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
