/**
 * The traffic (docs/SPEC.md 6): cars that keep their distance, stop at red, give way and turn at random, and
 * snowploughs on their round. Nothing is drawn here, so `npm run check:city` can let it run for half an hour.
 *
 * - A car on a lane follows the one in front (the "intelligent driver model": it brakes the harder, the
 *   nearer and the slower that one is). At a crossing it waits at the line until it is let in.
 * - A crossing lets a car in when its light is green, when nobody is in there whom it would touch, when there
 *   is room for it behind the crossing, and when nobody walks on a crosswalk in its way. Who turns left waits
 *   for those who come towards them. Without lights, who comes from the lesser street waits for the other one,
 *   and everybody for the people who want to walk over.
 * - The lights follow from the time alone.
 */
import { chance, CROSSINGS, START, STREETS_X, STREETS_Z, type Crossing } from './layout';
import { LANES, opposite, OUT, round, STOP, type Place, type Way, type Way4 } from './lanes';

// -- the lights ----------------------------------------------------------------------------------

/** Seconds: green, amber, and red for all; then the other two arms have their turn. */
const GREEN = 14;
const AMBER = 3;
const ALL_RED = 2;
const PHASE = GREEN + AMBER + ALL_RED;
/** People may step on to the road this long after their light has turned, and it flashes until the last are across. */
const WALK = 4.5;

export type Light = 'red' | 'amber' | 'green';
export interface Signal {
  readonly light: Light;
  /** Seconds since it turned green (more than GREEN: it is not any more). */
  readonly since: number;
  /** For people who walk the same way as these cars drive. */
  readonly walk: boolean;
  readonly flash: boolean;
}

/** What drivers see who go east or west (`across` false), or north or south (true). */
export function signalAt({ i, j }: Crossing, across: boolean, time: number): Signal {
  // Along a street the lights turn green one after the other.
  const t = (((time + 9.5 * i + 19 * j + (across ? PHASE : 0)) % (2 * PHASE)) + 2 * PHASE) % (2 * PHASE);
  return { since: t, light: t < GREEN ? 'green' : t < GREEN + AMBER ? 'amber' : 'red', walk: t < WALK, flash: t >= WALK && t < GREEN };
}

// -- cars ----------------------------------------------------------------------------------------

export interface Car {
  /** vehicles/... */
  readonly model: string;
  /** Metres from its middle to the bumpers, and from axle to axle. */
  readonly front: number;
  readonly back: number;
  readonly axles: number;
  readonly pace: number;
  /** Snowploughs follow their round; everybody else takes any turn. */
  readonly round: readonly Way[] | null;
  leg: number;
  way: Way;
  /** The way it comes from and the one that it takes next. */
  before: Way;
  next: Way;
  /** Metres along its way, and metres a second. */
  along: number;
  speed: number;
  /** Has the crossing ahead let it in? */
  let_in: boolean;
  /** Seconds that it has stood at the line. */
  stood: number;
  /** For drawing: where it is, how far its wheels have rolled, how far they are turned, and whether it brakes. */
  x: number;
  z: number;
  turn: number;
  rolled: number;
  steer: number;
  brakes: boolean;
}

const ACCEL = 1.7;
const BRAKE = 2.4;
const HARDEST = 7;
const GAP = 2;
const HEADWAY = 1.15;
/** How far ahead a driver looks. */
const SIGHT = 46;

const idm = (speed: number, wish: number, gap: number, closing: number): number => {
  const want = GAP + Math.max(0, speed * HEADWAY + (speed * closing) / (2 * Math.sqrt(ACCEL * BRAKE)));
  return ACCEL * (1 - (speed / Math.max(wish, 0.1)) ** 4 - (want / Math.max(gap, 0.2)) ** 2);
};

/** What drives about, the common ones several times. */
const MODELS = ['car_taxi', 'car_sedan_blue', 'car_wagon_red', 'car_taxi', 'car_pickup_teal', 'car_sedan_silver', 'car_sedan_red', 'car_van_green', 'car_taxi', 'car_wagon_tree', 'car_sedan_teal', 'car_pickup_red', 'car_wagon_blue', 'car_taxi', 'car_van_red', 'car_sedan_cream'] as const;

/** Which halves of which crosswalks are taken: by cars that are about to drive over them, and by people on them. */
export interface Junction {
  readonly at: Crossing;
  /** The lanes that lead there. */
  readonly into: readonly Way[];
  readonly inside: Set<Car>;
  /** [arm][0: the half where cars drive in, 1: where they drive out] */
  readonly cars: number[][];
  readonly people: number[][];
  /** How many people want to walk over each arm. */
  readonly waiting: number[];
}

