import { describe, expect, it } from 'vitest';
import { comparePaired, holm, tCoverage, tCritical } from '../scripts/stats.ts';

describe('statistics', () => {
  it('match published t tables', () => {
    expect(tCritical(0.95, 7)).toBeCloseTo(2.3646, 3);
    expect(tCritical(0.95, 23)).toBeCloseTo(2.0687, 3);
    expect(tCritical(0.99, 10)).toBeCloseTo(3.1693, 3);
    expect(tCoverage(2.0687, 23)).toBeCloseTo(0.95, 4);
  });

  it('compare pairs as worked out by hand', () => {
    // Differences 1, 2, 3: mean 2, standard error 1/sqrt(3), t = 3.4641, df = 2.
    const result = comparePaired([2, 4, 6], [1, 2, 3]);
    expect(result.difference).toBeCloseTo(2);
    expect(result.high - result.difference).toBeCloseTo(4.3027 / Math.sqrt(3), 3);
    expect(result.p).toBeCloseTo(0.0742, 3);
  });

  it('correct for several tests, as in Holm (1979)', () => {
    const adjusted = holm([0.01, 0.04, 0.03, 0.005]);
    [0.03, 0.06, 0.06, 0.02].forEach((p, i) => expect(adjusted[i]).toBeCloseTo(p));
  });
});
