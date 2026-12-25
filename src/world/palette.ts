/**
 * The shared colour palette (blender/palette.json), for in-code placeholders and effects,
 * so everything drawn in code matches the Blender assets exactly.
 */
import { Color } from 'three';
import paletteJson from '../../blender/palette.json';

interface Swatch {
  readonly name: string;
  readonly hex: string;
  readonly index: number;
}

const swatches = new Map<string, Swatch>(
  paletteJson.swatches.map((swatch, index) => [swatch.name, { ...swatch, index }]),
);

export function swatch(name: string): Swatch {
  const found = swatches.get(name);
  if (!found) throw new Error(`Unknown palette swatch "${name}" (see blender/palette.json).`);
  return found;
}

/** sRGB hex of a swatch, e.g. '#FFB45C'. */
export function swatchHex(name: string): string {
  return swatch(name).hex;
}

/** A three.js colour for a swatch (converted to the linear working space). */
export function swatchColor(name: string): Color {
  return new Color(swatch(name).hex);
}

/** Where a swatch is on the palette's picture: a corner with this UV has its colour. */
export function swatchPlace(name: string): [u: number, v: number] {
  const { index } = swatch(name);
  const { size } = paletteJson;
  return [((index % size) + 0.5) / size, (Math.floor(index / size) + 0.5) / size];
}
