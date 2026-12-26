/**
 * Where cars can drive: a lane on the right-hand side of every street, and the ways through the crossings
 * that join them. Worked out from the plan in layout.ts; traffic.ts lets cars run on it, snowMap.ts gets
 * the tracks of their tyres from it, and check:city drives on it for half an hour.
 *
 * A heading (dx, dz) has its right-hand side at (-dz, dx): x runs east and z south.
 */
import { CROSSINGS, crossing, EDGE, LANE, STRIPS, type Crossing, type Style } from './layout';

/** A way through a crossing begins and ends so far from its middle. */
export const OUT = 7.6;
/** And here the front bumper of a car waits: at the stop line, before the crosswalk. */
export const STOP = 10.95;

export interface Place {
  x: number;
  z: number;
  /** The way it runs there, as the turn of a model (radians: 0 south, a quarter turn east). */
  turn: number;
}

/** East, north, west and south, like the arms of a crossing. */
export type Way4 = 0 | 1 | 2 | 3;
const HEADING: readonly (readonly [dx: number, dz: number])[] = [[1, 0], [0, -1], [-1, 0], [0, 1]];
export const opposite = (way: Way4): Way4 => ((way + 2) % 4) as Way4;

export interface Way {
  readonly id: number;
  /** "bend": where the road itself turns. Nobody has to wait there. */
  readonly kind: 'lane' | 'ahead' | 'right' | 'left' | 'bend';
  readonly long: number;
  /** Lanes end at this crossing; other ways lie in it. */
  readonly crossing: Crossing;
  /** Which way a car drives where it begins, and where it ends. */
  readonly heading: Way4;
  readonly leaves: Way4;
  /** Metres a second that are safe on it. */
  readonly pace: number;
  /** How much drives there, against other lanes. */
  readonly busy: number;
  /** Where it goes on. */
  readonly next: Way[];
  /** The lane that a way through a crossing comes from; for a lane, one of the ways that lead into it. */
  from: Way | null;
  /** Other ways through the same crossing that nobody can drive at the same time. */
  readonly conflicts: Set<Way>;
  /** And those that are too near when one of the two is a snowplough: its long nose swings out in a turn. */
  readonly tight: Set<Way>;
  at(along: number, out: Place): Place;
}

/** Downtown is the busiest part of the city (docs/SPEC.md 5). */
const BUSY: Record<Style, number> = { downtown: 3, shops: 2.4, square: 2, bridge: 1.6, rows: 1.2, river: 1.1, park: 1, homes: 0.6, country: 0.35 };
const PACE = { lane: 8.2, ahead: 8.2, right: 3.7, left: 4.7, bend: 5 } as const;

function straight(x0: number, z0: number, heading: Way4): Way['at'] {
  const [dx, dz] = HEADING[heading]!;
  const turn = Math.atan2(dx, dz);
  return (along, out) => {
    out.x = x0 + dx * along;
    out.z = z0 + dz * along;
    out.turn = turn;
    return out;
  };
}

/** A quarter of a circle to the right (`side` 1) or to the left (-1). */
function quarter(x0: number, z0: number, heading: Way4, side: 1 | -1, radius: number): Way['at'] {
  const [dx, dz] = HEADING[heading]!;
  const [rx, rz] = [-dz * side, dx * side]; // to the middle of the circle
  const turn = Math.atan2(dx, dz);
  return (along, out) => {
    const a = along / radius;
    const [s, c] = [Math.sin(a), Math.cos(a)];
    out.x = x0 + radius * (dx * s + rx * (1 - c));
    out.z = z0 + radius * (dz * s + rz * (1 - c));
    out.turn = turn - side * a;
    return out;
  };
}

const ways: Way[] = [];
const add = (way: Omit<Way, 'id' | 'pace' | 'busy' | 'next' | 'conflicts' | 'tight' | 'from'>, busy = 0): Way => {
  const whole: Way = { ...way, id: ways.length, pace: PACE[way.kind], busy, next: [], from: null, conflicts: new Set(), tight: new Set() };
  ways.push(whole);
  return whole;
};

/** The lane from one crossing to the next, by the number of the first one and the heading. */
const lanes = new Map<string, Way>();
const key = ({ i, j }: Crossing, heading: Way4): string => `${i},${j},${heading}`;
for (const start of CROSSINGS) {
  for (const arm of start.arms) {
    const heading = (arm / 90) as Way4;
    const [dx, dz] = HEADING[heading]!;
    const end = crossing(start.i + dx, start.j + dz);
    const long = Math.hypot(end.x - start.x, end.z - start.z) - 2 * OUT;
    const beside = STRIPS.filter(({ x, z }) => Math.hypot(x - 0.5 * (start.x + end.x), z - 0.5 * (start.z + end.z)) < EDGE);
    lanes.set(key(start, heading), add({ kind: 'lane', long, crossing: end, heading, leaves: heading, at: straight(start.x + OUT * dx - LANE * dz, start.z + OUT * dz + LANE * dx, heading) }, Math.max(...beside.map(({ style }) => BUSY[style]))));
  }
}

