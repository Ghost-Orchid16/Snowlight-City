/**
 * The surfaces of the city: every palette colour is made of something (brick, brushed paint, granite,
 * wool, slush...), drawn from code. There are no image files.
 *
 * - `blender/palette.json` "surfaces" gives every colour a pattern, and every pattern a recipe: the size
 *   of its bricks or boards, and how much of each kind of noise shows in its colour, relief and shine.
 *   finishes.ts draws a picture of each when the game starts. The same UV that picks a colour also picks its
 *   surface (surfaceTable.ts).
 * - surfaceShader.ts lays the pictures on (look steps 2 and 5), snow.ts the snow, roads.ts the roads and
 *   windows.ts the rooms behind the glass. noise.ts draws the sheet of noise that everything is mixed from.
 *   moon.ts, lamps.ts and shade.ts light them, night.ts puts the air of the night over them.
 * - Patterns are laid out in the model's own space, so they stay put on it.
 */
import { DoubleSide, type Material, type Mesh, type Object3D } from 'three';
import { MIRROR_PARS, MIRROR_UNIFORMS } from '../core/mirror';
import { BANK_NORMAL, BANK_PARS, BANK_POINT } from './banks';
import { FINISH_PARS, FINISH_UNIFORMS, KINDS } from './finishes';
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
import { MIRROR_LIGHT, NORMAL, PALETTE_MAP, PALETTE_NORMAL, PALETTE_PARS, PALETTE_VERTEX, SHINE, SURFACE_PARS, VERTEX_MAIN, VERTEX_PARS } from './surfaceShader';
import { recipeTable, surfaceTable } from './surfaceTable';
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
  followSwitches(material, { ...(afar ? { SURF_BUMP: 0, SURF_STEPS: 0 } : {}), ...(material.userData.road ? { ROAD: 1 } : {}), ...(moves ? { MOVING: 1 } : {}), ...(material.userData.bank ? { BANK: 1 } : {}) });
  // Snow has no underside, nor have models for seeing from afar: from their back faces alone, light would shine through them.
  if (kind === 'snow' || afar) material.shadowSide = DoubleSide;
  material.customProgramCacheKey = () => `snowlight-surfaces-17-${kind}`;
  material.onBeforeCompile = (shader) => {
    lamplit(shader, 'vSurfWorld', 'snowy', true);
    shaded(shader, 'vSurfWorld');
    Object.assign(shader.uniforms, MOON_UNIFORMS, FINISH_UNIFORMS, {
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
    const declared = palette ? lines(KINDS, SURFACE_PARS, FINISH_PARS, SNOW_PARS, '#if ROAD > 0', SNOWMAP_PARS, ROAD_PARS, MIRROR_PARS, '#endif', PALETTE_PARS, WINDOW_PARS) : lines(SURFACE_PARS, SNOW_PARS, water ? CITY_PARS + WATER_PARS + MIRROR_PARS : SNOWMAP_PARS);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', lines('#include <common>', VERTEX_PARS, MOVE_PARS, palette ? PAINT_PARS + WINDOW_VERTEX_PARS : '', kind === 'snow' ? SHEET_PARS + SNOWMAP_PARS + BANK_PARS : ''))
      .replace('#include <beginnormal_vertex>', lines('#include <beginnormal_vertex>', MOVE_NORMAL, kind === 'snow' ? BANK_NORMAL : ''))
      .replace('#include <begin_vertex>', lines('#include <begin_vertex>', MOVE_POINT, kind === 'snow' ? BANK_POINT : '', VERTEX_MAIN, palette ? PALETTE_VERTEX + PAINT_MAIN + WINDOW_VERTEX : ''));
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', lines('#include <common>', declared))
      .replace('#include <map_fragment>', lines('#include <map_fragment>', palette ? PALETTE_MAP + WINDOW_MAP : water ? WATER_MAP : SNOW_MAP))
      .replace('#include <roughnessmap_fragment>', lines('#include <roughnessmap_fragment>', palette ? 'roughnessFactor = surfRough;' : water ? 'roughnessFactor = waterRough;' : ''))
      .replace('#include <normal_fragment_maps>', lines('#include <normal_fragment_maps>', palette ? PALETTE_NORMAL : NORMAL, water ? WATER_NORMAL : ''))
      .replace('#include <emissivemap_fragment>', palette ? SHINE : '')
      .replace('#include <lights_fragment_end>', lines('#include <lights_fragment_end>', SNOW_LIGHT, palette ? MIRROR_LIGHT : water ? WATER_LIGHT : ''));
    nightfall(shader, 'vSurfWorld'); // the last one in is declared first: the others use its sky
  };
  material.needsUpdate = true;
}

/** Materials for the stock of the city. `afar`: for models that are always far away. `road`: for roads and pavements. */
export function cityMade(material: Material, afar: boolean, road: boolean): Material {
  if (material.name === 'M_Cutout' || !(afar || road)) return material;
  const own = material.clone();
  own.userData = { ...material.userData, afar, road };
  return own;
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
