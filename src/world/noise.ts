/**
 * The noise sheet (look step 5): one square of random patterns that every surface texture is mixed from
 * (surfaceShader.ts, snow.ts, roads.ts). It is drawn by code when the game loads; there are no image files.
 *
 * One pattern per colour channel. Each runs on without a seam in every direction and is 0.5 on average,
 * so its smaller mip levels fade to an even 0.5 and nothing shimmers from afar:
 * - red: clouds, soft blotches from large to small (stains, faded paint, drifts)
 * - green: grain, as fine as sand
 * - blue: fibres, long and thin, running up the sheet (wood, brush strokes, hair, streaks)
 * - alpha: chips, small stones that each have their own tone (granite, asphalt, gravel, crystals)
 *
 * No three.js in here, so `npm run check:textures` can look at the sheet without a browser.
 */
export const NOISE_SIZE = 512;

/** How far the values of a channel spread around 0.5 (standard deviation). */
export const NOISE_SPREAD = 0.18;

/** Random numbers from 0 to 1, the same ones on every machine. */
function sequence(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Where each texel of a row lies among `cells` cells: the cells on either side, the way into it, and that eased. */
function steps(size: number, cells: number): { low: Uint16Array; high: Uint16Array; part: Float32Array; ease: Float32Array } {
  const low = new Uint16Array(size);
  const high = new Uint16Array(size);
  const part = new Float32Array(size);
  const ease = new Float32Array(size);
  for (let i = 0; i < size; i += 1) {
    const at = ((i + 0.5) / size) * cells;
    const cell = Math.floor(at);
    const t = at - cell;
    low[i] = cell % cells;
    high[i] = (cell + 1) % cells;
    part[i] = t;
    ease[i] = t * t * t * (t * (t * 6 - 15) + 10);
  }
  return { low, high, part, ease };
}

/** Add soft noise of `across` by `up` cells to the channel. More cells one way than the other gives fibres. */
function addSoft(channel: Float32Array, size: number, across: number, up: number, weight: number, random: () => number): void {
  const slopeX = new Float32Array(across * up);
  const slopeY = new Float32Array(across * up);
  for (let i = 0; i < across * up; i += 1) {
    const turn = 2 * Math.PI * random();
    slopeX[i] = Math.cos(turn);
    slopeY[i] = Math.sin(turn);
  }
  const x = steps(size, across);
  const y = steps(size, up);
  for (let j = 0; j < size; j += 1) {
    const rowA = y.low[j]! * across;
    const rowB = y.high[j]! * across;
    const fy = y.part[j]!;
    const v = y.ease[j]!;
    for (let i = 0; i < size; i += 1) {
      const a = x.low[i]!;
      const b = x.high[i]!;
      const fx = x.part[i]!;
      const u = x.ease[i]!;
      const p = slopeX[rowA + a]! * fx + slopeY[rowA + a]! * fy;
      const q = slopeX[rowA + b]! * (fx - 1) + slopeY[rowA + b]! * fy;
      const r = slopeX[rowB + a]! * fx + slopeY[rowB + a]! * (fy - 1);
      const s = slopeX[rowB + b]! * (fx - 1) + slopeY[rowB + b]! * (fy - 1);
      const low = p + (q - p) * u;
      const high = r + (s - r) * u;
      channel[j * size + i]! += weight * (low + (high - low) * v);
    }
  }
}

/** Stones packed side by side, each with its own tone, darker in the gaps between them. */
function addChips(channel: Float32Array, size: number, cells: number, random: () => number): void {
  const count = cells * cells;
  const middleX = Float32Array.from({ length: count }, () => 0.1 + 0.8 * random());
  const middleY = Float32Array.from({ length: count }, () => 0.1 + 0.8 * random());
  const tone = Float32Array.from({ length: count }, random);
  const step = cells / size;
  for (let j = 0; j < size; j += 1) {
    const y = (j + 0.5) * step;
    const cellY = Math.floor(y);
    for (let i = 0; i < size; i += 1) {
      const x = (i + 0.5) * step;
      const cellX = Math.floor(x);
      let nearest = 9;
      let second = 9;
      let which = 0;
      for (let dy = -1; dy <= 1; dy += 1) {
        const row = ((cellY + dy + cells) % cells) * cells;
        for (let dx = -1; dx <= 1; dx += 1) {
          const index = row + ((cellX + dx + cells) % cells);
          const ax = cellX + dx + middleX[index]! - x;
          const ay = cellY + dy + middleY[index]! - y;
          const distance = ax * ax + ay * ay;
          if (distance < nearest) {
            second = nearest;
            nearest = distance;
            which = index;
          } else if (distance < second) second = distance;
        }
      }
      const gap = Math.min(1, (Math.sqrt(second) - Math.sqrt(nearest)) / 0.22);
      channel[j * size + i]! += tone[which]! - 0.45 * (1 - gap);
    }
  }
}

/** Shift and stretch the channel until it is 0.5 on average and spreads as it should, then cut it to 0..1. */
function level(channel: Float32Array): void {
  for (let pass = 0; pass < 3; pass += 1) {
    let sum = 0;
    let squares = 0;
    for (const value of channel) {
      sum += value;
      squares += value * value;
    }
    const mean = sum / channel.length;
    const stretch = NOISE_SPREAD / Math.sqrt(Math.max(squares / channel.length - mean * mean, 1e-12));
    for (let i = 0; i < channel.length; i += 1) channel[i] = Math.min(1, Math.max(0, 0.5 + (channel[i]! - mean) * stretch));
  }
}

/** The sheet as RGBA bytes, `size` by `size`. */
export function drawNoise(size = NOISE_SIZE): Uint8Array {
  const channels = [0, 1, 2, 3].map(() => new Float32Array(size * size));
  const [clouds, grain, fibres, chips] = channels as [Float32Array, Float32Array, Float32Array, Float32Array];
  const random = sequence(20261224);
  for (const [cells, weight] of [[4, 1], [8, 0.62], [16, 0.4], [32, 0.27], [64, 0.18], [128, 0.1]] as const) addSoft(clouds, size, cells, cells, weight, random);
  for (const [cells, weight] of [[96, 0.7], [160, 1], [256, 0.8]] as const) addSoft(grain, size, cells, cells, weight, random);
  for (const [across, up, weight] of [[24, 2, 0.8], [56, 3, 1], [120, 5, 0.9], [232, 9, 0.6]] as const) addSoft(fibres, size, across, up, weight, random);
  addChips(chips, size, 40, random);
  channels.forEach(level);
  const bytes = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i += 1) {
    for (let c = 0; c < 4; c += 1) bytes[4 * i + c] = Math.round(channels[c]![i]! * 255);
  }
  return bytes;
}
