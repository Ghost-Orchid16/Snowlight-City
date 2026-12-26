/**
 * The surfaces of the city: every palette colour is made of something (brick, brushed paint, granite,
 * wool, slush...), drawn in the shader from code. There are no image files.
 *
 * - `blender/palette.json` "surfaces" gives every colour a pattern, and every pattern a recipe: the size
 *   of its bricks or boards, and how much of each kind of noise shows in its colour, relief and shine.
 *   They are packed into two small textures (surfaceTable.ts). The same UV that picks a colour also picks its surface.
 * - surfaceShader.ts draws the relief (look step 2) and the textures (look step 5), snow.ts the snow,
 *   roads.ts the roads and windows.ts the rooms behind the glass. noise.ts draws the sheet of noise that
 *   all the textures are mixed from. moon.ts, lamps.ts and shade.ts light them, night.ts puts the air of
 *   the night over them.
 * - Patterns are laid out in the model's own space, so they stay put on it. They fade out, or even out,
 *   before they get smaller than a pixel, so nothing shimmers from afar.
 */
import { DoubleSide, type Material, type Mesh, type Object3D } from 'three';
import { MIRROR_PARS, MIRROR_UNIFORMS } from '../core/mirror';
import { BANK_NORMAL, BANK_PARS, BANK_POINT } from './banks';
import { CITY_PARS, lamplit } from './lamps';
import { maskSheet } from './masks';
import { MOON_UNIFORMS } from './moon';
import { MOVE_NORMAL, MOVE_PARS, MOVE_POINT, movesOf } from './movers';
import { nightfall } from './night';
import { PAINT_MAIN, PAINT_PARS, paintUniform } from './paints';
import { noiseSheet, SHEET_PARS } from './noiseSheet';
import { SNOWMAP_PARS, SNOWMAP_UNIFORMS } from './snowMap';
import { swatchColor } from './palette';
import { WATER_UNIFORMS } from './water';
import { WATER_LIGHT, WATER_MAP, WATER_NORMAL, WATER_PARS } from './waterShader';
import { ROAD_PARS } from './roads';
import { shaded } from './shade';
import { SNOW_LIGHT, SNOW_MAP, SNOW_PARS } from './snow';
import { MIRROR_LIGHT, NORMAL, PALETTE_MAP, PALETTE_PARS, SHINE, SURFACE_PARS, VERTEX_MAIN, VERTEX_PARS } from './surfaceShader';
import { KINDS, recipeTable, surfaceTable } from './surfaceTable';
import { followSwitches, setSwitches } from './switches';
import { windowTable, WINDOW_MAP, WINDOW_PARS, WINDOW_VERTEX, WINDOW_VERTEX_PARS } from './windows';

const patched = new Set<Material>();

