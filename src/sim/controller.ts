import type { World } from './world.ts';

/**
 * Decides what a creature does. Brains, hand-written bots, and random movers all
 * implement this, so the world cannot tell them apart and treats them the same.
 */
export interface Controller {
  /** Writes turn into out[0] and acceleration into out[1], both in [-1, 1]. */
  act(world: World, creature: number, out: Float64Array): void;
}
