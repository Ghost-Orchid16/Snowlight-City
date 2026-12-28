/**
 * Fine contact shade (look step 7), High only: where things that are not one model nearly touch, such as
 * boots on snow, a bench against a wall, or a fence in a drift. The kit's own shade (src/world/shade.ts)
 * knows nothing of a model's neighbours.
 *
 * It is worked out from the depth of the picture, at half its size: from every pixel, how far does the
 * view rise on either side along two lines ("ground-truth ambient occlusion", Jimenez et al. 2016)? Then
 * it is smoothed, but never across an edge.
 */
import { HalfFloatType, NearestFilter, RGFormat, ShaderMaterial, Vector2, Vector4, WebGLRenderTarget, type PerspectiveCamera, type Texture, type WebGLRenderer } from 'three';
import { drawFull } from './fullScreen';

/** How far away things may be to shade each other, in metres, and at most how many pixels of the half-size picture that is. */
const REACH = 0.7;
const MOST_PIXELS = 48;

/** Reads the depth of the picture: metres from the camera, and places in the camera's space. */
export const DEPTH_PARS = /* glsl */ `
uniform highp sampler2D depthMap;
uniform vec4 depthLens; // one over the lens (x, y), then the two numbers that turn stored depth into metres

float depthMetres( float stored ) { return depthLens.w / ( stored * 2.0 - 1.0 + depthLens.z ); }
vec3 depthPlace( vec2 uv, float metres ) { return vec3( ( uv * 2.0 - 1.0 ) * depthLens.xy, - 1.0 ) * metres; }
`;

/** The numbers for `depthLens`. */
export function lensOf(camera: PerspectiveCamera, into: Vector4): Vector4 {
  const e = camera.projectionMatrix.elements;
  return into.set(1 / e[0]!, 1 / e[5]!, e[10]!, e[14]!);
}

const LOOK = /* glsl */ `
precision highp float;
${DEPTH_PARS}
uniform vec2 fullTexel;
uniform float pixelsPerMetre; // at one metre from the camera, on the full picture
varying vec2 vUv;

vec3 placeAt( vec2 uv ) { return depthPlace( uv, depthMetres( textureLod( depthMap, uv, 0.0 ).r ) ); }
float arc( float h, float n, float cosN, float sinN ) { return cosN + 2.0 * h * sinN - cos( 2.0 * h - n ); }

void main() {
  ivec2 at = ivec2( gl_FragCoord.xy ) * 2;
  vec2 uv = ( vec2( at ) + 0.5 ) * fullTexel;
  float metres = depthMetres( texelFetch( depthMap, at, 0 ).r );
  gl_FragColor = vec4( 1.0, metres, 0.0, 1.0 );
  if ( metres > 220.0 ) return;
  vec3 here = depthPlace( uv, metres );

  // Which way the surface faces, from the nearer neighbour on either side.
  vec3 l = here - placeAt( uv - vec2( fullTexel.x, 0.0 ) ), r = placeAt( uv + vec2( fullTexel.x, 0.0 ) ) - here;
  vec3 d = here - placeAt( uv - vec2( 0.0, fullTexel.y ) ), u = placeAt( uv + vec2( 0.0, fullTexel.y ) ) - here;
  vec3 facing = normalize( cross( abs( l.z ) < abs( r.z ) ? l : r, abs( d.z ) < abs( u.z ) ? d : u ) );
  here *= 0.9996; // a hair towards the camera, so that a flat wall does not shade itself
  vec3 view = normalize( - here );

  float reach = min( ${REACH.toFixed(2)} * pixelsPerMetre / metres, ${(2 * MOST_PIXELS).toFixed(1)} );
  if ( reach < 2.0 ) return;
  float far = reach * metres / pixelsPerMetre; // in metres again
  // A pattern of 4 by 4 pixels, which the smoothing evens out.
  ivec2 cell = ivec2( gl_FragCoord.xy ) & 3;
  float turn = ( float( ( cell.x + ( cell.y << 1 ) ) & 3 ) + 0.5 * float( cell.y & 1 ) ) / 4.0;
  float start = fract( float( cell.x * 5 + cell.y * 7 ) / 16.0 + 0.03 );

  float open = 0.0;
  for ( int slice = 0; slice < 2; slice ++ ) {
    float phi = ( float( slice ) + turn ) * 1.5707963;
    vec2 way = vec2( cos( phi ), sin( phi ) );
    vec3 along = vec3( way, 0.0 );
    vec3 side = normalize( cross( along, view ) );
    vec3 ahead = along - dot( along, view ) * view;
    vec3 flat_ = facing - side * dot( facing, side );
    float share = max( length( flat_ ), 1e-4 );
    float cosN = clamp( dot( flat_, view ) / share, 0.0, 1.0 );
    float n = sign( dot( ahead, flat_ ) ) * acos( cosN );
    float sinN = sin( n );
    vec2 low = vec2( cos( n + 1.5707963 ), cos( n - 1.5707963 ) );
    vec2 horizon = low;
    for ( int i = 0; i < 4; i ++ ) {
      float s = ( float( i ) + start ) / 4.0;
      vec2 off = way * ( s * s * reach + 1.5 ) * fullTexel;
      vec3 a = placeAt( uv + off ) - here, b = placeAt( uv - off ) - here;
      vec2 gone = vec2( length( a ), length( b ) );
      vec2 seen = vec2( dot( a, view ), dot( b, view ) ) / gone;
      horizon = max( horizon, mix( low, seen, clamp( ( far - gone ) / ( 0.6 * far ), 0.0, 1.0 ) ) );
    }
    vec2 h = vec2( - acos( clamp( horizon.y, - 1.0, 1.0 ) ), acos( clamp( horizon.x, - 1.0, 1.0 ) ) );
    open += mix( share, 1.0, 0.05 ) * 0.25 * ( arc( h.x, n, cosN, sinN ) + arc( h.y, n, cosN, sinN ) );
  }
  gl_FragColor.r = clamp( open * 0.5, 0.0, 1.0 );
}`;

