/**
 * Models that move, and whose parts move (docs/SPEC.md 6): people, vehicles and traffic lights. They are
 * drawn as one batch, like everything else, and the vertex shader turns the parts: every corner of these
 * models knows which part it belongs to and where that turns (`_PART`, blender/README.md), and a small table
 * has eight numbers for each copy.
 *
 *   part       of                what it does                         numbers (a, b)
 *   0-5        people            body, head, arms and legs            a: phase, stride, arms  b: head, arm, -, leg length
 *   10-13      vehicles          wheels roll, the front ones steer    a: metres driven, steering
 *   20-22      vehicles          headlamps, tail lamps, beacons       a.z: braking  b.xy: left and right beacon
 *   30-32      snowplough        blade, salt spinner, wave of snow    a.w: how much snow  b.z: blade up, in metres
 *   40-46      traffic lights    lamps, on or off                     a.x: one bit for each
 */
import { DataTexture, FloatType, Matrix4, MeshDepthMaterial, RGBAFormat, type Group, type IUniform, type Material, type Mesh, type Vector3, type WebGLProgramParametersWithUniforms } from 'three';
import { batch, Look, moveCopy, showCopy, type Standing } from './batch';

/** Copies to a row of the table, two texels each. */
const ROW = 64;

/** Vertex shader: declarations. `MOVING` is a switch of these materials alone. */
export const MOVE_PARS = /* glsl */ `
#if MOVING > 0
attribute vec4 _part;
uniform highp sampler2D moveSheet;
flat varying float vMoveGlow;
mat3 moveAboutX( float a ) { float c = cos( a ), s = sin( a ); return mat3( 1.0, 0.0, 0.0, 0.0, c, s, 0.0, - s, c ); }
mat3 moveAboutY( float a ) { float c = cos( a ), s = sin( a ); return mat3( c, 0.0, - s, 0.0, 1.0, 0.0, s, 0.0, c ); }

/** How this corner is turned about its pivot, and shifted. */
void moveParts( int copy, out mat3 turn, out vec3 size, out vec3 shift ) {
  ivec2 at = ivec2( 2 * ( copy % ${ROW} ), copy / ${ROW} );
  vec4 a = texelFetch( moveSheet, at, 0 ), b = texelFetch( moveSheet, at + ivec2( 1, 0 ), 0 );
  int part = int( _part.x + 0.5 );
  turn = mat3( 1.0 );
  size = vec3( 1.0 );
  shift = vec3( 0.0 );
  vMoveGlow = 1.0;
  if ( part >= 40 ) {
    vMoveGlow = float( ( int( a.x + 0.5 ) >> ( part - 40 ) ) & 1 );
  } else if ( part >= 10 ) {
    if ( part < 20 ) {
      turn = moveAboutX( a.x / _part.z ); // an axle is as high as its wheel's radius
      if ( part < 12 ) turn = moveAboutY( a.y ) * turn;
    } else if ( part == 21 ) vMoveGlow = 0.4 + 1.1 * a.z;
    else if ( part == 22 ) vMoveGlow = _part.y < 0.0 ? b.x : b.y;
    else if ( part == 30 ) shift.y = b.z;
    else if ( part == 31 ) turn = moveAboutY( 5.0 * a.x );
    else if ( part == 32 ) {
      size = vec3( mix( 0.75, 1.0, a.w ), a.w, 0.4 + 0.6 * a.w );
      size.y *= 1.0 + 0.13 * sin( 3.1 * position.x + 4.0 * a.x ) + 0.08 * sin( 7.3 * position.x - 6.0 * a.x ); // it tumbles along
    }
  } else if ( b.w > 0.0 ) { // people
    float swing = a.y * sin( a.x ), beat = cos( a.x );
    // Their legs are stiff, so the hips sink a little with every step.
    shift.y = - b.w * ( 1.0 - cos( swing ) );
    if ( part == 4 ) { turn = moveAboutX( swing ); shift.y += 0.14 * a.y * max( - beat, 0.0 ); }
    else if ( part == 5 ) { turn = moveAboutX( - swing ); shift.y += 0.14 * a.y * max( beat, 0.0 ); }
    else {
      if ( part == 1 ) turn = moveAboutY( b.x );
      else if ( part == 2 ) turn = moveAboutX( - a.z * swing );
      else if ( part == 3 ) turn = moveAboutX( a.z * swing + b.y );
      // The body leans over the leg that it stands on.
      shift.x = 0.055 * a.y * beat * position.y;
    }
  }
}
#endif
`;

