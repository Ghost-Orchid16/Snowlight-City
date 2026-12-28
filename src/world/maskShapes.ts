/**
 * Cut-out shapes (look step 4), drawn by code onto one sheet when the city loads: twigs, fir needles,
 * ironwork, snowflakes, lace, and the small things that stand in windows. There are no image files.
 *
 * Every shape comes from signed distances, so its outline stays crisp up close. A texel holds:
 *   cutout    G the solid shape, A where snow lies if the surface looks up, R and B which way the
 *             rounded surface leans (right, up), for the light and for that snow
 *   picture   G the shape, R its colour (0 first, 1 second), B how much third colour, A shade
 * blender/masks.json says where each shape sits; the geometry kit reads the same file.
 *
 * This module imports nothing, so Node can run it too (scripts/check-masks.mjs).
 */

export type TileKind = 'cutout' | 'picture';

export interface MaskTile {
  readonly at: readonly number[];
  readonly kind: string;
  /** Made of round sticks, so it looks the same from every side (see masks.ts). */
  readonly round?: boolean;
}

export interface MaskLayout {
  readonly size: number;
  readonly tiles: Readonly<Record<string, MaskTile>>;
}

/** One mip level of the sheet, RGBA8, row 0 at the top. */
export interface MaskLevel {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8Array<ArrayBuffer>;
}

/** Texels from half covered to fully in (or out) of a shape: soft enough for smooth outlines up close. */
const EDGE = 1.5;
/** R and B hold 0.5 + LEAN * (how far out on the rounded surface, -1 to 1). The shader divides by it. */
export const LEAN = 0.44;
const FAR = -1e3;
/** Passed as a stick's snow: it never carries any. */
const BARE = -1;

type Random = () => number;
type Point = readonly [number, number];
type Box = readonly [number, number, number, number];
/** A flat shape: the signed distance to its outline in texels, positive inside, and a box round it. */
interface Shape {
  readonly at: (x: number, y: number) => number;
  readonly box: Box;
}

function random(seed: number): Random {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** One shape's own patch of the sheet. x runs right and y runs up from its bottom left corner. */
class Sheet {
  readonly w: number;
  readonly h: number;
  readonly core: Float32Array;
  /** cutout: signed distance to the outline of the snow. picture: shade. */
  readonly top: Float32Array;
  readonly r: Float32Array;
  readonly b: Float32Array;
  private readonly lead: Float32Array;

  constructor(w: number, h: number) {
    this.w = w;
    this.h = h;
    this.core = new Float32Array(w * h).fill(FAR);
    this.top = new Float32Array(w * h).fill(FAR);
    this.lead = new Float32Array(w * h).fill(FAR);
    this.r = new Float32Array(w * h).fill(0.5);
    this.b = new Float32Array(w * h).fill(0.5);
  }

  private each([x0, y0, x1, y1]: Box, reach: number, visit: (i: number, x: number, y: number) => void): void {
    const xa = Math.max(0, Math.floor(x0 - reach));
    const xb = Math.min(this.w - 1, Math.ceil(x1 + reach));
    const ya = Math.max(0, Math.floor(y0 - reach));
    const yb = Math.min(this.h - 1, Math.ceil(y1 + reach));
    for (let y = ya; y <= yb; y += 1) for (let x = xa; x <= xb; x += 1) visit(y * this.w + x, x + 0.5, y + 0.5);
  }

  /** A round stick from (x0, y0) to (x1, y1), tapering from radius r0 to r1. Snow lies s0 to s1 beyond it. */
  stick(x0: number, y0: number, r0: number, x1: number, y1: number, r1: number, s0 = BARE, s1 = s0): void {
    const bare = s0 < 0;
    const reach = Math.max(r0, r1) + (bare ? 0 : Math.max(s0, s1)) + 2 * EDGE;
    const dx = x1 - x0;
    const dy = y1 - y0;
    const span = Math.max(dx * dx + dy * dy, 1e-9);
    this.each([Math.min(x0, x1), Math.min(y0, y1), Math.max(x0, x1), Math.max(y0, y1)], reach, (i, x, y) => {
      const t = clamp01(((x - x0) * dx + (y - y0) * dy) / span);
      const ox = x - x0 - dx * t;
      const oy = y - y0 - dy * t;
      const from = Math.hypot(ox, oy);
      const wood = lerp(r0, r1, t);
      const wide = bare ? wood : wood + lerp(s0, s1, t);
      if (wood - from > this.core[i]!) this.core[i] = wood - from;
      if (!bare && wide - from > this.top[i]!) this.top[i] = wide - from;
      this.turn(i, ox, oy, from, wide);
    });
  }

  /** A flat board with rounded edges, over whatever is there. */
  board(shape: Shape, edge: number): void {
    this.each(shape.box, 2 * EDGE, (i, x, y) => {
      const d = shape.at(x, y);
      if (d > this.core[i]!) this.core[i] = d;
      if (d < -EDGE) return;
      const lean = (LEAN * clamp01(1 - d / edge)) / 0.5;
      this.r[i] = 0.5 + lean * (shape.at(x - 0.5, y) - shape.at(x + 0.5, y)) * 0.5;
      this.b[i] = 0.5 + lean * (shape.at(x, y - 0.5) - shape.at(x, y + 0.5)) * 0.5;
      this.lead[i] = 0; // a lump of snow may still lie on it
    });
  }

  /** A lump of snow that lies on the shape without being part of it. cap: only its upper half, on a tip. */
  lump(cx: number, cy: number, radius: number, cap = false): void {
    this.each([cx, cy, cx, cy], radius + 2 * EDGE, (i, x, y) => {
      if (cap && y < cy) return;
      const from = Math.hypot(x - cx, y - cy);
      if (radius - from > this.top[i]!) this.top[i] = radius - from;
      this.turn(i, x - cx, y - cy, from, radius);
    });
  }

  /** The surface leans away from the middle of whatever lies uppermost here. */
  private turn(i: number, ox: number, oy: number, from: number, wide: number): void {
    if (wide - from <= this.lead[i]!) return;
    this.lead[i] = wide - from;
    const lean = LEAN / Math.max(wide, from, 0.5);
    this.r[i] = 0.5 + ox * lean;
    this.b[i] = 0.5 + oy * lean;
  }

  /** A line through points, all of one thickness. */
  line(points: readonly Point[], radius: number, snow = BARE): void {
    for (let i = 1; i < points.length; i += 1) this.stick(...points[i - 1]!, radius, ...points[i]!, radius, snow);
  }

  ring(x: number, y: number, size: number, radius: number, snow = BARE, sides = 20): void {
    this.line(
      Array.from({ length: sides + 1 }, (_, i): Point => [x + size * Math.cos((2 * Math.PI * i) / sides), y + size * Math.sin((2 * Math.PI * i) / sides)]),
      radius,
      snow,
    );
  }

  /** Paint a flat shape over what is there: tone 0 to 1 between its first two colours, accent for the third. */
  paint(shape: Shape, tone: number, accent = 0, shade = 1): void {
    this.each(shape.box, EDGE, (i, x, y) => {
      const d = shape.at(x, y);
      if (d < -EDGE) return;
      if (d > -0.4) {
        this.r[i] = tone;
        this.b[i] = accent;
        this.top[i] = shade * (d < 1.7 ? 0.66 : 1); // a darker rim keeps neighbours apart
      }
      if (d > this.core[i]!) this.core[i] = d;
    });
  }
}

// -- flat shapes ---------------------------------------------------------------------------------

const disc = (cx: number, cy: number, r: number): Shape => ({ at: (x, y) => r - Math.hypot(x - cx, y - cy), box: [cx - r, cy - r, cx + r, cy + r] });

function oval(cx: number, cy: number, rx: number, ry: number, turn = 0): Shape {
  const c = Math.cos(turn);
  const s = Math.sin(turn);
  const reach = Math.max(rx, ry);
  return {
    at: (x, y) => {
      const u = ((x - cx) * c + (y - cy) * s) / rx;
      const v = ((y - cy) * c - (x - cx) * s) / ry;
      const d = Math.hypot(u, v);
      const slope = Math.hypot(u / rx, v / ry);
      return d < 1e-6 ? Math.min(rx, ry) : ((1 - d) * d) / slope;
    },
    box: [cx - reach, cy - reach, cx + reach, cy + reach],
  };
}

/** A box with rounded corners, given its bottom centre. */
function box(cx: number, bottom: number, w: number, h: number, round = 2, turn = 0): Shape {
  const c = Math.cos(turn);
  const s = Math.sin(turn);
  const my = bottom + h / 2;
  const reach = Math.hypot(w, h) / 2;
  const [rx, ry] = turn ? [reach, reach] : [w / 2, h / 2];
  return {
    at: (x, y) => {
      const u = Math.abs((x - cx) * c + (y - my) * s) - w / 2 + round;
      const v = Math.abs((y - my) * c - (x - cx) * s) - h / 2 + round;
      return round - Math.hypot(Math.max(u, 0), Math.max(v, 0)) - Math.min(Math.max(u, v), 0);
    },
    box: [cx - rx, my - ry, cx + rx, my + ry],
  };
}

function polygon(points: readonly Point[]): Shape {
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  return {
    at: (x, y) => {
      let best = Infinity;
      let inside = false;
      for (let i = 0, j = points.length - 1; i < points.length; j = i, i += 1) {
        const [ax, ay] = points[i]!;
        const [bx, by] = points[j]!;
        const ex = bx - ax;
        const ey = by - ay;
        const t = clamp01(((x - ax) * ex + (y - ay) * ey) / Math.max(ex * ex + ey * ey, 1e-9));
        best = Math.min(best, Math.hypot(x - ax - ex * t, y - ay - ey * t));
        if (ay > y !== by > y && x < ax + (ex * (y - ay)) / ey) inside = !inside;
      }
      return inside ? best : -best;
    },
    box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)],
  };
}

