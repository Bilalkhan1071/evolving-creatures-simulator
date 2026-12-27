import { BODY, DT, type Settings } from './config.ts';
import { Chaser } from './chaser.ts';
import type { Controller } from './controller.ts';
import { testBrains, testHunterBrains, TEST_PREDATORS } from './evaluate.ts';
import { clamp } from './math.ts';
import { deriveSeed, Rng } from './rng.ts';
import { PREDATOR } from './predators.ts';
import { HUNTER_INPUTS, INPUTS } from './senses.ts';
import {
  HIDDEN,
  HUNTER_BRAIN_SIZE,
  pickBrains,
  preyBrainSize,
  randomBrains,
  randomHunterBrains,
  Thinker,
} from './thinker.ts';
import { World } from './world.ts';

export interface EvolutionSettings {
  /** Prey in each generation. They are split into groups that live in separate worlds. */
  population: number;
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
  /** Hidden neurons in each prey brain. */
  hidden: number;
  /** Skill is measured in the first generation and every so many after it. */
  skillEvery: number;
}

export const DEFAULT_EVOLUTION: Readonly<EvolutionSettings> = {
  population: 150,
  seconds: 60,
  elites: 4,
  tournament: 4,
  crossover: 0.5,
  mutationRate: 0.08,
  mutationSize: 0.4,
  speedMutation: 5,
  hunters: 0,
  hidden: HIDDEN,
  skillEvery: 5,
};

/** Enough hunters to keep some variety, since only a few fit in a world at once. */
export const HUNTER_POPULATION = 48;


