/**
 * The people on the ice (docs/SPEC.md 5): on the frozen lake, on the pond in the park, and on the rink under the
 * tallest towers. All of them go the same way round, on lines that lie one inside the other, and those on the
 * same line are equally fast. So where somebody is depends on nothing but the time, and nobody runs into anybody.
 */
import { ICE } from './landmarks';
import { chance } from './layout';
import { WATER_LEVEL } from './shore';

/** Metres from one line to the next one. */
const APART = 1.5;
/** How many people skate on each line, from the outermost inwards: on the ice of landmarks.ts, and on the pond (park.ts). */
const LINES = [
  [ICE[0]!, [4, 3]],
  [ICE[1]!, [7, 6, 5]],
  [ICE[2]!, [5, 4, 3]],
  [[-113.8, 0.2, 12, 8, WATER_LEVEL], [4, 3]],
] as const;
const WHO = ['person_red_coat', 'kid_teal', 'person_mustard', 'person_blue_cocoa', 'kid_yellow', 'person_green_earmuffs', 'person_burgundy_cocoa', 'kid_coral', 'person_grey'] as const;

export interface Skater {
  /** people/... */
  readonly model: string;
  /** The middle of their line, how high the ice is, and how far it is from there to the sides and to the front. */
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly wide: number;
  readonly deep: number;
  /** How far round they are at the start, and how much further after every second. */
  readonly start: number;
  readonly pace: number;
}

export const SKATERS: readonly Skater[] = LINES.flatMap(([[x, z, wide, deep, y], counts], n) => counts.flatMap((count, line) => {
  const [a, b] = [wide - 1 - APART * line, deep - 1 - APART * line];
  const pace = (2.7 - 0.35 * line) / Math.hypot(a, b) * Math.SQRT2;
  return Array.from({ length: count }, (_, k): Skater => ({
    model: `people/${WHO[(4 * n + 3 * line + 2 * k) % WHO.length]!}`, x, y, z, wide: a, deep: b, start: (2 * Math.PI * (k + 0.55 * chance(10 * n + line, k, 61))) / count, pace,
  }));
}));

/** Where one is after so many seconds, which way they look, and how far their legs are with the next push. */
export function skate({ x, z, wide, deep, start, pace }: Skater, time: number): { x: number; z: number; turn: number; phase: number } {
  const a = start + pace * time;
  const [vx, vz] = [-wide * Math.sin(a), -deep * Math.cos(a)];
  const phase = 0.55 * 2 * Math.PI * time + 5 * start;
  const push = Math.sin(phase); // now to one side, and then to the other
  const far = Math.hypot(vx, vz);
  return { x: x + wide * Math.cos(a) + (0.16 * push * vz) / far, z: z - deep * Math.sin(a) - (0.16 * push * vx) / far, turn: Math.atan2(vx, vz) + 0.2 * Math.cos(phase), phase };
}
