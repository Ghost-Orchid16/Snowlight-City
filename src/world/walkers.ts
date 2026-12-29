/**
 * The people who walk about (docs/SPEC.md 6): along the pavements, over the crosswalks when the light lets
 * them, through the park and round the tree on the square. Nothing is drawn here (movers.ts does that), so
 * `npm run check:city` can let them walk for half an hour.
 *
 * Their ways are a net of lines with a place at every corner. Everybody keeps to the right of them. At a
 * corner they choose where to go next, sooner to where there is something to see. They ask the traffic
 * (traffic.ts) before they step on to the road, and cars wait for whoever is on it.
 */
import { PATHS, plaza } from './blocks';
import { toStreet } from './houses';
import type { Way4 } from './lanes';
import { chance, CROSSINGS, PAVED, ROAD, ROAD_LEVEL, STREETS_X, STREETS_Z, STRIPS, type Crossing, type Style } from './layout';
import { signalAt, type Traffic } from './traffic';

/** The middle of the part of a pavement that is free to walk on: metres from the middle of the street. */
const LINE = ROAD + 2.05;
/** Where the road bends, the pavement runs round a point this far from the crossing, */
const TURN = ROAD + 1.6;

type Point = readonly [x: number, z: number];

interface Edge {
  readonly a: Node;
  readonly b: Node;
  /** From a to b. */
  readonly points: readonly Point[];
  readonly kind: 'pave' | 'cross' | 'path';
  /** How much there is to see. */
  readonly draw: number;
  /** A crosswalk: over which arm of which crossing. */
  readonly over?: { readonly at: Crossing; readonly arm: Way4 };
}

interface Node {
  readonly x: number;
  readonly z: number;
  readonly edges: Edge[];
}

// -- the net -------------------------------------------------------------------------------------

const nodes: Node[] = [];
const edges: Edge[] = [];

function node(x: number, z: number): Node {
  const known = nodes.find((one) => Math.hypot(one.x - x, one.z - z) < 0.3);
  if (known) return known;
  const made: Node = { x, z, edges: [] };
  nodes.push(made);
  return made;
}

function link(points: readonly Point[], kind: Edge['kind'], draw: number, over?: Edge['over']): Edge {
  const [first, last] = [points[0]!, points[points.length - 1]!];
  const edge: Edge = { a: node(...first), b: node(...last), points, kind, draw, ...(over ? { over } : {}) };
  edges.push(edge);
  edge.a.edges.push(edge);
  edge.b.edges.push(edge);
  return edge;
}

function unlink(edge: Edge): void {
  edges.splice(edges.indexOf(edge), 1);
  for (const { edges: some } of [edge.a, edge.b]) some.splice(some.indexOf(edge), 1);
}

/** What there is to see along a pavement. */
const DRAW: Record<Style, number> = { shops: 5, square: 4, park: 2.4, homes: 1.2, rows: 2, downtown: 2.4, river: 1.6, bridge: 1.2, country: 0.2 };

