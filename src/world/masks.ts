/**
 * Cut-outs (look step 4): fine twigs, fir needles, railings and snowflakes are flat cards whose outline
 * comes from one sheet of shapes, drawn by code at load (maskShapes.ts; no image files).
 *
 * - Cards arrive from the geometry kit with the material `M_Cutout`: their palette colour on the first UV
 *   set and their place on the sheet on the last one (blender/kit/masks.py).
 * - Outlines use alpha test with alpha-to-coverage: smooth edges, no sorting, and they still write depth.
 *   Shadows are cut to the same shape (three.js copies `alphaMap` and `alphaTest` to its depth material).
 * - The sheet also says which way the rounded surface leans at every texel. So a twig on a flat card takes
 *   the light like a twig, and snow lies along the upper side of whatever looks up, however the card is
 *   turned.
 */
import {
  DataTexture,
  DoubleSide,
  LinearFilter,
  LinearMipmapLinearFilter,
  MeshStandardMaterial,
  RGBAFormat,
  ShaderChunk,
  UnsignedByteType,
  type BufferGeometry,
  type Material,
  type Mesh,
  type Object3D,
} from 'three';
import layout from '../../blender/masks.json';
import { LEAN, drawMasks, type MaskTile } from './maskShapes';
import { MOON_UNIFORMS } from './moon';
import { nightfall } from './night';
import { swatchColor } from './palette';
import { lamplit } from './lamps';
import { shaded } from './shade';
import { SNOW_SHADE } from './snow';
import { surfaceTable } from './surfaceTable';
import { followSwitches } from './switches';

export const CUTOUT_MATERIAL = 'M_Cutout';

let sheet: DataTexture | null = null;

/** The sheet of shapes (drawn on first use). */
export function maskSheet(): DataTexture {
  if (sheet) return sheet;
  const levels = drawMasks(layout);
  sheet = new DataTexture(levels[0].data, layout.size, layout.size, RGBAFormat, UnsignedByteType);
  sheet.name = 'MaskSheet';
  sheet.mipmaps = levels; // made per shape, so neighbours never mix and thin shapes keep their weight
  sheet.generateMipmaps = false;
  sheet.minFilter = LinearMipmapLinearFilter;
  sheet.magFilter = LinearFilter;
  sheet.anisotropy = 4;
  sheet.needsUpdate = true;
  return sheet;
}

const channels = new Map<number, DataTexture>();

/** The same sheet, read through UV set `channel`. */
function sheetOnChannel(channel: number): DataTexture {
  let texture = channels.get(channel);
  if (!texture) {
    texture = maskSheet().clone();
    texture.channel = channel;
    texture.needsUpdate = true;
    channels.set(channel, texture);
  }
  return texture;
}

/** A card's place on the sheet is always in its last UV set. */
function maskChannel(geometry: BufferGeometry): number {
  let channel = 0;
  for (let n = 1; n <= 3; n += 1) if (geometry.hasAttribute(`uv${n}`)) channel = n;
  return channel;
}

/** Round things (twigs) share the top rows of the sheet, down to here (0 to 1); the rest is flat. */
const ROUND = Math.max(...Object.values<MaskTile>(layout.tiles).map(({ round, at }) => (round ? (at[1]! + at[3]!) / layout.size : 0)));

const CUT = /* glsl */ `
vec3 cutNormal;
float cutSnowy; // how much of this pixel is snow
{
  vec4 mask = texture2D( alphaMap, vAlphaMapUv );
  // The card's own right and up, from how its place on the sheet changes over the screen.
  vec3 px = dFdx( vViewPosition ), py = dFdy( vViewPosition );
  vec2 ux = dFdx( vAlphaMapUv ), uy = dFdy( vAlphaMapUv );
  float turn = - sign( ux.x * uy.y - uy.x * ux.y );
  vec3 right = normalize( ( px * uy.y - py * ux.y ) * turn );
  vec3 up = normalize( ( px * uy.x - py * ux.x ) * turn );
  vec3 face = normalize( vNormal ) * ( gl_FrontFacing ? 1.0 : - 1.0 );
  vec2 lean = ( mask.rb - 0.5 ) / ${LEAN.toFixed(2)};
  float texels = max( length( ux ), length( uy ) ) * ${layout.size.toFixed(1)}; // to one pixel
  float far = smoothstep( 1.5, 6.0, texels );
  bool isRound = vAlphaMapUv.y < ${ROUND.toFixed(4)};
  if ( isRound ) {
    // Twigs are round: what counts is where they are seen from, not which way their card is turned.
    face = normalize( vViewPosition );
    right = normalize( right - 0.999 * face * dot( right, face ) );
    up = normalize( up - 0.999 * face * dot( up, face ) );
    lean *= 1.0 + 2.0 * far; // on the small levels the two sides of a twig even out: bring them back
  }
  cutNormal = normalize( right * lean.x + up * lean.y + face * sqrt( 1.0 - min( dot( lean, lean ), 0.9 ) ) );
  // Snow lies where that surface looks up, except where it has slipped off already.
  float skyward = dot( cutNormal, normalize( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz ) );
  float lies = isRound ? smoothstep( mix( 0.1, - 0.15, far ), mix( 0.34, 0.5, far ), skyward ) : smoothstep( 0.1, 0.34, skyward );
  lies *= max( smoothstep( 0.3, 0.42, vCutHold ), 0.5 * far );
  float cover = max( mask.g, mask.a * lies );
  float blend = smoothstep( 2.0, 5.0, texels );
  cutSnowy = lies * mix( smoothstep( 0.36, 0.6, mask.a ), mask.a / max( max( mask.g, mask.a ), 0.01 ), blend );
  diffuseColor.rgb = mix( diffuseColor.rgb, cutSnow, cutSnowy );
  // Close by, a sharp outline. Once an iron bar is thinner than a pixel, how much of the pixel it fills,
  // or it would vanish. Twigs stay crisp: evened out, they would turn into fog.
  float outline = clamp( ( cover - 0.5 ) / max( fwidth( cover ), 0.02 ) + 0.5, 0.0, 1.0 );
  diffuseColor.a = isRound ? outline : mix( outline, cover, blend );
  if ( diffuseColor.a < 0.06 ) discard;
}
`;

