import { DEFAULT_SETTINGS, type Settings } from '../src/sim/config.ts';
import type { Controller } from '../src/sim/controller.ts';
import { World } from '../src/sim/world.ts';

/** A controller that always does the same thing. */
export function always(turn: number, accelerate: number): Controller {
  return {
    act(_world, _creature, out) {
      out[0] = turn;
      out[1] = accelerate;
    },
  };
}

/** A world with no islands and no food, for testing one thing at a time. */
export function emptyWorld(overrides: Partial<Settings> = {}): World {
  return new World({
    ...DEFAULT_SETTINGS,
    creatures: 1,
    islands: 0,
    foodCapacity: 0,
    foodPerSecond: 0,
    ...overrides,
  });
}

export function place(world: World, i: number, x: number, y: number, heading = 0): void {
  world.x[i] = x;
  world.y[i] = y;
  world.heading[i] = heading;
}
