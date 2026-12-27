/**
 * Evolves one condition and prints how it compares with the baselines:
 *
 *   npm run evolve -- --condition scripted --seeds 8 --generations 60
 *
 * This is for trying things out. The experiment itself is `npm run experiment`.
 * Each run is saved to runs/.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { saveRun } from '../src/io/run-file.ts';
import { testBrains, testPrey, TEST_PREDATORS } from '../src/sim/evaluate.ts';
import type { GenerationRecord } from '../src/sim/evolution.ts';
import { clones, handWiredBrain, randomBrains } from '../src/sim/thinker.ts';
import { Wander } from '../src/sim/wander.ts';
import { CONDITIONS, startRun, type Condition } from './conditions.ts';
import { runJobs, serveJobs, wholeNumber } from './pool.ts';

interface Job {
  condition: Condition;
  seed: number;
  generations: number;
}

function evolve({ condition, seed, generations }: Job): GenerationRecord {
  const run = startRun(condition, seed, generations, { skillEvery: generations });
  for (let g = 1; g < generations; g++) run.runGeneration();
  // Saved before the last generation, so opening the file replays it.
  mkdirSync('runs', { recursive: true });
  writeFileSync(`runs/${condition}-seed-${seed}.json`, saveRun(run.checkpoint()));
  return run.runGeneration();
}

function range(values: number[]): string {
  const average = values.reduce((a, b) => a + b, 0) / values.length;
  return `${average.toFixed(1)} (${Math.min(...values).toFixed(1)} to ${Math.max(...values).toFixed(1)})`;
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      condition: { type: 'string', default: 'scripted' },
      seeds: { type: 'string', default: '8' },
      generations: { type: 'string', default: '60' },
    },
  });
  const condition = CONDITIONS.find((c) => c === values.condition);
  if (!condition) throw new Error(`--condition must be one of: ${CONDITIONS.join(', ')}`);
  const seeds = wholeNumber('seeds', values.seeds);
  const generations = wholeNumber('generations', values.generations);

  const jobs = Array.from({ length: seeds }, (_, i) => ({ condition, seed: i + 1, generations }));
  const last: GenerationRecord[] = [];
  await runJobs<Job, GenerationRecord>(fileURLToPath(import.meta.url), jobs, (record, { seed }) => {
    last.push(record);
    console.log(`seed ${seed} finished`);
  });

  const hunted = { predators: TEST_PREDATORS };
  const random = randomBrains(0, 150);
  const handWired = clones(handWiredBrain(), 150);
  const row = (name: string, alone: string, withPredators: string): void =>
    console.log(`  ${name.padEnd(16)}${alone.padEnd(22)}${withPredators}`);
  console.log('\nFood eaten per creature, in standard bodies and unseen worlds:\n');
  row('', 'No predators', 'With predators');
  row('Random brains', testBrains(random).food.toFixed(1), testBrains(random, hunted).food.toFixed(1));
  const wander = (n: number, creatures: number): Wander => new Wander(n, creatures);
  row('Wandering', testPrey(wander).food.toFixed(1), testPrey(wander, hunted).food.toFixed(1));
  row('Wired by hand', testBrains(handWired).food.toFixed(1), testBrains(handWired, hunted).food.toFixed(1));
  row('Evolved', range(last.map((r) => r.skill!.alone)), range(last.map((r) => r.skill!.hunted)));
  console.log(`\nAverage top speed: ${range(last.map((r) => r.meanTopSpeed))}`);
}

if (process.argv.includes('--worker')) serveJobs(evolve);
else await main();
