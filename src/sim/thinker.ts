import { brainSize, forward } from './brain.ts';
import type { Controller } from './controller.ts';
import { Rng } from './rng.ts';
import { ENERGY_AT, FOOD_AT, INPUTS, RAYS, sense, SPEED_AT, WALL_AT } from './senses.ts';
import type { World } from './world.ts';

export const HIDDEN = 12;
/** Output 0 turns (negative is left). Output 1 speeds up or slows down. */
export const OUTPUTS = 2;
export const BRAIN_SIZE = brainSize(INPUTS, HIDDEN, OUTPUTS);

/** Steers each creature with its own neural network. */
export class Thinker implements Controller {
  readonly inputs = new Float64Array(INPUTS);
  readonly hidden = new Float64Array(HIDDEN);
  readonly outputs = new Float64Array(OUTPUTS);

  /** `brains` holds one brain per creature, back to back. */
  constructor(readonly brains: Float64Array) {}

  /** Leaves the activations in inputs, hidden, and outputs. Changes nothing in the world. */
  think(world: World, i: number): void {
    sense(world, i, this.inputs);
    forward(this.brains, i * BRAIN_SIZE, this.inputs, this.hidden, this.outputs);
  }

  act(world: World, i: number, out: Float64Array): void {
    this.think(world, i);
    out[0] = this.outputs[0]!;
    out[1] = this.outputs[1]!;
  }
}

export function randomBrains(seed: number, creatures: number): Float64Array {
  const rng = new Rng(seed, 'brains');
  return Float64Array.from({ length: creatures * BRAIN_SIZE }, () => rng.range(-1, 1));
}

/**
 * A brain with weights chosen by a person: steer toward food, away from walls,
 * and cruise. It shows what this network is capable of, and gives evolution
 * something to beat.
 */
export function handWiredBrain(): Float64Array {
  const brain = new Float64Array(BRAIN_SIZE);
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
  intoOutput(0, 0, 2.5);
  intoOutput(0, 1, 1.5);
  intoOutput(1, 2, 1.2);
  intoOutput(1, 3, -3);
  intoOutput(1, 4, -0.4);
  brain[BRAIN_SIZE - 1] = 2; // Bias on output 1: keep moving by default.
  return brain;
}

/** The same brain for every creature. */
export function clones(brain: Float64Array, creatures: number): Float64Array {
  const all = new Float64Array(creatures * brain.length);
  for (let i = 0; i < creatures; i++) all.set(brain, i * brain.length);
  return all;
}