for (const lane of [...ways]) {
  const { crossing: here, heading } = lane;
  const [dx, dz] = HEADING[heading]!;
  const [x, z] = [here.x - OUT * dx - LANE * dz, here.z - OUT * dz + LANE * dx];
  for (const [kind, turn] of [['ahead', 0], ['right', 3], ['left', 1]] as const) {
    const leaves = ((heading + turn) % 4) as Way4;
    const next = lanes.get(key(here, leaves));
    if (!next) continue;
    const radius = kind === 'right' ? OUT - LANE : OUT + LANE;
    const through = add({
      kind: here.kind === 'bend' ? 'bend' : kind,
      long: kind === 'ahead' ? 2 * OUT : (radius * Math.PI) / 2,
      crossing: here,
      heading,
      leaves,
      at: kind === 'ahead' ? straight(x, z, heading) : quarter(x, z, heading, kind === 'right' ? 1 : -1, radius),
    });
    through.from = lane;
    next.from = through;
    through.next.push(next);
    lane.next.push(through);
  }
}

// Two ways through a crossing are in conflict where two cars on them would touch.
{
  const [a, b]: [Place, Place] = [{ x: 0, z: 0, turn: 0 }, { x: 0, z: 0, turn: 0 }];
  /** Metres between the two at their nearest: the same at every crossing. */
  const gaps = new Map<string, number>();
  const gap = (one: Way, other: Way): number => {
    const pair = `${one.heading}${one.leaves}${other.heading}${other.leaves}`;
    let near = gaps.get(pair);
    if (near !== undefined) return near;
    near = Infinity;
    for (let s = 0; s <= one.long; s += 0.6) {
      one.at(s, a);
      for (let t = 0; t <= other.long; t += 0.6) near = Math.min(near, Math.hypot(a.x - other.at(t, b).x, a.z - b.z));
    }
    gaps.set(pair, near);
    return near;
  };
  const inside = new Map<Crossing, Way[]>();
  for (const one of ways) {
    if (one.kind === 'lane') continue;
    const others = inside.get(one.crossing) ?? [];
    inside.set(one.crossing, others);
    for (const other of others) {
      if (one.from === other.from) continue;
      const near = gap(other, one);
      const pass = one.kind === 'ahead' && other.kind === 'ahead' && one.heading === opposite(other.heading);
      for (const [set, touch] of [['conflicts', 2.75], ['tight', pass ? 0 : 4.7]] as const) {
        if (near >= touch) continue;
        one[set].add(other);
        other[set].add(one);
      }
    }
    others.push(one);
  }
}

export const WAYS: readonly Way[] = ways;
export const LANES: readonly Way[] = ways.filter(({ kind }) => kind === 'lane');

/**
 * The round of a snowplough: every lane once, without turning back on the spot, and home again. Each crossing
 * deals its ways out to the lanes that lead there. One deal after another is swapped for the one that leaves
 * the fewest separate rounds, until there is only one.
 */
export function round(): Way[] {
  const number = new Map(LANES.map((lane, n) => [lane, n]));
  /** For every lane: the way through the crossing at its end, and the number of the lane behind it. */
  const next: Way[] = [];
  const onward = new Uint16Array(LANES.length);
  const crossings = CROSSINGS.map((at) => {
    const into = LANES.filter(({ crossing: c }) => c === at);
    const deals: Way[][] = [];
    const deal = (chosen: Way[]): void => {
      if (chosen.length === into.length) deals.push(chosen);
      else for (const way of into[chosen.length]!.next) if (!chosen.some(({ leaves }) => leaves === way.leaves)) deal([...chosen, way]);
    };
    deal([]);
    return { into: into.map((lane) => number.get(lane)!), deals };
  });
  const seen = new Uint8Array(LANES.length);
  const rounds = (): number => {
    seen.fill(0);
    let count = 0;
    for (let start = 0; start < seen.length; start += 1) {
      if (seen[start]) continue;
      count += 1;
      for (let at = start; !seen[at]; at = onward[at]!) seen[at] = 1;
    }
    return count;
  };
  const set = (into: readonly number[], deal: readonly Way[]): void =>
    deal.forEach((way, n) => {
      next[into[n]!] = way;
      onward[into[n]!] = number.get(way.next[0]!)!;
    });
  for (const { into, deals } of crossings) set(into, deals[0]!);
  for (let least = rounds(), before = Infinity; least > 1; ) {
    if (least >= before) throw new Error('lanes.ts: the round of the plough falls apart');
    before = least;
    for (const { into, deals } of crossings) {
      let best = into.map((lane) => next[lane]!);
      for (const deal of deals) {
        set(into, deal);
        const count = rounds();
        if (count >= least) continue;
        least = count;
        best = deal;
      }
      set(into, best);
    }
  }
  const out: Way[] = [];
  let lane = 0;
  do {
    out.push(LANES[lane]!, next[lane]!);
    lane = onward[lane]!;
  } while (lane !== 0);
  return out;
}
