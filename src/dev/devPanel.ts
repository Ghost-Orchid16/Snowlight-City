/**
 * Dev panel (docs/SPEC.md §12), opened with ?dev on the dev server.
 * main.ts only imports this behind `import.meta.env.DEV`, so it is never in the production build
 * (scripts/check-dist.mjs verifies that after every build).
 *
 * Phase 0: FPS panel, draw calls, quality switch, fake clock. Later phases add points, unlocks and
 * show triggers here.
 */
import GUI from 'lil-gui';
import Stats from 'stats-gl';
import { QUALITY_LEVELS, type QualitySetting } from '../config/quality';
import type { Loop } from '../core/loop';
import type { Renderer } from '../core/renderer';
import { parseLocalDateTime, type GameClock } from '../core/time';

export interface DevPanelContext {
  renderer: Renderer;
  loop: Loop;
  clock: GameClock;
  getQuality(): QualitySetting;
  setQuality(setting: QualitySetting): void;
}

function formatLocal(date: Date): string {
  const pad = (n: number): string => String(n).padStart(2, '0');
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    `T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
  );
}

export function initDevPanel(ctx: DevPanelContext): GUI {
  const gui = new GUI({ title: 'Snowlight dev' });

  // --- Performance ------------------------------------------------------------------------
  const stats = new Stats({ trackGPU: false, horizontal: true, logsPerSecond: 4 });
  document.body.appendChild(stats.dom);
  void stats.init(ctx.renderer.three);

  const perf = {
    showFps: true,
    drawCalls: 0,
    triangles: 0,
    geometries: 0,
    textures: 0,
    programs: 0,
  };
  const perfFolder = gui.addFolder('Performance');
  perfFolder
    .add(perf, 'showFps')
    .name('FPS panel')
    .onChange((show: boolean) => {
      stats.dom.style.display = show ? '' : 'none';
    });
  perfFolder.add(perf, 'drawCalls').name('Draw calls').listen().disable();
  perfFolder.add(perf, 'triangles').name('Triangles').listen().disable();
  perfFolder.add(perf, 'geometries').name('Geometries').listen().disable();
  perfFolder.add(perf, 'textures').name('Textures').listen().disable();
  perfFolder.add(perf, 'programs').name('Shader programs').listen().disable();

  const quality = { setting: ctx.getQuality() };
  gui
    .add(quality, 'setting', ['auto', ...QUALITY_LEVELS])
    .name('Quality')
    .onChange((setting: QualitySetting) => ctx.setQuality(setting));

  // --- Clock --------------------------------------------------------------------------------
  const clockState = {
    gameTime: formatLocal(ctx.clock.now()),
    mode: ctx.clock.isFake() ? `fake x${ctx.clock.getSpeed()}` : 'real',
    setTime: formatLocal(ctx.clock.now()),
    speed: ctx.clock.getSpeed(),
    apply: (): void => {
      const start = parseLocalDateTime(clockState.setTime);
      if (!start) {
        console.info('[dev] Could not read that time. Use YYYY-MM-DDTHH:mm:ss, e.g. 2026-12-24T23:55:00');
        return;
      }
      ctx.clock.setFake(start, clockState.speed);
    },
    realTime: (): void => {
      ctx.clock.setFake(null);
      clockState.speed = 1;
    },
  };
  const clockFolder = gui.addFolder('Clock (local time)');
  clockFolder.add(clockState, 'gameTime').name('Game time').listen().disable();
  clockFolder.add(clockState, 'mode').name('Mode').listen().disable();
  clockFolder.add(clockState, 'setTime').name('Set time');
  clockFolder.add(clockState, 'speed', 0.1, 600, 0.1).name('Speed');
  clockFolder.add(clockState, 'apply').name('Use fake clock');
  clockFolder.add(clockState, 'realTime').name('Back to real time');

  const later = gui.addFolder('Later phases');
  later.add({ note: 'Points, unlock all and show triggers arrive with Phases 3-4' }, 'note').name('Note').disable();
  later.close();

  // --- Per-frame refresh ----------------------------------------------------------------------
  let sinceRefresh = 0;
  ctx.loop.onAfterRender(() => {
    stats.update();
    const s = ctx.renderer.stats();
    perf.drawCalls = s.drawCalls;
    perf.triangles = s.triangles;
    perf.geometries = s.geometries;
    perf.textures = s.textures;
    perf.programs = s.programs;
    sinceRefresh += 1;
    if (sinceRefresh >= 10) {
      sinceRefresh = 0;
      clockState.gameTime = formatLocal(ctx.clock.now());
      clockState.mode = ctx.clock.isFake() ? `fake x${ctx.clock.getSpeed()}` : 'real';
    }
  });

  return gui;
}