const SMOOTH = /* glsl */ `
uniform sampler2D rough;
uniform vec2 way;
varying vec2 vUv;
void main() {
  ivec2 at = ivec2( gl_FragCoord.xy ), last = textureSize( rough, 0 ) - 1;
  vec2 here = texelFetch( rough, at, 0 ).rg;
  vec2 before = texelFetch( rough, clamp( at - ivec2( way ), ivec2( 0 ), last ), 0 ).rg, after = texelFetch( rough, clamp( at + ivec2( way ), ivec2( 0 ), last ), 0 ).rg;
  float slope = abs( after.g - here.g ) < abs( here.g - before.g ) ? after.g - here.g : here.g - before.g; // the surface may run away from the camera
  float sum = here.r, weight = 1.0;
  for ( int i = - 2; i <= 2; i ++ ) {
    if ( i == 0 ) continue;
    vec2 other = texelFetch( rough, clamp( at + i * ivec2( way ), ivec2( 0 ), last ), 0 ).rg;
    float same = ( abs( i ) == 2 ? 0.5 : 1.0 ) * clamp( 1.0 - abs( other.g - here.g - slope * float( i ) ) / ( 0.0025 * here.g + 0.04 ), 0.0, 1.0 ); // the ends count half: together four pixels, one pattern
    sum += same * other.r;
    weight += same;
  }
  gl_FragColor = vec4( sum / weight, here.g, 0.0, 1.0 );
}`;

/** For the pass that puts it on the picture: how open the place of a pixel is, taken from the four nearest texels on the same surface. */
export const OCCLUSION_PARS = /* glsl */ `
uniform sampler2D occlusionMap;
float occlusionOpen( vec2 uv, float metres ) {
  vec2 size = vec2( textureSize( occlusionMap, 0 ) );
  vec2 at = uv * size - 0.25; // a texel holds the lower left one of its four pixels
  ivec2 base = ivec2( floor( at ) ), last = ivec2( size ) - 1;
  vec2 f = at - floor( at );
  float sum = 0.0, weight = 0.0;
  for ( int i = 0; i < 4; i ++ ) {
    ivec2 step_ = ivec2( i & 1, i >> 1 );
    vec2 texel = texelFetch( occlusionMap, clamp( base + step_, ivec2( 0 ), last ), 0 ).rg;
    vec2 near = mix( 1.0 - f, f, vec2( step_ ) );
    float w = ( near.x * near.y + 0.02 ) / ( 0.02 + abs( texel.g - metres ) );
    sum += w * texel.r;
    weight += w;
  }
  return sum / weight;
}
`;

const target = (): WebGLRenderTarget => new WebGLRenderTarget(1, 1, { type: HalfFloatType, format: RGFormat, minFilter: NearestFilter, magFilter: NearestFilter, depthBuffer: false });

/** Smooths a picture (R a value, G metres from the camera) that was drawn with a pattern of 4 by 4 texels. */
export class DepthSmoother {
  private readonly material = new ShaderMaterial({ name: 'DepthSmoother', fragmentShader: SMOOTH, uniforms: { rough: { value: null }, way: { value: new Vector2() } } });

  /** The result is in `picture` again. `spare` is a target of the same kind and size. */
  run(renderer: WebGLRenderer, picture: WebGLRenderTarget, spare: WebGLRenderTarget): void {
    const { rough, way } = this.material.uniforms;
    for (const [from, to, x, y] of [[picture, spare, 1, 0], [spare, picture, 0, 1]] as const) {
      rough!.value = from.texture;
      way!.value.set(x, y);
      drawFull(renderer, this.material, to);
    }
  }

  dispose(): void {
    this.material.dispose();
  }
}

export class Occlusion {
  private readonly rough = target();
  private readonly spare = target();
  private readonly look = new ShaderMaterial({
    name: 'Occlusion',
    fragmentShader: LOOK,
    uniforms: { depthMap: { value: null }, depthLens: { value: new Vector4() }, fullTexel: { value: new Vector2() }, pixelsPerMetre: { value: 1 } },
  });
  private readonly smoother = new DepthSmoother();

  /** R how open, G metres from the camera. */
  get texture(): Texture {
    return this.rough.texture;
  }

  /** The size of the whole picture. */
  setSize(width: number, height: number): void {
    const [w, h] = [Math.ceil(width / 2), Math.ceil(height / 2)];
    this.rough.setSize(w, h);
    this.spare.setSize(w, h);
    this.look.uniforms.fullTexel!.value.set(1 / width, 1 / height);
  }

  render(renderer: WebGLRenderer, depth: Texture, camera: PerspectiveCamera, height: number): void {
    const { look, rough } = this;
    look.uniforms.depthMap!.value = depth;
    lensOf(camera, look.uniforms.depthLens!.value as Vector4);
    look.uniforms.pixelsPerMetre!.value = 0.5 * height * camera.projectionMatrix.elements[5]!;
    drawFull(renderer, look, rough);
    this.smoother.run(renderer, rough, this.spare);
  }

  dispose(): void {
    for (const thing of [this.rough, this.spare, this.look, this.smoother]) thing.dispose();
  }
}
