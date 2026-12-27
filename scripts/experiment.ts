/**
 * The experiment described in EXPERIMENT.md:
 *
 *   npm run experiment
 *
 * Writes results/experiment.json, one record per evolutionary run. Runs already
 * in the file are kept, so an interrupted experiment can be continued.
 * Afterwards, `npm run analyze` does the statistics and draws the charts.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { testBrains, testHunterBrains, testPrey, TEST_PREDATORS, type TestResult } from '../src/sim/evaluate.ts';
import { firstPopulation, type EvolutionSettings, type GenerationRecord } from '../src/sim/evolution.ts';
import { clones, handWiredBrain, HIDDEN } from '../src/sim/thinker.ts';
import { Wander } from '../src/sim/wander.ts';
import { startRun, type Condition } from './conditions.ts';
import { runJobs, serveJobs, wholeNumber } from './pool.ts';

/**
 * Seeds and test worlds. The experiment's own were never used while tuning.
 * The pilot has separate ones, so that it can be repeated freely.
 */
const PLANS = {
  experiment: { firstSeed: 2001, set: 'experiment' },
  pilot: { firstSeed: 1, set: 'pilot' },
};
type Plan = keyof typeof PLANS;
const WORLDS = 60;
/** Slow, standard, and fast bodies. */
export const TEST_SPEEDS = [50, 80, 110];

interface Group {
  condition: Condition;
  changes?: Partial<EvolutionSettings>;
}
const GROUPS: Record<string, Group> = {
  none: { condition: 'none' },
  scripted: { condition: 'scripted' },
  learning: { condition: 'learning' },
  chance: { condition: 'chance' },
  'scripted, 6 hidden': { condition: 'scripted', changes: { hidden: 6 } },
  'scripted, 24 hidden': { condition: 'scripted', changes: { hidden: 24 } },
  'scripted, no crossover': { condition: 'scripted', changes: { crossover: 0 } },
};

export interface Measurements {
  /** Results at each of TEST_SPEEDS, without and with predators. */
  alone: TestResult[];
  hunted: TestResult[];
  /** Standard bodies, with predators present but hidden from view. */
  blindfolded: TestResult;
  /** The evolved bodies, steered by the hand-wired brain. */
  bodies: TestResult;
  /** Evolved brains in their own evolved bodies. */
  whole: TestResult;
}
export interface RunResult extends Measurements {
  group: string;
  seed: number;
  meanTopSpeed: number;
  history: GenerationRecord[];
  /** Catches per hunter when hunters (first index) meet prey (second) of other generations. */
  timeTravel?: { generations: number[]; catches: number[][] };
}
export interface Results {
  generations: number;
  baselines: Record<string, Measurements>;
  runs: RunResult[];
}

interface Job {
  group: string;
  seed: number;
  generations: number;
  plan: Plan;
}

function measure(
  plan: Plan,
  brains: Float32Array,
  topSpeeds: Float32Array,
  hidden = HIDDEN,
): Measurements {
  const base = { worlds: WORLDS, set: PLANS[plan].set };
  const hunted = { ...base, predators: TEST_PREDATORS };
  return {
    alone: TEST_SPEEDS.map((topSpeed) => testBrains(brains, { ...base, hidden, topSpeed })),
    hunted: TEST_SPEEDS.map((topSpeed) => testBrains(brains, { ...hunted, hidden, topSpeed })),
    blindfolded: testBrains(brains, { ...hunted, hidden, blindfolded: true }),
    bodies: testBrains(handWiredBrain(), { ...hunted, topSpeed: topSpeeds }),
    whole: testBrains(brains, { ...hunted, hidden, topSpeed: topSpeeds }),
  };
}

