import { BODY, DT, type Settings } from './config.ts';
import { Chaser } from './chaser.ts';
import { testBrains, TEST_PREDATORS } from './evaluate.ts';
import { clamp } from './math.ts';
import { deriveSeed, Rng } from './rng.ts';
import { INPUTS } from './senses.ts';
import { BRAIN_SIZE, HIDDEN, randomBrains, Thinker } from './thinker.ts';
import { World } from './world.ts';

export interface EvolutionSettings {
  /** Length of every generation, in simulated seconds. */
  seconds: number;
  /** How many of the best are copied unchanged. */
  elites: number;
  /** How many creatures compete for each parent slot. More means harsher selection. */
  tournament: number;
  /** Chance that a child has two parents instead of one. */
  crossover: number;
  /** Chance that each weight changes. */
  mutationRate: number;
  /** Typical size of a change to a weight. */
  mutationSize: number;
  /** Typical size of the change to a child's top speed. */
  speedMutation: number;
}

export const DEFAULT_EVOLUTION: Readonly<EvolutionSettings> = {
  seconds: 40,
  elites: 4,
  tournament: 4,
  crossover: 0.5,
  mutationRate: 0.08,
  mutationSize: 0.4,
  speedMutation: 5,
};

/** Every heritable trait. Entry i of each array belongs to creature i. */
export interface Population {
  size: number;
  /** Brains back to back. 32-bit, so saved files are compact and still exact. */
  brains: Float32Array;
  topSpeeds: Float32Array;
}

export interface GenerationRecord {
  generation: number;
  /** Fitness: pieces of food eaten. */
  best: number;
  median: number;
  worst: number;
  mean: number;
  /** Average over everyone born, not only the survivors. */
  meanTopSpeed: number;
  survivors: number;
  /** How many predators caught. The rest of the dead starved. */
  caught: number;
  /**
   * Food eaten in the test worlds, in standard bodies. Fitness cannot show
   * progress by itself: when everyone improves, they compete for the same food.
   */
  testScore: number;
  /** The same test with scripted predators added. */
  testScoreHunted: number;
}

export function firstPopulation(seed: number, size: number): Population {
  const rng = new Rng(seed, 'bodies');
  return {
    size,
    brains: randomBrains(seed, size),
    topSpeeds: Float32Array.from({ length: size }, () =>
      rng.range(BODY.minTopSpeed, BODY.maxTopSpeed),
    ),
  };
}

/** Picks a few creatures at random and returns the fittest of them. */
export function pickParent(fitness: ArrayLike<number>, tournament: number, rng: Rng): number {
  let best = rng.int(fitness.length);
  for (let round = 1; round < tournament; round++) {
    const rival = rng.int(fitness.length);
    if (fitness[rival]! > fitness[best]!) best = rival;
  }
  return best;
}

/** Creature indices from fittest to least fit. Equal fitness keeps index order. */
export function rank(fitness: ArrayLike<number>): number[] {
  return Array.from({ length: fitness.length }, (_, i) => i).sort(
    (a, b) => fitness[b]! - fitness[a]! || a - b,
  );
}

/**
 * Mixes two brains into `child`, one whole neuron at a time. A neuron's weights
 * only make sense together, so it comes from one parent or the other, never half
 * of each.
 */
export function crossBrains(a: Float32Array, b: Float32Array, child: Float32Array, rng: Rng): void {
  let w = 0;
  while (w < child.length) {
    const neuronSize = w < HIDDEN * (INPUTS + 1) ? INPUTS + 1 : HIDDEN + 1;
    const from = rng.next() < 0.5 ? a : b;
    for (let end = w + neuronSize; w < end; w++) child[w] = from[w]!;
  }
}

/** Nudges a random few weights: mostly small changes, sometimes large ones. */
export function mutateBrain(brain: Float32Array, rate: number, size: number, rng: Rng): void {
  for (let w = 0; w < brain.length; w++) {
    if (rng.next() < rate) brain[w]! += rng.normal() * size;
  }
}

