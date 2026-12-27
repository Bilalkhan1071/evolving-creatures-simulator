import { describe, expect, it } from 'vitest';
import { PointGrid } from '../src/sim/grid.ts';
import { Rng } from '../src/sim/rng.ts';

describe('PointGrid', () => {
  it('finds exactly what checking every point would find', () => {
    const rng = new Rng(3);
    const n = 400;
    const xs = Float64Array.from({ length: n }, () => rng.range(0, 1000));
    const ys = Float64Array.from({ length: n }, () => rng.range(0, 600));
    // Points on the far edges belong to the last cell, not one past it.
    xs[0] = 1000;
    ys[0] = 600;
    const grid = new PointGrid(1000, 600, 40, n);
    grid.rebuild(xs, ys, n);
    const out = new Int32Array(n);

    for (let trial = 0; trial < 200; trial++) {
      const x = trial === 0 ? 1000 : rng.range(0, 1000);
      const y = trial === 0 ? 600 : rng.range(0, 600);
      const radius = rng.range(1, 150);
      const within = (i: number): boolean =>
        (xs[i]! - x) ** 2 + (ys[i]! - y) ** 2 <= radius * radius;

      const found = [...out.subarray(0, grid.query(x, y, radius, out))].filter(within);
      const expected = Array.from({ length: n }, (_, i) => i).filter(within);
      expect(found.sort((a, b) => a - b)).toEqual(expected);
    }
  });
});