function runOne({ group, seed, generations, plan }: Job): RunResult {
  const { condition, changes = {} } = GROUPS[group]!;
  const run = startRun(condition, seed, generations, { skillEvery: 20, ...changes });
  const stops = new Set([1, ...[0.1, 0.25, 0.5, 1].map((share) => Math.round(generations * share))]);
  const kept: { generation: number; prey: Float32Array; hunters: Float32Array }[] = [];
  for (;;) {
    if (run.hunters && stops.has(run.generation)) {
      kept.push({ generation: run.generation, prey: run.population.brains, hunters: run.hunters.brains });
    }
    if (run.generation === generations) break;
    run.runGeneration();
  }
  // Measured before the last generation lives, because living ends in breeding.
  const { brains, topSpeeds, hidden } = run.population;
  const measurements = measure(plan, brains, topSpeeds, hidden);
  const last = run.runGeneration();
  return {
    group,
    seed,
    ...measurements,
    meanTopSpeed: last.meanTopSpeed,
    history: [...run.history],
    ...(kept.length > 0 && {
      timeTravel: {
        generations: kept.map((k) => k.generation),
        catches: kept.map((h) => kept.map((p) => testHunterBrains(h.hunters, p.prey))),
      },
    }),
  };
}

function measureBaselines(plan: Plan): Results['baselines'] {
  const first = firstPopulation(0, 150);
  const wandering = (options: object): TestResult =>
    testPrey((n, creatures) => new Wander(n, creatures), { worlds: WORLDS, set: PLANS[plan].set, ...options });
  const hunted = wandering({ predators: TEST_PREDATORS });
  return {
    random: measure(plan, first.brains, first.topSpeeds),
    handWired: measure(plan, clones(handWiredBrain(), 150), new Float32Array(150).fill(80)),
    wandering: {
      alone: TEST_SPEEDS.map((topSpeed) => wandering({ topSpeed })),
      hunted: TEST_SPEEDS.map((topSpeed) => wandering({ topSpeed, predators: TEST_PREDATORS })),
      blindfolded: hunted,
      bodies: hunted,
      whole: hunted,
    },
  };
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      seeds: { type: 'string', default: '24' },
      generations: { type: 'string', default: '200' },
      groups: { type: 'string', default: Object.keys(GROUPS).join(';') },
      pilot: { type: 'boolean', default: false },
    },
  });
  const seeds = wholeNumber('seeds', values.seeds);
  const generations = wholeNumber('generations', values.generations);
  const plan: Plan = values.pilot ? 'pilot' : 'experiment';
  const out = `results/${plan}.json`;
  const groups = values.groups.split(';');
  for (const g of groups) if (!GROUPS[g]) throw new Error(`Unknown group "${g}". Choose from: ${Object.keys(GROUPS).join('; ')}`);
  mkdirSync('results', { recursive: true });

  let results: Results = { generations, baselines: {}, runs: [] };
  if (existsSync(out)) {
    results = JSON.parse(readFileSync(out, 'utf8'));
    if (results.generations !== generations) {
      throw new Error(`${out} holds runs of ${results.generations} generations, not ${generations}. Move it away first.`);
    }
  }
  results.baselines = measureBaselines(plan);

  const done = new Set(results.runs.map((r) => `${r.group}/${r.seed}`));
  const jobs: Job[] = [];
  // By seed first, so stopping early leaves every group with the same seeds.
  for (let i = 0; i < seeds; i++) {
    for (const group of groups) {
      const seed = PLANS[plan].firstSeed + i;
      if (!done.has(`${group}/${seed}`)) jobs.push({ group, seed, generations, plan });
    }
  }
  const started = performance.now();
  let finished = 0;
  await runJobs<Job, RunResult>(fileURLToPath(import.meta.url), jobs, (result) => {
    results.runs.push(result);
    results.runs.sort((a, b) => a.seed - b.seed || a.group.localeCompare(b.group));
    writeFileSync(out, JSON.stringify(results));
    const minutes = (performance.now() - started) / 60_000;
    console.log(`${++finished}/${jobs.length}  ${result.group}, seed ${result.seed}  (${minutes.toFixed(1)} min)`);
  });
  console.log(`Saved ${out}`);
}

if (process.argv.includes('--worker')) serveJobs(runOne);
else if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