export class Traffic {
  readonly cars: Car[] = [];
  readonly junctions: readonly Junction[];
  readonly lights: readonly Junction[];
  time = 0;
  private readonly ploughs: number;
  private readonly on = new Map<Way, Car[]>();
  private readonly by: ReadonlyMap<Crossing, Junction>;
  private dice = 1;

  /** So many snowploughs, evenly spread over their round, and so many cars. */
  constructor(ploughs: number, cars: number) {
    this.junctions = CROSSINGS.map((at) => ({ at, into: LANES.filter(({ crossing }) => crossing === at), inside: new Set<Car>(), cars: [0, 1, 2, 3].map(() => [0, 0]), people: [0, 1, 2, 3].map(() => [0, 0]), waiting: [0, 0, 0, 0] }));
    this.by = new Map(this.junctions.map((junction) => [junction.at, junction]));
    this.lights = this.junctions.filter(({ at }) => at.kind === 'lights');
    const tour = round();
    const whole = tour.reduce((sum, { long }) => sum + long, 0);
    // The first one is just coming to the crossing where the game begins.
    const [i, j] = [STREETS_X.indexOf(START[0]), STREETS_Z.indexOf(START[1])];
    const first = tour.findIndex(({ kind, crossing: c, heading }) => kind === 'lane' && c.i === i && c.j === j && heading === 0);
    for (let n = 0; n < ploughs; n += 1) {
      let leg = first;
      let along = tour[first]!.long - 27 + (n * whole) / ploughs;
      while (along > tour[leg]!.long) {
        along -= tour[leg]!.long;
        leg = (leg + 1) % tour.length;
      }
      if (tour[leg]!.kind !== 'lane') [leg, along] = [(leg + 1) % tour.length, 0];
      const way = tour[leg]!;
      this.enter({ model: 'vehicles/snowplough', front: 5.1, back: 3.8, axles: 4.3, pace: 5.2, round: tour, leg, way, next: tour[(leg + 1) % tour.length]!, before: tour[(leg + tour.length - 1) % tour.length]!, along: Math.min(Math.max(along, 5), way.long - 12), speed: 5 });
    }
    this.ploughs = ploughs;
    this.setCount(cars);
  }

  /** So many cars besides the ploughs: some drive off, or others come. */
  setCount(count: number): void {
    while (this.cars.length > this.ploughs + count) this.leave(this.cars.pop()!);
    const all = LANES.reduce((sum, { busy, long }) => sum + busy * long, 0);
    for (let tries = 0; this.cars.length < this.ploughs + count && tries < 60 * count; tries += 1) {
      let left = chance(tries, 31) * all;
      const way = LANES.find(({ busy, long }) => (left -= busy * long) <= 0) ?? LANES[0]!;
      const along = 5 + (way.long - 16) * chance(tries, 32);
      if ((this.on.get(way) ?? []).some((other) => Math.abs(other.along - along) < 8 + other.front + other.back)) continue;
      const n = this.cars.length - this.ploughs;
      const near = this.queue(way).map((other) => other.model); // no two of the same behind each other
      const model = MODELS.map((_, k) => `vehicles/${MODELS[(n + k) % MODELS.length]!}`).find((name) => !near.includes(name))!;
      const half = model.includes('van') ? 2.7 : 2.55;
      this.enter({ model, front: half, back: half, axles: 2.85, pace: 7.2 + 1.8 * chance(n, 33), round: null, leg: 0, way, next: this.choose(way), before: way.from!, along, speed: 6 });
    }
  }

  private enter(car: Omit<Car, 'let_in' | 'stood' | 'x' | 'z' | 'turn' | 'rolled' | 'steer' | 'brakes'>): void {
    const whole: Car = { ...car, let_in: false, stood: 0, x: 0, z: 0, turn: 0, rolled: 0, steer: 0, brakes: false };
    this.cars.push(whole);
    this.queue(whole.way).push(whole);
    this.settle(whole);
  }

  private leave(car: Car): void {
    const list = this.queue(car.way);
    list.splice(list.indexOf(car), 1);
    for (const junction of this.junctions) {
      if (!junction.inside.delete(car)) continue;
      const way = car.way.kind !== 'lane' ? car.way : car.let_in && car.way.crossing === junction.at ? car.next : car.before;
      if (way !== car.before && (car.way !== way || car.along < car.back)) junction.cars[opposite(way.heading)]![0]! -= 1;
      junction.cars[way.leaves]![1]! -= 1;
    }
  }

