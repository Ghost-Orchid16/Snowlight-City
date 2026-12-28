/**
 * What the snow on the ground goes through (docs/SPEC.md 6): ploughs clear their lane down to the asphalt,
 * push up a bank beside it and strew salt; tyres press two dark tracks into it; boots tread paths. All of it
 * is drawn into the map of the snow (snowMap.ts), where it slowly snows over again.
 *
 * At the beginning the ploughs have been at work for hours: the last minutes of their round are drawn as
 * they would look now, the older the whiter.
 */
import { SNOW } from '../config/game';
import { DRIVES, MOUTHS, PATHS, PLACES } from './blocks';
import { Cells } from './cells';
import { WAYS, type Place, type Way } from './lanes';
import { chance, EDGE, LANE, onStrip, STRIPS } from './layout';
import { SLEDGE_RUNS } from './park';
import type { SnowMap } from './snowMap';
import type { Car, Traffic } from './traffic';

/** From the middle of a car to its wheels, and half as wide as the track of one. */
const WHEEL = 0.74;
const TYRE = 0.17;
/** A stroke is drawn whenever a car has gone so far, so the picture does not depend on how fast the game runs. */
const STEP = 0.7;

/** The blade clears from here to there: metres to the left and to the right of the plough's middle. */
const BLADE = [-1.52, 1.56] as const;
/** How far ahead of its middle the strip ends that is clear already: under the blade. */
const REACH = 2.75;
/** The bank that it leaves: metres to the right of its middle. */
const BANK = 2.12;
/** A plough gets round at about this pace, with all its waiting. */
const PLOUGH_PACE = 4;

/** Where driveways come out, on the line that the banks lie on: nobody leaves one in front of them. */
const gaps = new Cells<readonly [x: number, z: number, half: number]>(16, 8);
for (const [x, z, dx, dz, half] of MOUTHS) {
  const out = EDGE - LANE - BANK;
  const [gx, gz] = [x + out * dx, z + out * dz];
  gaps.add([gx, gz, half + 0.4], [gx, gx, gz, gz]);
}
const isGap = (x: number, z: number): boolean => gaps.at(x, z).some(([gx, gz, half]) => Math.hypot(gx - x, gz - z) < half);

const place: Place = { x: 0, z: 0, turn: 0 };

export class Clearing {
  private readonly last = new Map<Car, { x: number; z: number; turn: number; rolled: number }>();

  constructor(
    private readonly map: SnowMap,
    private readonly traffic: Traffic,
  ) {}

  /** The snow as the game begins. */
  start(): void {
    this.map.start(() => {
      this.oldTracks();
      this.oldRounds();
      this.driveways();
      this.boots();
    });
  }

  /** What everybody has done since the last time. */
  update(dt: number): void {
    this.map.settle(dt);
    for (const car of this.traffic.cars) {
      const before = this.last.get(car);
      if (!before) {
        this.last.set(car, { x: car.x, z: car.z, turn: car.turn, rolled: car.rolled });
        continue;
      }
      if (car.rolled - before.rolled < STEP) continue;
      if (car.round) this.plough(before, car, 0, clearOf(car));
      else this.wheels(before, car, 0.85);
      Object.assign(before, { x: car.x, z: car.z, turn: car.turn, rolled: car.rolled });
    }
    this.map.flush();
  }

  /** A car has gone from one place to another. */
  private wheels(from: Place, to: Place, deep: number): void {
    const { map } = this;
    map.stroke(from.x, from.z, to.x, to.z, 0.85, 0.4, [0.1, 0, 0, 0]);
    for (const s of [-WHEEL, WHEEL]) {
      const [ax, az, bx, bz] = beside(from, to, s);
      map.stroke(ax, az, bx, bz, TYRE, 0.13, [0.1, 0, 0.35, 0], [0, deep, 0, 0]);
    }
  }

  /** A plough has: some time ago (0 to 1: it has all snowed over since). `bank`: is there room for one beside it? */
  private plough(from: Place, to: Place, ago: number, bank: boolean): void {
    const { map } = this;
    const ahead = (p: Place): Place => ({ ...p, x: p.x + REACH * Math.sin(p.turn), z: p.z + REACH * Math.cos(p.turn) });
    const [a, b] = [ahead(from), ahead(to)];
    const [ax, az, bx, bz] = beside(a, b, 0.5 * (BLADE[0] + BLADE[1]));
    map.stroke(ax, az, bx, bz, 0.5 * (BLADE[1] - BLADE[0]), 0.1, [1, 1, 1, 0], [0.62 * ago, 0, 0, Math.max(0, 1 - 3.2 * ago)]);
    if (!bank) return;
    const [cx, cz, dx, dz] = beside(a, b, BANK);
    if (isGap(dx, dz)) return;
    map.stroke(cx, cz, dx, dz, 0.24, 0.3, [0, 0, 0, 0], [1, 0, 0.92 - 0.3 * ago, 0]);
  }