for (const at of CROSSINGS) {
  const { x, z, i, j, arms, kind } = at;
  const has = (dx: number, dz: number): boolean => arms.includes((dx > 0 ? 0 : dx < 0 ? 180 : dz < 0 ? 90 : 270) as 0);
  for (const s of [-1, 1]) {
    // The pavements to the next crossings east and south.
    if (has(1, 0)) {
      const strip = STRIPS.find((one) => Math.abs(one.z - z - s * (ROAD + 0.5 * PAVED)) < 0.1 && one.x > x && one.x < STREETS_X[i + 1]!)!;
      link([[x + LINE, z + s * LINE], [STREETS_X[i + 1]! - LINE, z + s * LINE]], 'pave', DRAW[strip.style]);
    }
    if (has(0, 1)) {
      const strip = STRIPS.find((one) => Math.abs(one.x - x - s * (ROAD + 0.5 * PAVED)) < 0.1 && one.z > z && one.z < STREETS_Z[j + 1]!)!;
      link([[x + s * LINE, z + LINE], [x + s * LINE, STREETS_Z[j + 1]! - LINE]], 'pave', DRAW[strip.style]);
    }
    if (kind === 'bend') continue;
    // Over each arm, or along the side where there is none. Where the street just runs on, there are no crosswalks.
    const ew: Point[] = [[x + s * LINE, z - LINE], [x + s * LINE, z + LINE]];
    if (!has(s, 0)) link(ew, 'pave', 1);
    else if (kind !== 'on') link(ew, 'cross', 1.6, { at, arm: s > 0 ? 0 : 2 });
    const ns: Point[] = [[x - LINE, z + s * LINE], [x + LINE, z + s * LINE]];
    if (!has(0, s)) link(ns, 'pave', 1);
    else if (kind !== 'on') link(ns, 'cross', 1.6, { at, arm: s > 0 ? 3 : 1 });
  }
  if (kind === 'bend') {
    // Round the outside of the bend.
    const [ex, ez] = [has(1, 0) ? 1 : -1, has(0, 1) ? 1 : -1];
    const radius = TURN + LINE;
    const round: Point[] = Array.from({ length: 9 }, (_, n) => {
      const a = (n / 8) * 0.5 * Math.PI;
      return [x + ex * (TURN - radius * Math.sin(a)), z + ez * (TURN - radius * Math.cos(a))];
    });
    link([[x + ex * LINE, z - ez * LINE], ...round.slice(1, -1), [x - ex * LINE, z + ez * LINE]], 'pave', 0.2);
  }
}

/** Puts a new corner into the pavement nearest to a place, where a path comes out. */
function join([x, z]: Point): Point {
  let best: { edge: Edge; at: Point; far: number } | null = null;
  for (const edge of edges) {
    if (edge.kind !== 'pave' || edge.points.length !== 2) continue;
    const [[ax, az], [bx, bz]] = edge.points as [Point, Point];
    const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2)));
    const at: Point = [ax + t * (bx - ax), az + t * (bz - az)];
    const far = Math.hypot(at[0] - x, at[1] - z);
    if (!best || far < best.far) best = { edge, at, far };
  }
  if (!best || best.far > 3) throw new Error(`walkers.ts: the path at ${x}, ${z} leads to no pavement`);
  const { edge, at } = best;
  unlink(edge);
  link([edge.points[0]!, at], edge.kind, edge.draw);
  link([at, edge.points[1]!], edge.kind, edge.draw);
  return at;
}

{
  const ends = PATHS.flatMap(({ along }) => [along[0]!, along[along.length - 1]!]);
  const RING = 9.1;
  const ring: number[] = []; // where paths come to the paving round the tree
  for (const { along } of PATHS) {
    let part: Point[] = [];
    along.forEach((point, n) => {
      const outer = n === 0 || n === along.length - 1;
      let at: Point = point;
      if (outer && toStreet(...point) < 1.2) at = join(point);
      else if (outer && Math.hypot(point[0] - plaza.x, point[1] - plaza.z) < 12) {
        const a = Math.atan2(point[0] - plaza.x, point[1] - plaza.z);
        ring.push(a);
        at = [plaza.x + RING * Math.sin(a), plaza.z + RING * Math.cos(a)];
      }
      if (at !== point) part.push(...(n === 0 ? [at, point] : [point, at]));
      else part.push(point);
      // Paths meet where one of them ends.
      if (n > 0 && (outer || ends.some(([x, z]) => Math.hypot(x - point[0], z - point[1]) < 0.3))) {
        link(part, 'path', 2.6);
        part = [part[part.length - 1]!];
      }
    });
  }
  ring.sort((a, b) => a - b);
  ring.forEach((a, n) => {
    const b = n + 1 < ring.length ? ring[n + 1]! : ring[0]! + 2 * Math.PI;
    const parts = Math.max(2, Math.ceil((b - a) / 0.3));
    link(Array.from({ length: parts + 1 }, (_, k): Point => {
      const angle = a + ((b - a) * k) / parts;
      return [plaza.x + RING * Math.sin(angle), plaza.z + RING * Math.cos(angle)];
    }), 'path', 3.4);
  });
}

