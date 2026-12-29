/**
 * The main loop. Updates run every frame with a clamped delta time; renders run after updates.
 * `setPaused(true)` stops simulation updates (used while a mini-game runs) but keeps rendering.
 * `setLimit(60)` draws no more than that many frames a second, however fast the screen is.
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
  /** Milliseconds from one frame to the next, at least. 0: as few as the screen takes. */
  private gap = 0;
  private due = 0;
  /** Milliseconds between two pictures of the screen itself, and when the last one was. */
  private beat = Infinity;
  private lastBeat = 0;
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

  /** Frames a second, at most. 0: as many as the screen shows. */
  setLimit(fps: number): void {
    this.gap = fps > 0 ? 1000 / fps : 0;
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

  /** Is it too early for the next frame? The screen shows one at every beat of its own: the one nearest to when it is due counts. */
  private early(time: number): boolean {
    this.beat = Math.min(Math.max(time - this.lastBeat, 1), 1.01 * this.beat); // the shortest of late: a slow frame takes several
    this.lastBeat = time;
    if (this.gap === 0) return false;
    const late = time - this.due;
    if (late < -this.beat / 2) return true;
    // What this one is late or early, the next one makes up for. But not a hair's breadth: a screen with nearly that speed would skip one now and then.
    this.due = time + this.gap - (Math.abs(late) < 0.1 * this.beat || late > this.gap ? 0 : late);
    return false;
  }

  private readonly tick = (time: number): void => {
    if (this.early(time)) return;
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
