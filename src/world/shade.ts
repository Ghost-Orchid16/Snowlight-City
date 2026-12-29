/**
 * Soft shade (look step 7, ambient occlusion): the light of the sky does not get everywhere.
 *
 * - Every model carries its own shade, worked out by the kit (blender/kit/shade.py) and stored in `_SHADE`:
 *   under cornices, in window reveals, between branches. Its second number says how much warm light falls
 *   there from the model's own lit windows, and from floodlights that shine up its walls.
 * - Every model also brings a small picture of the shade that it lays on the ground around it. They are
 *   put together once, on one map of the ground (`GroundShade`), so that things stand on the snow and do
 *   not float over it. That works on every quality level, also where nothing throws a shadow.
 * - Fine contact between things that touch comes on top on High (src/core/occlusion.ts).
 */
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  CustomBlending,
  DataTexture,
  InstancedMesh,
  LinearFilter,
  Matrix4,
  OneFactor,
  OneMinusSrcColorFactor,
  OrthographicCamera,
  RedFormat,
  Scene,
  ShaderMaterial,
  UnsignedByteType,
  Vector4,
  WebGLRenderTarget,
  type Object3D,
  type Texture,
  type WebGLProgramParametersWithUniforms,
  type WebGLRenderer,
} from 'three';
import paletteJson from '../../blender/palette.json';
import type { Placed } from './stock';

/** The picture that a model brings along (`ground` in its extras, written by kit/shade.py; Blender's x and y). */
interface GroundPicture {
  readonly x: number;
  readonly y: number;
  readonly cell: number;
  readonly wide: number;
  readonly deep: number;
  /** The value that stands for full shade. */
  readonly steps: number;
  readonly shade: string;
}

const nothing = new DataTexture(new Uint8Array([0]), 1, 1, RedFormat, UnsignedByteType);
nothing.needsUpdate = true;

const uniforms = {
  shadeGround: { value: nothing as Texture },
  /** Where the map of the ground lies: its corner (x, z), and one over its size. */
  shadeRect: { value: new Vector4(0, 0, 0, 0) },
  /** The light that comes through the windows onto what is right beside them. */
  shadeGlow: { value: new Color(0, 0, 0) },
};

const PARS = /* glsl */ `
varying vec2 vShade;
uniform sampler2D shadeGround;
uniform vec4 shadeRect;
uniform vec3 shadeGlow;

// The numbers of the model. Along the rim of a thin triangle they are read a little beside it, where they
// can be anything: dark or glaring dots would be left there.
vec2 shadeOwn() { return clamp( vShade, 0.0, 1.0 ); }

// How much of the sky's light gets to a place, from 0 to 1.
float shadeOpen( vec3 world, vec3 facing ) {
  float low = 1.0 - smoothstep( 0.0, 1.5, world.y );
  float ground = 0.0;
  if ( low > 0.0 ) ground = textureLod( shadeGround, ( world.xz + 0.3 * facing.xz - shadeRect.xy ) * shadeRect.zw, 0.0 ).r * low * mix( 0.45, 1.0, clamp( facing.y, 0.0, 1.0 ) );
  return ( 1.0 - 0.94 * shadeOwn().x ) * ( 1.0 - 0.9 * ground );
}

// What is left of it on a colour: light that bounces about in a corner takes on the colour of its walls, and snow keeps most of it.
vec3 shadeKeeps( float open, vec3 colour ) {
  colour = min( colour, vec3( 0.9 ) );
  return max( vec3( open ), ( ( open * ( 2.0404 * colour - 0.3324 ) - ( 4.7951 * colour - 0.6417 ) ) * open + 2.7552 * colour + 0.6903 ) * open );
}
`;

const LIGHT = (world: string): string => /* glsl */ `
#if SHADE > 0
{
  float open = shadeOpen( ${world}, inverseTransformDirection( normal, viewMatrix ) );
  reflectedLight.indirectDiffuse *= shadeKeeps( open, diffuseColor.rgb );
  reflectedLight.indirectSpecular *= open;
  reflectedLight.directDiffuse *= mix( 1.0, open, 0.3 ); // small dents that the moon's shadow map does not see
  reflectedLight.directSpecular *= open;
  reflectedLight.directDiffuse += diffuseColor.rgb * shadeGlow * shadeOwn().y; // from the lit windows right beside it
}
#endif
`;

const OWN_WORLD = /* glsl */ `
mat4 shadeModel = modelMatrix;
#ifdef USE_INSTANCING
  shadeModel = modelMatrix * instanceMatrix;
#elif defined( USE_BATCHING )
  shadeModel = modelMatrix * batchingMatrix;
#endif
vShadeWorld = ( shadeModel * vec4( position, 1.0 ) ).xyz;
`;

/** How much of the windows' light is on (0 to 1). */
export function setWindowGlow(amount: number): void {
  uniforms.shadeGlow.value.set(paletteJson.surfaces.light.home).multiplyScalar(1.5 * amount);
}

