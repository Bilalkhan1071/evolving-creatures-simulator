/**
 * Runs evolution without a browser, one process per seed:
 *
 *   npm run evolve -- --seeds 5 --generations 60
 *
 * --mode is none (no predators), scripted, or learning (hunters evolve too).
 *
 * Writes a summary to results/ and each final population to runs/.
 */
import { fork } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { saveRun } from '../src/io/run-file.ts';
import { Chaser } from '../src/sim/chaser.ts';
import { DEFAULT_SETTINGS, type Settings } from '../src/sim/config.ts';
import {
  HUNTER_TEST,
  testBrains,
  testHunterBrains,
  testHunters,
  testScore,
  TEST_PREDATORS,
  TEST_SETTINGS,
} from '../src/sim/evaluate.ts';
import {
  DEFAULT_EVOLUTION,
  Evolution,
  HUNTER_POPULATION,
  SKILL_EVERY,
  type EvolutionSettings,
  type GenerationRecord,
} from '../src/sim/evolution.ts';
import { clones, handWiredBrain, randomBrains } from '../src/sim/thinker.ts';
import { Wander } from '../src/sim/wander.ts';

const MODES = ['none', 'scripted', 'learning'] as const;

const settingsFor = (mode: Mode, seed: number): Settings => ({
  ...DEFAULT_SETTINGS,
  seed,
  predators: mode === 'none' ? 0 : 6,
});
const evolutionFor = (mode: Mode): EvolutionSettings => ({
  ...DEFAULT_EVOLUTION,
  hunters: mode === 'learning' ? HUNTER_POPULATION : 0,
});

interface Job {
  seed: number;
  generations: number;
  mode: Mode;
}
type Mode = (typeof MODES)[number];
interface Scores {
  alone: number;
  hunted: number;
}
/** Catches per hunter when hunters and prey from different generations meet. */
interface TimeTravel {
  generations: number[];
  /** catches[h][p]: hunters from generations[h], prey from generations[p]. */
  catches: number[][];
}
interface Result {
  seed: number;
  history: GenerationRecord[];
  timeTravel?: TimeTravel;
}

function evolve({ seed, generations, mode }: Job): Result {
  const run = Evolution.start(settingsFor(mode, seed), evolutionFor(mode));
  const kept: { generation: number; prey: Float32Array; hunters: Float32Array }[] = [];
  const keep = new Set([1, ...[0.25, 0.5, 1].map((share) => Math.round(generations * share))]);
  const keepIfWanted = (): void => {
    if (!run.hunters || !keep.has(run.generation)) return;
    kept.push({ generation: run.generation, prey: run.population.brains, hunters: run.hunters.brains });
  };
  for (let g = 1; g < generations; g++) {
    keepIfWanted();
    run.runGeneration();
  }
  keepIfWanted();
  // Saved before the last generation, so opening the file replays it.
  mkdirSync('runs', { recursive: true });
  writeFileSync(`runs/${mode}-seed-${seed}.json`, saveRun(run.checkpoint()));
  run.runGeneration();
  if (kept.length === 0) return { seed, history: [...run.history] };
  const timeTravel = {
    generations: kept.map((k) => k.generation),
    catches: kept.map((h) => kept.map((p) => testHunterBrains(h.hunters, p.prey))),
  };
  return { seed, history: [...run.history], timeTravel };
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
      mode: { type: 'string', default: 'none' },
    },
  });
  const seeds = wholeNumber('seeds', values.seeds);
  const generations = wholeNumber('generations', values.generations);

  const mode = MODES.find((m) => m === values.mode);
  if (!mode) throw new Error(`--mode must be one of: ${MODES.join(', ')}`);
  if (generations % SKILL_EVERY !== 0) {
    throw new Error(`--generations must be a multiple of ${SKILL_EVERY}, so that the last one is tested`);
  }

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
        const result = await inNewProcess({ seed, generations, mode });
        results.push(result);
        const last = result.history[result.history.length - 1]!;
        console.log(
          `seed ${String(seed).padStart(3)}  skill ${last.skill!.alone.toFixed(1).padStart(5)} alone,` +
            ` ${last.skill!.hunted.toFixed(1).padStart(5)} with predators` +
            `  average top speed ${last.meanTopSpeed.toFixed(1)}`,
        );
      }
    }),
  );
  results.sort((a, b) => a.seed - b.seed);

  const last = results.map((r) => r.history[r.history.length - 1]!);
  const summarise = (values: number[], digits = 1): string => {
    const average = values.reduce((a, b) => a + b, 0) / values.length;
    return `${average.toFixed(digits)} (${Math.min(...values).toFixed(digits)} to ${Math.max(...values).toFixed(digits)})`;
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
  row('Evolved', summarise(last.map((r) => r.skill!.alone)), summarise(last.map((r) => r.skill!.hunted)));
  if (mode === 'learning') {
    const scripted = testHunters((_, seed) => new Chaser(seed, HUNTER_TEST.hunters));
    console.log(`\nCatches per hunter against fixed prey:`);
    console.log(`  Scripted  ${scripted.toFixed(2)}`);
    console.log(`  Evolved   ${summarise(last.map((r) => r.skill!.hunters!), 2)}`);

    // An arms race shows here as more catches going down and fewer going right.
    const { generations: when } = results[0]!.timeTravel!;
    console.log(`\nCatches per hunter when generations meet, averaged over seeds:\n`);
    console.log(`  ${''.padEnd(16)}${when.map((g) => `Prey ${g}`.padEnd(10)).join('')}`);
    when.forEach((g, h) => {
      const cells = when.map((_, p) => {
        const values = results.map((r) => r.timeTravel!.catches[h]![p]!);
        return (values.reduce((a, b) => a + b, 0) / values.length).toFixed(2).padEnd(10);
      });
      console.log(`  ${`Hunters ${g}`.padEnd(16)}${cells.join('')}`);
    });
  }
  console.log(`\nAverage top speed: ${summarise(last.map((r) => r.meanTopSpeed))}`);
  console.log(`${seeds} seeds, ${generations} generations, predators while evolving: ${mode}.`);
  console.log(`Took ${((performance.now() - started) / 60_000).toFixed(1)} minutes.`);

  mkdirSync('results', { recursive: true });
  const summary = { mode, settings: settingsFor(mode, 0), evolution: evolutionFor(mode), generations, baselines, runs: results };
  const path = `results/evolve-${mode}-${generations}.json`;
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
