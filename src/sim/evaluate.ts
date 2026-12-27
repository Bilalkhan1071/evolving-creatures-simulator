import { DEFAULT_SETTINGS, DT, type Settings } from './config.ts';
import { Chaser } from './chaser.ts';
import type { Controller } from './controller.ts';
import { deriveSeed } from './rng.ts';
import { BRAIN_SIZE, Thinker } from './thinker.ts';
import { World } from './world.ts';

/** The one body every brain is tested in, so that no brain can win by being fast. */
export const STANDARD_TOP_SPEED = 80;

/**
 * Worlds for testing brains after training. They hold far fewer creatures than
 * training worlds. In a crowd, good foragers eat nearly everything and all score
 * the same, because food runs out and not because they are equally clever.
 */
export const TEST_SETTINGS: Readonly<Settings> = { ...DEFAULT_SETTINGS, creatures: 10 };
export const TEST_SECONDS = 40;
export const TEST_WORLDS = 15;
/** Scripted hunters in each test world, when testing with predators. */
export const TEST_PREDATORS = 3;

/**
 * Average food eaten per creature over the test worlds. The worlds depend only
 * on their number, so everything tested faces exactly the same ones.
 *
 * `controllerFor` receives the world number and returns who steers in it.
 */
export function testScore(controllerFor: (world: number) => Controller, predators = 0): number {
  const speeds = new Float32Array(TEST_SETTINGS.creatures).fill(STANDARD_TOP_SPEED);
  const ticks = Math.floor(TEST_SECONDS / DT + 0.5);
  let eaten = 0;
  for (let n = 0; n < TEST_WORLDS; n++) {
    const seed = deriveSeed(0, 'test', n);
    const world = new World({ ...TEST_SETTINGS, seed, predators }, speeds);
    const hunter = new Chaser(seed, predators);
    const controller = controllerFor(n);
    for (let t = 0; t < ticks && world.aliveCount > 0; t++) world.step(controller, hunter);
    for (const meals of world.eaten) eaten += meals;
  }
  return eaten / (TEST_WORLDS * TEST_SETTINGS.creatures);
}

/** Test score of a set of brains, spread evenly over the test worlds. */
export function testBrains(brains: Float32Array, predators = 0): number {
  const perWorld = TEST_SETTINGS.creatures;
  const places = TEST_WORLDS * perWorld;
  const size = brains.length / BRAIN_SIZE;
  return testScore((n) => {
    const chosen = new Float32Array(perWorld * BRAIN_SIZE);
    for (let i = 0; i < perWorld; i++) {
      const b = Math.floor(((n * perWorld + i) * size) / places);
      chosen.set(brains.subarray(b * BRAIN_SIZE, (b + 1) * BRAIN_SIZE), i * BRAIN_SIZE);
    }
    return new Thinker(chosen);
  }, predators);
}