function patch(material: Material, kind: 'palette' | 'snow' | 'water'): void {
  if (patched.has(material)) return;
  patched.add(material);
  const palette = kind === 'palette';
  const water = kind === 'water';
  const afar = material.userData.afar === true;
  const moves = movesOf(material);
  followSwitches(material, { ...(afar ? { SURF_BUMP: 0, SURF_STEPS: 0 } : {}), ...(moves ? { MOVING: 1 } : {}), ...(material.userData.bank ? { BANK: 1 } : {}) });
  // Snow has no underside, nor have models for seeing from afar: from their back faces alone, light would shine through them.
  if (kind === 'snow' || afar) material.shadowSide = DoubleSide;
  material.customProgramCacheKey = () => `snowlight-surfaces-15-${kind}`;
  material.onBeforeCompile = (shader) => {
    lamplit(shader, 'vSurfWorld', 'snowy', true);
    shaded(shader, 'vSurfWorld');
    Object.assign(shader.uniforms, MOON_UNIFORMS, {
      surfSheet: { value: noiseSheet() },
      snowColour: { value: swatchColor('snow') },
      snowHollow: { value: swatchColor('snow_shadow') },
    });
    if (kind !== 'snow') Object.assign(shader.uniforms, MIRROR_UNIFORMS);
    if (!water) Object.assign(shader.uniforms, SNOWMAP_UNIFORMS);
    if (water) Object.assign(shader.uniforms, WATER_UNIFORMS);
    if (moves) shader.uniforms.moveSheet = moves;
    if (palette) {
      Object.assign(shader.uniforms, {
        surfaceProps: { value: surfaceTable() },
        surfRecipes: { value: recipeTable() },
        winMask: { value: maskSheet() },
        winTable: { value: windowTable() },
        paintSheet: paintUniform(),
      });
    }
    const lines = (...parts: string[]): string => parts.join('\n');
    const declared = palette ? lines(KINDS, SURFACE_PARS, SNOW_PARS, SNOWMAP_PARS, ROAD_PARS, PALETTE_PARS, MIRROR_PARS, WINDOW_PARS) : lines(SURFACE_PARS, SNOW_PARS, water ? CITY_PARS + WATER_PARS + MIRROR_PARS : SNOWMAP_PARS);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', lines('#include <common>', VERTEX_PARS, MOVE_PARS, palette ? PAINT_PARS + WINDOW_VERTEX_PARS : '', kind === 'snow' ? SHEET_PARS + SNOWMAP_PARS + BANK_PARS : ''))
      .replace('#include <beginnormal_vertex>', lines('#include <beginnormal_vertex>', MOVE_NORMAL, kind === 'snow' ? BANK_NORMAL : ''))
      .replace('#include <begin_vertex>', lines('#include <begin_vertex>', MOVE_POINT, kind === 'snow' ? BANK_POINT : '', VERTEX_MAIN, palette ? PAINT_MAIN + WINDOW_VERTEX : ''));
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', lines('#include <common>', declared))
      .replace('#include <map_fragment>', lines('#include <map_fragment>', palette ? PALETTE_MAP + WINDOW_MAP : water ? WATER_MAP : SNOW_MAP))
      .replace('#include <roughnessmap_fragment>', lines('#include <roughnessmap_fragment>', palette ? 'roughnessFactor = surfRough;' : water ? 'roughnessFactor = waterRough;' : ''))
      .replace('#include <normal_fragment_maps>', lines('#include <normal_fragment_maps>', NORMAL, water ? WATER_NORMAL : ''))
      .replace('#include <emissivemap_fragment>', palette ? SHINE : '')
      .replace('#include <lights_fragment_end>', lines('#include <lights_fragment_end>', SNOW_LIGHT, palette ? MIRROR_LIGHT : water ? WATER_LIGHT : ''));
    nightfall(shader, 'vSurfWorld'); // the last one in is declared first: the others use its sky
  };
  material.needsUpdate = true;
}

/** A material for things that are always far away: their relief is finer than a pixel, so it goes without. */
export function fromAfar(material: Material): Material {
  if (material.name === 'M_Cutout') return material;
  const far = material.clone();
  far.userData = { ...material.userData, afar: true };
  return far;
}

/** Give every palette, snow and water material under `root` its surfaces. */
export function applySurfaces(root: Object3D): void {
  root.traverse((object) => {
    const mesh = object as Mesh;
    if (!mesh.isMesh) return;
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      if (material.name === 'M_Palette' && 'map' in material && material.map) patch(material, 'palette');
      else if (material.name === 'M_Snow') patch(material, 'snow');
      else if (material.name === 'M_Water') patch(material, 'water');
    }
  });
}

/** From the quality preset: 0 textures only (Low), 1 with relief and simple parallax (Medium), 2 with deep parallax (High). */
export function setSurfaceLevel(level: number): void {
  setSwitches({ SURF_BUMP: level > 0 ? 1 : 0, SURF_STEPS: level >= 2 ? 8 : level === 1 ? 1 : 0 });
}
