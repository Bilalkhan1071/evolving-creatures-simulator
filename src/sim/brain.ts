import { tanh } from './math.ts';

/**
 * A creature's brain: a small feedforward neural network.
 *
 *   inputs (what it senses)  ->  hidden neurons  ->  outputs (what it does)
 *
 * All of a brain's numbers sit in one flat array, so evolution can copy and
 * mutate them without knowing anything about networks. The order is:
 *
 *   hidden neuron 0:  one weight per input, then its bias
 *   hidden neuron 1:  one weight per input, then its bias
 *   ...
 *   output neuron 0:  one weight per hidden neuron, then its bias
 *   output neuron 1:  one weight per hidden neuron, then its bias
 */
export function brainSize(inputs: number, hidden: number, outputs: number): number {
  return hidden * (inputs + 1) + outputs * (hidden + 1);
}

/**
 * Runs the network once: reads `inputs`, fills in `hidden`, then `outputs`.
 *
 * Every neuron does the same thing:
 *   1. Start a total at 0.
 *   2. For each value feeding into it, add value * weight.
 *   3. Add the bias.
 *   4. Store tanh(total), which squashes it into (-1, 1).
 *
 * Hidden neurons read from `inputs`. Output neurons read from `hidden`. Without
 * the tanh between them, the two layers would collapse into one weighted sum.
 *
 * `weights` may hold many brains back to back. This one starts at `start`.
 */
export function forward(
  weights: Float32Array,
  start: number,
  inputs: Float64Array,
  hidden: Float64Array,
  outputs: Float64Array,
): void {
  const next = layer(weights, start, inputs, hidden);
  layer(weights, next, hidden, outputs);
}

/** Scratch list of the inputs that are not 0. */
const active = new Int32Array(256);

/** Computes one layer from the one before it. Returns where the next layer's weights begin. */
function layer(weights: Float32Array, start: number, from: Float64Array, to: Float64Array): number {
  // Most senses are silent at any moment, and a 0 adds nothing to any total.
  // Listing the others once saves about half the work.
  let count = 0;
  for (let i = 0; i < from.length; i++) if (from[i] !== 0) active[count++] = i;

  let w = start;
  for (let neuron = 0; neuron < to.length; neuron++) {
    let total = 0;
    for (let k = 0; k < count; k++) total += from[active[k]!]! * weights[w + active[k]!]!;
    total += weights[w + from.length]!; // The bias.
    to[neuron] = tanh(total);
    w += from.length + 1;
  }
  return w;
}