// -- the people ----------------------------------------------------------------------------------

export interface Walker {
  /** people/... */
  readonly model: string;
  /** Metres a second when nothing is in the way. */
  readonly pace: number;
  /** Metres to the right of the line. */
  readonly side: number;
  /** Goes beside this one, so many metres to their left. */
  readonly beside: Walker | null;
  edge: Edge;
  /** From a to b? */
  onward: boolean;
  next: Edge;
  /** The point of the edge that it walks to, and that place itself, beside the line. */
  step: number;
  readonly aim: { x: number; z: number };
  /** On a crosswalk: which half it is still on or before (-1: it waits at the kerb). */
  half: -1 | 0 | 1 | 2;
  waited: number;
  x: number;
  y: number;
  z: number;
  turn: number;
  speed: number;
  /** How far it has gone: the legs swing with it. */
  gone: number;
  /** Everybody who is in the same square of the ground. */
  around: Set<Walker> | null;
  /** Seconds that have gone by since its last step. */
  late: number;
}

/** Metres: nobody has to look out for others who are further away than half of this. */
const SQUARE = 4;

const ADULTS = ['person_red_coat', 'person_blue_cocoa', 'person_mustard', 'person_green_earmuffs', 'person_camel_bag', 'person_grey', 'person_burgundy_cocoa'] as const;
const KIDS = ['kid_yellow', 'kid_teal', 'kid_coral'] as const;

const path = (walker: Pick<Walker, 'edge' | 'onward'>, step: number): Point => {
  const { points } = walker.edge;
  return points[walker.onward ? step : points.length - 1 - step]!;
};

export class Walkers {
  readonly people: Walker[] = [];
  private readonly squares = new Map<number, Set<Walker>>();
  private dice = 1;
  private round = 0;

  constructor(
    private readonly traffic: Traffic,
    count: number,
    /** How high the ground is where there is no pavement. */
    private readonly ground: (x: number, z: number) => number = () => 0,
  ) {
    this.setCount(count);
  }

  setCount(count: number): void {
    while (this.people.length > count) {
      const gone = this.people.pop()!;
      gone.around?.delete(gone);
      this.release(gone);
    }
    const sum = edges.reduce((all, edge) => all + edge.draw * lengthOf(edge), 0);
    while (this.people.length < count) {
      const n = this.people.length;
      const before = this.people[n - 1];
      if (before && before.beside === null && chance(n, 41) < 0.34) { // two of them together
        this.people.push({ ...before, aim: { ...before.aim }, model: `people/${(chance(n, 42) < 0.6 ? KIDS : ADULTS)[n % 3]!}`, beside: before, around: null });
        continue;
      }
      let left = chance(n, 43) * sum;
      const edge = edges.find((one) => (left -= one.draw * lengthOf(one)) <= 0 && one.kind !== 'cross') ?? edges[0]!;
      const walker: Walker = {
        model: `people/${ADULTS[n % ADULTS.length]!}`, pace: 1.15 + 0.4 * chance(n, 44), side: 0.24 + 0.5 * chance(n, 45), beside: null,
        edge, onward: chance(n, 46) < 0.5, next: edge, step: 1, aim: { x: 0, z: 0 }, half: -1, waited: 0, x: 0, y: 0, z: 0, turn: 0, speed: 1.2, gone: 9 * chance(n, 47), around: null, late: 0,
      };
      walker.next = this.choose(walker);
      // Somewhere along it.
      walker.step = 1 + Math.floor(chance(n, 48) * (edge.points.length - 1));
      const [ax, az] = path(walker, walker.step - 1);
      const [bx, bz] = path(walker, walker.step);
      const t = 0.1 + 0.8 * chance(n, 49);
      const far = Math.hypot(bx - ax, bz - az) || 1;
      walker.x = ax + t * (bx - ax) - (walker.side * (bz - az)) / far;
      walker.z = az + t * (bz - az) + (walker.side * (bx - ax)) / far;
      walker.turn = Math.atan2(bx - ax, bz - az);
      this.take(walker);
      this.people.push(walker);
    }
  }

