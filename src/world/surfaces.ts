/**
 * The surfaces of the city: every palette colour is made of something (brick, brushed paint, granite,
 * wool, slush...), drawn in the shader from code. There are no image files.
 *
 * - `blender/palette.json` "surfaces" gives every colour a pattern, and every pattern a recipe: the size
 *   of its bricks or boards, and how much of each kind of noise shows in its colour, relief and shine.
 *   They are packed into two small textures here. The same UV that picks a colour also picks its surface.
 * - surfaceShader.ts draws the relief (look step 2) and the textures (look step 5), snow.ts the snow,
 *   roads.ts the roads and windows.ts the rooms behind the glass. noise.ts draws the sheet of noise that
 *   all the textures are mixed from.
 * - Patterns are laid out in the model's own space, so they stay put on it. They fade out, or even out,
 *   before they get smaller than a pixel, so nothing shimmers from afar.
 */
import {
  DataTexture,
  FloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  NearestFilter,
  RepeatWrapping,
  RGBAFormat,
  UnsignedByteType,
  type Material,
  type Mesh,
  type Object3D,
  type Texture,
} from 'three';
import paletteJson from '../../blender/palette.json';
import { maskSheet } from './masks';
import { drawNoise, NOISE_SIZE } from './noise';
import { swatchColor } from './palette';
import { ROAD_PARS } from './roads';
import { SNOW_LIGHT, SNOW_MAP, SNOW_PARS } from './snow';
import { MIRROR_LIGHT, NORMAL, PALETTE_MAP, PALETTE_PARS, SURFACE_PARS, VERTEX_MAIN, VERTEX_PARS } from './surfaceShader';
import { glassCode, windowTable, WINDOW_MAP, WINDOW_PARS, WINDOW_VERTEX, WINDOW_VERTEX_PARS } from './windows';

/** What a colour is made of (palette.json explains the fields). */
interface Surface {
  readonly pattern: string;
  readonly relief?: number;
  readonly scale?: number;
  readonly roughness: number;
  /** Glass only: what lies behind it, what a shop shows, and a cafe's cloth. */
  readonly behind?: string;
  readonly goods?: string;
  readonly cloth?: string;
}

/** How a pattern is made (palette.json explains the fields). */
interface Recipe {
  readonly unit?: readonly number[];
  readonly joint?: number;
  readonly bevel?: number;
  readonly depth?: number;
  readonly tones?: number;
  readonly warm?: number;
  readonly clouds?: number;
  readonly grain?: number;
  readonly fibres?: number;
  readonly chips?: number;
  readonly sheet?: number;
  readonly along?: boolean;
  readonly worn?: number;
  readonly gloss?: number;
  readonly bump?: number;
  readonly sheen?: number;
  readonly mirror?: number;
}

const RECIPES = Object.entries<Recipe>(paletteJson.surfaces.recipes);
const SURFACES = paletteJson.surfaces.swatches as Record<string, Surface>;

/** `SURF_BRICK 1` and so on: the shader's names for the patterns. */
const KINDS = RECIPES.map(([name], kind) => `#define SURF_${name.toUpperCase()} ${kind}`).join('\n');

function nearest(texture: DataTexture, name: string): DataTexture {
  texture.name = name;
  texture.magFilter = NearestFilter;
  texture.minFilter = NearestFilter;
  texture.needsUpdate = true;
  return texture;
}

/** One texel per colour, in the palette's own order: R its pattern, G scale, B relief, A roughness (glass: G and B from glassCode). */
function surfaceTable(): DataTexture {
  const size = paletteJson.size;
  const data = new Uint8Array(size * size * 4);
  paletteJson.swatches.forEach(({ name }, index) => {
    const surface = SURFACES[name];
    const kind = RECIPES.findIndex(([recipe]) => recipe === surface?.pattern);
    if (!surface || kind < 0) throw new Error(`palette.json gives "${name}" no surface, or one without a recipe.`);
    const [g, b] =
      surface.pattern === 'glass'
        ? glassCode(surface.behind, surface.goods, surface.cloth)
        : [(((surface.scale ?? 1) - 0.5) / 1.5) * 255, (surface.relief ?? 0) * 255];
    data.set([kind, Math.round(g), Math.round(b), Math.round(surface.roughness * 255)], 4 * index);
  });
  return nearest(new DataTexture(data, size, size, RGBAFormat, UnsignedByteType), 'SurfaceTable');
}