/** Every heritable trait. Entry i of each array belongs to creature i. */
export interface Population {
  size: number;
  /** How many inputs each brain has, which sets its layout. */
  inputs: number;
  hidden: number;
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
  /** Measured in the first generation and at intervals after that, otherwise null. */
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

export function firstPopulation(seed: number, size: number, hidden = HIDDEN): Population {
  const rng = new Rng(seed, 'bodies');
  return {
    size,
    inputs: INPUTS,
    hidden,
    brains: randomBrains(seed, size, hidden),
    topSpeeds: Float32Array.from({ length: size }, () =>
      rng.range(BODY.minTopSpeed, BODY.maxTopSpeed),
    ),
  };
}

export function firstHunters(seed: number, size: number): Population {
  return {
    size,
    inputs: HUNTER_INPUTS,
    hidden: HIDDEN,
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
  hidden = HIDDEN,
): void {
  let w = 0;
  while (w < child.length) {
    const neuronSize = w < hidden * (inputs + 1) ? inputs + 1 : hidden + 1;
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
  const { size, inputs, hidden } = parents;
  const brainSize = parents.brains.length / size;
  const children: Population = {
    size,
    inputs,
    hidden,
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
      crossBrains(brainOf(parents, a), brainOf(parents, b), brain, rng, inputs, hidden);
      if (rng.next() < 0.5) speed = parents.topSpeeds[b]!;
    } else {
      brain.set(brainOf(parents, a));
    }
    mutateBrain(brain, settings.mutationRate, settings.mutationSize, rng);
    speed += rng.normal() * settings.speedMutation;
    children.topSpeeds[child] = clamp(speed, BODY.minTopSpeed, BODY.topSpeedLimit);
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
  /**
   * For the control condition only: the ticks at which a creature dies at random,
   * by generation and then by group. They are copied from a run with scripted
   * predators, so equally many die, at the same moments, but nobody can avoid it.
   */
  toll?: number[][][];
}

/** One world and those who live in it. */
interface Group {
  world: World;
  prey: Thinker;
  hunter: Controller;
  /** Population index of each creature, or of each hunter in a trial. */
  members: number[];
}

/**
 * One evolutionary run. Each generation lives in new worlds, so creatures must
 * learn to find food in general, not memorise one map.
 */
export class Evolution {
  readonly settings: Readonly<Settings>;
  readonly evolution: Readonly<EvolutionSettings>;
  readonly history: GenerationRecord[];
  generation: number;
  population: Population;
  hunters: Population | null;
  private readonly toll: number[][][] | undefined;
  /** The ticks at which predators caught someone, by generation and then by group. */
  readonly catches: number[][][] = [];
  private tick = 0;
  private groups: Group[] = [];
  /** Extra worlds that score hunters. What happens in them never counts for prey. */
  private trials: Group[] = [];

  constructor(from: Checkpoint) {
    this.settings = { ...from.settings };
    this.evolution = { ...from.evolution };
    this.generation = from.generation;
    this.population = from.population;
    this.hunters = from.hunters;
    this.toll = from.toll;
    this.history = [...from.history];
    const { creatures, predators } = this.settings;
    if (this.population.size % creatures !== 0) {
      throw new Error('The population must divide evenly into worlds.');
    }
    if (this.hunters && (predators === 0 || this.hunters.size % predators !== 0)) {
      throw new Error('Evolving hunters must divide evenly into groups of the size that hunts in one world.');
    }
    this.begin();
  }

  static start(
    settings: Settings,
    evolution: EvolutionSettings = DEFAULT_EVOLUTION,
    toll?: number[][][],
  ): Evolution {
    return new Evolution({
      settings,
      evolution,
      generation: 1,
      population: firstPopulation(settings.seed, evolution.population, evolution.hidden),
      hunters: evolution.hunters > 0 ? firstHunters(settings.seed, evolution.hunters) : null,
      history: [],
      ...(toll && { toll }),
    });
  }

  /** The group on show: the one with the best brain of the generation before. */
  get shown(): Group {
    return this.groups.find((g) => g.members.includes(0))!;
  }

  private begin(): void {
    const { creatures, predators, seed } = this.settings;
    const { size, topSpeeds } = this.population;
    this.tick = 0;
    this.groups = [];
    this.trials = [];

    const order = new Rng(deriveSeed(seed, 'groups', this.generation)).shuffled(size);
    const rng = new Rng(deriveSeed(seed, 'hunting groups', this.generation));
    // Prey live as they would in any other mode, among as many predators. The
    // ones they meet are drawn at random, not the best.
    const visitors = this.hunters ? rng.shuffled(this.hunters.size) : [];

    for (let from = 0, g = 0; from < size; from += creatures, g++) {
      const members = order.slice(from, from + creatures);
      const worldSeed = deriveSeed(deriveSeed(seed, 'world', this.generation), 'group', g);
      this.groups.push({
        world: new World({ ...this.settings, seed: worldSeed }, members.map((i) => topSpeeds[i]!)),
        prey: this.steering(members),
        hunter: this.hunters
          ? this.hunting(this.hunters, Array.from({ length: predators }, (_, p) => visitors[(g * predators + p) % visitors.length]!))
          : new Chaser(worldSeed, predators),
        members,
      });
    }
    if (this.hunters) this.beginTrials(this.hunters, rng);
  }

  private steering(members: number[]): Thinker {
    const { hidden } = this.evolution;
    return new Thinker(pickBrains(this.population.brains, preyBrainSize(hidden), members), 'prey', hidden);
  }

  private hunting(hunters: Population, members: number[]): Thinker {
    return new Thinker(pickBrains(hunters.brains, HUNTER_BRAIN_SIZE, members), 'hunter');
  }

  /**
   * Splits all hunters into groups. Every group hunts the same prey on the same
   * map, so that scores differ because of the hunters and not their luck.
   */
  private beginTrials(hunters: Population, rng: Rng): void {
    const { creatures, predators } = this.settings;
    const settings = { ...this.settings, seed: deriveSeed(this.settings.seed, 'trial', this.generation) };
    const chosen = rng.shuffled(this.population.size).slice(0, creatures);
    const speeds = chosen.map((i) => this.population.topSpeeds[i]!);
    // Shuffled, or the elites would always share a group and compete for prey.
    const order = rng.shuffled(hunters.size);
    for (let from = 0; from < order.length; from += predators) {
      const members = order.slice(from, from + predators);
      this.trials.push({
        world: new World(settings, speeds),
        prey: this.steering(chosen),
        hunter: this.hunting(hunters, members),
        members,
      });
    }
  }

  /**
   * Advances every world by one tick. Returns true if that began a new
   * generation. Trials run beside the main worlds, so finishing takes no pause.
   */
  step(): boolean {
    this.groups.forEach(({ world, prey, hunter }, g) => {
      world.step(prey, hunter);
      const due = this.toll?.[this.generation - 1]?.[g] ?? [];
      for (const at of due) {
        if (at === this.tick) world.takeAtRandom(new Rng(deriveSeed(world.settings.seed, 'toll', world.caughtCount)));
      }
    });
    for (const { world, prey, hunter } of this.trials) {
      if (world.aliveCount > 0) world.step(prey, hunter);
    }
    this.tick++;
    const worlds = [...this.groups, ...this.trials];
    if (this.tick * DT < this.evolution.seconds - 1e-9 && worlds.some((g) => g.world.aliveCount > 0)) {
      return false;
    }
    this.finish();
    return true;
  }

  private finish(): void {
    const fitness = new Int32Array(this.population.size);
    let survivors = 0;
    let caught = 0;
    for (const { world, members } of this.groups) {
      members.forEach((creature, i) => (fitness[creature] = world.eaten[i]!));
      survivors += world.aliveCount;
      caught += world.caughtCount;
    }
    this.catches.push(this.groups.map((g) => g.world.catchTicks));
    this.history.push({
      ...summarise(this.generation, fitness, this.population.topSpeeds),
      survivors,
      caught,
      skill: this.measureSkill(),
      ...(this.hunters && { hunters: this.finishHunters(this.hunters) }),
    });
    // A fresh stream per generation, so a checkpoint needs no generator state.
    const rng = new Rng(deriveSeed(this.settings.seed, 'breed', this.generation));
    this.population = breed(this.population, fitness, this.evolution, rng);
    this.generation++;
    this.begin();
  }

  private measureSkill(): Skill | null {
    if (this.generation !== 1 && this.generation % this.evolution.skillEvery !== 0) return null;
    const { hidden } = this.evolution;
    return {
      alone: testBrains(this.population.brains, { hidden }).food,
      hunted: testBrains(this.population.brains, { predators: TEST_PREDATORS, hidden }).food,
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
      ...(this.toll && { toll: this.toll }),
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
