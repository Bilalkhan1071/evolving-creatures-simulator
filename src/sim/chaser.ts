import type { Controller } from './controller.ts';
import { clamp } from './math.ts';
import { PREDATOR } from './predators.ts';
import { Rng } from './rng.ts';
import { HUNTER_INPUTS, HUNTER_WALL_AT, PREY_AT, RAYS, senseAsPredator } from './senses.ts';
import type { World } from './world.ts';

/** Just under an easy pace, so that patrolling restores stamina. */
const PATROL_SPEED = PREDATOR.topSpeed * (PREDATOR.easyPace - 0.04);

/**
 * The scripted predator: chase the nearest visible creature, otherwise patrol.
 *
 * It sees through the same kind of rays that an evolving predator will, and
 * knows nothing more. The two can then differ only in how well they use them.
 */
export class Chaser implements Controller {
  private readonly rng: Rng;
  private readonly drift: Float64Array;
  private readonly inputs = new Float64Array(HUNTER_INPUTS);

  constructor(seed: number, predators: number) {
    this.rng = new Rng(seed, 'chaser');
    this.drift = new Float64Array(predators);
  }

  act(world: World, p: number, out: Float64Array): void {
    const { inputs } = this;
    senseAsPredator(world, p, inputs);
    const middle = (RAYS - 1) / 2;

    let target = -1;
    for (let ray = 0; ray < RAYS; ray++) {
      const seen = inputs[PREY_AT + ray]!;
      if (seen > 0 && (target < 0 || seen > inputs[PREY_AT + target]!)) target = ray;
    }
    if (target >= 0) {
      out[0] = clamp(target - middle, -1, 1);
      out[1] = 1;
      return;
    }

    // Nobody in sight: cruise in lazy curves, turning toward open water near land.
    this.drift[p] = this.drift[p]! * 0.97 + this.rng.range(-0.08, 0.08);
    let turn = this.drift[p]!;
    if (inputs[HUNTER_WALL_AT + middle]! > 0.5) {
      const left = inputs[HUNTER_WALL_AT + middle - 1]!;
      const right = inputs[HUNTER_WALL_AT + middle + 1]!;
      turn = left > right ? 1 : -1;
    }
    out[0] = turn;
    out[1] = world.predators.speed[p]! < PATROL_SPEED ? 1 : 0;
  }
}
