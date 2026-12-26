/**
 * The banks that ploughs throw up along the kerbs (docs/SPEC.md 6): a strip along both sides of every street,
 * that rises as high as the map of the snow (snowMap.ts) says. Where it says nothing, the strip lies hidden
 * just under the road. surfaces.ts puts BANK_NORMAL and BANK_POINT into its vertex shader.
 */
import { BufferAttribute, BufferGeometry, MathUtils, Matrix4, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import { PAVED, ROAD, ROAD_LEVEL, STRIPS } from './layout';
import { Stock, type Kind } from './stock';

/** Metres from the middle of the road, closest together where the bank rises from it, and steps along it: near by, and from further off. */
const SHAPES = [
  { across: [3, 3.25, 3.5, 3.7, 3.9, 4.1, 4.4, 4.9, 5.9], along: 140 },
  { across: [3, 3.5, 4, 4.6, 5.9], along: 56 },
  { across: [3, 4, 5.9], along: 14 },
] as const;
/** Metres from the camera where the next of them begins. */
const REACH = [130, 280, Infinity] as const;
const HIDDEN = 0.03;

export const BANK_PARS = /* glsl */ `
#if BANK > 0
// Metres. Ploughed snow lies in clods, none finer than the strip can show: single points would stick out of it.
float bankHeight( vec2 at ) {
  vec4 heaps = textureLod( surfSheet, at / 7.3, 3.5 ) - 0.5, clods = textureLod( surfSheet, at / 2.6, 5.0 ) - 0.5;
  float high = snowOnGround( at ).b;
  return smoothstep( 0.0, 1.0, high ) * ( 0.78 + 1.2 * heaps.r + 0.9 * clods.r );
}
#endif
`;

/** The strips are turned and stretched, but the bank is a shape in the world. */
export const BANK_NORMAL = /* glsl */ `
#if BANK > 0
  vec2 bankAt = ( modelMatrix * batchingMatrix * vec4( position, 1.0 ) ).xz;
  const vec2 bankStep = vec2( 0.16, 0.0 );
  vec3 bankFaces = normalize( vec3(
    bankHeight( bankAt - bankStep.xy ) - bankHeight( bankAt + bankStep.xy ),
    2.0 * bankStep.x,
    bankHeight( bankAt - bankStep.yx ) - bankHeight( bankAt + bankStep.yx ) ) );
  objectNormal = bankFaces * mat3( batchingMatrix );
#endif
`;
export const BANK_POINT = /* glsl */ `
#if BANK > 0
  transformed.y += bankHeight( bankAt );
#endif
`;

/** One strip, a metre long: it is stretched to the length of its street. */
function shape({ across, along }: (typeof SHAPES)[number]): BufferGeometry {
  const points: number[] = [];
  const index: number[] = [];
  const row = across.length;
  for (let i = 0; i <= along; i += 1) {
    for (const far of across) points.push(i / along - 0.5, 0, ROAD + 0.5 * PAVED - far);
    if (i === along) continue;
    for (let a = i * row; a < (i + 1) * row - 1; a += 1) index.push(a, a + row, a + 1, a + 1, a + row, a + row + 1);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(points), 3));
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(points.map((_, i) => (i % 3 === 1 ? 1 : 0))), 3));
  geometry.setIndex(index);
  return geometry;
}

export function makeBanks(): Stock {
  const material = new MeshStandardMaterial({ name: 'M_Snow', roughness: 0.95, metalness: 0 });
  material.userData.bank = true;
  const kind: Kind = { looks: SHAPES.map((one) => new Mesh(shape(one), material)), reach: REACH, flat: true };
  const stock = new Stock('Banks', STRIPS.map(({ x, z, turn, long }) => ({ kind, matrix: new Matrix4().makeRotationY(MathUtils.degToRad(turn)).scale(new Vector3(long, 1, 1)).setPosition(x, ROAD_LEVEL - HIDDEN, z) })));
  stock.shelve([0, 1, 2]);
  return stock;
}
