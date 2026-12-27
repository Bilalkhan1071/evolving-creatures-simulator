import type { Controller } from './controller.ts';
import { Rng } from './rng.ts';
import type { World } from './world.ts';

/**
 * Wanders without sensing anything except a bump. A stand-in until creatures
 * have brains, and later a baseline that any real strategy should beat.
 */
export class Wander implements Controller {
  private readonly rng: Rng;
  private readonly turn: Float64Array;

  constructor(seed: number, creatures: number) {
    this.rng = new Rng(seed, 'wander');
    this.turn = new Float64Array(creatures);
  }

  act(world: World, i: number, out: Float64Array): void {
    if (world.bumped[i]) {
      // Commit to one direction until clear of the shore.
      if (Math.abs(this.turn[i]!) < 0.8) this.turn[i] = this.rng.next() < 0.5 ? -1 : 1;
    } else {
      // A random walk that drifts back to zero gives smooth, lazy curves.
      this.turn[i] = this.turn[i]! * 0.95 + this.rng.range(-0.12, 0.12);
    }
    out[0] = this.turn[i]!;
    out[1] = world.speed[i]! < world.topSpeed[i]! * 0.7 ? 1 : 0;
  }
}
