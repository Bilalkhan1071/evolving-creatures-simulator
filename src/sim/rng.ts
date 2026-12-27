/**
 * Seeded random numbers (the sfc32 generator).
 *
 * Each part of the world draws from its own named stream. Without that, one
 * extra draw while growing food would shift every later draw everywhere else,
 * and two runs that should differ in one setting would differ in everything.
 */
export class Rng {
  private a: number;
  private b: number;
  private c: number;
  private counter = 1;

  constructor(seed: number, stream = '') {
    // FNV-1a over the stream name, starting from the seed.
    let h = (seed ^ 0x811c9dc5) | 0;
    for (let i = 0; i < stream.length; i++) {
      h = Math.imul(h ^ stream.charCodeAt(i), 0x01000193);
    }
    this.a = seed | 0;
    this.b = h;
    this.c = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) | 0;
    // Nearby seeds start out correlated. Discarding early output mixes them.
    for (let i = 0; i < 15; i++) this.nextUint32();
  }

  nextUint32(): number {
    const t = (((this.a + this.b) | 0) + this.counter) | 0;
    this.counter = (this.counter + 1) | 0;
    this.a = this.b ^ (this.b >>> 9);
    this.b = (this.c + (this.c << 3)) | 0;
    this.c = (this.c << 21) | (this.c >>> 11);
    this.c = (this.c + t) | 0;
    return t >>> 0;
  }

  /** Uniform in [0, 1). */
  next(): number {
    return this.nextUint32() / 4294967296;
  }

  /** Uniform in [lo, hi). */
  range(lo: number, hi: number): number {
    return lo + (hi - lo) * this.next();
  }

  /** Whole number in [0, n). */
  int(n: number): number {
    return Math.floor(this.next() * n);
  }

  /**
   * Roughly normal, with mean 0 and standard deviation 1. Adding twelve uniform
   * draws gives a bell curve without needing a logarithm, which engines may
   * round differently.
   */
  normal(): number {
    let total = -6;
    for (let i = 0; i < 12; i++) total += this.next();
    return total;
  }

  /** Whole numbers from 0 up to n, in random order. */
  shuffled(n: number): number[] {
    const order = Array.from({ length: n }, (_, i) => i);
    for (let i = n - 1; i > 0; i--) {
      const j = this.int(i + 1);
      [order[i], order[j]] = [order[j]!, order[i]!];
    }
    return order;
  }

  /** The complete internal state, for fingerprints and saved runs. */
  state(): [number, number, number, number] {
    return [this.a, this.b, this.c, this.counter];
  }
}

/** A new seed for the nth thing of its kind, unrelated to its neighbours. */
export function deriveSeed(seed: number, label: string, n: number): number {
  return new Rng(seed, `${label}:${n}`).nextUint32();
}
