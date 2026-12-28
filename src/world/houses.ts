/** All the buildings of the city, and how far it is from any place to the nearest of them, or to the nearest street. */
import { Cells, type Rect } from './cells';
import { DISTRICTS } from './districts';
import { HEART } from './heart';
import { LANDMARKS } from './landmarks';
import { STREETS, type Spot } from './layout';
import { footprint, outside } from './lots';

/** The houses and other buildings of the city, with the windows on the end walls of their rows. */
export const BUILDINGS: readonly Spot[] = [...HEART, ...DISTRICTS.buildings, ...LANDMARKS.buildings];

const FAR = 4;
const streets = new Cells<Rect>(32, FAR);
for (const rect of STREETS) streets.add(rect, rect);
/** Metres to the nearest street: 0 on it, and 4 if there is none so near. */
export function toStreet(x: number, z: number): number {
  let far = FAR;
  for (const rect of streets.at(x, z)) far = Math.min(far, outside(rect, x, z));
  return far;
}

const houses = new Cells<Rect>(28, FAR);
for (const spot of BUILDINGS) {
  if (spot.model.startsWith('street/')) continue;
  const rect = footprint(spot);
  houses.add(rect, rect);
}
/** Metres to the nearest lot of a house; 4 if there is none so near. */
export function toHouse(x: number, z: number): number {
  let far = FAR;
  for (const rect of houses.at(x, z)) far = Math.min(far, outside(rect, x, z));
  return far;
}
