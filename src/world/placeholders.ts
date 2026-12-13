/**
 * In-code placeholder models (docs/SPEC.md §4 fallback). Each placeholder stands in for a Blender
 * GLB until the laptop has built it, so nothing is ever blocked on the asset pipeline.
 * Placeholders use the shared palette so they sit in the same art style.
 */
import { BoxGeometry, Color, Group, Mesh, MeshStandardMaterial } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import pipelineSpec from '../../blender/assets/pipeline_test.json';
import type { Assets } from '../core/assets';
import { swatchColor } from './palette';

type Vec3 = readonly number[];

/** Blender (x, y, z), Z up  ->  three.js (x, z, -y), Y up. Same conversion as the glTF exporter. */
export function blenderToThree(v: Vec3): [number, number, number] {
  return [v[0] ?? 0, v[2] ?? 0, -(v[1] ?? 0)];
}

/** Blender box size [x, y, z]  ->  three.js [x, z, y]. */
function blenderSizeToThree(s: Vec3): [number, number, number] {
  return [s[0] ?? 1, s[2] ?? 1, s[1] ?? 1];
}

const paletteMaterials = new Map<string, MeshStandardMaterial>();

function paletteMaterial(swatchName: string): MeshStandardMaterial {
  let material = paletteMaterials.get(swatchName);
  if (!material) {
    material = new MeshStandardMaterial({ color: swatchColor(swatchName), roughness: 0.82, metalness: 0 });
    material.name = `placeholder:${swatchName}`;
    paletteMaterials.set(swatchName, material);
  }
  return material;
}

function box(center: Vec3, size: Vec3, swatchName: string, bevel: number): Mesh {
  const [sx, sy, sz] = blenderSizeToThree(size);
  const radius = Math.min(bevel, sx / 2, sy / 2, sz / 2);
  const geometry = radius > 0.001 ? new RoundedBoxGeometry(sx, sy, sz, 2, radius) : new BoxGeometry(sx, sy, sz);
  const mesh = new Mesh(geometry, paletteMaterial(swatchName));
  mesh.position.set(...blenderToThree(center));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/** Warm window glass, its warmth varied by the per-window seed (like the real window shader). */
function windowMaterial(seed: number): MeshStandardMaterial {
  const warm = swatchColor('window_amber').lerp(swatchColor('lamp_gold'), seed);
  return new MeshStandardMaterial({
    color: swatchColor('window_glass'),
    emissive: warm,
    emissiveIntensity: 1.1 + seed * 0.5,
    roughness: 0.4,
  });
}

/**
 * Stand-in for blender/assets/pipeline_test.py, built from the same JSON spec, so the scene looks
 * the same before and after the first laptop build (minus bevel and palette-texture detail).
 */
export function makePipelineTestPlaceholder(): Group {
  const group = new Group();
  group.name = 'placeholder:pipeline_test';
  const block = pipelineSpec.block;
  const [bx, by, bz] = block.size as [number, number, number];

  group.add(box([0, 0, bz / 2], block.size, block.swatch, block.bevel));

  const cap = block.snowCap;
  group.add(
    box([0, 0, bz + cap.thickness / 2], [bx + 2 * cap.overhang, by + 2 * cap.overhang, cap.thickness], 'snow', 0.04),
  );

  const front = -by / 2;
  for (const w of block.windows) {
    const [ww, wh] = block.window.size as [number, number];
    const panelY = front - block.window.proud + block.window.depth / 2;
    const pane = box([w.x, panelY, w.z], [ww, block.window.depth, wh], block.window.swatch, 0);
    pane.material = windowMaterial(w.seed);
    group.add(pane);

    const sill = block.sill;
    const sillDepth = sill.proud + 0.04;
    group.add(
      box([w.x, front - sill.proud + sillDepth / 2, w.z - wh / 2 - sill.height / 2], [sill.width, sillDepth, sill.height], sill.swatch, 0.015),
    );
  }

  const offset = pipelineSpec.figure.offset;
  for (const part of pipelineSpec.figure.boxes) {
    const center = part.center.map((value, i) => value + (offset[i] ?? 0));
    group.add(box(center, part.size, part.swatch, pipelineSpec.figure.bevel));
  }

  // Marker positions become instanced bulbs in Phase 1; show them as small warm dots for now.
  for (const marker of pipelineSpec.markers) {
    const bulb = new Mesh(
      new BoxGeometry(0.12, 0.12, 0.12),
      new MeshStandardMaterial({ color: new Color(0x000000), emissive: swatchColor('lamp_gold'), emissiveIntensity: 3 }),
    );
    bulb.position.set(...blenderToThree(marker.location));
    bulb.name = marker.name;
    group.add(bulb);
  }
  return group;
}

export function registerPlaceholders(assets: Assets): void {
  assets.registerPlaceholder('pipeline_test', makePipelineTestPlaceholder);
}
