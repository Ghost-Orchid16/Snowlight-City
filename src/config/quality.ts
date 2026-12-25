/**
 * Quality presets (docs/SPEC.md §12). The renderer and world systems read these;
 * the settings menu (Phase 3) and the auto-quality controller (Phase 2) switch them.
 */

export type QualityLevel = 'low' | 'medium' | 'high';
export type QualitySetting = 'auto' | QualityLevel;

export const QUALITY_LEVELS: readonly QualityLevel[] = ['low', 'medium', 'high'];

export interface QualityPreset {
  readonly level: QualityLevel;
  /** Max device pixel ratio for this preset (also capped by the device class below). */
  readonly pixelRatioCap: number;
  readonly shadows: boolean;
  readonly shadowMapSize: number;
  /** Shadows blur with the distance from what throws them (src/world/moon.ts), instead of evenly. */
  readonly softShadows: boolean;
  /** The mirror in ice, water and wet road (src/core/mirror.ts): its size against the picture's. 0: none. */
  readonly mirror: number;
  readonly bloom: boolean;
  readonly tiltShift: boolean;
  readonly ambientOcclusion: boolean;
  /**
   * Mist and light in the air (src/world/veil.ts): one texel for so many pixels each way (0: none), looks
   * along a line of sight, and looks for moonbeams (0: none).
   */
  readonly veil: readonly [step: number, looks: number, beams: number];
  /** Lamps that a pixel looks at (src/world/lamps.ts), times four. From 2 on they also glint in what is wet. */
  readonly lamps: 1 | 2 | 3;
  /** Relief under the textures (src/world/surfaces.ts): 0 textures only, 1 bump + simple parallax, 2 steep parallax. */
  readonly relief: 0 | 1 | 2;
  /** How far things are drawn in full detail (src/world/chunks.ts), against the usual distance. */
  readonly reach: number;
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
    shadows: false,
    shadowMapSize: 1024,
    softShadows: false,
    mirror: 0,
    bloom: true,
    tiltShift: false,
    ambientOcclusion: false,
    veil: [0, 0, 0],
    lamps: 1,
    relief: 0,
    reach: 0.7,
    snowflakes: 1500,
    snowMaskSize: 512,
    maxCars: 24,
    maxPeople: 60,
  },
  medium: {
    level: 'medium',
    pixelRatioCap: 1.5,
    shadows: true,
    shadowMapSize: 2048,
    softShadows: false,
    mirror: 1 / 3,
    bloom: true,
    tiltShift: true,
    ambientOcclusion: false,
    veil: [3, 5, 0],
    lamps: 2,
    relief: 1,
    reach: 1,
    snowflakes: 4000,
    snowMaskSize: 1024,
    maxCars: 40,
    maxPeople: 100,
  },
  high: {
    level: 'high',
    pixelRatioCap: 2,
    shadows: true,
    shadowMapSize: 4096,
    softShadows: true,
    mirror: 1 / 2,
    bloom: true,
    tiltShift: true,
    ambientOcclusion: true,
    veil: [2, 8, 12],
    lamps: 3,
    relief: 2,
    reach: 1.3,
    snowflakes: 7000,
    snowMaskSize: 2048,
    maxCars: 50,
    maxPeople: 120,
  },
};

/** Device-class pixel ratio ceilings (spec: 2 on laptops, 1.5 on phones). */
export const PIXEL_RATIO_CEILING = { desktop: 2, phone: 1.5 } as const;

/** Auto quality: if FPS stays below `fpsFloor` for `windowSeconds`, drop one level. */
export const AUTO_QUALITY = { fpsFloor: 45, windowSeconds: 5 } as const;

/** Rough phone check, used only to choose defaults. Never used to hide features. */
export function isPhoneLike(): boolean {
  if (typeof window === 'undefined') return false;
  const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  const small = Math.min(window.screen.width, window.screen.height) < 600;
  return coarse && small;
}

/** The level that 'auto' starts from before any FPS measurements. */
export function autoStartLevel(): QualityLevel {
  return isPhoneLike() ? 'low' : 'medium';
}

export function resolveQuality(setting: QualitySetting): QualityPreset {
  return QUALITY_PRESETS[setting === 'auto' ? autoStartLevel() : setting];
}

/** Final pixel ratio: device ratio, capped by the preset and the device class. */
export function pixelRatioFor(preset: QualityPreset): number {
  const device = typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1;
  const ceiling = isPhoneLike() ? PIXEL_RATIO_CEILING.phone : PIXEL_RATIO_CEILING.desktop;
  return Math.min(device, preset.pixelRatioCap, ceiling);
}

export function parseQualitySetting(value: string | null | undefined): QualitySetting | null {
  if (value === 'auto' || value === 'low' || value === 'medium' || value === 'high') return value;
  return null;
}