  private queue(way: Way): Car[] {
    const known = this.on.get(way);
    if (known) return known;
    const list: Car[] = [];
    this.on.set(way, list);
    return list;
  }

  private roll(): number {
    this.dice += 1;
    return chance(this.dice, 77);
  }

  /** Any way on from a lane: sooner straight ahead than round a corner, and sooner to where much drives. */
  private choose({ next }: Way): Way {
    const weight = (way: Way): number => (way.kind === 'ahead' ? 2 : 1) * way.next[0]!.busy;
    let left = this.roll() * next.reduce((sum, way) => sum + weight(way), 0);
    return next.find((way) => (left -= weight(way)) <= 0) ?? next[0]!;
  }

  junction(at: Crossing): Junction {
    return this.by.get(at)!;
  }

  /** The next car ahead on the way that a car will take, and metres from bumper to bumper. */
  private ahead(car: Car): [gap: number, speed: number] {
    const nose = car.along + car.front;
    let gap = Infinity;
    let speed = 0;
    const see = (other: Car, far: number): void => {
      if (other === car || far >= gap) return;
      gap = far;
      speed = other.speed;
    };
    for (const other of this.queue(car.way)) if (other.along > car.along) see(other, other.along - other.back - nose);
    // Somebody who came out of the same lane may still be half in it, whichever way they go.
    const lane = car.way.kind === 'lane' ? car.way : null;
    let far = car.way.long - nose;
    if (lane) for (const way of lane.next) if (way !== car.next) for (const other of this.queue(way)) if (other.along - other.back < 2.4) see(other, far + other.along - other.back);
    if (gap < Infinity) return [gap, speed];
    let way = car.next;
    for (let n = 0; n < 3 && far < SIGHT; n += 1) {
      for (const other of this.queue(way)) see(other, far + other.along - other.back);
      if (gap < Infinity) break;
      far += way.long;
      if (way.next.length > 1) break; // nobody knows yet which way it will take there
      way = way.next[0]!;
    }
    return [gap, speed];
  }

  /** May this car drive into the crossing at the end of its lane? */
  private admits(car: Car, junction: Junction): boolean {
    const way = car.next;
    const { at } = junction;
    const across = car.way.heading % 2 === 1;
    if (at.kind === 'lights') {
      const { light, since } = signalAt(at, across, this.time);
      const last = light === 'amber' && way.kind === 'left' && car.stood > 3; // who has waited to turn left gets away at the end
      if ((light !== 'green' && !last) || (since < 2.5 && way.kind !== 'ahead' && junction.waiting[way.leaves]! > 0)) return false; // people go first
    }
    for (const other of junction.inside) {
      if (other.way.kind === 'lane' && other.way.crossing !== at) continue; // it is out already, but for its tail
      if ((car.round || other.round ? way.tight : way.conflicts).has(other.way.kind === 'lane' ? other.next : other.way)) return false;
    }
    // Room on the far side, behind the crosswalk.
    const beyond = way.next[0]!;
    let room = Infinity;
    for (const other of this.queue(beyond)) if (other.along - other.back < room) room = other.along - other.back + (other.speed > 3 ? 6 : 0);
    for (const other of junction.inside) if (other !== car && (other.way === way || (other.way.kind === 'lane' && other.next === way))) room -= other.front + other.back + GAP;
    if (room < STOP - OUT + car.front + car.back + 0.6) return false;
    // A plough swings out in a bend to the right: no other one may stand, or be about to, at the line of that street.
    if (car.round && way.leaves === (way.heading + 3) % 4) {
      const lane = junction.into.find(({ heading }) => heading === opposite(way.leaves))!;
      if (this.queue(lane).some((other) => other.round && lane.long - other.along < 35)) return false;
    }
    // People on the crosswalks: the one that it drives over first, and the one behind the crossing.
    const arm = opposite(way.heading);
    if (junction.people[arm]![0]! > 0 || junction.people[way.leaves]![1]! > 0) return false;
    if (at.kind === 'stop' && junction.waiting[arm]! + junction.waiting[way.leaves]! > 0) return false;
    // Who has to give way to whom?
    const minor = at.minor.includes((90 * arm) as 0);
    if (minor && car.stood < 1.1) return false;
    if (way.kind === 'left' || minor) {
      for (const lane of junction.into) {
        if (lane === car.way) continue;
        if (!minor && lane.heading !== opposite(car.way.heading)) continue;
        for (const other of this.queue(lane)) {
          if (!(car.round || other.round ? way.tight : way.conflicts).has(other.next)) continue;
          const to = lane.long + OUT - STOP - other.along - other.front;
          if (at.kind === 'stop' && !minor && other.next.kind === 'left') continue;
          if (to < Math.max(5, other.speed * 4.2) && (other.speed > 1 || other.let_in)) return false;
        }
      }
    }
    return true;
  }

