import { describe, expect, it } from 'vitest';
import { Rng } from '../src/sim/rng.ts';

const draw = (rng: Rng, n: number): number[] => Array.from({ length: n }, () => rng.next());

describe('Rng', () => {
  it('repeats exactly for the same seed and stream', () => {
    expect(draw(new Rng(7, 'food'), 50)).toEqual(draw(new Rng(7, 'food'), 50));
  });

  it('differs between seeds and between streams', () => {
    const base = draw(new Rng(7, 'food'), 5);
    expect(draw(new Rng(8, 'food'), 5)).not.toEqual(base);
    expect(draw(new Rng(7, 'spawn'), 5)).not.toEqual(base);
  });

  it('is roughly uniform in [0, 1)', () => {
    const buckets = new Array<number>(10).fill(0);
    // Anything outside [0, 1) would land in no bucket and leave the counts short.
    for (const v of draw(new Rng(1), 100_000)) buckets[Math.floor(v * 10)]!++;
    expect(buckets.reduce((a, b) => a + b, 0)).toBe(100_000);
    // About 10,000 each. The spread from chance alone is near 95.
    for (const b of buckets) expect(Math.abs(b - 10_000)).toBeLessThan(500);
  });

  it('gives neighbouring seeds unrelated first values', () => {
    const firsts = Array.from({ length: 1000 }, (_, seed) => new Rng(seed, 'x').next());
    const mean = firsts.reduce((a, b) => a + b, 0) / firsts.length;
    expect(Math.abs(mean - 0.5)).toBeLessThan(0.04);
  });
});