/** Builds the next generation from this one and how well each creature did. */
export function breed(
  parents: Population,
  fitness: ArrayLike<number>,
  settings: EvolutionSettings,
  rng: Rng,
): Population {
  const { size } = parents;
  const children: Population = {
    size,
    brains: new Float32Array(parents.brains.length),
    topSpeeds: new Float32Array(size),
  };
  const brainOf = (p: Population, i: number): Float32Array =>
    p.brains.subarray(i * BRAIN_SIZE, (i + 1) * BRAIN_SIZE);

  const ranking = rank(fitness);
  const elites = Math.min(settings.elites, size);
  for (let child = 0; child < size; child++) {
    const brain = brainOf(children, child);
    if (child < elites) {
      // Elites survive unchanged, so a lucky mutation cannot lose the best brain.
      brain.set(brainOf(parents, ranking[child]!));
      children.topSpeeds[child] = parents.topSpeeds[ranking[child]!]!;
      continue;
    }
    const a = pickParent(fitness, settings.tournament, rng);
    let speed = parents.topSpeeds[a]!;
    if (rng.next() < settings.crossover) {
      const b = pickParent(fitness, settings.tournament, rng);
      crossBrains(brainOf(parents, a), brainOf(parents, b), brain, rng);
      if (rng.next() < 0.5) speed = parents.topSpeeds[b]!;
    } else {
      brain.set(brainOf(parents, a));
    }
    mutateBrain(brain, settings.mutationRate, settings.mutationSize, rng);
    speed += rng.normal() * settings.speedMutation;
    children.topSpeeds[child] = clamp(speed, BODY.minTopSpeed, BODY.maxTopSpeed);
  }
  return children;
}

/** Where an evolutionary run stands at the start of a generation. Enough to resume it exactly. */
export interface Checkpoint {
  settings: Settings;
  evolution: EvolutionSettings;
  generation: number;
  population: Population;
  history: GenerationRecord[];
}

/**
 * One evolutionary run. Each generation lives in a new world, so creatures must
 * learn to find food in general, not memorise one map.
 */
export class Evolution {
  readonly settings: Readonly<Settings>;
  readonly evolution: Readonly<EvolutionSettings>;
  readonly history: GenerationRecord[];
  generation: number;
  population: Population;
  world!: World;
  thinker!: Thinker;
  private hunter!: Chaser;

  constructor(from: Checkpoint) {
    this.settings = { ...from.settings };
    this.evolution = { ...from.evolution };
    this.generation = from.generation;
    this.population = from.population;
    this.history = [...from.history];
    this.begin();
  }

  static start(settings: Settings, evolution: EvolutionSettings = DEFAULT_EVOLUTION): Evolution {
    return new Evolution({
      settings,
      evolution,
      generation: 1,
      population: firstPopulation(settings.seed, settings.creatures),
      history: [],
    });
  }

  private begin(): void {
    const seed = deriveSeed(this.settings.seed, 'world', this.generation);
    this.world = new World({ ...this.settings, seed }, this.population.topSpeeds);
    this.thinker = new Thinker(this.population.brains);
    this.hunter = new Chaser(seed, this.settings.predators);
  }

  /** Advances one tick. Returns true if that began a new generation. */
  step(): boolean {
    this.world.step(this.thinker, this.hunter);
    const over = this.world.tick * DT >= this.evolution.seconds - 1e-9;
    if (!over && this.world.aliveCount > 0) return false;
    this.finish();
    return true;
  }

  private finish(): void {
    const { eaten, aliveCount, caughtCount } = this.world;
    this.history.push({
      ...summarise(this.generation, eaten, this.population.topSpeeds),
      survivors: aliveCount,
      caught: caughtCount,
      testScore: testBrains(this.population.brains),
      testScoreHunted: testBrains(this.population.brains, TEST_PREDATORS),
    });
    // A fresh stream per generation, so a checkpoint needs no generator state.
    const rng = new Rng(deriveSeed(this.settings.seed, 'breed', this.generation));
    this.population = breed(this.population, eaten, this.evolution, rng);
    this.generation++;
    this.begin();
  }

  runGeneration(): GenerationRecord {
    while (!this.step());
    return this.history[this.history.length - 1]!;
  }

  checkpoint(): Checkpoint {
    return {
      settings: this.settings,
      evolution: this.evolution,
      generation: this.generation,
      population: this.population,
      history: [...this.history],
    };
  }
}

export function summarise(
  generation: number,
  fitness: ArrayLike<number>,
  topSpeeds: ArrayLike<number>,
): Omit<GenerationRecord, 'survivors' | 'caught' | 'testScore' | 'testScoreHunted'> {
  const sorted = Array.from(fitness).sort((a, b) => a - b);
  const n = sorted.length;
  const mean = (values: ArrayLike<number>): number => {
    let total = 0;
    for (let i = 0; i < values.length; i++) total += values[i]!;
    return total / values.length;
  };
  return {
    generation,
    best: sorted[n - 1]!,
    median: (sorted[(n - 1) >> 1]! + sorted[n >> 1]!) / 2,
    worst: sorted[0]!,
    mean: mean(sorted),
    meanTopSpeed: mean(topSpeeds),
  };
}
