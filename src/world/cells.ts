/** Things sorted by the part of the map that they are in, so that only the few near a place have to be looked at. */
export type Rect = readonly [x0: number, x1: number, z0: number, z1: number];

export class Cells<T> {
  private readonly cells = new Map<number, T[]>();

  /** `size`: metres of a cell. Things reach `more` metres further than their own ground. */
  constructor(private readonly size: number, private readonly more = 0) {}

  private static key = (i: number, j: number): number => 4096 * (i + 2048) + j + 2048;

  add(thing: T, [x0, x1, z0, z1]: Rect): void {
    const { size, more } = this;
    for (let i = Math.floor((x0 - more) / size); i <= Math.floor((x1 + more) / size); i += 1) {
      for (let j = Math.floor((z0 - more) / size); j <= Math.floor((z1 + more) / size); j += 1) {
        const key = Cells.key(i, j);
        const here = this.cells.get(key);
        if (here) here.push(thing);
        else this.cells.set(key, [thing]);
      }
    }
  }

  /** All that may be at a place, or not further from it than `more`. */
  at(x: number, z: number): readonly T[] {
    return this.cells.get(Cells.key(Math.floor(x / this.size), Math.floor(z / this.size))) ?? NOTHING;
  }
}
const NOTHING: never[] = [];