  private roll(): number {
    this.dice += 1;
    return chance(this.dice, 78);
  }

  /** Where to go at the end of this edge. */
  private choose(walker: Pick<Walker, 'edge' | 'onward'>): Edge {
    const { edge, onward } = walker;
    const end = onward ? edge.b : edge.a;
    const others = end.edges.filter((one) => one !== edge);
    if (others.length === 0) return edge;
    const weight = (one: Edge): number => one.draw * (one.kind === 'cross' && edge.kind === 'cross' ? 0.35 : 1);
    let left = this.roll() * others.reduce((sum, one) => sum + weight(one), 0);
    return others.find((one) => (left -= weight(one)) <= 0) ?? others[0]!;
  }

  /** Work out the place to walk to: beside the point of the line, where the two sides of its corner meet. */
  private take(walker: Walker): void {
    const { edge, onward, next, side, aim } = walker;
    const [px, pz] = path(walker, walker.step - 1);
    const [x, z] = path(walker, walker.step);
    let after: Point;
    if (walker.step + 1 < edge.points.length) after = path(walker, walker.step + 1);
    else {
      const end = onward ? edge.b : edge.a;
      const forth = next.a === end;
      after = next === edge ? [px, pz] : next.points[forth ? 1 : next.points.length - 2]!;
    }
    const unit = (dx: number, dz: number): Point => {
      const far = Math.hypot(dx, dz) || 1;
      return [dx / far, dz / far];
    };
    const [ux, uz] = unit(x - px, z - pz);
    const [vx, vz] = unit(after[0] - x, after[1] - z);
    // To the right of a heading (u, v) lies (-v, u); the two lines beside it meet along the sum of both.
    const dot = Math.max(-0.6, ux * vx + uz * vz);
    const reach = side / (1 + dot);
    aim.x = x - reach * (uz + vz);
    aim.z = z + reach * (ux + vx);
  }

  /** May this one step on to the road? */
  private clear({ over }: Edge): boolean {
    const { at, arm } = over!;
    const junction = this.traffic.junction(at);
    if (at.kind === 'lights') {
      const signal = signalAt(at, arm % 2 === 0, this.traffic.time);
      if (signal.light !== 'green' || !signal.walk) return false;
    }
    return junction.cars[arm]![0]! <= 0 && junction.cars[arm]![1]! <= 0;
  }

  /** The half of the road that a walker comes to first: 0 where cars drive into the crossing. */
  private firstHalf(walker: Walker): 0 | 1 {
    const { at, arm } = walker.edge.over!;
    const [x, z] = path(walker, 0);
    const side = [at.z - z, x - at.x, z - at.z, at.x - x][arm]!; // above 0 on the side where they drive in
    return side > 0 ? 0 : 1;
  }

  private release(walker: Walker): void {
    if (walker.beside || walker.edge.kind !== 'cross') return;
    const { at, arm } = walker.edge.over!;
    if (walker.waited > 0) this.traffic.junction(at).waiting[arm]! -= 1;
    if (walker.half < 0) return;
    const people = this.traffic.junction(at).people[arm]!;
    const first = this.firstHalf(walker);
    if (walker.half < 1) people[first]! -= 1;
    if (walker.half < 2) people[1 - first]! -= 1;
  }

  /** Some time goes by. `seen`: is that place in the picture? Everybody else takes one long step in four. */
  step(dt: number, seen: (x: number, z: number) => boolean = () => true): void {
    this.round = (this.round + 1) % 4;
    this.people.forEach((walker, n) => {
      walker.late += dt;
      if (n % 4 !== this.round && !seen(walker.x, walker.z)) return;
      if (walker.beside) this.keepUp(walker, walker.beside, walker.late);
      else this.walk(walker, walker.late);
      walker.late = 0;
      this.sort(walker);
    });
  }

