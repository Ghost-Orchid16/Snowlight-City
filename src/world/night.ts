/**
 * The winter night over the city: the moon, the faint blue light of the sky, the haze and the backdrop.
 *
 * Haze has two parts. A low mist lies on the streets and thins out upwards; it drifts in patches. And
 * what lies far behind the place that the camera looks at fades into the sky, so that the haze looks the
 * same however far the player zooms out. Every material of the city takes both from `NIGHT_PARS`.
 */
import { BufferAttribute, BufferGeometry, Color, DirectionalLight, HemisphereLight, Mesh, ShaderMaterial, Vector3, Vector4, type IUniform, type Scene, type Texture, type WebGLProgramParametersWithUniforms } from 'three';
import type { QualityPreset } from '../config/quality';
import { GRAIN, LAYER } from '../core/layers';
import { Moon } from './moon';
import { noiseSheet, SHEET_PARS } from './noiseSheet';
import { setSwitches } from './switches';
import { windRun } from './wind';

/** From the city to the moon: low in the sky on the left, so that shadows run long across the snow. */
export const MOON_WAY = new Vector3(-0.72, 0.6, 0.36).normalize();

const uniforms = {
  surfSheet: { value: null } as IUniform<Texture | null>,
  /** The low mist: where it lies, one over how high it reaches, how dense it is, and how far it has drifted. */
  nightMist: { value: new Vector4(0, 1 / 2.6, 0.018, 0) },
  /** The far haze: where it begins, and one over how far it takes to swallow things (metres). */
  nightFar: { value: new Vector4(1e6, 1 / 120, 0, 0) },
  nightHaze: { value: new Color(0.0155, 0.0255, 0.0515) },
  nightLow: { value: new Color(0.0092, 0.0146, 0.0318) },
  nightHigh: { value: new Color(0.0026, 0.0041, 0.0098) },
  nightMoon: { value: MOON_WAY },
};

/** Every material that is seen at night needs these (in onBeforeCompile). */
export const NIGHT_UNIFORMS: Readonly<Record<string, IUniform>> = uniforms;

export const NIGHT_PARS = /* glsl */ `
${SHEET_PARS}
uniform vec4 nightMist;
uniform vec4 nightFar;
uniform vec3 nightHaze;
uniform vec3 nightLow; // the sky just over the roofs
uniform vec3 nightHigh; // and up above
uniform vec3 nightMoon;

vec3 nightSky( vec3 way ) {
  float glow = max( dot( way, nightMoon ), 0.0 );
  return mix( nightLow, nightHigh, smoothstep( - 0.12, 0.5, way.y ) ) * ( 1.0 + 1.6 * glow * glow * glow );
}

// How much of a light gets through the haze that lies far behind the place in view.
float nightClear( float far ) {
  float deep = max( far - nightFar.x, 0.0 ) * nightFar.y;
  return exp( - deep * deep );
}

// What the air does to a colour on its way from a place in the city to the camera. (The mirror's camera is
// under the water, as far below it as the real one is above: its way through the mist is as long.)
vec3 nightAir( vec3 colour, vec3 world ) {
  vec3 ray = world - cameraPosition;
  float far = length( ray );
  float top = abs( cameraPosition.y - nightMist.x ) * nightMist.y, foot = max( world.y - nightMist.x, 0.0 ) * nightMist.y;
  float drop = top - foot;
  float mist = nightMist.z * far * ( abs( drop ) > 1e-3 ? ( exp( - foot ) - exp( - top ) ) / drop : exp( - foot ) );
  if ( mist > 0.002 ) { // on the roofs it is too thin to be seen
    vec2 drift = vec2( 0.8, - 0.6 ) * nightMist.w; // with the wind
    float patches = textureLod( surfSheet, world.xz / 47.0 - drift / 47.0, 2.0 ).r + textureLod( surfSheet, world.zx / 19.0 + drift / 31.0, 2.0 ).b;
    mist *= clamp( 2.6 * patches - 1.6, 0.25, 2.2 );
  }
  colour = mix( colour, nightHaze, 1.0 - exp( - mist ) );
  return mix( nightSky( ray / far ), colour, nightClear( far ) );
}
`;