  /** Some time goes by. */
  step(dt: number): void {
    const parts = Math.max(1, Math.ceil(dt / 0.05));
    for (let n = 0; n < parts; n += 1) this.tick(dt / parts);
    for (const car of this.cars) this.settle(car);
  }

  private tick(dt: number): void {
    this.time += dt;
    for (const car of this.cars) {
      const { way } = car;
      let wish = Math.min(car.pace, way.pace);
      let push = Infinity;
      if (way.kind === 'lane') {
        const end = way.long - car.along;
        // Slow down in time for a bend.
        const slow = Math.min(car.pace, car.next.pace);
        wish = Math.min(wish, Math.sqrt(slow * slow + 2 * 1.5 * Math.max(0, end - 1)));
        if (!car.let_in) {
          const junction = this.junction(way.crossing);
          const line = way.long + OUT - STOP - car.along - car.front;
          const first = this.queue(way).every((other) => other.along <= car.along);
          car.stood = line < 1.2 && car.speed < 0.25 ? car.stood + dt : 0;
          // Whoever has stood there for a whole round of the lights finds that street full, and tries another one.
          if (car.stood > 2 * PHASE && !car.round) {
            car.next = this.choose(way);
            car.stood = PHASE;
          }
          if (first && line < (car.speed * car.speed) / (2 * 1.6) + 5 && this.admits(car, junction)) {
            car.let_in = true;
            junction.inside.add(car);
            junction.cars[opposite(car.next.heading)]![0]! += 1;
            junction.cars[car.next.leaves]![1]! += 1;
          } else push = idm(car.speed, wish, line + GAP, car.speed);
        }
      }
      const [gap, speed] = this.ahead(car);
      push = Math.min(push, gap < SIGHT ? idm(car.speed, wish, gap, car.speed - speed) : ACCEL * (1 - (car.speed / Math.max(wish, 0.1)) ** 4));
      push = Math.max(-HARDEST, push);
      car.brakes = push < -0.55 || car.speed < 0.15;
      const before = car.speed;
      car.speed = Math.max(0, car.speed + push * dt);
      const went = 0.5 * (before + car.speed) * dt;
      car.along += went;
      car.rolled += went;
      if (way.kind !== 'lane') {
        // The first crosswalk is behind it.
        if (car.along - went - car.back < 0 && car.along - car.back >= 0) this.junction(way.crossing).cars[opposite(way.heading)]![0]! -= 1;
      }
      if (car.along >= way.long) this.onward(car);
      // The second crosswalk is behind it.
      if (car.way.kind === 'lane') {
        const clear = STOP - OUT - 1;
        if (car.along - car.back >= clear && this.junction(car.before.crossing).inside.delete(car)) this.junction(car.before.crossing).cars[car.before.leaves]![1]! -= 1;
      }
    }
  }

  private onward(car: Car): void {
    const { way } = car;
    const list = this.queue(way);
    list.splice(list.indexOf(car), 1);
    car.along -= way.long;
    car.before = way;
    car.way = car.next;
    this.queue(car.way).push(car);
    if (car.round) {
      car.leg = (car.leg + 1) % car.round.length;
      car.next = car.round[(car.leg + 1) % car.round.length]!;
    } else car.next = car.way.kind === 'lane' ? this.choose(car.way) : car.way.next[0]!;
    if (car.way.kind === 'lane') car.let_in = false;
  }

  /** A place on the way of a car, so many metres before (or, below 0, behind) its middle. */
  place(car: Car, off: number, out: Place): Place {
    const along = car.along + off;
    if (along < 0) return car.before.at(car.before.long + along, out);
    if (along > car.way.long) return car.next.at(along - car.way.long, out);
    return car.way.at(along, out);
  }

  /** Both axles keep to the way: that is how a car comes to lie in a bend. */
  private settle(car: Car): void {
    const half = 0.5 * car.axles;
    this.place(car, half, nose);
    this.place(car, -half, tail);
    car.x = 0.5 * (nose.x + tail.x);
    car.z = 0.5 * (nose.z + tail.z);
    car.turn = Math.atan2(nose.x - tail.x, nose.z - tail.z);
    car.steer = Math.atan2(Math.sin(nose.turn - car.turn), Math.cos(nose.turn - car.turn));
  }
}

const nose: Place = { x: 0, z: 0, turn: 0 };
const tail: Place = { x: 0, z: 0, turn: 0 };

export type { Way4 };
