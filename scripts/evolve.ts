/**
 * Runs evolution without a browser, one process per seed:
 *
 *   npm run evolve -- --seeds 5 --generations 60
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
import { testBrains, testScore, TEST_SETTINGS } from '../src/sim/evaluate.ts';
import { DEFAULT_EVOLUTION, Evolution, type GenerationRecord } from '../src/sim/evolution.ts';
import { clones, handWiredBrain, randomBrains } from '../src/sim/thinker.ts';
import { Wander } from '../src/sim/wander.ts';

interface Job {
  seed: number;
  generations: number;
}
interface Result {
  seed: number;
  history: GenerationRecord[];
}

function evolve({ seed, generations }: Job): Result {
  const run = Evolution.start({ ...DEFAULT_SETTINGS, seed });
  for (let g = 1; g < generations; g++) run.runGeneration();
  // Saved before the last generation, so opening the file replays it.
  mkdirSync('runs', { recursive: true });
  writeFileSync(`runs/evolve-seed-${seed}.json`, saveRun(run.checkpoint()));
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

function wholeNumber(name: string, value: string): number {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1) throw new Error(`--${name} must be a whole number above 0`);
  return n;
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      seeds: { type: 'string', default: '5' },
      generations: { type: 'string', default: '60' },
    },
  });
  const seeds = wholeNumber('seeds', values.seeds);
  const generations = wholeNumber('generations', values.generations);

  const baselines = {
    random: testBrains(randomBrains(0, 150)),
    wandering: testScore((n) => new Wander(n, TEST_SETTINGS.creatures)),
    handWired: testBrains(clones(handWiredBrain(), 150)),
  };

  // Leave two cores free, so the computer stays usable.
  const workers = Math.min(seeds, Math.max(1, cpus().length - 2));
  const queue = Array.from({ length: seeds }, (_, i) => i + 1);
  const results: Result[] = [];
  const started = performance.now();
  await Promise.all(
    Array.from({ length: workers }, async () => {
      for (let seed = queue.shift(); seed !== undefined; seed = queue.shift()) {
        const result = await inNewProcess({ seed, generations });
        results.push(result);
        const last = result.history[result.history.length - 1]!;
        console.log(
          `seed ${String(seed).padStart(3)}  test score ${last.testScore.toFixed(1).padStart(5)}` +
            `  average top speed ${last.meanTopSpeed.toFixed(1)}`,
        );
      }
    }),
  );
  results.sort((a, b) => a.seed - b.seed);

  const scores = results.map((r) => r.history[r.history.length - 1]!.testScore);
  const average = scores.reduce((a, b) => a + b, 0) / scores.length;
  const minutes = ((performance.now() - started) / 60_000).toFixed(1);
  console.log(`\nFood eaten per creature, in standard bodies and unseen worlds:`);
  console.log(`  random brains   ${baselines.random.toFixed(1)}`);
  console.log(`  wandering       ${baselines.wandering.toFixed(1)}`);
  console.log(`  wired by hand   ${baselines.handWired.toFixed(1)}`);
  console.log(
    `  evolved         ${average.toFixed(1)}  (${Math.min(...scores).toFixed(1)} to ` +
      `${Math.max(...scores).toFixed(1)} over ${seeds} seeds, ${generations} generations)`,
  );
  const beat = scores.filter((s) => s > baselines.handWired).length;
  console.log(`\n${beat} of ${seeds} runs beat the hand-wired brain. Took ${minutes} minutes.`);

  mkdirSync('results', { recursive: true });
  const summary = { settings: DEFAULT_SETTINGS, evolution: DEFAULT_EVOLUTION, generations, baselines, runs: results };
  writeFileSync('results/evolve.json', JSON.stringify(summary, null, 1) + '\n');
  console.log('Saved results/evolve.json');
}

if (process.argv.includes('--worker')) {
  process.once('message', (job: Job) => {
    process.send?.(evolve(job), () => process.disconnect());
  });
} else {
  await main();
}
