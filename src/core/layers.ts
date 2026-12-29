/**
 * What is drawn when. The picture is put together in this order (post.ts):
 *
 * 1. `solid` (three's own layer 0): everything that light falls on. The mirror (mirror.ts) shows only this.
 * 2. `water`: ice, the river and other mirrors themselves. They are drawn together with the solid things.
 * 3. `air`: what hangs between the city and the lens: halos, light in the mist, flakes, blown snow. It is
 *    drawn last and adds its light to the finished picture, and looks up in `depthMap` what stands in front.
 */
import { RGBFormat, UnsignedInt101111Type, Vector4, type IUniform, type Texture } from 'three';

export const LAYER = { solid: 0, water: 1, air: 2 } as const;

/** Pictures of light without an upper limit, in four bytes to a pixel. Steps in the dark are that much coarser: whatever draws one adds GRAIN. */
export const LIGHT = { format: RGBFormat, type: UnsignedInt101111Type } as const;
/** GLSL, lightGrain( colour ): noise of half a step to either side, so that no steps show in a smooth sky. */
export const GRAIN = /* glsl */ `
vec3 lightGrain( vec3 colour ) {
  float lot = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) );
  return colour * ( 1.0 + vec3( 0.016, 0.016, 0.031 ) * ( lot - 0.5 ) );
}
`;

/** The depth of the solid city, for whatever is drawn in the air (DEPTH_PARS of occlusion.ts reads it). Set by post.ts. */
export const AIR_UNIFORMS: { depthMap: IUniform<Texture | null>; depthLens: IUniform<Vector4> } = {
  depthMap: { value: null },
  depthLens: { value: new Vector4() },
};
