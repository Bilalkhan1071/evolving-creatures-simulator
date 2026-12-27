import { DEFAULT_SETTINGS, DT, type Settings } from './config.ts';
import { Chaser } from './chaser.ts';
import type { Controller } from './controller.ts';
import { deriveSeed } from './rng.ts';
import { BRAIN_SIZE, handWiredBrain, HUNTER_BRAIN_SIZE, pickBrains, Thinker } from './thinker.ts';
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
  const size = brains.length / BRAIN_SIZE;
  return testScore((n) => {
    const chosen = spread(size, TEST_SETTINGS.creatures, n, TEST_WORLDS);
    return new Thinker(pickBrains(brains, BRAIN_SIZE, chosen));
  }, predators);
}

export const HUNTER_TEST = { worlds: 16, hunters: 3, prey: 30, seconds: 20 } as const;

/** Picks which of `size` brains take the `count` places in world n, spread evenly over all worlds. */
function spread(size: number, count: number, n: number, worlds: number): number[] {
  return Array.from({ length: count }, (_, i) => Math.floor(((n * count + i) * size) / (worlds * count)));
}

/**
 * Average catches per hunter over fixed worlds. Unless other prey are given,
 * they face the hand-wired brain, which never changes. Catches during evolution
 * cannot show progress, because the prey are improving too.
 *
 * All prey have the standard body, so this compares brains and not speed.
 */
export function testHunters(
  hunterFor: (world: number, seed: number) => Controller,
  preyBrains: Float32Array = handWiredBrain(),
): number {
  const { worlds, hunters, prey, seconds } = HUNTER_TEST;
  const speeds = new Float32Array(prey).fill(STANDARD_TOP_SPEED);
  const ticks = Math.floor(seconds / DT + 0.5);
  let caught = 0;
  for (let n = 0; n < worlds; n++) {
    const seed = deriveSeed(0, 'hunter test', n);
    const world = new World({ ...DEFAULT_SETTINGS, creatures: prey, predators: hunters, seed }, speeds);
    const hunter = hunterFor(n, seed);
    const chosen = spread(preyBrains.length / BRAIN_SIZE, prey, n, worlds);
    const target = new Thinker(pickBrains(preyBrains, BRAIN_SIZE, chosen));
    for (let t = 0; t < ticks && world.aliveCount > 0; t++) world.step(target, hunter);
    caught += world.caughtCount;
  }
  return caught / (worlds * hunters);
}

/** Catches per hunter for a set of hunter brains, against fixed prey or the prey given. */
export function testHunterBrains(brains: Float32Array, preyBrains?: Float32Array): number {
  const { worlds, hunters } = HUNTER_TEST;
  const size = brains.length / HUNTER_BRAIN_SIZE;
  return testHunters(
    (n) => new Thinker(pickBrains(brains, HUNTER_BRAIN_SIZE, spread(size, hunters, n, worlds)), 'hunter'),
    preyBrains,
  );
}
