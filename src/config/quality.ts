/**
 * Quality presets (docs/SPEC.md §12). The renderer and world systems read these;
 * the settings (src/ui/settings.ts) and the auto quality (src/main.ts) switch them.
 *
 * Every level shows all twelve look steps (user, 28 Dec 2026). Low and Medium draw the same things with the same
 * shaders and differ in sizes and numbers only, so that the auto quality can step down while somebody plays: a
 * new shader would stop the picture for a moment. What costs too much for them comes on top on High. Extreme
 * is High with larger numbers.
 */

export type QualityLevel = 'low' | 'medium' | 'high' | 'extreme';
export type QualitySetting = 'auto' | QualityLevel;

export const QUALITY_LEVELS: readonly QualityLevel[] = ['low', 'medium', 'high', 'extreme'];

export interface QualityPreset {
  readonly level: QualityLevel;
  /** Max device pixel ratio for this preset (also capped by the device class below). */
  readonly pixelRatioCap: number;
  readonly shadowMapSize: number;
  /** Shadows blur with the distance from what throws them (src/world/moon.ts), instead of evenly. */
  readonly softShadows: boolean;
  /** The mirror in ice, water and wet road (src/core/mirror.ts): its size against the picture's. */
  readonly mirror: number;
  /** Fine contact shade (src/core/occlusion.ts), on top of the soft shade that the models bring with them. */
  readonly ambientOcclusion: boolean;
  /**
   * Mist and light in the air (src/world/veil.ts): one texel for so many pixels each way, looks along a line
   * of sight, and looks for moonbeams (0: none).
   */
  readonly veil: readonly [step: number, looks: number, beams: number];
  /**
   * How far things are drawn in full detail, and then in the light version (src/world/chunks.ts): shares of the
   * distances in city.ts, for a picture a thousand pixels high. The smaller the picture, the less of them can be seen.
   */
  readonly reach: readonly [full: number, light: number];
  /** Falling snowflakes across all parallax layers. */
  readonly snowflakes: number;
  /** Resolution of the snow-depth mask render target. */
  readonly snowMaskSize: number;
  readonly maxCars: number;
  readonly maxPeople: number;
}

export const QUALITY_PRESETS: Readonly<Record<QualityLevel, QualityPreset>> = {
  low: {
    level: 'low',
    pixelRatioCap: 1,
    shadowMapSize: 1536,
    softShadows: false,
    mirror: 1 / 3,
    ambientOcclusion: false,
    veil: [3, 5, 0],
    reach: [0.5, 0.8],
    snowflakes: 1500,
    snowMaskSize: 1536,
    maxCars: 200,
    maxPeople: 500,
  },
  medium: {
    level: 'medium',
    pixelRatioCap: 1.5,
    shadowMapSize: 2048,
    softShadows: false,
    mirror: 1 / 3,
    ambientOcclusion: false,
    veil: [3, 5, 0],
    reach: [0.66, 1.1],
    snowflakes: 4000,
    snowMaskSize: 3072,
    maxCars: 330,
    maxPeople: 850,
  },
  high: {
    level: 'high',
    pixelRatioCap: 2,
    shadowMapSize: 4096,
    softShadows: true,
    mirror: 1 / 2,
    ambientOcclusion: true,
    veil: [3, 8, 12],
    reach: [0.9, 1.4],
    snowflakes: 7000,
    snowMaskSize: 5120,
    maxCars: 420,
    maxPeople: 1000,
  },
  extreme: {
    level: 'extreme',
    pixelRatioCap: 2,
    shadowMapSize: 4096,
    softShadows: true,
    mirror: 1,
    ambientOcclusion: true,
    veil: [2, 12, 16],
    reach: [1.4, 2],
    snowflakes: 10000,
    snowMaskSize: 5120,
    maxCars: 420,
    maxPeople: 1000,
  },
};

/** Device-class pixel ratio ceilings (spec: 2 on laptops, 1.5 on phones). */
export const PIXEL_RATIO_CEILING = { desktop: 2, phone: 1.5 } as const;

/**
 * Auto quality: if FPS stays below `fpsFloor` for `windowSeconds`, go one step down (two, if it is less than half of that).
 * Who has set a lower limit gets no more than that: then the floor is `ofLimit` of it.
 * While the rest of the city comes in, which takes time too, only a computer below `loading` of the floor is too slow.
 */
export const AUTO_QUALITY = { fpsFloor: 45, ofLimit: 0.75, loading: 0.5, windowSeconds: 5 } as const;

/** A level, and how large its picture is drawn (each way, against the usual size). */
export type AutoStep = readonly [level: QualityLevel, scale: number];
const AUTO_STEPS: Readonly<Record<'desktop' | 'phone', readonly AutoStep[]>> = {
  desktop: [['medium', 1], ['medium', 0.9], ['medium', 0.8], ['medium', 0.7], ['low', 0.8], ['low', 0.65]],
  phone: [['low', 1], ['low', 0.8]],
};

/** Rough phone check, used only to choose defaults. Never used to hide features. */
export function isPhoneLike(): boolean {
  if (typeof window === 'undefined') return false;
  const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  const small = Math.min(window.screen.width, window.screen.height) < 600;
  return coarse && small;
}

/** What a setting goes through, from the start to ever slower computers. */
export function stepsOf(setting: QualitySetting): readonly AutoStep[] {
  if (setting === 'auto') return AUTO_STEPS[isPhoneLike() ? 'phone' : 'desktop'];
  return [[setting, setting === 'extreme' ? 1.25 : 1]]; // larger than the screen: the finest things come out sharper, and do not flicker
}

export function resolveQuality(setting: QualitySetting): QualityPreset {
  return QUALITY_PRESETS[stepsOf(setting)[0]![0]];
}

/** Final pixel ratio: device ratio, capped by the preset and the device class. `scale`: of the step (stepsOf). */
export function pixelRatioFor(preset: QualityPreset, scale: number): number {
  const device = typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1;
  const ceiling = isPhoneLike() ? PIXEL_RATIO_CEILING.phone : PIXEL_RATIO_CEILING.desktop;
  return Math.min(ceiling, scale * Math.min(device, preset.pixelRatioCap));
}

export function parseQualitySetting(value: string | null | undefined): QualitySetting | null {
  return value === 'auto' || QUALITY_LEVELS.includes(value as QualityLevel) ? (value as QualitySetting) : null;
}
