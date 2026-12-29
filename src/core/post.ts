/**
 * From the drawn city to the picture on the screen (docs/SPEC.md 4). In this order:
 *
 * 1. The city, in linear light and without an upper limit, with four samples to a pixel (the cut-out twigs
 *    and railings need them for smooth edges). LIGHT says how it is stored: half as large as usual.
 * 2. The fine contact shade on it (occlusion.ts, High only), then mist and the light in it (world/veil.ts),
 *    and then what flies through the air (layers.ts).
 * 3. The lens: a glow round what is brighter than snow can be, and the tilted focus (tiltShift.ts).
 * 4. The look of the photograph (grade.ts).
 */
import { BlendFunction, BloomEffect, EffectComposer, EffectPass, Pass } from 'postprocessing';
import { DepthTexture, FloatType, HalfFloatType, MathUtils, ShaderMaterial, WebGLRenderTarget, type Object3D, type PerspectiveCamera, type Scene, type Texture, type WebGLRenderer } from 'three';
import { compile } from './compile';
import { drawFull, prepareFull } from './fullScreen';
import { Grade } from './grade';
import { AIR_UNIFORMS, LAYER, LIGHT } from './layers';
import { DEPTH_PARS, lensOf, Occlusion, OCCLUSION_PARS } from './occlusion';
import { TiltShift } from './tiltShift';

/** What the air itself shows (src/world/veil.ts): its light, and in alpha how much it lets through, drawn at a part of the size. */
export interface AirVeil {
  readonly texture: Texture;
  /** One of its texels stands for so many pixels each way. 0: there is none. */
  readonly step: number;
  readonly shaders: readonly ShaderMaterial[];
  setSize(width: number, height: number): void;
  /** Runs when the depth of the city is known (AIR_UNIFORMS). */
  render(renderer: WebGLRenderer, eye: PerspectiveCamera): void;
}

const AIR = /* glsl */ `
${DEPTH_PARS}
${OCCLUSION_PARS}
uniform sampler2D picture;
varying vec2 vUv;

#if VEIL > 0
  uniform sampler2D veilMap;
  // The four texels round a pixel, but hardly those that look at something nearer or further away.
  vec4 veilSeen( ivec2 at, float metres ) {
    ivec2 last = textureSize( veilMap, 0 ) - 1, end = textureSize( depthMap, 0 ) - 1;
    vec2 to = vec2( at - VEIL / 2 ) / float( VEIL );
    ivec2 base = ivec2( floor( to ) );
    vec2 f = to - vec2( base );
    vec4 sum = vec4( 0.0 );
    float weight = 0.0;
    for ( int i = 0; i < 4; i ++ ) {
      ivec2 step_ = ivec2( i & 1, i >> 1 ), texel = clamp( base + step_, ivec2( 0 ), last );
      float there = depthMetres( texelFetch( depthMap, min( texel * VEIL + VEIL / 2, end ), 0 ).r );
      vec2 near = mix( 1.0 - f, f, vec2( step_ ) );
      float w = near.x * near.y * exp( - abs( there - metres ) / ( 0.006 * metres + 0.05 ) ) + 1e-4;
      sum += w * texelFetch( veilMap, texel, 0 );
      weight += w;
    }
    return sum / weight;
  }
#endif

void main() {
  float metres = depthMetres( texelFetch( depthMap, ivec2( gl_FragCoord.xy ), 0 ).r );
  vec3 colour = texelFetch( picture, ivec2( gl_FragCoord.xy ), 0 ).rgb;
  #if CONTACT > 0
    float open = occlusionOpen( vUv, metres );
    float bright = dot( colour, vec3( 0.2126, 0.7152, 0.0722 ) );
    // Less of it where moon or lamps shine, and none on what gives light itself.
    colour *= mix( 1.0, open, mix( 0.95, 0.5, smoothstep( 0.03, 0.4, bright ) ) * ( 1.0 - smoothstep( 0.9, 1.3, bright ) ) );
  #endif
  #if VEIL > 0
    vec4 veil = veilSeen( ivec2( gl_FragCoord.xy ), metres );
    colour = colour * veil.a + veil.rgb;
  #endif
  #if CONTACT == 2
    colour = vec3( 0.5 * open * open );
  #endif
  #if VEIL > 0 && defined( VEIL_ALONE )
    colour = 4.0 * veil.rgb;
  #endif
  gl_FragColor = vec4( colour, 1.0 );
}`;

/** The solid city, and everything between it and the lens. */
class CityPass extends Pass {
  readonly solid = new WebGLRenderTarget(1, 1, { ...LIGHT, samples: 4, depthTexture: new DepthTexture(1, 1, FloatType) });
  private readonly occlusion = new Occlusion();
  private readonly material = new ShaderMaterial({
    name: 'Air',
    fragmentShader: AIR,
    defines: { CONTACT: 0, VEIL: 0 },
    uniforms: { ...AIR_UNIFORMS, picture: { value: null }, occlusionMap: { value: this.occlusion.texture }, veilMap: { value: null } },
  });
  private contact = false;
  private tall = 1;
  private veil: AirVeil | null = null;

  constructor(private readonly city: Scene, private readonly eye: PerspectiveCamera) {
    super('CityPass');
    this.solid.texture.name = 'City';
    AIR_UNIFORMS.depthMap.value = this.solid.depthTexture;
    this.material.uniforms.picture!.value = this.solid.texture;
  }

