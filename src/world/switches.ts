/**
 * Shader switches that every material of the city shares (relief, shadow filter, night). They follow the
 * quality level, and are `#define`s, so that what is switched off costs nothing.
 */
import type { Material } from 'three';

const switches: Record<string, number> = {};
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
