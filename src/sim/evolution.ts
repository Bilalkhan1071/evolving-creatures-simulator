import { BODY, DT, type Settings } from './config.ts';
import { Chaser } from './chaser.ts';
import type { Controller } from './controller.ts';
import { testBrains, testHunterBrains, TEST_PREDATORS } from './evaluate.ts';
import { clamp } from './math.ts';
import { deriveSeed, Rng } from './rng.ts';
import { PREDATOR } from './predators.ts';
import { HUNTER_INPUTS, INPUTS } from './senses.ts';
import {
  BRAIN_SIZE,
  HIDDEN,
  HUNTER_BRAIN_SIZE,
  pickBrains,
  randomBrains,
  randomHunterBrains,
  Thinker,
} from './thinker.ts';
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
  /** Hunters that evolve alongside the prey. 0 means predators follow the script. */
  hunters: number;
}

export const DEFAULT_EVOLUTION: Readonly<EvolutionSettings> = {
  seconds: 40,
  elites: 4,
  tournament: 4,
  crossover: 0.5,
  mutationRate: 0.08,
  mutationSize: 0.4,
  speedMutation: 5,
  hunters: 0,
};

/** Enough hunters to keep some variety, since only a few fit in a world at once. */
export const HUNTER_POPULATION = 48;
/** Prey in each world where hunters are scored. */
const TRIAL_PREY = 50;

/** Every heritable trait. Entry i of each array belongs to creature i. */
export interface Population {
  size: number;
  /** How many inputs each brain has, which sets its layout. */
  inputs: number;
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
  /** Catches per hunter in their own trials. Only when hunters evolve. */
  hunters?: { best: number; mean: number };
  /** Measured in the first generation and every SKILL_EVERY after that, otherwise null. */
  skill: Skill | null;
}

/**
 * How good brains are, measured apart from evolution. Fitness cannot show
 * progress by itself: when everyone improves, they compete for the same food.
 * Nothing here affects who breeds.
 */
export interface Skill {
  /** Food eaten by prey in the test worlds, in standard bodies. */
  alone: number;
  /** The same, with scripted predators added. */
  hunted: number;
  /** Catches per hunter against prey that never change. Only when hunters evolve. */
  hunters?: number;
}

/** Testing takes about as long as living, so it is not done every generation. */
export const SKILL_EVERY = 5;

export function firstPopulation(seed: number, size: number): Population {
  const rng = new Rng(seed, 'bodies');
  return {
    size,
    inputs: INPUTS,
    brains: randomBrains(seed, size),
    topSpeeds: Float32Array.from({ length: size }, () =>
      rng.range(BODY.minTopSpeed, BODY.maxTopSpeed),
    ),
  };
}