  /** `alone`: show nothing but the shade (?contact). */
  setContact(on: boolean, alone: boolean): void {
    this.contact = on;
    this.material.defines.CONTACT = on ? (alone ? 2 : 1) : 0;
    this.material.needsUpdate = true;
  }

  /** The mist and the light in it. */
  setVeil(veil: AirVeil, alone: boolean): void {
    this.veil = veil;
    if (alone) this.material.defines.VEIL_ALONE = 1;
    this.material.needsUpdate = true;
  }

  /** How coarse the veil is changes with the quality. */
  private fit(): void {
    const step = this.veil?.step ?? 0;
    if (this.material.defines.VEIL === step) return;
    this.material.defines.VEIL = step;
    this.material.needsUpdate = true;
  }

  get shaders(): ShaderMaterial[] {
    this.fit();
    return [...(this.veil?.shaders ?? []), this.material];
  }

  override setSize(width: number, height: number): void {
    this.tall = height;
    this.solid.setSize(width, height);
    this.occlusion.setSize(width, height);
    this.veil?.setSize(width, height);
  }

  override render(renderer: WebGLRenderer, _from: WebGLRenderTarget, to: WebGLRenderTarget | null): void {
    const { eye } = this;
    renderer.setRenderTarget(this.solid);
    renderer.clear();
    renderer.render(this.city, eye);
    lensOf(eye, AIR_UNIFORMS.depthLens.value);
    if (this.contact) this.occlusion.render(renderer, AIR_UNIFORMS.depthMap.value!, eye, this.tall);
    if (this.veil && this.veil.step > 0) {
      this.veil.render(renderer, eye);
      this.material.uniforms.veilMap!.value = this.veil.texture;
    }
    this.fit();
    drawFull(renderer, this.material, to);
    // Now the air itself, straight onto that picture.
    const { autoClear, shadowMap } = renderer;
    const { mask } = eye.layers;
    const { autoUpdate } = shadowMap;
    renderer.autoClear = false;
    shadowMap.autoUpdate = false;
    eye.layers.set(LAYER.air);
    renderer.setRenderTarget(to);
    renderer.render(this.city, eye);
    eye.layers.mask = mask;
    shadowMap.autoUpdate = autoUpdate;
    renderer.autoClear = autoClear;
  }

  override dispose(): void {
    this.solid.dispose();
    this.occlusion.dispose();
    this.material.dispose();
    super.dispose();
  }
}

export class Post {
  private readonly composer: EffectComposer;
  private readonly city: CityPass;
  private readonly tilt = new TiltShift();
  /** Snow under a lamp stays below the threshold: only what gives light itself is brighter. */
  private readonly bloom = new BloomEffect({ blendFunction: BlendFunction.ADD, mipmapBlur: true, luminanceThreshold: 1.25, luminanceSmoothing: 1.4, intensity: 0.62, radius: 0.72, levels: 7 });
  private readonly look: EffectPass;

  /** `tilt`, `bloom`: with that part of the lens. */
  constructor(private readonly renderer: WebGLRenderer, private readonly scene: Scene, private readonly camera: PerspectiveCamera, { tilt, bloom }: { tilt: boolean; bloom: boolean }) {
    this.composer = new EffectComposer(renderer, { depthBuffer: false, frameBufferType: HalfFloatType }); // only full-screen pictures go in there
    this.city = new CityPass(scene, camera);
    camera.layers.enable(LAYER.water);
    this.composer.addPass(this.city);
    this.bloom.luminancePass.resolution.scale = 0.5;
    this.look = new EffectPass(camera, ...(tilt ? [this.tilt] : []), ...(bloom ? [this.bloom] : []), new Grade());
    this.look.dithering = true;
    this.composer.addPass(this.look);
  }

  /** The fine contact shade. `alone`: show nothing but that (?contact). */
  setContact(on: boolean, alone: boolean): void {
    this.city.setContact(on || alone, alone);
  }

  /** Hang mist, and the light in it, between the city and the lens. `alone`: show nothing but that, four times as bright (?veil). */
  hang(veil: AirVeil, alone = false): void {
    this.city.setVeil(veil, alone);
  }

  /** `focus`: how far away the place is that the camera looks at, in metres. */
  setFocus(focus: number): void {
    this.tilt.setView(2 * focus * Math.tan(MathUtils.degToRad(this.camera.fov / 2)));
  }

  setSize(width: number, height: number): void {
    this.composer.setSize(width, height, false);
  }

  /** Have the shaders of all things under `root` made before they are drawn (compile.ts). They are lit like the city. `ready`: hears how many there are of all (0 to 1). */
  async compile(root: Object3D, ready?: (share: number) => void): Promise<void> {
    const programs = this.renderer.info.programs as unknown as readonly { isReady(): boolean }[];
    const watch = window.setInterval(() => ready?.(programs.filter((program) => program.isReady()).length / programs.length), 100);
    await compile(this.renderer, root, this.camera, this.city.solid, this.scene);
    window.clearInterval(watch);
  }

  /** And those of the air and the lens. */
  async prepare(): Promise<void> {
    const bright = this.bloom.luminancePass.fullscreenMaterial as ShaderMaterial;
    await Promise.all([prepareFull(this.renderer, [...this.city.shaders, ...this.tilt.shaders, bright]), prepareFull(this.renderer, [this.look.fullscreenMaterial as ShaderMaterial], null)]);
  }

  render(dt: number): void {
    this.composer.render(dt);
  }

  dispose(): void {
    this.composer.dispose();
  }
}
