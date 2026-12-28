/**
 * What every palette colour is made of, packed into two small textures for the shaders. The facts stand
 * in `blender/palette.json` ("surfaces", which explains every field); surfaceShader.ts draws from them.
 */
import { DataTexture, DataUtils, HalfFloatType, NearestFilter, RGBAFormat, UnsignedByteType } from 'three';
import paletteJson from '../../blender/palette.json';
import { RECIPES, tileOf } from './finishes';
import { glassCode } from './windows';

interface Surface {
  readonly pattern: string;
  readonly relief?: number;
  readonly scale?: number;
  readonly roughness: number;
  /** It gives light: a lamp's globe or a bulb. */
  readonly glow?: number;
  /** Glass only: what lies behind it, what a shop shows, and a cafe's cloth. */
  readonly behind?: string;
  readonly goods?: string;
  readonly cloth?: string;
}

const SURFACES = paletteJson.surfaces.swatches as Record<string, Surface>;

function nearest(texture: DataTexture, name: string): DataTexture {
  texture.name = name;
  texture.magFilter = NearestFilter;
  texture.minFilter = NearestFilter;
  texture.needsUpdate = true;
  return texture;
}

let table: DataTexture | null = null;
let recipes: DataTexture | null = null;

/**
 * One texel per colour, in the palette's own order: R its pattern, G scale, B relief, A roughness.
 * Glass has G and B from glassCode. Pattern "none" has no scale: G says how much it glows (255: 2.55).
 */
export function surfaceTable(): DataTexture {
  if (table) return table;
  const size = paletteJson.size;
  const data = new Uint8Array(size * size * 4);
  paletteJson.swatches.forEach(({ name }, index) => {
    const surface = SURFACES[name];
    const kind = RECIPES.findIndex(([recipe]) => recipe === surface?.pattern);
    if (!surface || kind < 0) throw new Error(`palette.json gives "${name}" no surface, or one without a recipe.`);
    if (surface.glow && surface.pattern !== 'none') throw new Error(`palette.json: "${name}" glows, so its pattern must be "none".`);
    const [g, b] =
      surface.pattern === 'glass'
        ? glassCode(surface.behind, surface.goods, surface.cloth)
        : [surface.pattern === 'none' ? 100 * (surface.glow ?? 0) : (((surface.scale ?? 1) - 0.5) / 1.5) * 255, (surface.relief ?? 0) * 255];
    data.set([kind, Math.round(g), Math.round(b), Math.round(surface.roughness * 255)], 4 * index);
  });
  table = nearest(new DataTexture(data, size, size, RGBAFormat, UnsignedByteType), 'SurfaceTable');
  return table;
}

/** One row per pattern, two texels of amounts, in the order that surfaceShader.ts reads them. */
export function recipeTable(): DataTexture {
  if (recipes) return recipes;
  const data = RECIPES.flatMap(([name, recipe]) => {
    const { clouds = 0, warm = 0, gloss = 0, sheen = 0, mirror = 0, unit } = recipe;
    const [wide, tall] = tileOf(name, recipe).size;
    return [1 / wide, 1 / tall, clouds, warm, gloss, sheen - mirror, unit ? 1 : 0, 0]; // no pattern has both sheen and mirror
  });
  recipes = nearest(new DataTexture(Uint16Array.from(data, DataUtils.toHalfFloat), 2, RECIPES.length, RGBAFormat, HalfFloatType), 'SurfaceRecipes');
  return recipes;
}