/** Put the night into a material's shader. `world`: its name for the place in the city that a pixel shows. */
export function nightfall(shader: WebGLProgramParametersWithUniforms, world: string): void {
  Object.assign(shader.uniforms, uniforms);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>\n#if NIGHT > 0\n${NIGHT_PARS}${GRAIN}\n#endif`)
    .replace('#include <tonemapping_fragment>', `#if NIGHT > 0\n  gl_FragColor.rgb = lightGrain( nightAir( max( gl_FragColor.rgb, 0.0 ), ${world} ) );\n#endif\n#include <tonemapping_fragment>`)
    .replace('#include <fog_fragment>', '');
}

/** The sky, drawn behind everything, with the moon in it: larger than a real one, as in a picture book, and with a soft corona. */
function backdrop(): Mesh {
  const geometry = new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const material = new ShaderMaterial({
    name: 'NightSky',
    uniforms,
    vertexShader: /* glsl */ `
      varying vec3 way;
      void main() {
        vec4 at = inverse( projectionMatrix ) * vec4( position.xy, 1.0, 1.0 );
        way = mat3( transpose( viewMatrix ) ) * ( at.xyz / at.w );
        gl_Position = vec4( position.xy, 1.0, 1.0 );
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 way;
      ${NIGHT_PARS}
      ${GRAIN}
      void main() {
        vec3 to = normalize( way );
        vec3 sky = nightSky( to );
        float off = length( to - nightMoon ) / 0.032, px = fwidth( off ); // 1 at the rim of the moon
        if ( off < 24.0 ) {
          vec3 across = normalize( cross( vec3( 0.0, 1.0, 0.0 ), nightMoon ) );
          vec2 at = vec2( dot( to, across ), dot( to, cross( nightMoon, across ) ) ) / 0.032;
          float seas = textureLod( surfSheet, 0.09 * at + 0.37, 3.0 ).r + 0.5 * textureLod( surfSheet, 0.21 * at.yx + 0.6, 2.5 ).b;
          vec3 face = vec3( 0.92, 0.97, 1.0 ) * mix( 1.05, 2.0, smoothstep( 0.55, 0.95, seas ) ) * ( 1.0 - 0.25 * off * off );
          sky += vec3( 0.045, 0.066, 0.108 ) * ( exp( - 0.75 * max( off - 1.0, 0.0 ) ) + 0.35 * exp( - 0.16 * off ) - 0.0075 );
          sky = mix( sky, face, 1.0 - smoothstep( 1.0 - px, 1.0, off ) );
        }
        gl_FragColor = vec4( lightGrain( sky ), 1.0 );
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    depthTest: false,
    depthWrite: false,
  });
  const mesh = new Mesh(geometry, material);
  mesh.name = 'NightSky';
  mesh.renderOrder = -1000;
  mesh.frustumCulled = false;
  return mesh;
}

export class Night {
  readonly moon: Moon;

  constructor(scene: Scene) {
    uniforms.surfSheet.value = noiseSheet();
    setSwitches({ NIGHT: 1 });
    this.moon = new Moon(new DirectionalLight(new Color(0.55, 0.74, 1), 0.86), MOON_WAY);
    const sky = new HemisphereLight(new Color(0.36, 0.56, 1), new Color(0.2, 0.27, 0.48), 0.27);
    // Nothing in the air takes their light. But without them there three.js would look for all shaders anew, twice in every picture.
    for (const light of [this.moon.light, sky]) light.layers.enable(LAYER.air);
    scene.add(this.moon.light, this.moon.light.target, sky);
    scene.add(backdrop());
    scene.background = null;
    scene.fog = null;
  }

  applyPreset(preset: QualityPreset): void {
    this.moon.applyPreset(preset);
  }

  /** `focus`: how far away the place is that the camera looks at. `elapsed`: seconds. */
  update(focus: number, elapsed: number): void {
    uniforms.nightFar.value.set(focus * 1.05 + 6, 1 / (40 + 0.9 * focus), 0, 0);
    uniforms.nightMist.value.w = windRun(elapsed) % 7285; // both of its pictures come round together (5 times 47 times 31 metres)
  }
}
