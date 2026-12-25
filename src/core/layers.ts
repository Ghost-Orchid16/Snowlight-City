/**
 * What is drawn when. The picture is put together in this order (post.ts):
 *
 * 1. `solid` (three's own layer 0): everything that light falls on. The mirror (mirror.ts) shows only this.
 * 2. `water`: ice, the river and other mirrors themselves. They are drawn together with the solid things.
 * 3. `air`: what hangs between the city and the lens: halos, light in the mist, flakes, blown snow. It is
 *    drawn last and adds its light to the finished picture, and looks up in `depthMap` what stands in front.
 */
import { Vector4, type IUniform, type Object3D, type Texture } from 'three';

export const LAYER = { solid: 0, water: 1, air: 2 } as const;

/** The depth of the solid city, for whatever is drawn in the air (DEPTH_PARS of occlusion.ts reads it). Set by post.ts. */
export const AIR_UNIFORMS: { depthMap: IUniform<Texture | null>; depthLens: IUniform<Vector4> } = {
  depthMap: { value: null },
  depthLens: { value: new Vector4() },
};

export function putOnLayer(root: Object3D, layer: number): void {
  root.traverse((object) => object.layers.set(layer));
}
