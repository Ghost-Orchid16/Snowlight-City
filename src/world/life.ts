/**
 * Everything in the city that moves by itself (docs/SPEC.md 6): traffic, snowploughs, and the snow on the
 * roads that they drive through. The game loop calls update() once a frame.
 */
import type { WebGLRenderer } from 'three';
import type { QualityPreset } from '../config/quality';
import { Clearing } from './clearing';
import { SnowMap } from './snowMap';
import { Traffic } from './traffic';

const PLOUGHS = 3;
/** The city never jumps further than this in one frame. */
const LONGEST = 0.1;

export class Life {
  readonly traffic: Traffic;
  private readonly snow: SnowMap;
  private readonly clearing: Clearing;
  private time = 0;

  constructor(renderer: WebGLRenderer, preset: QualityPreset) {
    this.traffic = new Traffic(PLOUGHS, preset.maxCars - PLOUGHS);
    this.snow = new SnowMap(renderer, preset.snowMaskSize);
    this.clearing = new Clearing(this.snow, this.traffic);
    this.clearing.start();
  }

  applyPreset(preset: QualityPreset): void {
    this.traffic.setCount(preset.maxCars - PLOUGHS);
    this.snow.setSize(preset.snowMaskSize);
  }

  /** `time`: seconds since the start. */
  update(time: number): void {
    // Usually one step; for a picture of a later moment, all the steps until then.
    for (let left = time - this.time; left > 1e-4; left -= LONGEST) {
      const dt = Math.min(left, LONGEST);
      this.traffic.step(dt);
      this.clearing.update(dt);
    }
    this.time = time;
  }
}