export function firstHunters(seed: number, size: number): Population {
  return {
    size,
    inputs: HUNTER_INPUTS,
    brains: randomHunterBrains(seed, size),
    // All alike. Only their brains evolve, so they match the scripted predators' bodies.
    topSpeeds: new Float32Array(size).fill(PREDATOR.topSpeed),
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
export function crossBrains(
  a: Float32Array,
  b: Float32Array,
  child: Float32Array,
  rng: Rng,
  inputs = INPUTS,
): void {
  let w = 0;
  while (w < child.length) {
    const neuronSize = w < HIDDEN * (inputs + 1) ? inputs + 1 : HIDDEN + 1;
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
  const { size, inputs } = parents;
  const brainSize = parents.brains.length / size;
  const children: Population = {
    size,
    inputs,
    brains: new Float32Array(parents.brains.length),
    topSpeeds: new Float32Array(size),
  };
  const brainOf = (p: Population, i: number): Float32Array =>
    p.brains.subarray(i * brainSize, (i + 1) * brainSize);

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
      crossBrains(brainOf(parents, a), brainOf(parents, b), brain, rng, inputs);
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
  /** Null when predators follow the script. */
  hunters: Population | null;
  history: GenerationRecord[];
}

/** A world where some of the hunters are scored. */
interface Trial {
  world: World;
  prey: Thinker;
  hunter: Thinker;
  /** Which hunters are in it. */
  members: number[];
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
  hunters: Population | null;
  world!: World;
  thinker!: Thinker;
  /** Steers the predators in the main world. A Thinker if hunters evolve. */
  hunter!: Controller;
  private trials: Trial[] = [];

  constructor(from: Checkpoint) {
    this.settings = { ...from.settings };
    this.evolution = { ...from.evolution };
    this.generation = from.generation;
    this.population = from.population;
    this.hunters = from.hunters;
    const { predators } = this.settings;
    if (this.hunters && (predators === 0 || this.hunters.size % predators !== 0)) {
      throw new Error('Evolving hunters must divide evenly into groups of the size that hunts in one world.');
    }
    this.history = [...from.history];
    this.begin();
  }

  static start(settings: Settings, evolution: EvolutionSettings = DEFAULT_EVOLUTION): Evolution {
    return new Evolution({
      settings,
      evolution,
      generation: 1,
      population: firstPopulation(settings.seed, settings.creatures),
      hunters: evolution.hunters > 0 ? firstHunters(settings.seed, evolution.hunters) : null,
      history: [],
    });
  }

  private begin(): void {
    const seed = deriveSeed(this.settings.seed, 'world', this.generation);
    this.world = new World({ ...this.settings, seed }, this.population.topSpeeds);
    this.thinker = new Thinker(this.population.brains);
    this.trials = [];
    if (this.hunters) {
      const rng = new Rng(deriveSeed(this.settings.seed, 'hunting groups', this.generation));
      const { predators } = this.settings;
      // Prey live as they would in any other mode, among as many predators. The
      // ones they meet are drawn at random, not the best.
      const visitors = rng.shuffled(this.hunters.size).slice(0, predators);
      this.hunter = this.hunting(this.hunters, visitors);
      this.beginTrials(this.hunters, rng);
    } else {
      this.hunter = new Chaser(seed, this.settings.predators);
    }
  }

  private hunting(hunters: Population, members: number[]): Thinker {
    return new Thinker(pickBrains(hunters.brains, HUNTER_BRAIN_SIZE, members), 'hunter');
  }

  /**
   * Splits all hunters into groups. Every group hunts the same prey on the same
   * map, so that scores differ because of the hunters and not their luck.
   */
  private beginTrials(hunters: Population, rng: Rng): void {
    const { predators } = this.settings;
    const seed = deriveSeed(this.settings.seed, 'trial', this.generation);
    const chosen = rng.shuffled(this.population.size).slice(0, TRIAL_PREY);
    const brains = pickBrains(this.population.brains, BRAIN_SIZE, chosen);
    const speeds = chosen.map((i) => this.population.topSpeeds[i]!);
    // Fewer prey than in the main world, so less food too: the same amount for each.
    const share = chosen.length / this.population.size;
    const settings = {
      ...this.settings,
      creatures: chosen.length,
      foodCapacity: Math.floor(this.settings.foodCapacity * share),
      foodPerSecond: this.settings.foodPerSecond * share,
      seed,
    };
    // Shuffled, or the elites would always share a group and compete for prey.
    const order = rng.shuffled(hunters.size);
    for (let from = 0; from < order.length; from += predators) {
      const members = order.slice(from, from + predators);
      this.trials.push({
        world: new World(settings, speeds),
        prey: new Thinker(brains),
        hunter: this.hunting(hunters, members),
        members,
      });
    }
  }

  /** Advances the trials by one tick. They run beside the main world, so finishing takes no pause. */
  private stepTrials(): void {
    for (const { world, prey, hunter } of this.trials) {
      if (world.aliveCount > 0) world.step(prey, hunter);
    }
  }

  private get ticks(): number {
    return Math.floor(this.evolution.seconds / DT + 0.5);
  }

  /** Advances one tick. Returns true if that began a new generation. */
  step(): boolean {
    this.world.step(this.thinker, this.hunter);
    this.stepTrials();
    if (this.world.tick < this.ticks && this.world.aliveCount > 0) return false;
    this.finish();
    return true;
  }

  private finish(): void {
    // If every prey died early, let the hunters finish their full time.
    for (let t = this.world.tick; t < this.ticks; t++) this.stepTrials();
    const { eaten, aliveCount, caughtCount } = this.world;
    this.history.push({
      ...summarise(this.generation, eaten, this.population.topSpeeds),
      survivors: aliveCount,
      caught: caughtCount,
      skill: this.measureSkill(),
      ...(this.hunters && { hunters: this.finishHunters(this.hunters) }),
    });
    // A fresh stream per generation, so a checkpoint needs no generator state.
    const rng = new Rng(deriveSeed(this.settings.seed, 'breed', this.generation));
    this.population = breed(this.population, eaten, this.evolution, rng);
    this.generation++;
    this.begin();
  }

  private measureSkill(): Skill | null {
    if (this.generation !== 1 && this.generation % SKILL_EVERY !== 0) return null;
    return {
      alone: testBrains(this.population.brains),
      hunted: testBrains(this.population.brains, TEST_PREDATORS),
      ...(this.hunters && { hunters: testHunterBrains(this.hunters.brains) }),
    };
  }

  /** Scores this generation's hunters by what they caught, and breeds the next. */
  private finishHunters(hunters: Population): { best: number; mean: number } {
    const catches = new Int32Array(hunters.size);
    for (const { world, members } of this.trials) {
      members.forEach((hunter, p) => (catches[hunter] = world.predators.caught[p]!));
    }
    const record = {
      best: Math.max(...catches),
      mean: catches.reduce((a, b) => a + b, 0) / hunters.size,
    };
    const rng = new Rng(deriveSeed(this.settings.seed, 'breed hunters', this.generation));
    this.hunters = breed(hunters, catches, { ...this.evolution, speedMutation: 0 }, rng);
    return record;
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
      hunters: this.hunters,
      history: [...this.history],
    };
  }
}

export function summarise(
  generation: number,
  fitness: ArrayLike<number>,
  topSpeeds: ArrayLike<number>,
): Omit<GenerationRecord, 'survivors' | 'caught' | 'skill'> {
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
