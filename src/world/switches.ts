/**
 * Shader switches that every material of the city shares (relief, shadow filter, night). They follow the
 * quality level, and are `#define`s, so that what is switched off costs nothing.
 */
import type { Material } from 'three';

/** All there are, and where they begin. A shader may ask for any of them, so each needs a value from the start. */
const switches: Record<string, number> = {
  NIGHT: 0, // 1: the night with its haze (night.ts); 0: studio light
  SHADE: 1, // 1: the soft shade and window light that the kit has stored (shade.ts); 2: nothing but that
  LAMPS: 0, // 1: the city's lamps are on (lamps.ts)
  MIRROR: 0, // 1: ice, water and wet road show the city (core/mirror.ts)
  MOON_TAPS: 0, // looks into the moon's shadow map for soft edges; 0: a plain filter (moon.ts)
  SURF_BUMP: 1, // 1: relief catches the light (surfaces.ts)
  SURF_STEPS: 1, // steps along the view into relief and rooms
  ROAD: 1, // 1: roads and paving may be among these models; 0: there are none, so that they need no code for them
  MOVING: 0, // 1: parts of these models move (movers.ts)
  BANK: 0, // 1: it rises as the map of the snow says (banks.ts)
  CITY: 0, // 1: roads and paths follow the city's own streets and its map of the snow (snowMap.ts)
};
/** Every material that follows them, and the switches that it keeps for itself. */
const materials = new Map<Material, Record<string, number>>();

/** Give a material the shared switches, now and whenever they change. `own`: those that it does not share. */
export function followSwitches(material: Material, own: Record<string, number> = {}): void {
  materials.set(material, own);
  material.defines = { ...(material.defines ?? {}), ...switches, ...own };
}

export function setSwitches(next: Record<string, number>): void {
  if (Object.entries(next).every(([name, value]) => switches[name] === value)) return;
  Object.assign(switches, next);
  for (const [material, own] of materials) {
    material.defines = { ...(material.defines ?? {}), ...switches, ...own };
    material.needsUpdate = true;
  }
}
