import { describe, expect, it } from 'vitest';
import { loadRun, saveRun } from '../src/io/run-file.ts';
import { BODY, DEFAULT_SETTINGS } from '../src/sim/config.ts';
import {
  breed, crossBrains, DEFAULT_EVOLUTION, Evolution, firstPopulation, mutateBrain, pickParent,
  rank, summarise,
} from '../src/sim/evolution.ts';
import { PREDATOR } from '../src/sim/predators.ts';
import { Rng } from '../src/sim/rng.ts';
import { INPUTS } from '../src/sim/senses.ts';
import { HAND_WIRED, HUNTER, RANDOM } from '../src/render/progress.ts';
import { Chaser } from '../src/sim/chaser.ts';
import { HUNTER_TEST, testBrains, testHunters, TEST_PREDATORS } from '../src/sim/evaluate.ts';
import { BRAIN_SIZE, clones, handWiredBrain, HIDDEN, randomBrains } from '../src/sim/thinker.ts';

const small = (): Evolution =>
  Evolution.start(
    { ...DEFAULT_SETTINGS, creatures: 10, predators: 2 },
    { ...DEFAULT_EVOLUTION, population: 20, seconds: 5 },
  );

describe('selection', () => {
  it('ranks by fitness and keeps ties in order', () => {
    expect(rank([1, 5, 5, 0])).toEqual([1, 2, 0, 3]);
  });

  it('picks fitter parents more often, and more so in bigger tournaments', () => {
    const fitness = Array.from({ length: 100 }, (_, i) => i);
    const average = (tournament: number): number => {
      const rng = new Rng(1);
      let total = 0;
      for (let k = 0; k < 5000; k++) total += pickParent(fitness, tournament, rng);
      return total / 5000;
    };
    // The best of k random picks out of 0-99 averages about 100 * k / (k + 1).
    expect(average(1)).toBeCloseTo(49.5, -1);
    expect(average(4)).toBeGreaterThan(75);
    expect(average(4)).toBeLessThan(85);
  });

  it('does not favour anyone when all are equally fit', () => {
    const rng = new Rng(2);
    const counts = new Array<number>(10).fill(0);
    for (let k = 0; k < 10_000; k++) counts[pickParent(new Array(10).fill(3), 4, rng)]!++;
    for (const c of counts) expect(Math.abs(c - 1000)).toBeLessThan(150);
  });
});

describe('mutation', () => {
  it('changes about the right share of weights by about the right amount', () => {
    const brain = new Float32Array(100_000);
    mutateBrain(brain, 0.1, 0.5, new Rng(3));
    const changes = brain.filter((w) => w !== 0);
    expect(changes.length / brain.length).toBeCloseTo(0.1, 2);
    const spread = Math.sqrt(changes.reduce((a, b) => a + b * b, 0) / changes.length);
    expect(spread).toBeCloseTo(0.5, 1);
    expect(changes.reduce((a, b) => a + b, 0) / changes.length).toBeCloseTo(0, 1);
  });

  it('changes nothing at rate 0', () => {
    const brain = Float32Array.of(1, 2, 3);
    mutateBrain(brain, 0, 1, new Rng(3));
    expect([...brain]).toEqual([1, 2, 3]);
  });
});

describe('crossover', () => {
  it('takes every neuron whole from one parent', () => {
    const child = new Float32Array(BRAIN_SIZE);
    crossBrains(new Float32Array(BRAIN_SIZE).fill(1), new Float32Array(BRAIN_SIZE).fill(2), child, new Rng(4));
    const neurons: Set<number>[] = [];
    for (let w = 0; w < BRAIN_SIZE; ) {
      const size = w < HIDDEN * (INPUTS + 1) ? INPUTS + 1 : HIDDEN + 1;
      neurons.push(new Set(child.subarray(w, w + size)));
      w += size;
    }
    expect(neurons).toHaveLength(HIDDEN + 2);
    for (const n of neurons) expect(n.size).toBe(1);
    expect(new Set(child).size).toBe(2);
  });
});

describe('breeding', () => {
  const parents = firstPopulation(5, 30);
  const fitness = Array.from({ length: 30 }, (_, i) => i);
  const children = breed(parents, fitness, DEFAULT_EVOLUTION, new Rng(6));

  it('copies the elites unchanged, best first', () => {
    for (let e = 0; e < DEFAULT_EVOLUTION.elites; e++) {
      const parent = 29 - e;
      expect(children.brains.slice(e * BRAIN_SIZE, (e + 1) * BRAIN_SIZE)).toEqual(
        parents.brains.slice(parent * BRAIN_SIZE, (parent + 1) * BRAIN_SIZE),
      );
      expect(children.topSpeeds[e]).toBe(parents.topSpeeds[parent]);
    }
  });

  it('keeps bodies within limits, even with wild mutation', () => {
    const wild = breed(parents, fitness, { ...DEFAULT_EVOLUTION, speedMutation: 500 }, new Rng(7));
    for (const v of wild.topSpeeds) {
      expect(v).toBeGreaterThanOrEqual(BODY.minTopSpeed);
      expect(v).toBeLessThanOrEqual(BODY.topSpeedLimit);
    }
  });

  it('leaves the parents untouched', () => {
    expect(parents).toEqual(firstPopulation(5, 30));
  });
});

