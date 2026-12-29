/**
 * Everything in the city that moves by itself (docs/SPEC.md 6): traffic, snowploughs, people, traffic
 * lights, and the snow on the roads that they go through. traffic.ts, walkers.ts and skaters.ts work out who
 * is where, and here they are put on the stage (movers.ts). The game loop calls update() once a frame.
 */
import { Group, MathUtils, Matrix4, type Camera, type Vector3, type WebGLRenderer } from 'three';
import { QUALITY_PRESETS, type QualityPreset } from '../config/quality';
import type { City } from './city';
import { Clearing } from './clearing';
import { chance, CROSSINGS, ROAD_LEVEL, type Crossing } from './layout';
import { Movers } from './movers';
import { PAINTS } from './paints';
import { PloughSpray } from './ploughSpray';
import { RoadLight, Spot } from './roadLight';
import { skate, SKATERS } from './skaters';
import { SnowMap } from './snowMap';
import type { Copy, Look } from './stock';
import { signalAt, Traffic, type Car } from './traffic';
import { Walkers } from './walkers';

export const PLOUGHS = 25;
/** The longest step that the city takes at once, in seconds. */
const LONGEST = 0.1;
/** Metres: from so far outside the picture shadows and headlights still reach into it. */
const REACHES = 25;
const MOST_CARS = Math.max(...Object.values(QUALITY_PRESETS).map(({ maxCars }) => maxCars));
const MOST_PEOPLE = Math.max(...Object.values(QUALITY_PRESETS).map(({ maxPeople }) => maxPeople));
/** Metres that a grown-up gets on with every two steps, and how far their legs swing for it. */
const PACES = 1.5;
const STRIDE = 0.45;

/** A traffic light: its crossing, and whether it is for those who go north or south. */
interface Signal {
  readonly at: Crossing;
  readonly across: boolean;
}

export class Life {
  readonly traffic: Traffic;
  readonly walkers: Walkers;
  readonly root = new Group();
  private readonly movers: Movers;
  private readonly thrown = new PloughSpray(PLOUGHS);
  private readonly snow: SnowMap;
  private readonly clearing: Clearing;
  private readonly signals: readonly Signal[];
  /** Where each kind of them begins among the copies. */
  private readonly first: { readonly people: number; readonly skaters: number; readonly standing: number; readonly signals: number };
  private readonly glow: RoadLight;
  private readonly smooth = new Map<Car, { brakes: number; wave: number }>();
  private time = 0;
  /** The ground that is in the picture: x and z of two corners. */
  private view: readonly [number, number, number, number] = [0, 0, 0, 0];
  private readonly seen = (x: number, z: number): boolean => x > this.view[0] - REACHES && z > this.view[1] - REACHES && x < this.view[2] + REACHES && z < this.view[3] + REACHES;

  constructor(
    private readonly renderer: WebGLRenderer,
    private readonly city: City,
    preset: QualityPreset,
  ) {
    this.traffic = new Traffic(PLOUGHS, MOST_CARS - PLOUGHS);
    this.walkers = new Walkers(this.traffic, MOST_PEOPLE - city.standing.length - SKATERS.length, (x, z) => city.land.height(x, z));
    const [cars, people] = [this.traffic.cars.length, this.walkers.people.length];
    const skaters = cars + people;
    const standing = skaters + SKATERS.length;
    this.first = { people: cars, skaters, standing, signals: standing + city.standing.length };
    const copies: Copy[] = [
      ...[...this.traffic.cars, ...this.walkers.people, ...SKATERS].map(({ model }, n) => ({ kind: city.kind(model), matrix: new Matrix4(), paint: Math.floor(PAINTS * chance(n, 47)) })),
      ...city.standing,
      ...city.signals,
    ];
    this.movers = new Movers(copies);
    this.root.add(this.movers.group, this.thrown.points);
    this.signals = city.signals.map(({ matrix }) => {
      const e = matrix.elements;
      const at = CROSSINGS.reduce((best, one) => (Math.hypot(one.x - e[12]!, one.z - e[14]!) < Math.hypot(best.x - e[12]!, best.z - e[14]!) ? one : best));
      return { at, across: Math.abs(e[10]!) > 0.5 }; // its front faces south or north
    });
    this.snow = new SnowMap(renderer, preset.snowMaskSize);
    this.glow = new RoadLight(renderer, glowSize(preset));
    this.applyPreset(preset);
    this.clearing = new Clearing(this.snow, this.traffic);
    this.clearing.start();
  }

  applyPreset(preset: QualityPreset): void {
    this.traffic.setCount(preset.maxCars - PLOUGHS);
    this.walkers.setCount(preset.maxPeople - this.city.standing.length - SKATERS.length);
    for (let n = this.traffic.cars.length; n < this.first.people; n += 1) this.movers.hide(n);
    for (let n = this.first.people + this.walkers.people.length; n < this.first.skaters; n += 1) this.movers.hide(n);
    this.snow.setSize(preset.snowMaskSize);
    this.glow.setSize(glowSize(preset));
  }

