/**
 * The banks that ploughs throw up along the kerbs (docs/SPEC.md 6): a strip along both sides of every street,
 * that rises as high as the map of the snow (snowMap.ts) says. Where it says nothing, the strip lies hidden
 * just under the road. surfaces.ts puts BANK_NORMAL and BANK_POINT into its vertex shader.
 */
import { BufferAttribute, BufferGeometry, InstancedMesh, MathUtils, Matrix4, MeshStandardMaterial, Vector3 } from 'three';
import { PAVED, ROAD, ROAD_LEVEL, STRIPS } from './layout';

/** Metres from the middle of the road, closest together where the bank rises from it. */
const ACROSS = [3, 3.25, 3.5, 3.7, 3.9, 4.1, 4.4, 4.9, 5.9] as const;
const ALONG = 140;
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
  vec2 bankAt = ( modelMatrix * instanceMatrix * vec4( position, 1.0 ) ).xz;
  const vec2 bankStep = vec2( 0.16, 0.0 );
  vec3 bankFaces = normalize( vec3(
    bankHeight( bankAt - bankStep.xy ) - bankHeight( bankAt + bankStep.xy ),
    2.0 * bankStep.x,
    bankHeight( bankAt - bankStep.yx ) - bankHeight( bankAt + bankStep.yx ) ) );
  objectNormal = bankFaces * mat3( instanceMatrix );
#endif
`;
export const BANK_POINT = /* glsl */ `
#if BANK > 0
  transformed.y += bankHeight( bankAt );
#endif
`;

export function makeBanks(): InstancedMesh {
  const points: number[] = [];
  const index: number[] = [];
  for (let i = 0; i <= ALONG; i += 1) {
    for (const across of ACROSS) points.push(i / ALONG - 0.5, 0, ROAD + 0.5 * PAVED - across);
  }
  const row = ACROSS.length;
  for (let i = 0; i < ALONG; i += 1) {
    for (let k = 0; k < row - 1; k += 1) {
      const a = i * row + k;
      index.push(a, a + row, a + 1, a + 1, a + row, a + row + 1);
    }
  }
  const shape = new BufferGeometry();
  shape.setAttribute('position', new BufferAttribute(new Float32Array(points), 3));
  shape.setAttribute('normal', new BufferAttribute(new Float32Array(points.map((_, i) => (i % 3 === 1 ? 1 : 0))), 3));
  shape.setIndex(index);
  const material = new MeshStandardMaterial({ name: 'M_Snow', roughness: 0.95, metalness: 0 });
  material.userData.bank = true;
  const mesh = new InstancedMesh(shape, material, STRIPS.length);
  mesh.name = 'Banks';
  mesh.frustumCulled = false; // they are all over the town
  STRIPS.forEach(({ x, z, turn, long }, i) => {
    mesh.setMatrixAt(i, new Matrix4().makeRotationY(MathUtils.degToRad(turn)).scale(new Vector3(long, 1, 1)).setPosition(x, ROAD_LEVEL - HIDDEN, z));
  });
  return mesh;
}