/** Put the soft shade into a material's shader. `world`: its name for the place that a pixel shows, if it has one. */
export function shaded(shader: WebGLProgramParametersWithUniforms, world?: string): void {
  Object.assign(shader.uniforms, uniforms);
  const own = world ? '' : 'varying vec3 vShadeWorld;\n';
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>\nattribute vec2 _shade;\nvarying vec2 vShade;\n${own}`)
    .replace('#include <begin_vertex>', `#include <begin_vertex>\nvShade = _shade; // models without it read (0, 0)\n${world ? '' : OWN_WORLD}`);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>\n${own}${PARS}`)
    .replace('#include <aomap_fragment>', `${LIGHT(world ?? 'vShadeWorld')}\n#include <aomap_fragment>`)
    .replace('#include <dithering_fragment>', '#include <dithering_fragment>\n#if SHADE == 2\n  gl_FragColor.rgb = vec3( 1.0 - shadeOwn().x, vec2( 1.0 - shadeOwn().x ) * ( 1.0 - shadeOwn().y ) ); // `?shade`: the baked numbers alone\n#endif');
}

/** The pictures of the ground are laid over each other: what one leaves open, the next may still hide. */
function stamp(picture: GroundPicture, places: readonly Matrix4[]): InstancedMesh {
  const bytes = Uint8Array.from(atob(picture.shade), (c) => Math.min(255, Math.round((c.charCodeAt(0) * 255) / picture.steps)));
  const texture = new DataTexture(bytes, picture.wide, picture.deep, RedFormat, UnsignedByteType);
  texture.minFilter = LinearFilter;
  texture.magFilter = LinearFilter;
  texture.unpackAlignment = 1;
  texture.needsUpdate = true;
  const [x0, x1] = [picture.x, picture.x + picture.wide * picture.cell];
  const [z0, z1] = [-picture.y, -(picture.y + picture.deep * picture.cell)]; // Blender's y runs away from the viewer
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array([x0, 0, z0, x1, 0, z0, x1, 0, z1, x0, 0, z1]), 3));
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), 2));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  const material = new ShaderMaterial({
    uniforms: { picture: { value: texture }, shadeRect: uniforms.shadeRect },
    vertexShader: /* glsl */ `
      uniform vec4 shadeRect;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec4 at = instanceMatrix * vec4( position, 1.0 );
        gl_Position = vec4( ( at.xz - shadeRect.xy ) * shadeRect.zw * 2.0 - 1.0, 0.0, 1.0 );
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D picture;
      varying vec2 vUv;
      void main() { gl_FragColor = vec4( texture2D( picture, vUv ).r ); }`,
    blending: CustomBlending,
    blendSrc: OneFactor,
    blendDst: OneMinusSrcColorFactor,
    depthTest: false,
    depthWrite: false,
    side: 2,
  });
  const mesh = new InstancedMesh(geometry, material, places.length);
  places.forEach((matrix, i) => mesh.setMatrixAt(i, matrix));
  mesh.frustumCulled = false;
  mesh.addEventListener('dispose', () => {
    texture.dispose();
    geometry.dispose();
    material.dispose();
  });
  return mesh;
}

/** Draw the map of the ground's shade for everything that stands on `rect` (x, z, width, depth). */
export function layGroundShade(renderer: WebGLRenderer, placed: readonly Placed[], rect: readonly [number, number, number, number]): void {
  const [x, z, wide, deep] = rect;
  const fine = Math.min(10, Math.min(4096, renderer.capabilities.maxTextureSize) / Math.max(wide, deep)); // texels to a metre
  const target = new WebGLRenderTarget(Math.ceil(wide * fine), Math.ceil(deep * fine), { format: RedFormat, type: UnsignedByteType, depthBuffer: false });
  target.texture.name = 'GroundShade';
  target.scissor.set(1, 1, target.width - 2, target.height - 2); // no shade on its rim: that is what all the land beyond it gets
  target.scissorTest = true;
  uniforms.shadeRect.value.set(x, z, 1 / wide, 1 / deep);

  const pictures = new Map<Object3D, { picture: GroundPicture; places: Matrix4[] }>();
  for (const { model, matrix } of placed) {
    model.updateMatrixWorld(true);
    model.traverse((object) => {
      const picture = object.userData.ground as GroundPicture | undefined;
      if (!picture) return;
      const places = pictures.get(object)?.places ?? [];
      places.push(new Matrix4().multiplyMatrices(matrix, object.matrixWorld));
      pictures.set(object, { picture, places });
    });
  }
  const scene = new Scene();
  for (const { picture, places } of pictures.values()) scene.add(stamp(picture, places));
  const before = renderer.getRenderTarget();
  renderer.setRenderTarget(target);
  renderer.render(scene, new OrthographicCamera());
  renderer.setRenderTarget(before);
  scene.traverse((object) => (object as InstancedMesh).dispose?.());
  if (uniforms.shadeGround.value !== nothing) uniforms.shadeGround.value.dispose();
  uniforms.shadeGround.value = target.texture;
}
