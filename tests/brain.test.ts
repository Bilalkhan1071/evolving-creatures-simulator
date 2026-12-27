import { describe, expect, it } from 'vitest';
import { brainSize, forward } from '../src/sim/brain.ts';
import { DEFAULT_SETTINGS } from '../src/sim/config.ts';
import { tanh } from '../src/sim/math.ts';
import { BRAIN_SIZE, clones, handWiredBrain, randomBrains, Thinker } from '../src/sim/thinker.ts';
import { World } from '../src/sim/world.ts';

/** Runs a network and returns its activations. */
function run(weights: number[], inputs: number[], hiddenCount: number, outputCount: number, start = 0) {
  const hidden = new Float64Array(hiddenCount);
  const outputs = new Float64Array(outputCount);
  forward(Float64Array.from(weights), start, Float64Array.from(inputs), hidden, outputs);
  return { hidden, outputs };
}

describe('forward', () => {
  it('matches one neuron per layer worked out by hand', () => {
    // hidden = tanh(0.5 * 2 + 0.1), output = tanh(hidden * 3 - 0.2)
    const { hidden, outputs } = run([2, 0.1, 3, -0.2], [0.5], 1, 1);
    expect(hidden[0]).toBeCloseTo(tanh(1.1), 12);
    expect(outputs[0]).toBeCloseTo(tanh(tanh(1.1) * 3 - 0.2), 12);
  });

  it('adds up every input', () => {
    const { hidden } = run([1, 2, 3, 0.5, 0, 0], [0.1, 0.2, -0.3], 1, 1);
    expect(hidden[0]).toBeCloseTo(tanh(0.1 + 0.4 - 0.9 + 0.5), 12);
  });

  it('gives each neuron its own weights and bias', () => {
    const weights = [
      1, 0, 0, // hidden 0 copies input 0
      0, 1, 0.5, // hidden 1 copies input 1 and has a bias
      1, 1, 0, // output 0 adds both
      1, -1, 0.25, // output 1 subtracts, and has a bias
    ];
    const { hidden, outputs } = run(weights, [0.3, -0.6], 2, 2);
    const [h0, h1] = [tanh(0.3), tanh(-0.6 + 0.5)];
    expect(hidden[0]).toBeCloseTo(h0, 12);
    expect(hidden[1]).toBeCloseTo(h1, 12);
    expect(outputs[0]).toBeCloseTo(tanh(h0 + h1), 12);
    expect(outputs[1]).toBeCloseTo(tanh(h0 - h1 + 0.25), 12);
  });

  it('reads the brain that begins at `start`', () => {
    const alone = run([2, 0.1, 3, -0.2], [0.5], 1, 1);
    const second = run([9, 9, 9, 9, 2, 0.1, 3, -0.2], [0.5], 1, 1, 4);
    expect(second.outputs[0]).toBe(alone.outputs[0]);
  });

  it('leaves nothing behind from the previous run', () => {
    const weights = Float64Array.of(2, 0.1, 3, -0.2);
    const hidden = new Float64Array(1);
    const outputs = new Float64Array(1);
    forward(weights, 0, Float64Array.of(0.5), hidden, outputs);
    const first = outputs[0];
    forward(weights, 0, Float64Array.of(0.5), hidden, outputs);
    expect(outputs[0]).toBe(first);
  });
});

describe('brainSize', () => {
  it('counts every weight and bias', () => {
    expect(brainSize(1, 1, 1)).toBe(4);
    expect(brainSize(23, 12, 2)).toBe(314);
  });
});

describe('Thinker', () => {
  const settings = { ...DEFAULT_SETTINGS, creatures: 60, foodCapacity: 120, foodPerSecond: 4 };
  const live = (brains: Float64Array, ticks: number): World => {
    const world = new World(settings);
    const thinker = new Thinker(brains);
    for (let t = 0; t < ticks; t++) world.step(thinker);
    return world;
  };

  it('gives the same run for the same brains', () => {
    const run = (): string => live(randomBrains(4, 60), 600).fingerprint();
    expect(run()).toBe(run());
  });

  it('can be inspected without changing the run', () => {
    const world = new World(settings);
    const thinker = new Thinker(randomBrains(4, 60));
    for (let t = 0; t < 600; t++) {
      thinker.think(world, t % 60);
      world.step(thinker);
    }
    expect(world.fingerprint()).toBe(live(randomBrains(4, 60), 600).fingerprint());
  });

  it('feeds creatures far better when hand-wired than when random', () => {
    const meals = (brains: Float64Array): number =>
      live(brains, 1800).eaten.reduce((a, b) => a + b, 0);
    expect(handWiredBrain()).toHaveLength(BRAIN_SIZE);
    expect(meals(clones(handWiredBrain(), 60))).toBeGreaterThan(meals(randomBrains(4, 60)) * 1.5);
  });
});