  private square(i: number, j: number): Set<Walker> {
    const key = 4096 * (i + 2048) + j + 2048;
    const known = this.squares.get(key);
    if (known) return known;
    const made = new Set<Walker>();
    this.squares.set(key, made);
    return made;
  }

  private sort(walker: Walker): void {
    const here = this.square(Math.floor(walker.x / SQUARE), Math.floor(walker.z / SQUARE));
    if (here === walker.around) return;
    walker.around?.delete(walker);
    here.add(walker);
    walker.around = here;
  }

  /** Everybody who is not further away than half a square, and some others. */
  private *near({ x, z }: Walker): Generator<Walker> {
    const half = 0.5 * SQUARE;
    for (let i = Math.floor((x - half) / SQUARE); i <= Math.floor((x + half) / SQUARE); i += 1) {
      for (let j = Math.floor((z - half) / SQUARE); j <= Math.floor((z + half) / SQUARE); j += 1) yield* this.square(i, j);
    }
  }

  private walk(walker: Walker, dt: number): void {
    const { edge, aim } = walker;
    let wish = walker.pace;
    const cross = edge.kind === 'cross';
    /** Metres from the middle of the road that it wants to cross. */
    let off = Infinity;
    if (cross) {
      const { at, arm } = edge.over!;
      const [x, z] = path(walker, 0);
      const s = arm % 2 === 0 ? Math.sign(z - at.z) : Math.sign(x - at.x);
      off = s * (arm % 2 === 0 ? walker.z - at.z : walker.x - at.x);
      const people = this.traffic.junction(at).people[arm]!;
      if (walker.half === -1) {
        // Behind the others who wait already, each at a place of their own.
        const stop = ROAD + 0.35 + 0.55 * (this.ahead(walker) ? 1 : 0);
        const waiting = this.traffic.junction(at).waiting;
        if (off - stop < 1.2 && walker.waited === 0) waiting[arm]! += 1;
        if (off - stop < 1.2 && this.clear(edge)) {
          waiting[arm]! -= 1;
          walker.half = 0;
          walker.waited = 0;
          people[0]! += 1;
          people[1]! += 1;
        } else {
          wish = Math.min(wish, Math.max(0, 1.6 * (off - stop)));
          if (off - stop < 1.2) walker.waited += dt;
        }
      } else {
        wish *= 1.12;
        const first = this.firstHalf(walker);
        if (walker.half === 0 && off < -1.5) {
          walker.half = 1;
          people[first]! -= 1;
        }
        if (walker.half === 1 && off < -ROAD + 0.1) {
          walker.half = 2;
          people[1 - first]! -= 1;
        }
      }
    }
    if (walker.half !== 0 && walker.half !== 1) wish = Math.min(wish, this.room(walker));
    walker.speed += Math.max(-3 * dt, Math.min(1.6 * dt, wish - walker.speed));
    if (walker.speed < 0.02) walker.speed = 0;

    let go = walker.speed * dt;
    const far = Math.hypot(aim.x - walker.x, aim.z - walker.z);
    if (far <= go + 0.02) {
      go = Math.min(go, far);
      this.reach(walker);
    }
    const [dx, dz] = [walker.aim.x - walker.x, walker.aim.z - walker.z];
    const left = Math.hypot(dx, dz) || 1;
    walker.x += (dx / left) * go;
    walker.z += (dz / left) * go;
    walker.gone += go;
    if (go > 0 && left > 0.05) face(walker, Math.atan2(dx, dz), dt);
    walker.y = this.level(walker, off);
  }

  /** It has come to the point that it walked to. */
  private reach(walker: Walker): void {
    if (walker.step + 1 < walker.edge.points.length) walker.step += 1;
    else {
      const end = walker.onward ? walker.edge.b : walker.edge.a;
      walker.onward = walker.next === walker.edge ? !walker.onward : walker.next.a === end;
      walker.edge = walker.next;
      walker.step = 1;
      walker.half = -1;
      walker.next = this.choose(walker);
    }
    this.take(walker);
  }