/** A line of round ends through points, as one flat shape. */
function trail(points: readonly Point[], radius: number): Shape {
  const line = points.slice(1).map((to, i): Shape => {
    const [ax, ay] = points[i]!;
    const [bx, by] = to;
    return {
      at: (x, y) => {
        const t = clamp01(((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / Math.max((bx - ax) ** 2 + (by - ay) ** 2, 1e-9));
        return radius - Math.hypot(x - lerp(ax, bx, t), y - lerp(ay, by, t));
      },
      box: [Math.min(ax, bx) - radius, Math.min(ay, by) - radius, Math.max(ax, bx) + radius, Math.max(ay, by) + radius],
    };
  });
  return both(...line);
}

function both(...shapes: Shape[]): Shape {
  return {
    at: (x, y) => {
      let best = -Infinity;
      for (const shape of shapes) best = Math.max(best, shape.at(x, y));
      return best;
    },
    box: [0, 1, 2, 3].map((k) => (k < 2 ? Math.min : Math.max)(...shapes.map((shape) => shape.box[k]!))) as unknown as Box,
  };
}

const within = (a: Shape, b: Shape): Shape => ({ at: (x, y) => Math.min(a.at(x, y), b.at(x, y)), box: a.box });

function starShape(cx: number, cy: number, tips: number, outer: number, inner: number, turn = 0): Shape {
  return polygon(
    Array.from({ length: 2 * tips }, (_, i): Point => {
      const a = turn + (Math.PI * i) / tips;
      const r = i % 2 ? inner : outer;
      return [cx + r * Math.sin(a), cy + r * Math.cos(a)];
    }),
  );
}

// -- twigs ---------------------------------------------------------------------------------------

interface TwigStyle {
  readonly seed: number;
  /** How often a twig splits again. */
  readonly depth: number;
  /** Side twigs per stem, from the first generation to the last. */
  readonly nodes: readonly number[];
  readonly angle: number;
  readonly ratio: number;
  readonly wobble: number;
  readonly curl: number;
  /** Two side twigs facing each other instead of one at a time. */
  readonly pairs: boolean;
  readonly radius: number;
  readonly snow: number;
}

interface Stick {
  readonly from: Point;
  readonly to: Point;
  readonly r0: number;
  readonly r1: number;
  readonly s0: number;
  readonly s1: number;
}

/** A spray of twigs by the trees' own rule: every twig carries smaller twigs. Fitted into the tile, stem at the bottom centre. */
function spray(sheet: Sheet, style: TwigStyle): void {
  const rnd = random(style.seed);
  const sticks: Stick[] = [];
  const lumps: { at: Point; r: number }[] = [];
  const grow = (from: Point, heading: number, length: number, radius: number, depth: number): void => {
    const nodes = style.nodes[Math.min(depth, style.nodes.length - 1)]!;
    const steps = nodes + 1;
    const curl = (rnd() - 0.5) * style.curl;
    let at = from;
    let h = heading;
    let side = rnd() < 0.5 ? 1 : -1;
    for (let i = 0; i < steps; i += 1) {
      h += curl / steps + (rnd() - 0.5) * style.wobble;
      const to: Point = [at[0] + (Math.sin(h) * length) / steps, at[1] + (Math.cos(h) * length) / steps];
      const wood = (t: number): number => Math.max(0.85, radius * (1 - 0.66 * t));
      const cover = style.snow * (depth === 0 ? 1.15 : 1) * (0.55 + 0.7 * rnd());
      const last = i === steps - 1;
      sticks.push({ from: at, to, r0: wood(i / steps), r1: wood((i + 1) / steps), s0: cover, s1: last ? 0 : cover * 0.85 });
      if (depth < style.depth && !last) {
        const t = (i + 1) / steps;
        if (depth < 2 && rnd() < 0.7) lumps.push({ at: to, r: radius + style.snow * (1.1 + 0.8 * rnd()) });
        for (const s of style.pairs ? [side, -side] : [side]) {
          const turn = style.angle * (1.12 - 0.35 * t) + (rnd() - 0.5) * 0.3;
          grow(to, h + s * turn, length * style.ratio * (1 - 0.58 * t) * (0.82 + 0.36 * rnd()), wood(t) * 0.74, depth + 1);
        }
        side = -side;
      }
      at = to;
    }
  };
  grow([0, 0], 0, 1, style.radius, 0);
  let wide = 0;
  let high = 0;
  for (const { to } of sticks) {
    wide = Math.max(wide, Math.abs(to[0]));
    high = Math.max(high, to[1]);
  }
  const margin = 6;
  const sx = Math.min((sheet.w / 2 - margin) / wide, ((sheet.h - 2 * margin) / high) * 1.3);
  const sy = Math.min((sheet.h - 2 * margin) / high, sx * 1.3);
  const place = (p: Point): Point => [sheet.w / 2 + p[0] * sx, 1 + p[1] * sy];
  for (const { at, r } of lumps) sheet.lump(...place(at), r);
  for (const stick of sticks) sheet.stick(...place(stick.from), stick.r0, ...place(stick.to), stick.r1, stick.s0, stick.s1);
}

/** A flat bough of a fir: branchlets either side of a rib, bristling with needles, with lumps of snow along them. */
function frond(sheet: Sheet, seed: number, snowy: boolean): void {
  const rnd = random(seed);
  const { w, h } = sheet;
  const mid = w / 2;
  const top = h - 16;
  const bristle = (x0: number, y0: number, heading: number, length: number, size: number, gap: number): void => {
    const needle = (x: number, y: number, h: number, long: number): void => sheet.stick(x, y, 1.15, x + Math.sin(h) * long, y + Math.cos(h) * long, 0.6);
    const count = Math.max(2, Math.round(length / gap));
    for (let i = 0; i <= count; i += 1) {
      const t = i / count;
      const x = x0 + Math.sin(heading) * length * t;
      const y = y0 + Math.cos(heading) * length * t;
      const long = size * (1 - 0.36 * t) * (0.82 + 0.36 * rnd());
      const open = lerp(0.98, 0.62, t) + (rnd() - 0.5) * 0.24;
      needle(x, y, heading - open, long);
      needle(x, y, heading + open, long);
    }
    needle(x0 + Math.sin(heading) * length, y0 + Math.cos(heading) * length, heading, size * 0.6);
  };
  sheet.stick(mid, 0, 2.6, mid, top, 1.2);
  bristle(mid, 4, 0, top - 6, 13, 5);
  for (let i = 0; i < 12; i += 1) sheet.lump(mid + 4 * (rnd() - 0.5), 8 + (top - 20) * ((i + rnd()) / 12), (snowy ? 8 : 4) * (1 - 0.045 * i) * (0.8 + 0.4 * rnd()));
  const count = 11;
  for (let i = 0; i < count; i += 1) {
    for (const side of [-1, 1]) {
      const t = Math.min(1, (i + (side > 0 ? 0.5 : 0) + 0.3 * (rnd() - 0.5)) / count);
      const y = 5 + (top - 12) * (0.92 * Math.max(0, t));
      const angle = lerp(1.12, 0.62, t) + 0.16 * (rnd() - 0.5);
      const half = (mid - 14) * Math.min(1, 0.72 + 1.3 * t) * (1 - t) ** 0.72 * (rnd() < 0.3 ? 0.66 + 0.12 * rnd() : 0.88 + 0.14 * rnd());
      const length = Math.max(8, half / Math.sin(angle));
      const heading = side * angle;
      sheet.stick(mid, y, 1.8, mid + Math.sin(heading) * length, y + Math.cos(heading) * length, 0.9);
      bristle(mid, y, heading, length, 14 - 4 * t, 4.4);
      // Snow lies in lumps along each branchlet and leaves its needle tips free.
      const lumps = snowy ? 7 : 3;
      for (let k = 0; k < lumps; k += 1) {
        const s = snowy ? 0.05 + (0.76 * (k + 0.6 * rnd())) / lumps : 0.4 + (0.42 * (k + 0.5 * rnd())) / lumps;
        const size = (snowy ? 8.4 : 4.4) * (1 - 0.35 * s) * (0.75 + 0.45 * rnd()) * (1 - 0.3 * t);
        sheet.lump(mid + Math.sin(heading) * length * s, y + Math.cos(heading) * length * s, size);
      }
    }
  }
}

// -- ironwork ------------------------------------------------------------------------------------

/** A leaf-shaped spear tip on a bar, with a collar under it. */
function spear(sheet: Sheet, x: number, y: number, size: number, snow: number): void {
  sheet.stick(x - 0.2 * size, y, 0.13 * size, x + 0.2 * size, y, 0.13 * size, snow);
  sheet.stick(x, y, 0.1 * size, x, y + 0.42 * size, 0.27 * size, 0);
  sheet.stick(x, y + 0.42 * size, 0.27 * size, x, y + 1.15 * size, 0.3, 0);
}

/** A flat iron scroll: a spiral of `turns`, starting at (x, y) and curling inwards. */
function scroll(sheet: Sheet, x: number, y: number, size: number, start: number, turns: number, radius: number, snow: number): void {
  const steps = Math.ceil(Math.abs(turns) * 18);
  const cx = x - size * Math.cos(start);
  const cy = y - size * Math.sin(start);
  const points = Array.from({ length: steps + 1 }, (_, i): Point => {
    const r = size * (1 - (0.8 * i) / steps);
    const a = start + (2 * Math.PI * turns * i) / steps;
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  });
  sheet.line(points, radius, snow);
  sheet.stick(...points[steps]!, radius * 1.6, ...points[steps]!, radius * 1.6, snow);
}

/** Park railings that run on sideways: one bay every 32 texels. */
function ironFence(sheet: Sheet): void {
  const { w } = sheet;
  const bay = 32;
  for (const [y, r] of [[16, 3], [160, 2.6], [192, 3]] as const) sheet.stick(-9, y, r, w + 9, y, r, 3.2);
  for (let x = bay / 2; x < w; x += bay) {
    sheet.stick(x, 14, 2.3, x, 222, 2.1, 0);
    spear(sheet, x, 224, 23, 2.6);
    sheet.stick(x, 96, 3.6, x, 104, 3.6, 0); // a knop half way up
  }
  for (let x = 0; x <= w; x += bay) {
    sheet.ring(x, 176, 11.4, 1.7, 1.8);
    sheet.stick(x, 14, 1.8, x, 62, 1.7, 0);
    spear(sheet, x, 64, 15, 1.8);
    for (const s of [-1, 1]) scroll(sheet, x, 154, 7.2, s > 0 ? Math.PI : 0, -s * 1.15, 1.5, 1.6);
    sheet.stick(x, 118, 1.5, x, 154, 1.5, 0);
    sheet.stick(x, 116, 3, x, 118, 2.4, 1.6);
  }
}

/** One leaf of the park gate, hinged on its left, rising to the middle of the arch on its right. */
function ironGate(sheet: Sheet): void {
  const { w } = sheet;
  const [hinge, meet] = [10, w - 10];
  const arch = (x: number): number => 372 + 92 * Math.sin((Math.PI / 2) * clamp01((x - hinge) / (meet - hinge))) ** 1.1;
  const rail = (y: number, r: number): void => sheet.stick(hinge, y, r, meet, y, r, 3.4);
  const curve = (drop: number, r: number, snow: number): void =>
    sheet.line(Array.from({ length: 25 }, (_, i): Point => [lerp(hinge, meet, i / 24), arch(lerp(hinge, meet, i / 24)) - drop]), r, snow);
  sheet.stick(hinge, 8, 4.4, hinge, arch(hinge) + 10, 4.4, 0);
  sheet.stick(meet, 8, 3.8, meet, arch(meet) + 6, 3.8, 0);
  spear(sheet, hinge, arch(hinge) + 14, 22, 2);
  spear(sheet, meet, arch(meet) + 8, 24, 2);
  rail(12, 3.8);
  rail(132, 3);
  rail(156, 3);
  curve(0, 3.4, 3.6);
  curve(30, 2.4, 2.4);
  const cx = w / 2;
  const cy = 262;
  const size = 66;
  sheet.ring(cx, cy, size, 3.2, 3, 40);
  sheet.ring(cx, cy, size - 9, 1.6, BARE, 40);
  for (let k = 0; k < 6; k += 1) flakeArm(sheet, cx, cy, (Math.PI * k) / 3, size - 12, [[0.34, 0.2], [0.56, 0.3], [0.78, 0.2]], 2.2, 1.5);
  for (let i = 1; i < 9; i += 1) {
    const x = lerp(hinge, meet, i / 9);
    const half = Math.abs(x - cx) < size ? Math.sqrt(size * size - (x - cx) ** 2) : 0;
    sheet.stick(x, 12, 2.1, x, 132, 2.1, 0);
    sheet.stick(x, 156, 2.1, x, half > 0 ? cy - half : arch(x), 2.1, 0);
    if (half > 0) sheet.stick(x, cy + half, 2.1, x, arch(x), 2.1, 0);
    sheet.stick(x, arch(x), 2.1, x, arch(x) + 17, 1.9, 0);
    spear(sheet, x, arch(x) + 18, 18, 2.4);
    for (const s of [-1, 1]) {
      scroll(sheet, x, 118, 8, s > 0 ? Math.PI : 0, -s * 1.1, 1.5, 1.4);
      scroll(sheet, x, 30, 8, s > 0 ? Math.PI : 0, s * 1.1, 1.5, BARE);
    }
  }
  for (let i = 0; i < 9; i += 1) sheet.ring(lerp(hinge, meet, (i + 0.5) / 9), 144, 8.6, 1.5, 1.2);
}

/**
 * A white picket fence that runs on sideways: six pickets to the tile, nailed up by hand. (Being a little
 * uneven also keeps its weight from afar, where equal pickets would all turn solid at once.)
 */
function picketFence(sheet: Sheet): void {
  const { w } = sheet;
  const rnd = random(47);
  for (let i = 0; i < 6; i += 1) {
    const x = ((i + 0.5) * w) / 6 + 1.8 * (rnd() - 0.5);
    const half = 5.7 + 0.9 * (rnd() - 0.5);
    const top = 112.6 + 2.4 * (rnd() - 0.5);
    const lean = 1.2 * (rnd() - 0.5);
    sheet.board(polygon([[x - half, 4], [x + half, 4], [x + half + lean, top - 13], [x + lean, top], [x - half + lean, top - 13]]), 2.2);
    sheet.lump(x + lean, top - 4.4, 4.6, true);
  }
}

// -- snowflakes ----------------------------------------------------------------------------------

/** One arm of a flake, mirrored about itself: side branches at 60 degrees, as ice grows. */
function flakeArm(sheet: Sheet, cx: number, cy: number, turn: number, reach: number, branches: readonly Point[], thick: number, thin: number): void {
  const at = (along: number, across: number): Point => [
    cx + Math.sin(turn) * along + Math.cos(turn) * across,
    cy + Math.cos(turn) * along - Math.sin(turn) * across,
  ];
  sheet.stick(cx, cy, thick, ...at(reach, 0), thin);
  for (const [t, length] of branches) {
    for (const side of [-1, 1]) {
      const tip = at(t * reach + 0.5 * length * reach, side * 0.866 * length * reach);
      sheet.stick(...at(t * reach, 0), thick * 0.86, ...tip, thin * 0.8);
    }
  }
}

function hexagon(sheet: Sheet, cx: number, cy: number, size: number, radius: number, turn = 0): void {
  sheet.line(Array.from({ length: 7 }, (_, i): Point => [cx + size * Math.sin(turn + (Math.PI * i) / 3), cy + size * Math.cos(turn + (Math.PI * i) / 3)]), radius);
}

function flake(sheet: Sheet, style: 'star' | 'plates' | 'wheel' | 'fern'): void {
  const c = sheet.w / 2;
  const reach = c - 6;
  for (let k = 0; k < 6; k += 1) {
    const turn = (Math.PI * k) / 3;
    const out = (t: number): Point => [c + Math.sin(turn) * reach * t, c + Math.cos(turn) * reach * t];
    if (style === 'star') flakeArm(sheet, c, c, turn, reach, [[0.3, 0.2], [0.5, 0.34], [0.7, 0.24], [0.86, 0.12]], 3, 1.7);
    if (style === 'fern') flakeArm(sheet, c, c, turn, reach, [[0.2, 0.14], [0.32, 0.24], [0.44, 0.31], [0.56, 0.3], [0.68, 0.24], [0.8, 0.16], [0.9, 0.09]], 2.5, 1.5);
    if (style === 'plates') {
      sheet.stick(c, c, 2.8, ...out(0.8), 2.2);
      const [x, y] = out(0.82);
      hexagon(sheet, x, y, reach * 0.16, 1.9, turn);
      sheet.stick(x, y, 2.6, x, y, 2.6);
      flakeArm(sheet, c, c, turn, reach * 0.62, [[0.62, 0.36]], 2.4, 1.8);
    }
    if (style === 'wheel') {
      flakeArm(sheet, c, c, turn, reach, [[0.56, 0.3], [0.8, 0.18]], 2.8, 1.7);
      const between = turn + Math.PI / 6;
      sheet.stick(c, c, 1.7, c + Math.sin(between) * reach * 0.5, c + Math.cos(between) * reach * 0.5, 1.5);
    }
  }
  if (style === 'star') hexagon(sheet, c, c, reach * 0.2, 2);
  if (style === 'plates') hexagon(sheet, c, c, reach * 0.36, 2.2, Math.PI / 6);
  if (style === 'wheel') {
    hexagon(sheet, c, c, reach * 0.3, 2);
    hexagon(sheet, c, c, reach * 0.5, 2.1);
  }
}

// -- pictures behind the glass -------------------------------------------------------------------

/** Lace repeats every 112 texels sideways (8 to 120) and, above its hem, every 64 upwards (44 to 108). */
function lace(sheet: Sheet): void {
  const { w, h } = sheet;
  const wrap = (u: number, over: number): number => ((u % over) + over) % over;
  const flower = (x: number, y: number): number => {
    let d = FAR;
    for (const [fx, fy] of [[0, 72], [56, 72], [28, 104], [84, 104]] as const) {
      const dx = wrap(x - 8 - fx + 56, 112) - 56;
      const dy = y < 44 ? y - fy : wrap(y - fy + 32, 64) - 32;
      const r = Math.hypot(dx, dy);
      const a = Math.atan2(dy, dx);
      const petals = Math.min(12.5 + 4.5 * Math.cos(6 * a) - r, r - 7.5);
      const inner = Math.min(6 - r, r - 2.2);
      d = Math.max(d, petals, inner, r < 17 ? -Math.max(0.2, Math.min(r - 6, 7.5 - r)) : FAR);
    }
    return d;
  };
  const scallop = (x: number): number => {
    const u = (2 * wrap(x - 8, 28)) / 28 - 1;
    return 5 + 9 * (1 - Math.sqrt(1 - 0.94 * u * u));
  };
  sheet.paint({
    at: (x, y) => {
      const line = (u: number): number => 1.05 - Math.abs(wrap(u, 8) - 4) / Math.SQRT2;
      const petals = flower(x, y);
      let d = petals > -4 ? petals : Math.max(line(x + y), line(x - y));
      for (const edge of [30, 42]) d = Math.max(d, 1.6 - Math.abs(y - edge));
      if (y < 30) d = Math.min(1.5, 30 - y); // the solid hem, with a row of eyelets
      const cx = wrap(x - 8, 14) - 7;
      d = Math.min(d, Math.hypot(cx, y - 21) - 2.4);
      if (y > 31 && y < 41) d = 2.4 - Math.abs(cx); // a ladder of ribbon slots above it
      return Math.min(d, y - scallop(x));
    },
    box: [0, 0, w, h],
  }, 0);
}

function candle(sheet: Sheet): void {
  sheet.paint(trail(Array.from({ length: 13 }, (_, i): Point => [90 + 9 * Math.cos((Math.PI * i) / 6), 22 + 9 * Math.sin((Math.PI * i) / 6)]), 2.6), 1);
  sheet.paint(oval(64, 12, 27, 8), 1);
  sheet.paint(box(64, 12, 24, 14, 4), 1);
  sheet.paint(box(64, 22, 15, 56, 3), 0);
  sheet.paint(both(disc(58, 76, 3.4), box(57.4, 60, 4.4, 17, 2)), 0, 0, 0.86); // wax that ran down
  sheet.paint(box(64, 76, 2.2, 8, 1), 1, 0, 0.5);
  sheet.paint(both(disc(64, 90, 7.4), polygon([[57, 92], [71, 92], [64, 114]])), 0, 1);
}

function poinsettia(sheet: Sheet): void {
  for (let i = 0; i < 9; i += 1) {
    const a = -1.5 + (3 * i) / 8;
    sheet.paint(oval(64 + Math.sin(a) * 30, 54 + Math.cos(a) * 24, 19, 9.5, Math.PI / 2 - a), 0);
  }
  sheet.paint(polygon([[41, 40], [87, 40], [80, 6], [48, 6]]), 1);
  sheet.paint(box(64, 35, 52, 10, 3), 1);
  for (const [x, y, r, turn] of [[40, 66, 20, 0.1], [88, 68, 20, 0.5], [64, 88, 24, 0.3]] as const) {
    sheet.paint(starShape(x, y, 7, r, r * 0.42, turn), 0, 1);
    sheet.paint(disc(x, y, 3.4), 1);
  }
}

function littleTree(sheet: Sheet): void {
  sheet.paint(polygon([[46, 24], [82, 24], [77, 4], [51, 4]]), 1);
  sheet.paint(box(64, 20, 7, 14, 1), 1, 0, 0.6);
  for (const [y, half, tall] of [[30, 38, 38], [54, 29, 34], [76, 20, 34]] as const) {
    const hem = Array.from({ length: 7 }, (_, i): Point => [64 - half + (half * i) / 3, y + (i % 2 ? 5 : 0)]);
    sheet.paint(polygon([...hem, [64, y + tall]]), 0);
  }
  for (const [x, y] of [[45, 39], [64, 36], [84, 40], [53, 53], [76, 55], [61, 69], [71, 80], [58, 86]] as const) sheet.paint(disc(x, y, 3.8), 0, 1);
  sheet.paint(starShape(64, 111, 5, 11, 5), 0, 1);
}

function lamp(sheet: Sheet): void {
  sheet.paint(oval(64, 8, 20, 6), 1);
  sheet.paint(both(oval(64, 28, 14, 17), box(64, 40, 6, 22, 2)), 1);
  sheet.paint(polygon([[27, 58], [101, 58], [84, 112], [44, 112]]), 0, 1);
  sheet.paint(box(64, 56, 76, 5, 2), 0, 0, 0.9);
  sheet.paint(box(64, 109, 42, 5, 2), 0, 0, 0.9);
}

function cat(sheet: Sheet): void {
  sheet.paint(trail(Array.from({ length: 14 }, (_, i): Point => [86 + 21 * Math.sin(i * 0.21), 9 + 2.7 * i]), 6), 0, 0, 0.9); // its tail
  sheet.paint(both(oval(62, 30, 31, 28), oval(60, 52, 21, 30)), 0);
  sheet.paint(oval(57, 42, 11, 22), 1);
  sheet.paint(both(oval(58, 88, 24, 20), polygon([[36, 90], [40, 118], [56, 104]]), polygon([[80, 90], [76, 118], [60, 104]])), 0);
  sheet.paint(oval(58, 80, 10, 7), 1);
  sheet.paint(polygon([[54.5, 84], [61.5, 84], [58, 80]]), 0, 0, 0.45);
  for (const x of [49, 67]) sheet.paint(oval(x, 91, 3.6, 4.6), 0, 1);
  for (const x of [48, 68]) sheet.paint(oval(x, 8, 10, 6), 1);
}

/** Hangs from the top of its window: the shader carries the string on upwards. */
function paperStar(sheet: Sheet): void {
  sheet.paint(box(64, 104, 1.8, 20, 0.8), 1, 0, 0.7);
  for (let k = 0; k < 5; k += 1) {
    const a = (2 * Math.PI * k) / 5;
    const point = (turn: number, r: number): Point => [64 + r * Math.sin(turn), 58 + r * Math.cos(turn)];
    // Each ray is folded: one half brighter than the other.
    sheet.paint(polygon([[64, 58], point(a - Math.PI / 5, 22), point(a, 50)]), 0, 1);
    sheet.paint(polygon([[64, 58], point(a, 50), point(a + Math.PI / 5, 22)]), 0, 0.62, 0.9);
  }
}

function bakery(sheet: Sheet): void {
  for (const [x, y] of [[38, 16], [74, 15], [56, 34]] as const) {
    sheet.paint(oval(x, y, 23, 12.5), 0);
    for (const s of [-9, 0, 9]) sheet.paint(box(x + s, y + 1, 3, 9, 1.4, -0.5), 1);
  }
  sheet.paint(box(128, 2, 7, 26, 1), 1, 0, 0.8); // a cake on a stand
  sheet.paint(oval(128, 5, 20, 4), 1, 0, 0.85);
  sheet.paint(box(128, 26, 66, 6, 3), 1);
  sheet.paint(box(128, 31, 54, 28, 4), 0, 0, 0.92);
  sheet.paint(both(box(128, 50, 56, 13, 5), ...[108, 121, 135, 148].map((x, i) => box(x, 38 + 4 * (i % 2), 8, 18, 4))), 1);
  for (const x of [110, 122, 134, 146]) sheet.paint(disc(x, 66, 4.6), 0, 1);
  for (const [x, s] of [[190, 1], [226, 0.9]] as const) {
    sheet.paint(both(disc(x, 50 * s, 10 * s), box(x, 16 * s, 17 * s, 28 * s, 7), box(x, 31 * s, 36 * s, 9 * s, 4.4), box(x - 7 * s, 2, 9 * s, 20 * s, 4.4, -0.15), box(x + 7 * s, 2, 9 * s, 20 * s, 4.4, 0.15)), 0);
    for (const y of [24, 33]) sheet.paint(disc(x, y * s, 2.3), 1, 0, 1.4);
    sheet.paint(box(x, 38 * s, 16 * s, 4, 1.8), 0, 1);
  }
  sheet.paint(box(208, 72, 88, 5, 2), 1, 0, 0.75); // a shelf of round loaves
  for (const x of [178, 208, 238]) sheet.paint(oval(x, 88, 13.5, 11.5), 0);
}

function toys(sheet: Sheet): void {
  const gift = (x: number, w: number, h: number, tone: number, y = 2): void => {
    sheet.paint(box(x, y, w, h, 2), tone);
    sheet.paint(box(x, y, w * 0.18, h, 0.5), 0, 1);
    for (const s of [-1, 1]) sheet.paint(oval(x + s * w * 0.14, y + h + 4, w * 0.17, 4.6, s * 0.5), 0, 1);
  };
  gift(26, 40, 32, 0);
  gift(58, 30, 46, 1);
  gift(24, 26, 20, 1, 38);
  // A teddy bear.
  for (const s of [-1, 1]) {
    sheet.paint(oval(112 + s * 18, 10, 10, 9), 0.25);
    sheet.paint(oval(112 + s * 21, 40, 8, 14, s * 0.7), 0.25);
    sheet.paint(disc(112 + s * 13, 82, 7.4), 0.25);
  }
  sheet.paint(oval(112, 30, 21, 25), 0.25);
  sheet.paint(oval(112, 28, 12, 15), 0, 0.55);
  sheet.paint(oval(112, 68, 19, 17), 0.25);
  sheet.paint(oval(112, 62, 8.5, 6.5), 0, 0.55);
  for (const x of [105, 119]) sheet.paint(disc(x, 71, 2.3), 1, 0, 0.4);
  sheet.paint(starShape(112, 48, 4, 10, 4, Math.PI / 4), 0);
  // A little engine.
  sheet.paint(box(196, 12, 66, 13, 3), 1);
  sheet.paint(box(178, 24, 24, 34, 3), 0);
  sheet.paint(box(178, 36, 13, 13, 2), 0, 1);
  sheet.paint(box(178, 56, 32, 6, 2), 1);
  sheet.paint(box(210, 24, 38, 21, 8), 1);
  sheet.paint(polygon([[212, 44], [224, 44], [228, 62], [208, 62]]), 0);
  for (const [x, r] of [[176, 11], [203, 8], [221, 8]] as const) {
    sheet.paint(disc(x, 11, r), 0);
    sheet.paint(disc(x, 11, r * 0.4), 0, 1);
  }
  // Blocks and a ball.
  sheet.paint(box(148, 2, 19, 19, 2), 0, 1);
  sheet.paint(box(148, 21, 17, 17, 2, 0.12), 0);
  sheet.paint(disc(242, 12, 10), 0);
  sheet.paint(within(disc(242, 12, 10), box(242, 8.5, 30, 7, 1, 0.3)), 0, 1);
}

/** Two shelves of upright books, with a few piles lying flat. */
function books(sheet: Sheet): void {
  const rnd = random(11);
  for (const [floor, tall] of [[4, 48], [66, 46]] as const) {
    sheet.paint(box(128, floor - 4, 248, 5, 1), 1, 0, 0.55);
    let x = 7;
    while (x < 236) {
      const wide = 7 + 8 * rnd();
      const high = tall * (0.72 + 0.28 * rnd());
      const tone = rnd();
      if (rnd() < 0.12 && x < 198) {
        let y = floor + 1;
        for (let i = 0; i < 3; i += 1) {
          const t = 6 + 4 * rnd();
          sheet.paint(box(x + 18 + 3 * (rnd() - 0.5), y, 34 - 3 * i, t, 1.6), rnd());
          y += t;
        }
        x += 38;
        continue;
      }
      sheet.paint(box(x + wide / 2, floor + 1, wide, high, 1.4), tone, 0, 0.85 + 0.3 * rnd());
      for (const t of [0.2, 0.8]) if (rnd() < 0.7) sheet.paint(box(x + wide / 2, floor + high * t, wide - 2, 2.6, 0.6), tone, 0.85, 1.4);
      x += wide + 0.4;
    }
  }
}

/** Two shelves of jars and bottles with labels. */
function jars(sheet: Sheet): void {
  const rnd = random(29);
  for (const floor of [4, 64]) {
    sheet.paint(box(128, floor - 4, 248, 5, 1), 1, 0, 0.55);
    let x = 16;
    while (x < 241) {
      const wide = 15 + 8 * rnd();
      const high = 26 + 16 * rnd();
      const tone = rnd() < 0.5 ? 0.1 : 0.9;
      if (rnd() < 0.55) {
        sheet.paint(box(x, floor + 1, wide, high, 5), tone); // a jar with a lid and a label
        sheet.paint(box(x, floor + high - 1, wide * 0.86, 6, 2), 1 - tone, 0, 0.8);
        sheet.paint(box(x, floor + high * 0.3, wide * 0.74, high * 0.36, 1.4), tone, 0.9, 1.4);
      } else {
        sheet.paint(both(box(x, floor + 1, wide * 0.8, high * 0.72, 4), box(x, floor + high * 0.6, wide * 0.3, high * 0.62, 2)), tone); // a bottle
        sheet.paint(box(x, floor + high * 1.18, wide * 0.38, 5, 1.6), 1 - tone, 0, 0.8);
        sheet.paint(box(x, floor + high * 0.22, wide * 0.6, high * 0.28, 1.2), tone, 0.9, 1.4);
      }
      x += wide + 3 + 3 * rnd();
    }
  }
}

function flowers(sheet: Sheet): void {
  const rnd = random(5);
  for (const [x, w, tall] of [[36, 38, 40], [82, 44, 30], [132, 42, 44], [180, 38, 28], [221, 38, 38]] as const) {
    sheet.paint(polygon([[x - w / 2, tall], [x + w / 2, tall], [x + w * 0.36, 2], [x - w * 0.36, 2]]), 1);
    for (let i = 0; i < 9; i += 1) {
      const a = -1.35 + (2.7 * i) / 8;
      sheet.paint(oval(x + Math.sin(a) * w * 0.46, tall + 12 + Math.cos(a) * 22, 13, 5.4, Math.PI / 2 - a), 0, 0, 0.9);
    }
    for (let i = 0; i < 8; i += 1) {
      const a = 2.4 * i;
      const r = w * 0.17 * Math.sqrt(i);
      const [fx, fy] = [x + r * Math.cos(a), tall + 24 + 0.95 * r * Math.sin(a) + 5 * rnd()];
      sheet.paint(starShape(fx, fy, 6, 8.6, 5.2, rnd()), 0, 1, 0.85 + 0.3 * rnd());
      sheet.paint(disc(fx, fy, 2.3), 1, 0, 1.3);
    }
  }
}

/** Evergreen swags for the top of a shop window, with bows where they are pinned. Two swags to the tile; they run on sideways. */
function swag(sheet: Sheet): void {
  const rnd = random(17);
  const sag = (x: number): number => 104 - 52 * (1 - (2 * Math.abs((((x % 128) + 128) % 128) - 64) / 128) ** 2);
  for (let i = -2; i <= 76; i += 1) {
    const x = (256 * i) / 74;
    for (const s of [-1, 1]) sheet.paint(oval(x + 3 * (rnd() - 0.5), sag(x) + s * 5, 12, 3.4, s * (0.7 + 0.5 * rnd())), 0, 0, 0.75 + 0.35 * rnd());
  }
  for (let i = 0; i < 16; i += 1) {
    const x = 8 + 16 * i;
    sheet.paint(disc(x, sag(x) + (i % 2 ? 5 : -6), 3.6), 1, 0, 1.3);
  }
  for (const x of [0, 128, 256]) {
    for (const s of [-1, 1]) {
      sheet.paint(polygon([[x + s * 2, 96], [x + s * 11, 70], [x + s * 17, 74], [x + s * 7, 98]]), 0, 1, 0.85);
      sheet.paint(oval(x + s * 11, 104, 12, 7.4, s * 0.35), 0, 1);
    }
    sheet.paint(disc(x, 102, 5), 0, 1, 0.8);
  }
}

// -- the sheet -----------------------------------------------------------------------------------

const TWIGS: Record<string, TwigStyle> = {
  twig_crooked: { seed: 21, depth: 3, nodes: [6, 4, 2, 0], angle: 0.92, ratio: 0.62, wobble: 0.42, curl: 0.5, pairs: false, radius: 3.6, snow: 2.5 },
  twig_open: { seed: 8, depth: 2, nodes: [4, 3, 1], angle: 0.86, ratio: 0.6, wobble: 0.16, curl: 0.35, pairs: true, radius: 3.4, snow: 2.4 },
  twig_fine: { seed: 34, depth: 2, nodes: [9, 5, 2], angle: 0.78, ratio: 0.58, wobble: 0.16, curl: 0.6, pairs: false, radius: 2.9, snow: 2.1 },
  crown: { seed: 14, depth: 3, nodes: [6, 5, 3, 1], angle: 0.86, ratio: 0.66, wobble: 0.24, curl: 0.4, pairs: false, radius: 4.6, snow: 3 },
};

const DRAW: Record<string, (sheet: Sheet) => void> = {
  ...Object.fromEntries(Object.entries(TWIGS).map(([name, style]) => [name, (sheet: Sheet) => spray(sheet, style)])),
  needles: (sheet) => frond(sheet, 4, false),
  needles_snowy: (sheet) => frond(sheet, 9, true),
  fence_iron: ironFence,
  gate_iron: ironGate,
  fence_picket: picketFence,
  flake_star: (sheet) => flake(sheet, 'star'),
  flake_plates: (sheet) => flake(sheet, 'plates'),
  flake_wheel: (sheet) => flake(sheet, 'wheel'),
  flake_fern: (sheet) => flake(sheet, 'fern'),
  lace,
  candle,
  poinsettia,
  little_tree: littleTree,
  lamp,
  cat,
  paper_star: paperStar,
  goods_bakery: bakery,
  goods_toys: toys,
  goods_books: books,
  goods_jars: jars,
  goods_flowers: flowers,
  swag,
};

/** How much of a tile passes the 0.5 test in one channel. */
function coverage(texels: Float32Array, channel: number): number {
  let passed = 0;
  for (let i = channel; i < texels.length; i += 4) if (texels[i]! > 0.5) passed += 1;
  return passed / (texels.length / 4);
}

/** Half the size of a tile. The lean and the colours count only where there is any shape. */
function halve(texels: Float32Array, w: number, h: number): Float32Array {
  const [hw, hh] = [w / 2, h / 2];
  const out = new Float32Array(hw * hh * 4);
  for (let y = 0; y < hh; y += 1) {
    for (let x = 0; x < hw; x += 1) {
      const o = 4 * (y * hw + x);
      let [weight, r, g, b, a] = [0, 0, 0, 0, 0];
      for (let k = 0; k < 4; k += 1) {
        const i = 4 * ((2 * y + (k >> 1)) * w + 2 * x + (k & 1));
        const share = Math.max(texels[i + 1]!, 1e-4);
        weight += share;
        r += texels[i]! * share;
        g += texels[i + 1]!;
        b += texels[i + 2]! * share;
        a += texels[i + 3]!;
      }
      out[o] = r / weight;
      out[o + 1] = g / 4;
      out[o + 2] = b / weight;
      out[o + 3] = a / 4;
    }
  }
  return out;
}

/** The factor that lets as much of the tile pass the 0.5 test as at full size, so twigs do not thin out with distance. */
function restore(texels: Float32Array, channel: number, wanted: number): number {
  const bins = new Uint32Array(1024);
  for (let i = channel; i < texels.length; i += 4) bins[Math.min(1023, Math.floor(texels[i]! * 1023))]! += 1;
  let left = wanted * (texels.length / 4);
  for (let bin = 1023; bin > 0; bin -= 1) {
    left -= bins[bin]!;
    if (left <= 0) return Math.min(8, Math.max(0.5, 0.5 / (bin / 1023)));
  }
  return 1;
}

/** Empty the first and last row of a cut-out, so that it never shows along the edge of the tile above or below it. */
function hem(texels: Float32Array, w: number, h: number): Float32Array {
  if (h < 16) return texels; // too small to spare a row, and too small to see
  const out = texels.slice();
  for (const y of [0, h - 1]) for (let x = 0; x < w; x += 1) out[4 * (y * w + x) + 1] = out[4 * (y * w + x) + 3] = 0;
  return out;
}

/** Draw every shape of the layout, with mip levels made per tile so that neighbours never mix. */
export function drawMasks(layout: MaskLayout): MaskLevel[] {
  const tiles = Object.entries(layout.tiles);
  const smallest = Math.min(...tiles.map(([, tile]) => Math.min(tile.at[2]!, tile.at[3]!)));
  const count = Math.log2(smallest) - 1; // down to 4 texels for the smallest tile
  const levels: MaskLevel[] = Array.from({ length: count }, (_, level) => {
    const size = layout.size >> level;
    return { width: size, height: size, data: new Uint8Array(size * size * 4) };
  });
  const edge = (d: number): number => clamp01(0.5 + d / (2 * EDGE));
  for (const [name, { at, kind }] of tiles) {
    const draw = DRAW[name];
    if (!draw) throw new Error(`blender/masks.json lists "${name}", but maskShapes.ts does not draw it.`);
    const [left, top, w, h] = at as readonly [number, number, number, number];
    const sheet = new Sheet(w, h);
    draw(sheet);
    const cutout = kind === 'cutout';
    let texels: Float32Array = new Float32Array(w * h * 4);
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const i = y * w + x;
        const o = 4 * ((h - 1 - y) * w + x); // rows run down the sheet
        texels[o] = sheet.r[i]!;
        texels[o + 1] = edge(sheet.core[i]!);
        texels[o + 2] = sheet.b[i]!;
        texels[o + 3] = cutout ? edge(sheet.top[i]!) : clamp01(sheet.top[i]! / 1.4);
      }
    }
    const solid = coverage(texels, 1);
    const snowed = coverage(texels, 3);
    for (let level = 0; level < count; level += 1) {
      const lw = w >> level;
      const lh = h >> level;
      if (level > 0) texels = halve(texels, lw * 2, lh * 2);
      const shown = cutout ? hem(texels, lw, lh) : texels;
      const gain = cutout && level > 0 ? [1, restore(shown, 1, solid), 1, restore(shown, 3, snowed)] : [1, 1, 1, 1];
      const { data, width } = levels[level]!;
      for (let y = 0; y < lh; y += 1) {
        for (let x = 0; x < lw; x += 1) {
          const from = 4 * (y * lw + x);
          const to = 4 * (((top >> level) + y) * width + (left >> level) + x);
          for (let c = 0; c < 4; c += 1) data[to + c] = Math.round(255 * clamp01(shown[from + c]! * gain[c]!));
        }
      }
    }
  }
  return levels;
}