  /** How far everybody is drawn in full detail, and in the light version (Renderer). */
  setReach(reach: QualityPreset['reach']): void {
    this.movers.setReach(reach);
  }

  /** `time`: seconds since the start. `eye`: where the camera is, `focus`: what it looks at, `view`: the ground that it sees (x and z of two corners). */
  update(time: number, eye: Vector3, focus: Vector3, view: readonly [number, number, number, number]): void {
    this.view = view;
    // Usually one step; for a picture of a later moment, all the steps until then.
    for (let left = time - this.time; left > 1e-4; left -= LONGEST) {
      const dt = Math.min(left, LONGEST);
      this.traffic.step(dt);
      this.walkers.step(dt, this.seen);
      this.clearing.update(dt);
      for (const car of this.traffic.cars) this.ease(car, dt);
    }
    this.time = time;
    this.show(time);
    this.movers.send(eye);
    this.glow.look(focus.x, focus.z, MathUtils.clamp(2.3 * eye.distanceTo(focus), 110, 1100));
    this.shine(time);
    this.glow.draw();
  }

  /** Draw how deep they are, for their shadows. `least`: see simply(). */
  drawDepth(camera: Camera, least: Look): void {
    this.movers.simply(least, () => this.movers.drawDepth(this.renderer, camera));
  }

  /** Draw everybody in no finer look than this while `draw` runs. */
  simply(least: Look, draw: () => void): void {
    this.movers.simply(least, draw);
  }

  /** Brake lights and the snow before a blade do not jump. */
  private ease(car: Car, dt: number): void {
    const now = this.smooth.get(car) ?? { brakes: 0, wave: 0.8 };
    this.smooth.set(car, now);
    now.brakes += ((car.brakes ? 1 : 0) - now.brakes) * Math.min(1, 14 * dt);
    if (car.round && car.speed > 0.3) now.wave += ((car.way.kind === 'lane' ? 0.95 : 0.6) - now.wave) * Math.min(1, 0.7 * dt);
  }

  /** What they throw on the ground: light, and shade under them. */
  private shine(time: number): void {
    const { glow } = this;
    this.traffic.cars.forEach((car, n) => {
      const { x, z, turn, front, back, round } = car;
      if (!this.seen(x, z)) return;
      const [s, c] = [Math.sin(turn), Math.cos(turn)];
      const at = (ahead: number): [number, number] => [x + s * ahead, z + c * ahead];
      const [far, wide] = round ? [8, 5] : [7, 4.2];
      const [r, g, b] = round ? BRIGHT : HEADLIGHT;
      glow.add(Spot.beams, ...at((round ? 4.4 : front - 0.2) + far), turn, far, wide, r, g, b);
      glow.add(Spot.box, ...at(0.5 * (front - back) - (round ? 0.7 : 0)), turn, 0.5 * (front + back) - (round ? 0.6 : 0), round ? 1.35 : 1.14, 0, 0, 0, 0.72);
      const red = 0.1 + 0.42 * (this.smooth.get(car)?.brakes ?? 0);
      glow.add(Spot.round, ...at(-back - 0.5), turn, 1.7, 1.9, red, 0.12 * red, 0.01 * red, 0.9 * red);
      if (!round) return;
      // The beacon sweeps round it.
      for (const k of [0, 0.5]) {
        const a = 2 * Math.PI * (1.15 * time + n + k);
        const [bx, bz] = at(0.5);
        glow.add(Spot.round, bx + 4.6 * Math.sin(a), bz + 4.6 * Math.cos(a), a, 5.4, 3.6, 0.62, 0.27, 0.035);
      }
    });
    for (const { x, z } of this.walkers.people) if (this.seen(x, z)) glow.add(Spot.round, x, z, 0, 0.5, 0.5, 0, 0, 0, 0.6);
    // A signal colours the snow round its lamps: those over the road, and those at the pole.
    this.signals.forEach(({ at, across }, n) => {
      const e = this.city.signals[n]!.matrix.elements;
      if (!this.seen(e[12]!, e[14]!)) return;
      const [r, g, b, shade] = SIGNAL[signalAt(at, across, this.traffic.time).light];
      const under = (dx: number, dz: number): [number, number] => [e[12]! + e[0]! * dx + e[8]! * dz, e[14]! + e[2]! * dx + e[10]! * dz];
      glow.add(Spot.round, ...under(-4.4, 1.9), 0, 2.7, 2.7, r, g, b, shade);
      glow.add(Spot.round, ...under(-0.2, 1), 0, 1.6, 1.6, r, g, b, shade);
    });
  }

