import { brainSize, forward } from './brain.ts';
import type { Controller } from './controller.ts';
import { Rng } from './rng.ts';
import {
  ENERGY_AT,
  FOOD_AT,
  HUNTER_INPUTS,
  INPUTS,
  PREDATOR_AT,
  RAYS,
  sense,
  senseAsPredator,
  SPEED_AT,
  WALL_AT,
} from './senses.ts';
import type { World } from './world.ts';

/** Hidden neurons in a standard brain. */
export const HIDDEN = 12;
/** Output 0 turns (negative is left). Output 1 speeds up or slows down. */
export const OUTPUTS = 2;
export const preyBrainSize = (hidden = HIDDEN): number => brainSize(INPUTS, hidden, OUTPUTS);
export const BRAIN_SIZE = preyBrainSize();

export const HUNTER_BRAIN_SIZE = brainSize(HUNTER_INPUTS, HIDDEN, OUTPUTS);

/** Steers each creature, or each hunter, with its own neural network. */
export class Thinker implements Controller {
  readonly inputs: Float64Array;
  /** Numbers in one brain. */
  readonly size: number;
  readonly hidden: Float64Array;
  readonly outputs = new Float64Array(OUTPUTS);
  /** Hides predators from prey, to test whether a brain makes use of seeing them. */
  blindfolded = false;

  /** `brains` holds one brain per creature, back to back. */
  constructor(
    readonly brains: Float32Array,
    private readonly kind: 'prey' | 'hunter' = 'prey',
    hidden = HIDDEN,
  ) {
    this.hidden = new Float64Array(hidden);
    this.inputs = new Float64Array(kind === 'prey' ? INPUTS : HUNTER_INPUTS);
    this.size = kind === 'prey' ? preyBrainSize(hidden) : HUNTER_BRAIN_SIZE;
  }

  /** Leaves the activations in inputs, hidden, and outputs. Changes nothing in the world. */
  think(world: World, i: number): void {
    if (this.kind === 'prey') sense(world, i, this.inputs);
    else senseAsPredator(world, i, this.inputs);
    if (this.blindfolded) this.inputs.fill(0, PREDATOR_AT, PREDATOR_AT + RAYS);
    forward(this.brains, i * this.size, this.inputs, this.hidden, this.outputs);
  }

  act(world: World, i: number, out: Float64Array): void {
    this.think(world, i);
    out[0] = this.outputs[0]!;
    out[1] = this.outputs[1]!;
  }
}

export function randomBrains(seed: number, creatures: number, hidden = HIDDEN): Float32Array {
  const rng = new Rng(seed, 'brains');
  return Float32Array.from({ length: creatures * preyBrainSize(hidden) }, () => rng.range(-1, 1));
}

export function randomHunterBrains(seed: number, hunters: number): Float32Array {
  const rng = new Rng(seed, 'hunter brains');
  return Float32Array.from({ length: hunters * HUNTER_BRAIN_SIZE }, () => rng.range(-1, 1));
}

/** Copies out the chosen brains, in the order given. */
export function pickBrains(brains: Float32Array, size: number, chosen: ArrayLike<number>): Float32Array {
  const picked = new Float32Array(chosen.length * size);
  for (let i = 0; i < chosen.length; i++) {
    picked.set(brains.subarray(chosen[i]! * size, (chosen[i]! + 1) * size), i * size);
  }
  return picked;
}

/**
 * A brain with weights chosen by a person: steer toward food, away from walls
 * and predators, and cruise. It shows what this network is capable of, and gives
 * evolution something to beat.
 */
export function handWiredBrain(): Float32Array {
  const brain = new Float32Array(BRAIN_SIZE);
  const intoHidden = (neuron: number, input: number, weight: number): void => {
    brain[neuron * (INPUTS + 1) + input] = weight;
  };
  const intoOutput = (output: number, neuron: number, weight: number): void => {
    brain[HIDDEN * (INPUTS + 1) + output * (HIDDEN + 1) + neuron] = weight;
  };
  const middle = (RAYS - 1) / 2;
  for (let ray = 0; ray < RAYS; ray++) {
    const side = ray - middle; // Negative on the left.
    // Neuron 0 leans toward the side with closer food.
    intoHidden(0, FOOD_AT + ray, side * 1.2);
    // Neuron 1 leans away from closer walls. Dead ahead, it picks right.
    intoHidden(1, WALL_AT + ray, side === 0 ? 0.8 : -Math.sign(side) * (1.2 - Math.abs(side) * 0.3));
    // Neuron 2 notices food in front.
    intoHidden(2, FOOD_AT + ray, 1 - Math.abs(side) * 0.3);
  }
  // Neuron 3 tracks speed, and neuron 4 tracks energy.
  intoHidden(3, SPEED_AT, 2);
  intoHidden(4, ENERGY_AT, 2);
  // Neurons 5 and 6 notice predators: one leans away from them, one says to hurry.
  // Turning matters most when the predator is ahead or beside, not behind.
  [2, 5, 4, 4, -4, -5, -2].forEach((weight, slice) => intoHidden(5, PREDATOR_AT + slice, weight));
  for (let slice = 0; slice < RAYS; slice++) intoHidden(6, PREDATOR_AT + slice, 4);
  intoOutput(0, 5, 5);
  intoOutput(1, 6, 3);
  intoOutput(0, 0, 2.5);
  intoOutput(0, 1, 1.5);
  intoOutput(1, 2, 1.2);
  intoOutput(1, 3, -3);
  intoOutput(1, 4, -0.4);
  brain[BRAIN_SIZE - 1] = 2; // Bias on output 1: keep moving by default.
  return brain;
}

/** The same brain for every creature. */
export function clones(brain: Float32Array, creatures: number): Float32Array {
  const all = new Float32Array(creatures * brain.length);
  for (let i = 0; i < creatures; i++) all.set(brain, i * brain.length);
  return all;
}