  /** Is somebody further on the same way, or on the one that comes next? Two can never both be in front of each other. */
  private leads(other: Walker, walker: Walker): boolean {
    const one = other.beside ?? other;
    if (one.edge === walker.edge && one.onward === walker.onward) {
      if (one.step !== walker.step) return one.step > walker.step;
      const [x, z] = path(walker, walker.step);
      return Math.hypot(one.x - x, one.z - z) < Math.hypot(walker.x - x, walker.z - z);
    }
    return one.edge === walker.next && (one.onward ? one.edge.a : one.edge.b) === (walker.onward ? walker.edge.b : walker.edge.a);
  }

  /** How fast one can go behind whoever walks in front. */
  private room(walker: Walker): number {
    let most = Infinity;
    const [s, c] = [Math.sin(walker.turn), Math.cos(walker.turn)];
    for (const other of this.near(walker)) {
      if (!this.leads(other, walker)) continue;
      const [dx, dz] = [other.x - walker.x, other.z - walker.z];
      const along = dx * s + dz * c;
      if (along <= 0 || along > 1.5 || Math.abs(dz * s - dx * c) > 0.42) continue;
      if (Math.cos(other.turn - walker.turn) < 0.3) continue; // coming towards it: they pass each other
      most = Math.min(most, Math.max(0, other.speed + 1.4 * (along - 0.75)));
    }
    return most;
  }

  /** Does somebody wait at the kerb right in front of it? */
  private ahead(walker: Walker): boolean {
    for (const other of this.near(walker)) {
      if (other !== walker && other.beside !== walker && other.edge === walker.edge && other.onward === walker.onward && other.half === -1 && other.speed < 0.2 && Math.abs(other.side - walker.side) < 0.4 && other.waited > walker.waited) return true;
    }
    return false;
  }

  /** Beside somebody, hand in hand as it were. */
  private keepUp(walker: Walker, other: Walker, dt: number): void {
    const side = other.side > 0.45 ? -0.56 : 0.56; // to the free side of the pavement
    const x = other.x - side * Math.cos(other.turn);
    const z = other.z + side * Math.sin(other.turn);
    const [dx, dz] = [x - walker.x, z - walker.z];
    const far = Math.hypot(dx, dz);
    if (far > 4) Object.assign(walker, { x, z, turn: other.turn });
    else {
      const go = Math.min(far, (other.speed + 1.6 * far) * dt);
      if (far > 1e-3) {
        walker.x += (dx / far) * go;
        walker.z += (dz / far) * go;
      }
      walker.gone += go;
      walker.speed = go / dt;
      face(walker, other.turn, dt);
    }
    walker.y = other.y;
    walker.edge = other.edge;
  }

  private level(walker: Walker, off: number): number {
    if (walker.edge.kind === 'path') return Math.max(0, this.ground(walker.x, walker.z) - 0.05);
    if (Math.abs(off) > ROAD + 0.2) return 0;
    return ROAD_LEVEL * Math.min(1, Math.max(0, (ROAD + 0.2 - Math.abs(off)) / 0.4));
  }
}

const lengths = new Map<Edge, number>();
function lengthOf(edge: Edge): number {
  let long = lengths.get(edge);
  if (long === undefined) {
    long = 0;
    for (let n = 1; n < edge.points.length; n += 1) long += Math.hypot(edge.points[n]![0] - edge.points[n - 1]![0], edge.points[n]![1] - edge.points[n - 1]![1]);
    lengths.set(edge, long);
  }
  return long;
}

/** Turn round to a heading, not at once. */
function face(walker: Walker, to: number, dt: number): void {
  const off = Math.atan2(Math.sin(to - walker.turn), Math.cos(to - walker.turn));
  walker.turn += off * Math.min(1, 7 * dt);
}
