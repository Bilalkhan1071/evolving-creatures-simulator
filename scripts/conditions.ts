import { DEFAULT_SETTINGS } from '../src/sim/config.ts';
import {
  DEFAULT_EVOLUTION,
  Evolution,
  HUNTER_POPULATION,
  type EvolutionSettings,
} from '../src/sim/evolution.ts';

/**
 * The ways prey can live. Everything not listed here is the same in all of them.
 *
 * - none: no predators.
 * - scripted: predators that follow fixed rules.
 * - learning: predators whose brains evolve too.
 * - chance: no predators, but creatures die at random, exactly as many and at
 *   the same moments as in the scripted run with the same seed.
 */
export const CONDITIONS = ['none', 'scripted', 'learning', 'chance'] as const;
export type Condition = (typeof CONDITIONS)[number];

export function startRun(
  condition: Condition,
  seed: number,
  generations: number,
  changes: Partial<EvolutionSettings> = {},
): Evolution {
  const predators = condition === 'scripted' || condition === 'learning' ? 6 : 0;
  const settings = { ...DEFAULT_SETTINGS, seed, predators };
  const evolution = {
    ...DEFAULT_EVOLUTION,
    hunters: condition === 'learning' ? HUNTER_POPULATION : 0,
    ...changes,
  };
  if (condition !== 'chance') return Evolution.start(settings, evolution);

  const model = startRun('scripted', seed, generations, { ...changes, skillEvery: generations + 1 });
  for (let g = 0; g < generations; g++) model.runGeneration();
  return Evolution.start(settings, evolution, model.catches);
}