describe('a run', () => {
  it('summarises a generation', () => {
    expect(summarise(1, [4, 0, 2, 10], [50, 70])).toEqual({
      generation: 1, best: 10, median: 3, worst: 0, mean: 4, meanTopSpeed: 60,
    });
  });

  it('is repeatable, and moves to a new world each generation', () => {
    const a = small();
    const b = small();
    const firstWorld = a.shown.world.settings.seed;
    for (let g = 0; g < 2; g++) expect(a.runGeneration()).toEqual(b.runGeneration());
    expect(a.population).toEqual(b.population);
    expect(a.shown.world.settings.seed).not.toBe(firstWorld);
  }, 30_000);

  it('continues exactly after saving and loading', () => {
    const original = small();
    original.runGeneration();
    const restored = new Evolution(loadRun(saveRun(original.checkpoint())));
    for (let g = 0; g < 2; g++) expect(restored.runGeneration()).toEqual(original.runGeneration());
    expect(restored.population).toEqual(original.population);
    expect(restored.history).toEqual(original.history);
  }, 30_000);

  it('puts every creature in exactly one world', () => {
    const run = small();
    const seen = new Set<number>();
    expect(run.shown.members).toContain(0);
    expect(run.shown.members).toHaveLength(10);
    run.shown.members.forEach((i) => seen.add(i));
    expect(seen.size).toBe(10);
    expect(() =>
      Evolution.start({ ...DEFAULT_SETTINGS, creatures: 7 }, { ...DEFAULT_EVOLUTION, population: 20 }),
    ).toThrow('divide evenly');
  });

  it('supports other brain sizes, including in saved files', () => {
    const run = Evolution.start(
      { ...DEFAULT_SETTINGS, creatures: 10 },
      { ...DEFAULT_EVOLUTION, population: 20, seconds: 2, hidden: 5, skillEvery: 100 },
    );
    run.runGeneration();
    const restored = new Evolution(loadRun(saveRun(run.checkpoint())));
    run.runGeneration();
    restored.runGeneration();
    expect(restored.population).toEqual(run.population);
    expect(run.population.brains).toHaveLength(20 * (5 * 24 + 2 * 6));
  }, 30_000);

  it('refuses files it cannot trust', () => {
    const good = JSON.parse(saveRun(small().checkpoint()));
    expect(() => loadRun('nope')).toThrow('not valid JSON');
    expect(() => loadRun('{}')).toThrow('not a saved run');
    expect(() => loadRun('null')).toThrow('not a saved run');
    expect(() => loadRun(JSON.stringify({ ...good, version: 99 }))).toThrow('version 99');
    good.population.brains = good.population.brains.slice(0, 40);
    expect(() => loadRun(JSON.stringify(good))).toThrow('damaged');
  });
});

describe('hunters that learn', () => {
  const start = (hunters = 8): Evolution =>
    Evolution.start(
      { ...DEFAULT_SETTINGS, creatures: 10, predators: 2 },
      { ...DEFAULT_EVOLUTION, population: 20, seconds: 5, hunters },
    );

  it('breeds new hunters, but never changes their bodies', () => {
    const run = start();
    const before = run.hunters!;
    const record = run.runGeneration();
    expect(record.hunters!.best).toBeGreaterThanOrEqual(record.hunters!.mean);
    expect(run.hunters!.size).toBe(8);
    expect(run.hunters!.brains).not.toEqual(before.brains);
    expect(new Set(run.hunters!.topSpeeds)).toEqual(new Set([PREDATOR.topSpeed]));
  }, 30_000);

  it('starts prey exactly as the scripted mode does', () => {
    const learning = start();
    const scripted = start(0);
    expect(learning.population).toEqual(scripted.population);
    expect(learning.shown.world.settings).toEqual(scripted.shown.world.settings);
    expect(learning.shown.world.fingerprint()).toBe(scripted.shown.world.fingerprint());
  });

  it('continues exactly after saving and loading', () => {
    const original = start();
    original.runGeneration();
    const restored = new Evolution(loadRun(saveRun(original.checkpoint())));
    expect(restored.runGeneration()).toEqual(original.runGeneration());
    expect(restored.hunters).toEqual(original.hunters);
  }, 30_000);

  it('needs groups that divide evenly', () => {
    expect(() => start(7)).toThrow('divide evenly');
  });

  it('measures skill in the first generation and then every fifth', () => {
    const run = small();
    const measured = Array.from({ length: 5 }, () => run.runGeneration())
      .filter((r) => r.skill !== null)
      .map((r) => r.generation);
    expect(measured).toEqual([1, 5]);
  }, 30_000);
});

describe('the random-death control', () => {
  const settings = { ...DEFAULT_SETTINGS, creatures: 10 };
  const evolution = { ...DEFAULT_EVOLUTION, population: 20, seconds: 8, skillEvery: 100 };

  it('kills as many, at the same moments, as the run it copies', () => {
    const scripted = Evolution.start({ ...settings, predators: 3 }, evolution);
    const model = [scripted.runGeneration(), scripted.runGeneration()];
    expect(model[0]!.caught).toBeGreaterThan(0);
    const control = Evolution.start(settings, evolution, scripted.catches);
    const copy = [control.runGeneration(), control.runGeneration()];
    expect(copy.map((r) => r.caught)).toEqual(model.map((r) => r.caught));
    expect(control.catches).toEqual(scripted.catches);
  }, 30_000);
});

describe('reference lines on the progress chart', () => {
  it('match what the baselines really score', () => {
    const hand = clones(handWiredBrain(), 150);
    const random = randomBrains(0, 150);
    expect(testBrains(hand).food).toBeCloseTo(HAND_WIRED.alone, 1);
    expect(testBrains(hand, { predators: TEST_PREDATORS }).food).toBeCloseTo(HAND_WIRED.hunted, 1);
    expect(testBrains(random).food).toBeCloseTo(RANDOM.alone, 1);
    expect(testBrains(random, { predators: TEST_PREDATORS }).food).toBeCloseTo(RANDOM.hunted, 1);
    expect(testHunters((_, seed) => new Chaser(seed, HUNTER_TEST.hunters))).toBeCloseTo(HUNTER.scripted, 1);
  }, 30_000);
});
