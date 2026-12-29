/**
 * The mirror (look step 8): what ice, open water and wet road show upside down.
 *
 * It is the `Reflector` of three.js, driven by hand: it draws the city once more, as seen from under the
 * mirror, at a part of the size, and for every other picture only. Only one height can be a mirror at a time (docs/PLAN.md): the water where
 * there is some in view, the road elsewhere. When that changes, the one picture fades out before the other
 * fades in. Shaders look into it with mirrorSees(), which also bends the view on ripples and blurs it on frost.
 */
import { LinearMipmapLinearFilter, Matrix4, PlaneGeometry, Vector3, Vector4, type IUniform, type PerspectiveCamera, type Scene, type Texture, type WebGLRenderer } from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { setSwitches } from '../world/switches';
import { LAYER, LIGHT } from './layers';

/** Seconds for one picture to fade out, and for the next to fade in. */
const FADE = 0.35;

const uniforms = {
  mirrorMap: { value: null } as IUniform<Texture | null>,
  mirrorMatrix: { value: new Matrix4() },
  /** The height of the mirror in metres, and how much of its picture shows (0 to 1). */
  mirrorPlane: { value: new Vector4(0, 0, 0, 0) },
};

export const MIRROR_UNIFORMS: Readonly<Record<string, IUniform>> = uniforms;

/** It needs nightSky() of night.ts. Without a mirror there is still the sky. */
export const MIRROR_PARS = /* glsl */ `
#if NIGHT > 0
#if MIRROR > 0
  uniform sampler2D mirrorMap;
  uniform mat4 mirrorMatrix;
  uniform vec4 mirrorPlane;
#endif

// What a mirror at a place shows in a direction. away: how far the mirrored things are, about; that decides
// how much a tilt of the surface shifts them. level: how blurred (0 sharp, every 1 more twice as wide).
vec3 mirrorSees( vec3 place, vec3 way, float away, float level ) {
  vec3 sky = nightSky( way );
  #if MIRROR > 0
    if ( mirrorPlane.y > 0.0 && abs( place.y - mirrorPlane.x ) < 0.12 ) {
      vec4 at = mirrorMatrix * vec4( place.x + way.x * away, mirrorPlane.x + way.y * away, place.z + way.z * away, 1.0 );
      return mix( sky, textureLod( mirrorMap, clamp( at.xy / at.w, vec2( 0.003 ), vec2( 0.997 ) ), level ).rgb, mirrorPlane.y );
    }
  #endif
  return sky;
}

// How far apart neighbouring pixels look in it, as such a level. With less blur, small lights would break
// up into dots. It compares pixels, so call it outside of branches.
float mirrorApart( vec3 place, vec3 way, float away ) {
  #if MIRROR > 0
    vec4 at = mirrorMatrix * vec4( place.x + way.x * away, mirrorPlane.x + way.y * away, place.z + way.z * away, 1.0 );
    vec2 spot = at.xy / at.w * vec2( textureSize( mirrorMap, 0 ) );
    vec2 dx = dFdx( spot ), dy = dFdy( spot );
    return 0.5 * log2( max( max( dot( dx, dx ), dot( dy, dy ) ), 1.0 ) );
  #else
    return 0.0;
  #endif
}

// The level at which looks into two directions, so many steps apart, melt into each other.
float mirrorBetween( vec3 place, vec3 one, vec3 two, float away, float steps ) {
  #if MIRROR > 0
    vec4 a = mirrorMatrix * vec4( place.x + one.x * away, mirrorPlane.x + one.y * away, place.z + one.z * away, 1.0 );
    vec4 b = mirrorMatrix * vec4( place.x + two.x * away, mirrorPlane.x + two.y * away, place.z + two.z * away, 1.0 );
    return log2( max( length( ( a.xy / a.w - b.xy / b.w ) * vec2( textureSize( mirrorMap, 0 ) ) ) / steps, 1.0 ) );
  #else
    return 0.0;
  #endif
}
#endif
`;

const ray = new Vector3();

/** How much of the picture is water: the share of 7 by 7 looks at the ground that end on some. */
export function waterInView(camera: PerspectiveCamera, level: number, wet: (x: number, z: number) => boolean): number {
  camera.updateMatrixWorld();
  const { position } = camera;
  let found = 0;
  for (let i = 0; i < 49; i += 1) {
    ray.set(((i % 7) - 3) / 3.4, (Math.floor(i / 7) - 3) / 3.4, 0.5).unproject(camera).sub(position);
    if (ray.y >= 0) continue;
    const far = (level - position.y) / ray.y;
    if (wet(position.x + far * ray.x, position.z + far * ray.z)) found += 1;
  }
  return found / 49;
}

export class Mirror {
  private readonly reflector = new Reflector(new PlaneGeometry(1, 1), { multisample: 4 });
  private share = 0;
  private width = 1;
  private height = 1;
  private shown = 1;
  private level: number | null = null;
  private next: number | null = null;
  private rests = true;

  constructor() {
    const { texture } = this.reflector.getRenderTarget();
    Object.assign(texture, { ...LIGHT, generateMipmaps: true, minFilter: LinearMipmapLinearFilter });
    uniforms.mirrorMap.value = texture;
    this.reflector.rotation.x = -Math.PI / 2;
  }

  /** `share`: its size against the picture's (from the quality preset). 0: no mirror. */
  setShare(share: number): void {
    this.share = share;
    setSwitches({ MIRROR: share > 0 ? 1 : 0 });
    this.fit();
  }

  /** The size of the whole picture, in pixels. */
  setSize(width: number, height: number): void {
    this.width = width;
    this.height = height;
    this.fit();
  }

  private fit(): void {
    if (this.share > 0) this.reflector.getRenderTarget().setSize(Math.ceil(this.width * this.share), Math.ceil(this.height * this.share));
  }

  /** Draw what it shows, before the picture itself. `wanted`: says which height should be a mirror now, or null for none. */
  render(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera, wanted: (camera: PerspectiveCamera) => number | null, dt: number): void {
    if (this.share <= 0) return;
    this.rests = !this.rests;
    if (!this.rests) this.next = wanted(camera);
    this.level ??= this.next;
    if (this.next !== this.level) {
      this.shown = Math.max(0, this.shown - dt / FADE);
      if (this.shown === 0) this.level = this.next;
    } else this.shown = Math.min(1, this.shown + dt / FADE);
    uniforms.mirrorPlane.value.set(this.level ?? 0, this.level === null ? 0 : this.shown * this.shown * (3 - 2 * this.shown), 0, 0);
    if (this.level === null || this.rests) return;

    const { reflector } = this;
    camera.updateMatrixWorld();
    reflector.position.set(camera.position.x, this.level, camera.position.z);
    reflector.updateMatrixWorld();
    reflector.getReflectionCamera(camera).layers.set(LAYER.solid);
    (reflector.onBeforeRender as any)(renderer, scene, camera);
    // three gives the matrix for places on the mirror itself; shaders want it for places in the city.
    const { textureMatrix } = (reflector.material as unknown as { uniforms: { textureMatrix: IUniform<Matrix4> } }).uniforms;
    uniforms.mirrorMatrix.value.copy(textureMatrix.value).multiply(reflector.matrixWorld.clone().invert());
  }

  dispose(): void {
    this.reflector.dispose();
    this.reflector.geometry.dispose();
  }
}
