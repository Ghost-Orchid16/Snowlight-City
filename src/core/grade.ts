/**
 * The look of the photograph (docs/SPEC.md 4): from light without an upper limit to colours on a screen.
 *
 * - The curve is AgX, as in three.js: bright things run towards white instead of turning into flat orange,
 *   and snow under a lamp stays white. A little more contrast and colour make it a night.
 * - Shadows lean towards navy, lights towards amber. A blue so deep that no screen can show it moves towards
 *   grey just as far as it must, not towards a pure blue: the night stays navy (#0E1630).
 * - The corners are a little darker, as through a lens.
 */
import { Effect } from 'postprocessing';

const GRADE = /* glsl */ `
const mat3 GRADE_IN = mat3( 0.6274, 0.0691, 0.0164, 0.3293, 0.9195, 0.0880, 0.0433, 0.0113, 0.8956 );
const mat3 GRADE_OUT = mat3( 1.6605, - 0.1246, - 0.0182, - 0.5876, 1.1329, - 0.1006, - 0.0728, - 0.0083, 1.1187 );
const mat3 AGX_IN = mat3( 0.856627153, 0.137318973, 0.111898213, 0.095121241, 0.761241991, 0.076799419, 0.048251606, 0.101439036, 0.811302368 );
const mat3 AGX_OUT = mat3( 1.127100582, - 0.141329763, - 0.141329763, - 0.110606643, 1.157823702, - 0.110606643, - 0.016493939, - 0.016493939, 1.251936407 );

vec3 gradeCurve( vec3 x ) {
  vec3 x2 = x * x, x4 = x2 * x2;
  return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232;
}

void mainImage( const in vec4 inputColor, const in vec2 uv, out vec4 outputColor ) {
  vec2 off = ( uv - 0.5 ) * vec2( mix( 1.0, aspect, 0.6 ), 1.0 );
  float corner = 1.0 - 0.5 * smoothstep( 0.18, 0.95, dot( off, off ) * 1.6 );
  vec3 light = AGX_IN * ( GRADE_IN * ( inputColor.rgb * ( 1.7 * corner ) ) );
  vec3 seen = gradeCurve( clamp( ( log2( max( light, 1e-10 ) ) + 12.47393 ) / 16.5, 0.0, 1.0 ) );
  seen = pow( max( seen, 0.0 ), vec3( 1.24 ) );
  float bright = dot( seen, vec3( 0.2126, 0.7152, 0.0722 ) );
  seen = bright + 1.22 * ( seen - bright );
  seen += mix( vec3( - 0.004, 0.002, 0.014 ), vec3( 0.008, 0.001, - 0.012 ), smoothstep( 0.1, 0.75, bright ) );
  vec3 shown = GRADE_OUT * pow( max( AGX_OUT * seen, 0.0 ), vec3( 2.2 ) );
  float grey = dot( shown, vec3( 0.2126, 0.7152, 0.0722 ) ), least = min( min( shown.r, shown.g ), shown.b );
  float floored = grey * mix( 0.3, 0.1, smoothstep( 0.1, 0.5, bright ) );
  if ( least < floored ) shown = grey + ( shown - grey ) * ( ( grey - floored ) / max( grey - least, 1e-6 ) );
  outputColor = vec4( clamp( shown, 0.0, 1.0 ), 1.0 );
}`;

export class Grade extends Effect {
  constructor() {
    super('Grade', GRADE);
  }
}
