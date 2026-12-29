/**
 * Every tunable number and name in the game lives here (docs/SPEC.md §9).
 * Keep this file free of browser APIs: vite.config.ts imports it too.
 */

/** Working title. Change it here only; the HTML <title> is filled from this at build time. */
export const GAME_NAME = 'Snowlight City';

// ---------------------------------------------------------------------------
// Regions, games and unlocks (§5, §9)
// ---------------------------------------------------------------------------

export type GameId =
  | 'dance'
  | 'snowball'
  | 'gingerbread'
  | 'plough'
  | 'factory'
  | 'fireworks'
  | 'skating'
  | 'sleigh';

export type RegionId =
  | 'square'
  | 'park'
  | 'bakery'
  | 'downtown'
  | 'factory'
  | 'riverside'
  | 'lake'
  | 'runway';

export interface RegionDef {
  readonly id: RegionId;
  /** Unlock order, 1-based. */
  readonly order: number;
  readonly name: string;
  /** Points needed to unlock. 0 = open from the start. */
  readonly points: number;
  readonly game: GameId;
  readonly gameName: string;
  /** Where it sits on the map (layout reference only). */
  readonly where: string;
}

export const REGIONS: readonly RegionDef[] = [
  { id: 'square', order: 1, name: 'Town Square', points: 0, game: 'dance', gameName: 'Dance Battle', where: 'centre' },
  { id: 'park', order: 2, name: 'Park', points: 100, game: 'snowball', gameName: 'Snowball Fight', where: 'west of centre' },
  { id: 'bakery', order: 3, name: 'Bakery Street', points: 250, game: 'gingerbread', gameName: 'Gingerbread Maker', where: 'east of centre' },
  { id: 'downtown', order: 4, name: 'Downtown', points: 450, game: 'plough', gameName: 'Snowplough Rescue', where: 'north-east' },
  { id: 'factory', order: 5, name: "Santa's Toy Factory", points: 700, game: 'factory', gameName: 'Toy Factory Rush', where: 'snowy hill on the north edge' },
  { id: 'riverside', order: 6, name: 'Riverside', points: 1000, game: 'fireworks', gameName: 'Fireworks Maker', where: 'along the river on the south edge' },
  { id: 'lake', order: 7, name: 'Frozen Lake', points: 1300, game: 'skating', gameName: 'Ice Skating', where: 'south-west' },
  { id: 'runway', order: 8, name: "Santa's Runway", points: 1600, game: 'sleigh', gameName: 'Sleigh Delivery', where: 'on the hill beyond the factory' },
];

/** Points that light the star on the giant tree (the finale). */
export const FINALE_POINTS = 2000;

// ---------------------------------------------------------------------------
// Scoring (§9) - starting values, tune through testing
// ---------------------------------------------------------------------------

export const SCORING = {
  /** Every run earns at least this, even a loss, so kids never get stuck. */
  runMin: 15,
  runMax: 100,
  firstWinBonus: 75,
  firstThreeStarBonus: 50,
  surpriseBonus: 5,
  surpriseCount: 10,
} as const;

/** A new player should reach the finale in about this many minutes. */
export const PACING_TARGET_MINUTES = { min: 30, max: 45 } as const;

// ---------------------------------------------------------------------------
// Releases (§13)
// ---------------------------------------------------------------------------

export const RELEASE = {
  /** In the Christmas release, regions from this unlock order on stay closed whatever the points. */
  christmasLockedFromOrder: 4,
  christmasLockedMessage: 'Opens in the New Year update',
} as const;

// ---------------------------------------------------------------------------
// Time, countdowns and live shows (§8, §10). All in the player's local time.
// ---------------------------------------------------------------------------

export const SHOWS = {
  /** Music starts this many minutes before Christmas / New Year midnight. */
  preShowMinutes: 5,
  /** The last seconds of the year get huge countdown numbers. */
  finalCountdownSeconds: 10,
  /** "Happy New Year" stays up until the end of this day in January. */
  newYearGreetingLastDay: 7,
} as const;

// ---------------------------------------------------------------------------
// City, camera and snow (§5, §6, §7)
// ---------------------------------------------------------------------------

export const CAMERA = {
  fovDeg: 28,
  pitchDeg: 55,
  yawDeg: 45,
  /** Distance from the look-at point for the default view (metres). */
  defaultDistance: 100,
} as const;

export const CITY = {
  /** Crossing the whole map with keyboard panning at default zoom should take this long (seconds). */
  crossTimeSeconds: { min: 25, max: 35 },
} as const;

export const SNOW = {
  /** Cleared road fills back in over this many seconds (spec: 3-5 minutes). */
  regrowSeconds: 240,
} as const;

// ---------------------------------------------------------------------------
// Saving (§11)
// ---------------------------------------------------------------------------

export const SAVE_KEY = 'snowlight-save-v1';
export const SAVE_SCHEMA_VERSION = 1;

// ---------------------------------------------------------------------------
// Settings (§11)
// ---------------------------------------------------------------------------

/** Frames a second, at most: what the settings offer. 0: no limit. */
export const FPS_LIMITS: readonly number[] = [30, 60, 90, 120, 144, 0];
