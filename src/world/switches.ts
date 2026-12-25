/**
 * Shader switches that every material of the city shares (relief, shadow filter, night). They follow the
 * quality level, and are `#define`s, so that what is switched off costs nothing.
 */
import type { Material } from 'three';

/** All there are, and where they begin. A shader may ask for any of them, so each needs a value from the start. */
const switches: Record<string, number> = {
  NIGHT: 0, // 1: the night with its haze (night.ts); 0: studio light
  SHADE: 1, // 1: the soft shade and window light that the kit has stored (shade.ts); 2: nothing but that
  LAMPS: 0, // how many lamps light a pixel, times four (lamps.ts)
  MIRROR: 0, // 1: ice, water and wet road show the city (core/mirror.ts)
  MOON_TAPS: 0, // looks into the moon's shadow map for soft edges; 0: a plain filter (moon.ts)
  SURF_BUMP: 1, // 1: relief catches the light (surfaces.ts)
  SURF_STEPS: 1, // steps along the view into relief and rooms
};
const materials = new Set<Material>();

/** Give a material the shared switches, now and whenever they change. */
export function followSwitches(material: Material): void {
  materials.add(material);
  material.defines = { ...(material.defines ?? {}), ...switches };
}

export function setSwitches(next: Record<string, number>): void {
  if (Object.entries(next).every(([name, value]) => switches[name] === value)) return;
  Object.assign(switches, next);
  for (const material of materials) {
    material.defines = { ...(material.defines ?? {}), ...switches };
    material.needsUpdate = true;
  }
}