/** One row per pattern, five texels of amounts, in the order that surfaceShader.ts reads them. */
function recipeTable(): DataTexture {
  const width = 5;
  const data = new Float32Array(width * RECIPES.length * 4);
  RECIPES.forEach(([, recipe], row) => {
    const { clouds = 0, grain = 0, fibres = 0, chips = 0, sheet = 1, along = false, tones = 0, warm = 0, depth = 0 } = recipe;
    const { worn = 0, gloss = 0, bump = 0, sheen = 0, unit = [0, 0], joint = 0, bevel = 0, mirror = 0 } = recipe;
    const [wide = 0, tall = 0] = unit;
    data.set(
      [
        [clouds, grain, fibres, chips],
        [(along ? -1 : 1) / sheet, tones, warm, depth],
        [worn, gloss, bump, sheen],
        [wide, tall, joint, bevel],
        [mirror, 0, 0, 0],
      ].flat(),
      4 * width * row,
    );
  });
  return nearest(new DataTexture(data, width, RECIPES.length, RGBAFormat, FloatType), 'SurfaceRecipes');
}

/** The noise sheet, repeating, with smaller levels that even out to a plain 0.5. */
function noiseTexture(): DataTexture {
  const texture = new DataTexture(drawNoise(), NOISE_SIZE, NOISE_SIZE, RGBAFormat, UnsignedByteType);
  texture.name = 'NoiseSheet';
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

/** Made on first use, then shared by every material. */
const textures = new Map<() => Texture, Texture>();
function shared(make: () => Texture): { value: Texture } {
  let texture = textures.get(make);
  if (!texture) {
    texture = make();
    textures.set(make, texture);
  }
  return { value: texture };
}

const patched = new Set<Material>();
let level = 1;

function defines(): Record<string, number> {
  return { SURF_BUMP: level > 0 ? 1 : 0, SURF_STEPS: level >= 2 ? 8 : level === 1 ? 1 : 0 };
}

function patch(material: Material, kind: 'palette' | 'snow'): void {
  if (patched.has(material)) return;
  patched.add(material);
  const palette = kind === 'palette';
  material.defines = { ...(material.defines ?? {}), ...defines() };
  material.customProgramCacheKey = () => `snowlight-surfaces-5-${kind}`;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      surfSheet: shared(noiseTexture),
      snowColour: { value: swatchColor('snow') },
      snowHollow: { value: swatchColor('snow_shadow') },
    });
    if (palette) {
      Object.assign(shader.uniforms, {
        surfaceProps: shared(surfaceTable),
        surfRecipes: shared(recipeTable),
        winMask: { value: maskSheet() },
        winTable: { value: windowTable() },
      });
    }
    const lines = (...parts: string[]): string => parts.join('\n');
    const declared = palette ? lines(KINDS, SURFACE_PARS, SNOW_PARS, ROAD_PARS, PALETTE_PARS, WINDOW_PARS) : lines(SURFACE_PARS, SNOW_PARS);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', lines('#include <common>', VERTEX_PARS, palette ? WINDOW_VERTEX_PARS : ''))
      .replace('#include <begin_vertex>', lines('#include <begin_vertex>', VERTEX_MAIN, palette ? WINDOW_VERTEX : ''));
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', lines('#include <common>', declared))
      .replace('#include <map_fragment>', lines('#include <map_fragment>', palette ? PALETTE_MAP + WINDOW_MAP : SNOW_MAP))
      .replace('#include <roughnessmap_fragment>', lines('#include <roughnessmap_fragment>', palette ? 'roughnessFactor = surfRough;' : ''))
      .replace('#include <normal_fragment_maps>', lines('#include <normal_fragment_maps>', NORMAL))
      .replace('#include <lights_fragment_end>', lines('#include <lights_fragment_end>', SNOW_LIGHT, palette ? MIRROR_LIGHT : ''));
  };
  material.needsUpdate = true;
}

/** Give every palette and snow material under `root` its surfaces. */
export function applySurfaces(root: Object3D): void {
  root.traverse((object) => {
    const mesh = object as Mesh;
    if (!mesh.isMesh) return;
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      if (material.name === 'M_Palette' && 'map' in material && material.map) patch(material, 'palette');
      else if (material.name === 'M_Snow') patch(material, 'snow');
    }
  });
}

/** From the quality preset: 0 textures only (Low), 1 with relief and simple parallax (Medium), 2 with deep parallax (High). */
export function setSurfaceLevel(next: number): void {
  if (next === level) return;
  level = next;
  for (const material of patched) {
    material.defines = { ...(material.defines ?? {}), ...defines() };
    material.needsUpdate = true;
  }
}