  /** Cars have driven everywhere all evening, and round the corners too. */
  private oldTracks(): void {
    for (const way of WAYS) {
      const straight = way.kind === 'lane' || way.kind === 'ahead';
      const corner = way.kind === 'bend' ? 0.8 : 0.36 + 0.3 * chance(way.id, 6);
      follow(way, 0, way.long, straight ? 24 : 0.9, (from, to, at) => {
        const deep = straight ? 0.55 + 0.4 * chance(way.id, at, 5) : corner;
        for (const s of [-WHEEL, WHEEL]) this.map.stroke(...beside(from, to, s), TYRE, 0.13, [straight ? 0.25 : 0, 0, 0, 0], [0, deep, 0, 0]);
      });
    }
  }

  /** Where the ploughs have been in the last minutes, the oldest first. */
  private oldRounds(): void {
    for (const { round, leg, along } of this.traffic.cars) {
      if (!round) continue;
      const most = SNOW.regrowSeconds * PLOUGH_PACE;
      const legs: { way: Way; end: number; behind: number }[] = [];
      for (let n = leg, end = along, behind = 0; behind < most; n = (n + round.length - 1) % round.length, end = round[n]!.long) {
        legs.unshift({ way: round[n]!, end, behind });
        behind += end;
      }
      for (const { way, end, behind } of legs) {
        follow(way, 0, end, way.kind === 'lane' ? 6 : 0.9, (from, to, at) => {
          const ago = Math.min(1, (behind + end - at) / most);
          const bank = way.kind === 'lane' && at > 6 && way.long - at > 5;
          this.plough(from, to, ago, bank);
          if (ago > 0.04) this.wheels(from, to, Math.min(0.9, 0.35 + 1.6 * ago));
        });
      }
    }
  }

  /** People have shovelled their driveways, right through the bank, and driven in and out. */
  private driveways(): void {
    const { map } = this;
    for (const [x, z, dx, dz, half] of MOUTHS) map.stroke(x, z, x + 6.4 * dx, z + 6.4 * dz, half + 0.2, 0.5, [0.6, 0, 1, 0]);
    for (const { wide, along: [[ax, az], [bx, bz]] } of DRIVES) {
      map.stroke(ax, az, bx, bz, 0.5 * wide - 0.15, 0.4, [0, 0, 0, 0], [0, 0.5, 0, 0]);
      const turn = Math.atan2(bx - ax, bz - az);
      for (const s of [-WHEEL, WHEEL]) map.stroke(...beside({ x: ax, z: az, turn }, { x: bx, z: bz, turn }, s), TYRE, 0.13, [0, 0, 0, 0], [0, 0.95, 0, 0]);
    }
  }

  /** The paths of the parks, open places, and ways from the pavements to where people go. */
  private boots(): void {
    const { map } = this;
    for (const { wide, along } of PATHS) {
      for (let i = 1; i < along.length; i += 1) map.stroke(...along[i - 1]!, ...along[i]!, 0.5 * wide - 0.15, 0.5, [0, 0, 0, 0], [0, 0.9, 0, 0]);
    }
    for (const [x, z, r] of PLACES) if (r > 2) map.stroke(x, z, x, z, r - 1.5, 0.8, [0, 0, 0, 0], [0, 0.95, 0, 0]);
    // Sledges have two runners.
    for (const [ax, az, bx, bz] of SLEDGE_RUNS) {
      const turn = Math.atan2(bx - ax, bz - az);
      for (const s of [-0.24, 0.24]) map.stroke(...beside({ x: ax, z: az, turn }, { x: bx, z: bz, turn }, s), 0.06, 0.12, [0, 0, 0, 0], [0, 0.9, 0, 0]);
    }
    // In town, people wear down the snow that is left between the pavement and the walls.
    for (const strip of STRIPS) {
      if (!['shops', 'downtown'].includes(strip.style)) continue;
      const [a, b] = [onStrip(strip, '', 0.5, 4), onStrip(strip, '', strip.long - 0.5, 4)];
      map.stroke(a.x, a.z, b.x, b.z, 0.7, 0.6, [0, 0, 0, 0], [0, 0.75, 0, 0]);
    }
  }
}

/** The same stretch, `side` metres to the right of it. */
function beside(from: Place, to: Place, side: number): [x0: number, z0: number, x1: number, z1: number] {
  return [from.x - side * Math.cos(from.turn), from.z + side * Math.sin(from.turn), to.x - side * Math.cos(to.turn), to.z + side * Math.sin(to.turn)];
}

/** Is the plough on an open stretch, where a bank is in nobody's way? */
const clearOf = ({ way, along }: Car): boolean => way.kind === 'lane' && along > 5 && way.long - along > 7;

/** Along a way in steps of at most `step` metres. */
function follow(way: Way, start: number, end: number, step: number, each: (from: Place, to: Place, at: number) => void): void {
  const parts = Math.max(1, Math.ceil((end - start) / step));
  let from = { ...way.at(start, place) };
  for (let i = 1; i <= parts; i += 1) {
    const at = start + ((end - start) * i) / parts;
    const to = { ...way.at(at, place) };
    each(from, to, at);
    from = to;
  }
}