/** Cards of a colour that glows (snowflakes of light over the street). */
const CUT_SHINE = /* glsl */ `
#ifdef USE_MAP
{
  vec4 props = texture2D( surfaceProps, vMapUv );
  if ( props.r == 0.0 && props.g > 0.0 ) totalEmissiveRadiance += diffuseColor.rgb * ( 7.0 * props.g * smoothstep( 0.0, 0.3, cityLit ) );
}
#endif
`;

/** How well the snow holds here: smooth noise over about half a metre, worked out per corner. */
const HOLD_PARS = /* glsl */ `
varying float vCutHold;
varying vec3 vCutWorld;
float cutHash( vec3 p ) {
  p = fract( p * 0.1031 );
  p += dot( p, p.zyx + 31.32 );
  return fract( ( p.x + p.y ) * p.z );
}
float cutNoise( vec3 p ) {
  vec3 i = floor( p ), f = fract( p );
  f = f * f * ( 3.0 - 2.0 * f );
  vec4 low = vec4( cutHash( i ), cutHash( i + vec3( 1, 0, 0 ) ), cutHash( i + vec3( 0, 1, 0 ) ), cutHash( i + vec3( 1, 1, 0 ) ) );
  vec4 high = vec4( cutHash( i + vec3( 0, 0, 1 ) ), cutHash( i + vec3( 1, 0, 1 ) ), cutHash( i + vec3( 0, 1, 1 ) ), cutHash( i + vec3( 1, 1, 1 ) ) );
  vec4 a = mix( low, high, f.z );
  vec2 b = mix( a.xy, a.zw, f.y );
  return mix( b.x, b.y, f.x );
}
`;

const HOLD_MAIN = /* glsl */ `
vCutHold = cutNoise( position * 2.1 + 40.0 );
mat4 cutModel = modelMatrix;
#ifdef USE_INSTANCING
  cutModel = modelMatrix * instanceMatrix;
#elif defined( USE_BATCHING )
  cutModel = modelMatrix * batchingMatrix;
#endif
vCutWorld = ( cutModel * vec4( position, 1.0 ) ).xyz;
`;

/** Anti-aliasing would look up the sheet just outside a card, in the neighbouring shape: keep it inside. */
const inside = (chunk: string): string => chunk.replace('varying vec2 vAlphaMapUv', 'centroid varying vec2 vAlphaMapUv');

/** Turn a material into the cut-out one, reading the sheet through UV set `channel`. */
function cutOut(material: MeshStandardMaterial, channel: number): MeshStandardMaterial {
  material.name = CUTOUT_MATERIAL;
  material.alphaMap = sheetOnChannel(channel);
  material.alphaTest = 0.5; // for the shadow pass; the visible edge is made in CUT
  material.alphaToCoverage = true;
  material.transparent = false;
  material.side = DoubleSide;
  followSwitches(material);
  material.customProgramCacheKey = () => 'snowlight-cutout-7';
  material.onBeforeCompile = (shader) => {
    nightfall(shader, 'vCutWorld');
    lamplit(shader, 'vCutWorld', 'cutSnowy');
    shaded(shader, 'vCutWorld');
    Object.assign(shader.uniforms, MOON_UNIFORMS, { cutSnow: { value: swatchColor('snow') }, surfaceProps: { value: surfaceTable() } });
    shader.vertexShader = shader.vertexShader
      .replace('#include <uv_pars_vertex>', inside(ShaderChunk.uv_pars_vertex))
      .replace('#include <common>', `#include <common>\n${HOLD_PARS}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${HOLD_MAIN}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <uv_pars_fragment>', inside(ShaderChunk.uv_pars_fragment))
      .replace('#include <common>', '#include <common>\nuniform vec3 cutSnow;\nuniform sampler2D surfaceProps;\nvarying float vCutHold;\nvarying vec3 vCutWorld;')
      .replace('#include <alphamap_fragment>', CUT)
      .replace('#include <alphatest_fragment>', '')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = cutNormal;')
      .replace('#include <emissivemap_fragment>', CUT_SHINE)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\nreflectedLight.indirectDiffuse *= mix( vec3( 1.0 ), ${SNOW_SHADE}, cutSnowy );`);
  };
  return material;
}

const made = new Map<string, MeshStandardMaterial>();

/**
 * Give every card under `root` its cut-out material. `restyle` may change the colour first (the clay view).
 * Cards share one material per GLB and UV set.
 */
export function applyCutouts(root: Object3D, restyle?: (material: MeshStandardMaterial) => MeshStandardMaterial): void {
  root.traverse((object) => {
    const mesh = object as Mesh;
    if (!mesh.isMesh) return;
    const swap = (material: Material): Material => {
      if (material.name !== CUTOUT_MATERIAL || !(material instanceof MeshStandardMaterial)) return material;
      const channel = maskChannel(mesh.geometry);
      const key = `${material.uuid}:${channel}:${restyle ? 1 : 0}`;
      let cut = made.get(key);
      if (!cut) {
        cut = cutOut(restyle ? restyle(material) : material.clone(), channel);
        made.set(key, cut);
      }
      return cut;
    };
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map(swap) : swap(mesh.material);
  });
}
