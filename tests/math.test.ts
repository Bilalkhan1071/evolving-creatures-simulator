import { describe, expect, it } from 'vitest';
import { cos, exp, PI, sin, tanh, wrapAngle } from '../src/sim/math.ts';

describe('portable math', () => {
  it('matches the built-in sine and cosine closely', () => {
    for (let a = -20; a <= 20; a += 0.037) {
      expect(Math.abs(sin(a) - Math.sin(a))).toBeLessThan(1e-8);
      expect(Math.abs(cos(a) - Math.cos(a))).toBeLessThan(1e-8);
    }
  });

  it('matches the built-in exp and tanh closely', () => {
    for (let x = -40; x <= 40; x += 0.037) {
      expect(Math.abs(exp(x) / Math.exp(x) - 1)).toBeLessThan(1e-12);
      expect(Math.abs(tanh(x) - Math.tanh(x))).toBeLessThan(1e-12);
    }
  });

  it('keeps tanh finite and bounded for extreme inputs', () => {
    expect(tanh(1e6)).toBe(1);
    expect(tanh(-1e6)).toBe(-1);
    expect(tanh(0)).toBe(0);
  });

  it('wraps angles into one turn', () => {
    for (const a of [-100, -PI, 0, PI, 7, 1000]) {
      const w = wrapAngle(a);
      expect(w).toBeGreaterThanOrEqual(-PI);
      expect(w).toBeLessThan(PI);
      expect(Math.cos(w)).toBeCloseTo(Math.cos(a), 9);
    }
  });
});