  /** Put everybody in the picture where they are now. */
  private show(time: number): void {
    const { movers, first } = this;
    this.traffic.cars.forEach((car, n) => {
      const { brakes, wave } = this.smooth.get(car) ?? { brakes: 0, wave: 0.8 };
      if (car.round) this.thrown.set(n, car.x, car.z, car.turn, car.speed, wave);
      if (!this.seen(car.x, car.z)) return movers.hide(n);
      place(car.x, ROAD_LEVEL, car.z, car.turn);
      movers.put(n, spot, car.rolled, car.steer, brakes, wave, car.round ? beacon(time, n) : 0, car.round ? beacon(time, n + 0.5) : 0, 0, 0);
    });
    this.walkers.people.forEach((walker, n) => {
      if (!this.seen(walker.x, walker.z)) return movers.hide(first.people + n);
      const small = size(walker);
      place(walker.x, walker.y, walker.z, walker.turn);
      const stride = STRIDE * MathUtils.clamp(walker.speed / 1.1, 0, 1.15);
      const phase = (2 * Math.PI * walker.gone) / (PACES * small) + 2.4 * n;
      movers.put(first.people + n, spot, phase, stride, walker.model.includes('cocoa') ? 0.35 : 0.95, 0, look(time, n), 0, 0, 0.86 * small);
    });
    SKATERS.forEach((skater, n) => {
      const { x, z, turn, phase } = skate(skater, time);
      place(x, skater.y, z, turn);
      movers.put(first.skaters + n, spot, phase, 0.42, 0.9, 0, look(time, n + 0.61), 0, 0, 0.86 * size(skater));
    });
    this.city.standing.forEach(({ matrix, model }, n) => {
      if (!this.seen(matrix.elements[12]!, matrix.elements[14]!)) return;
      movers.put(first.standing + n, matrix, 0, 0, 0, 0, look(time, n + 0.37), /cocoa/.test(model.name) ? sip(time + 7.3 * n) : 0, 0, 0.86);
    });
    this.signals.forEach(({ at, across }, n) => {
      const { matrix } = this.city.signals[n]!;
      if (!this.seen(matrix.elements[12]!, matrix.elements[14]!)) return;
      movers.put(first.signals + n, matrix, lamps(at, across, this.traffic.time), 0, 0, 0, 0, 0, 0, 0);
    });
  }
}

const spot = new Matrix4();
/** Texels each way in the picture of the light on the ground. */
const glowSize = ({ level }: QualityPreset): number => ({ low: 512, medium: 1024, high: 2048, extreme: 2048 })[level];
function place(x: number, y: number, z: number, turn: number): void {
  spot.makeRotationY(turn).setPosition(x, y, z);
}

/** Children take shorter steps. */
const size = ({ model }: { readonly model: string }): number => (model.includes('kid_') ? 0.7 : 1);

/** Light on the ground, linear. Red and amber also take some of the blue night away, or snow would turn pink. */
const HEADLIGHT = [1.25, 1.12, 0.86] as const;
const BRIGHT = [1.6, 1.44, 1.12] as const;
const SIGNAL = { red: [0.2, 0.026, 0, 0.62], amber: [0.17, 0.08, 0.003, 0.4], green: [0.01, 0.1, 0.036, 0.12] } as const;

/** An amber lamp behind a mirror that goes round. */
const beacon = (time: number, turn: number): number => 0.12 + 1.9 * Math.max(0, Math.sin(2 * Math.PI * (1.15 * time + turn))) ** 3;

/** People look about them now and then. */
const look = (time: number, n: number): number => 0.55 * Math.sin(0.31 * time + 2.1 * n) * MathUtils.smoothstep(Math.sin(0.23 * time + 5.7 * n), 0.1, 0.8);

/** An arm with a cup of cocoa: before the chest, and up for a sip. */
function sip(time: number): number {
  const t = time % 11;
  const up = MathUtils.smoothstep(t, 1, 1.9) * (1 - MathUtils.smoothstep(t, 3.2, 4.2));
  return -0.55 - 1.15 * up;
}

/** Which lamps of a traffic light are on: one bit for each (movers.ts). */
function lamps(at: Crossing, across: boolean, time: number): number {
  const [mine, other] = [signalAt(at, across, time), signalAt(at, !across, time)];
  const blink = time % 1 < 0.55;
  const hand = ({ walk, flash }: typeof mine): boolean => (flash ? blink : !walk);
  return (
    (mine.light === 'red' ? 1 : 0) +
    (mine.light === 'amber' ? 2 : 0) +
    (mine.light === 'green' ? 4 : 0) +
    (mine.walk ? 8 : 0) +
    (hand(mine) ? 16 : 0) +
    (other.walk ? 32 : 0) +
    (hand(other) ? 64 : 0)
  );
}
