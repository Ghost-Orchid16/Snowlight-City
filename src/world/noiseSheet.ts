/** The noise sheet (noise.ts) as a texture: drawn on first use, then shared by every material. */
import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGBAFormat, UnsignedByteType } from 'three';
import { drawNoise, NOISE_SIZE } from './noise';

let sheet: DataTexture | null = null;

/** It repeats, with smaller levels that even out to a plain 0.5. */
export function noiseSheet(): DataTexture {
  if (sheet) return sheet;
  sheet = new DataTexture(drawNoise(), NOISE_SIZE, NOISE_SIZE, RGBAFormat, UnsignedByteType);
  sheet.name = 'NoiseSheet';
  sheet.wrapS = RepeatWrapping;
  sheet.wrapT = RepeatWrapping;
  sheet.magFilter = LinearFilter;
  sheet.minFilter = LinearMipmapLinearFilter;
  sheet.generateMipmaps = true;
  sheet.needsUpdate = true;
  return sheet;
}

/** The sheet for shaders. Several pieces of code may ask for it: it is declared only once. */
export const SHEET_PARS = /* glsl */ `
#ifndef NOISE_SHEET
  #define NOISE_SHEET
  uniform sampler2D surfSheet; // clouds, grain, fibres, chips
#endif
`;
