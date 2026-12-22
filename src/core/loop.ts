/**
 * The main loop. Updates run every frame with a clamped delta time; renders run after updates.
 * `setPaused(true)` stops simulation updates (used while a mini-game runs) but keeps rendering.
 */
import type { Renderer } from './renderer';

export interface FrameInfo {
  /** Seconds since the previous frame, clamped to MAX_DT. 0 while paused. */
  dt: number;
  /** Simulation seconds since start (does not advance while paused). */
  elapsed: number;
  /** Frames rendered since start. */
  frame: number;
}

type Callback = (info: FrameInfo) => void;

/** Long frames (tab switches, hitches) are clamped so the simulation never jumps. */
const MAX_DT = 0.1;

export class Loop {
  private readonly updates = new Set<Callback>();
  private readonly renders = new Set<Callback>();
  private readonly afterRenders = new Set<Callback>();
  private lastTime = -1;
  private paused = false;
  private running = false;
  private readonly info: FrameInfo = { dt: 0, elapsed: 0, frame: 0 };

  constructor(private readonly renderer: Renderer) {}

  /** Simulation step, every unpaused frame. */
  onUpdate(fn: Callback): () => void {
    this.updates.add(fn);
    return () => this.updates.delete(fn);
  }

  /** Rendering, every frame (paused or not). */
  onRender(fn: Callback): () => void {
    this.renders.add(fn);
    return () => this.renders.delete(fn);
  }

  /** After all render passes: stats, screenshots, dev tools. */
  onAfterRender(fn: Callback): () => void {
    this.afterRenders.add(fn);
    return () => this.afterRenders.delete(fn);
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
  }

  isPaused(): boolean {
    return this.paused;
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.lastTime = -1;
    this.renderer.three.setAnimationLoop(this.tick);
  }

  stop(): void {
    this.running = false;
    this.renderer.three.setAnimationLoop(null);
  }

  private readonly tick = (time: number): void => {
    const raw = this.lastTime < 0 ? 0 : (time - this.lastTime) / 1000;
    this.lastTime = time;
    const dt = this.paused ? 0 : Math.min(Math.max(raw, 0), MAX_DT);
    this.info.dt = dt;
    if (!this.paused) {
      this.info.elapsed += dt;
      for (const fn of this.updates) fn(this.info);
    }
    this.renderer.beginFrame();
    for (const fn of this.renders) fn(this.info);
    this.renderer.endFrame();
    this.info.frame += 1;
    for (const fn of this.afterRenders) fn(this.info);
  };
}