/** After the normal has been set, and after the position has. */
export const MOVE_NORMAL = /* glsl */ `
#if MOVING > 0
  mat3 moveTurn;
  vec3 moveSize, moveShift;
  moveParts( int( getIndirectIndex( gl_DrawID ) ), moveTurn, moveSize, moveShift );
  objectNormal = moveTurn * objectNormal;
#endif
`;
export const MOVE_POINT = /* glsl */ `
#if MOVING > 0
  transformed = _part.yzw + moveTurn * ( ( transformed - _part.yzw ) * moveSize ) + moveShift;
#endif
`;

/** Materials of models that move have their table here (surfaces.ts puts it into the shader). */
export const movesOf = (material: Material): IUniform<DataTexture> | undefined => material.userData.moves as IUniform<DataTexture> | undefined;

/** Shadows move along. */
function depthMaterial(moves: IUniform<DataTexture>): MeshDepthMaterial {
  const material = new MeshDepthMaterial();
  material.defines = { MOVING: 1 };
  material.customProgramCacheKey = () => 'snowlight-moving-depth-1';
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    shader.uniforms.moveSheet = moves;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${MOVE_PARS}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvec3 objectNormal = vec3( 0.0 );\n${MOVE_NORMAL}\n${MOVE_POINT}`);
  };
  return material;
}

/** Metres: beyond this a light version does. */
const NEAR = { people: 54, other: 92 };
const SLACK = 3;

export class Movers {
  readonly group: Group;
  private readonly data: Float32Array;
  private readonly moves: IUniform<DataTexture>;
  private readonly looks: Uint8Array;
  private readonly small: readonly boolean[];
  private reach = 1;

  /** The copies, in the order of their numbers. All of them are hidden at first. */
  constructor(copies: readonly Standing[]) {
    const rows = Math.ceil(copies.length / ROW);
    this.data = new Float32Array(8 * ROW * rows);
    const texture = new DataTexture(this.data, 2 * ROW, rows, RGBAFormat, FloatType);
    texture.name = 'Moves';
    this.moves = { value: texture };
    this.group = batch(copies, 'Moving', (material) => {
      if (material.name === 'M_Cutout') return material; // cards never sit on a part that moves
      const own = material.clone();
      own.userData = { ...material.userData, moves: this.moves };
      return own;
    });
    const depth = depthMaterial(this.moves);
    for (const mesh of this.group.children as Mesh[]) if ((mesh.material as Material).name !== 'M_Cutout') mesh.customDepthMaterial = depth;
    this.looks = new Uint8Array(copies.length).fill(Look.near);
    this.small = copies.map(({ model }) => /^(person|kid)_/.test(model.name));
    copies.forEach((_, n) => this.hide(n));
  }

  /** From the quality preset: 1 as usual, less to go over to light versions sooner. */
  setReach(reach: number): void {
    this.reach = reach;
  }

  hide(index: number): void {
    this.look(index, Look.hidden);
  }

  /** Put copy number `index` somewhere, with its eight numbers. */
  put(index: number, matrix: Matrix4, eye: Vector3, ...numbers: readonly number[]): void {
    moveCopy(this.group, index, matrix);
    const e = matrix.elements;
    const far = Math.hypot(e[12]! - eye.x, e[13]! + 1 - eye.y, e[14]! - eye.z);
    const most = (this.small[index] ? NEAR.people : NEAR.other) * this.reach + (this.looks[index] === Look.far ? -SLACK : SLACK);
    this.look(index, far > most ? Look.far : Look.near);
    this.set(index, ...numbers);
  }

  /** Only its numbers. */
  set(index: number, ...numbers: readonly number[]): void {
    this.data.set(numbers, 8 * index);
  }

  /** When all of them have been put. */
  send(): void {
    this.moves.value.needsUpdate = true;
  }

  private look(index: number, look: Look): void {
    if (this.looks[index] === look) return;
    this.looks[index] = look;
    showCopy(this.group, index, look);
  }
}
