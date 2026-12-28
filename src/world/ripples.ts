/**
 * Ripples on water: a square of waves that repeats, drawn once on the graphics card. Red and green are the
 * slope along x and z (0.5: flat), blue the height. Smaller levels even out to flat water by themselves.
 */
import { LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, ShaderMaterial, UnsignedByteType, WebGLRenderTarget, type Texture, type WebGLRenderer } from 'three';
import { drawFull } from '../core/fullScreen';

/** The slope that red or green 0 and 1 stand for. */
export const RIPPLE_SLOPE = 1;

const WAVES = /* glsl */ `
varying vec2 vUv;
float lot( float n ) { return fract( sin( n * 127.1 + 3.7 ) * 43758.5453 ); }
void main() {
  vec2 slope = vec2( 0.0 );
  float height = 0.0;
  for ( int i = 0; i < 44; i ++ ) {
    float n = float( i );
    float size = mix( 2.0, 19.0, pow( n / 43.0, 1.35 ) ); // waves across the square
    float turn = 6.2831853 * lot( n );
    vec2 wave = floor( size * vec2( cos( turn ), sin( turn ) ) + 0.5 ); // whole numbers, so that it repeats
    float s = 6.2831853 * ( dot( wave, vUv ) + lot( n + 71.0 ) );
    float steep = 0.115 * mix( 1.0, 0.55, n / 43.0 );
    // Crests are narrower than troughs.
    slope += steep * normalize( wave + 1e-3 ) * cos( s ) * exp( sin( s ) - 1.0 ) * 1.7;
    height += steep / length( wave + 1e-3 ) * sin( s );
  }
  gl_FragColor = vec4( 0.5 + 0.5 * slope / ${RIPPLE_SLOPE.toFixed(1)}, clamp( 0.5 + 2.4 * height, 0.0, 1.0 ), 1.0 );
}`;

let sheet: WebGLRenderTarget | null = null;

export function rippleSheet(renderer: WebGLRenderer): Texture {
  if (sheet) return sheet.texture;
  sheet = new WebGLRenderTarget(256, 256, { type: UnsignedByteType, depthBuffer: false, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, wrapS: RepeatWrapping, wrapT: RepeatWrapping });
  sheet.texture.name = 'Ripples';
  const material = new ShaderMaterial({ name: 'Ripples', fragmentShader: WAVES });
  const before = renderer.getRenderTarget();
  drawFull(renderer, material, sheet);
  renderer.setRenderTarget(before);
  material.dispose();
  return sheet.texture;
}
