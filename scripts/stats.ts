/** The few statistics the experiment needs. Checked against published tables in tests/stats.test.ts. */

export const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;

export function standardDeviation(xs: number[]): number {
  const m = mean(xs);
  return Math.sqrt(xs.reduce((s, x) => s + (x - m) ** 2, 0) / (xs.length - 1));
}

/** Probability that Student's t with `df` degrees of freedom lies between -t and t. */
export function tCoverage(t: number, df: number): number {
  // Integrates the density numerically. With t = sqrt(df) * tan(a), it is just cos(a)^(df-1).
  const area = (limit: number): number => {
    const steps = 2000;
    const h = limit / steps;
    let sum = 1 + Math.cos(limit) ** (df - 1);
    for (let i = 1; i < steps; i++) sum += (i % 2 === 0 ? 2 : 4) * Math.cos(i * h) ** (df - 1);
    return (sum * h) / 3;
  };
  return area(Math.atan(Math.abs(t) / Math.sqrt(df))) / area(Math.PI / 2);
}

/** How many standard errors a confidence interval reaches either side. */
export function tCritical(confidence: number, df: number): number {
  let lo = 0;
  let hi = 100;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (tCoverage(mid, df) < confidence) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

export interface Comparison {
  /** Average difference, treatment minus control. */
  difference: number;
  low: number;
  high: number;
  /** Two-sided p-value of the paired t-test. */
  p: number;
  /**
   * Hedges' g: the difference in units of the typical spread between runs, with
   * a correction for small samples. Near 0.2 is small, and above 0.8 is large.
   */
  effect: number;
  controlMean: number;
  treatmentMean: number;
  pairs: number;
}

/** Compares two conditions, pairing runs that share a seed. */
export function comparePaired(treatment: number[], control: number[], confidence = 0.95): Comparison {
  if (treatment.length !== control.length || treatment.length < 2) {
    throw new Error('Paired comparisons need the same seeds, at least two, on both sides.');
  }
  const differences = treatment.map((x, i) => x - control[i]!);
  const n = differences.length;
  const difference = mean(differences);
  const error = standardDeviation(differences) / Math.sqrt(n);
  const reach = tCritical(confidence, n - 1) * error;
  const spread = Math.sqrt((standardDeviation(treatment) ** 2 + standardDeviation(control) ** 2) / 2);
  return {
    difference,
    low: difference - reach,
    high: difference + reach,
    p: error > 0 ? 1 - tCoverage(difference / error, n - 1) : difference === 0 ? 1 : 0,
    effect: (difference / spread) * (1 - 3 / (4 * (2 * n - 2) - 1)),
    controlMean: mean(control),
    treatmentMean: mean(treatment),
    pairs: n,
  };
}

/** Holm's correction: adjusted p-values that allow for testing several things at once. */
export function holm(ps: number[]): number[] {
  const order = ps.map((_, i) => i).sort((a, b) => ps[a]! - ps[b]!);
  const adjusted = new Array<number>(ps.length);
  let highest = 0;
  order.forEach((index, rank) => {
    highest = Math.max(highest, Math.min(1, ps[index]! * (ps.length - rank)));
    adjusted[index] = highest;
  });
  return adjusted;
}
