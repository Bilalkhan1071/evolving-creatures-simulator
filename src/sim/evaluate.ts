import { DEFAULT_SETTINGS, DT, type Settings } from './config.ts';
import { Chaser } from './chaser.ts';
import type { Controller } from './controller.ts';
import { deriveSeed } from './rng.ts';
import { BRAIN_SIZE, handWiredBrain, HIDDEN, HUNTER_BRAIN_SIZE, pickBrains, preyBrainSize, Thinker } from './thinker.ts';
import { World } from './world.ts';

/** The one body every brain is tested in, so that no brain can win by being fast. */
export const STANDARD_TOP_SPEED = 80;

/**
 * Worlds for testing brains after training. They hold far fewer creatures than
 * training worlds. In a crowd, good foragers eat nearly everything and all score
 * the same, because food runs out and not because they are equally clever.
 */
const TEST_SETTINGS: Readonly<Settings> = { ...DEFAULT_SETTINGS, creatures: 10 };
const TEST_SECONDS = 60;
/** Scripted hunters in each test world, when testing with predators. */
export const TEST_PREDATORS = 3;

export interface TestOptions {
  predators?: number;
  worlds?: number;
  /** One speed for everyone, or a population's own speeds to test its bodies. */
  topSpeed?: number | Float32Array;
  /**
   * Names a set of worlds. The default set is seen while settings are being
   * tuned, so the final experiment uses a set of its own.
   */
  set?: string;
}

export interface TestResult {
  /** Average food eaten per creature. */
  food: number;
  /** Share of creatures caught, from 0 to 1. */
  caught: number;
}

/**
 * Lets something steer standard-bodied prey through a set of worlds that were
 * never used for training. A world depends only on its set and number, so
 * everything tested faces exactly the same ones.
 *
 * `controllerFor` receives the world number and how many creatures it steers.
 */
export function testPrey(
  controllerFor: (world: number, creatures: number, worlds: number) => Controller,
  { predators = 0, worlds = 15, topSpeed = STANDARD_TOP_SPEED, set = 'test' }: TestOptions = {},
): TestResult {
  const { creatures } = TEST_SETTINGS;
  const ticks = Math.floor(TEST_SECONDS / DT + 0.5);
  let food = 0;
  let caught = 0;
  for (let n = 0; n < worlds; n++) {
    const seed = deriveSeed(0, set, n);
    const speeds =
      typeof topSpeed === 'number'
        ? new Float32Array(creatures).fill(topSpeed)
        : spread(topSpeed.length, creatures, n, worlds).map((i) => topSpeed[i]!);
    const world = new World({ ...TEST_SETTINGS, seed, predators }, speeds);
    const hunter = new Chaser(seed, predators);
    const controller = controllerFor(n, creatures, worlds);
    for (let t = 0; t < ticks && world.aliveCount > 0; t++) world.step(controller, hunter);
    for (const meals of world.eaten) food += meals;
    caught += world.caughtCount;
  }
  return { food: food / (worlds * creatures), caught: caught / (worlds * creatures) };
}

/** Tests a set of brains, spread evenly over the worlds. */
export function testBrains(
  brains: Float32Array,
  options: TestOptions & { blindfolded?: boolean; hidden?: number } = {},
): TestResult {
  const { blindfolded = false, hidden = HIDDEN } = options;
  const size = preyBrainSize(hidden);
  return testPrey((n, creatures, worlds) => {
    const chosen = spread(brains.length / size, creatures, n, worlds);
    const thinker = new Thinker(pickBrains(brains, size, chosen), 'prey', hidden);
    thinker.blindfolded = blindfolded;
    return thinker;
  }, options);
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
