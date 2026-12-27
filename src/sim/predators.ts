import { WORLD_HEIGHT, WORLD_WIDTH } from './config.ts';

/**
 * The body every predator has. They are faster than an average creature but
 * turn less tightly, so there are two ways to escape: outrun them, at a heavy
 * energy cost, or out-turn them, which takes good timing.
 */
export const PREDATOR = {
  radius: 9,
  topSpeed: 110,
  /** Radians per second. Creatures manage 3.5. */
  turnRate: 2.4,
  acceleration: 120,
  /** Seconds spent eating after a catch, and waiting when a world begins. */
  rest: 2,
} as const;

/** Every predator in a world, as parallel arrays. They never starve or die. */
export class Predators {
  readonly x: Float64Array;
  readonly y: Float64Array;
  readonly heading: Float64Array;
  readonly speed: Float64Array;
  /** Seconds left before it can move and hunt again. */
  readonly resting: Float64Array;
  readonly caught: Int32Array;

  constructor(readonly count: number) {
    this.x = new Float64Array(count).fill(WORLD_WIDTH / 2);
    this.y = new Float64Array(count).fill(WORLD_HEIGHT / 2);
    this.heading = new Float64Array(count);
    this.speed = new Float64Array(count);
    this.resting = new Float64Array(count).fill(PREDATOR.rest);
    this.caught = new Int32Array(count);
  }
}
