/**
 * Runs evolution without a browser, one process per seed:
 *
 *   npm run evolve -- --seeds 5 --generations 60
 *
 * Add --predators 6 to evolve among scripted predators.
 *
 * Writes a summary to results/ and each final population to runs/.
 */
import { fork } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { saveRun } from '../src/io/run-file.ts';
import { DEFAULT_SETTINGS } from '../src/sim/config.ts';
import { testBrains, testScore, TEST_PREDATORS, TEST_SETTINGS } from '../src/sim/evaluate.ts';
import { DEFAULT_EVOLUTION, Evolution, type GenerationRecord } from '../src/sim/evolution.ts';
import { clones, handWiredBrain, randomBrains } from '../src/sim/thinker.ts';
import { Wander } from '../src/sim/wander.ts';

interface Job {
  seed: number;
  generations: number;
  predators: number;
}
interface Scores {
  alone: number;
  hunted: number;
}
interface Result {
  seed: number;
  history: GenerationRecord[];
}

function evolve({ seed, generations, predators }: Job): Result {
  const run = Evolution.start({ ...DEFAULT_SETTINGS, seed, predators });
  for (let g = 1; g < generations; g++) run.runGeneration();
  // Saved before the last generation, so opening the file replays it.
  mkdirSync('runs', { recursive: true });
  writeFileSync(`runs/predators-${predators}-seed-${seed}.json`, saveRun(run.checkpoint()));
  run.runGeneration();
  return { seed, history: [...run.history] };
}

function inNewProcess(job: Job): Promise<Result> {
  return new Promise((resolve, reject) => {
    const child = fork(fileURLToPath(import.meta.url), ['--worker']);
    let result: Result | undefined;
    child.once('message', (message) => (result = message as Result));
    child.once('error', reject);
    child.once('exit', (code) =>
      result ? resolve(result) : reject(new Error(`Seed ${job.seed} failed with exit code ${code}`)),
    );
    child.send(job);
  });
}

function wholeNumber(name: string, value: string, least = 1): number {
  const n = Number(value);
  if (!Number.isInteger(n) || n < least) throw new Error(`--${name} must be a whole number, at least ${least}`);
  return n;
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      seeds: { type: 'string', default: '5' },
      generations: { type: 'string', default: '60' },
      predators: { type: 'string', default: '0' },
    },
  });
  const seeds = wholeNumber('seeds', values.seeds);
  const generations = wholeNumber('generations', values.generations);

  const predators = wholeNumber('predators', values.predators, 0);

  // Everything is tested both without and with scripted predators.
  const both = (score: (predators: number) => number): Scores => ({
    alone: score(0),
    hunted: score(TEST_PREDATORS),
  });
  const random = randomBrains(0, 150);
  const handWired = clones(handWiredBrain(), 150);
  const baselines = {
    random: both((p) => testBrains(random, p)),
    wandering: both((p) => testScore((n) => new Wander(n, TEST_SETTINGS.creatures), p)),
    handWired: both((p) => testBrains(handWired, p)),
  };

  // Leave two cores free, so the computer stays usable.
  const workers = Math.min(seeds, Math.max(1, cpus().length - 2));
  const queue = Array.from({ length: seeds }, (_, i) => i + 1);
  const results: Result[] = [];
  const started = performance.now();
  await Promise.all(
    Array.from({ length: workers }, async () => {
      for (let seed = queue.shift(); seed !== undefined; seed = queue.shift()) {
        const result = await inNewProcess({ seed, generations, predators });
        results.push(result);
        const last = result.history[result.history.length - 1]!;
        console.log(
          `seed ${String(seed).padStart(3)}  skill ${last.testScore.toFixed(1).padStart(5)} alone,` +
            ` ${last.testScoreHunted.toFixed(1).padStart(5)} with predators` +
            `  average top speed ${last.meanTopSpeed.toFixed(1)}`,
        );
      }
    }),
  );
  results.sort((a, b) => a.seed - b.seed);

  const last = results.map((r) => r.history[r.history.length - 1]!);
  const summarise = (values: number[]): string => {
    const average = values.reduce((a, b) => a + b, 0) / values.length;
    return `${average.toFixed(1)} (${Math.min(...values).toFixed(1)} to ${Math.max(...values).toFixed(1)})`;
  };
  const row = (name: string, alone: string, hunted: string): void =>
    console.log(`  ${name.padEnd(16)}${alone.padEnd(22)}${hunted}`);
  console.log(`\nFood eaten per creature, in standard bodies and unseen worlds:\n`);
  row('', 'No predators', 'With predators');
  for (const [name, score] of Object.entries({
    'Random brains': baselines.random,
    Wandering: baselines.wandering,
    'Wired by hand': baselines.handWired,
  })) {
    row(name, score.alone.toFixed(1), score.hunted.toFixed(1));
  }
  row('Evolved', summarise(last.map((r) => r.testScore)), summarise(last.map((r) => r.testScoreHunted)));
  console.log(`\nAverage top speed: ${summarise(last.map((r) => r.meanTopSpeed))}`);
  console.log(`${seeds} seeds, ${generations} generations, ${predators} predators while evolving.`);
  console.log(`Took ${((performance.now() - started) / 60_000).toFixed(1)} minutes.`);

  mkdirSync('results', { recursive: true });
  const summary = { settings: { ...DEFAULT_SETTINGS, predators }, evolution: DEFAULT_EVOLUTION, generations, baselines, runs: results };
  const path = `results/evolve-predators-${predators}.json`;
  writeFileSync(path, JSON.stringify(summary, null, 1) + '\n');
  console.log(`Saved ${path}`);
}

if (process.argv.includes('--worker')) {
  process.once('message', (job: Job) => {
    process.send?.(evolve(job), () => process.disconnect());
  });
} else {
  await main();
}
