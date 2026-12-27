import { describe, expect, it } from 'vitest';
import { Chaser } from '../src/sim/chaser.ts';
import { DEFAULT_SETTINGS, WORLD_WIDTH } from '../src/sim/config.ts';
import { PREDATOR } from '../src/sim/predators.ts';
import { Rng } from '../src/sim/rng.ts';
import {
  DANGER_WIDTH, HUNTER_INPUTS, INPUTS, PREDATOR_AT, PREY_AT, RAYS, sense, senseAsPredator, VIEW_RANGE,
} from '../src/sim/senses.ts';
import { randomBrains, Thinker } from '../src/sim/thinker.ts';
import { Wander } from '../src/sim/wander.ts';
import { World } from '../src/sim/world.ts';
import { always, emptyWorld, place } from './helpers.ts';

/** One awake predator at (800, 500), facing right. */
function hunted(creatures = 1): World {
  const world = emptyWorld({ creatures, predators: 1 });
  world.predators.x[0] = 800;
  world.predators.y[0] = 500;
  world.predators.heading[0] = 0;
  world.predators.resting[0] = 0;
  return world;
}
const still = always(0, 0);

describe('catching', () => {
  it('kills the nearest creature touched, then rests', () => {
    const world = hunted(2);
    place(world, 0, 812, 500);
    place(world, 1, 806, 500);
    world.step(still, still);
    expect([...world.alive]).toEqual([1, 0]);
    expect([...world.caught]).toEqual([0, 1]);
    expect(world.aliveCount).toBe(1);
    expect(world.predators.caught[0]).toBe(1);

    // Creature 0 is still within reach, but safe until the predator has eaten.
    const restTicks = Math.round(PREDATOR.rest * 30);
    for (let t = 0; t < restTicks - 1; t++) world.step(still, still);
    expect(world.alive[0]).toBe(1);
    for (let t = 0; t < 3; t++) world.step(still, still);
    expect(world.alive[0]).toBe(0);
  });

  it('tells starving from being caught', () => {
    const world = hunted();
    place(world, 0, 200, 200);
    world.energy[0] = 1e-6;
    world.step(still, still);
    expect(world.alive[0]).toBe(0);
    expect(world.caught[0]).toBe(0);
    expect(world.caughtCount).toBe(0);
  });

  it('gives everyone a moment before the hunt begins', () => {
    const world = emptyWorld({ predators: 1 });
    world.predators.x[0] = 800;
    world.predators.y[0] = 500;
    place(world, 0, 800, 500);
    world.step(still, still);
    expect(world.alive[0]).toBe(1);
  });

  it('insists on something to steer the predators', () => {
    expect(() => hunted().step(still)).toThrow('nothing steers them');
  });
});

describe('stamina', () => {
  it('lets a predator sprint briefly, then forces it to slow down and recover', () => {
    const world = hunted();
    place(world, 0, 100, 100);
    const sprint = always(0.3, 1); // Turning, so that it stays clear of the edges.
    const speeds: number[] = [];
    for (let t = 0; t < 30 * 12; t++) {
      world.step(still, sprint);
      speeds.push(world.predators.speed[0]!);
    }
    const easy = PREDATOR.topSpeed * PREDATOR.easyPace;
    expect(Math.max(...speeds)).toBeCloseTo(PREDATOR.topSpeed);
    const winded = speeds.findIndex((v, t) => t > 60 && v <= easy + 1e-9);
    // It accelerates for a moment, sprints for its stamina, then brakes.
    expect(winded / 30).toBeGreaterThan(PREDATOR.stamina);
    expect(winded / 30).toBeLessThan(PREDATOR.stamina + 1.5);
    // Later it gets its second wind.
    expect(Math.max(...speeds.slice(winded))).toBeCloseTo(PREDATOR.topSpeed);
  });
});

describe('random deaths', () => {
  it('take one living creature at a time, and count as caught', () => {
    const world = emptyWorld({ creatures: 3 });
    const rng = new Rng(1);
    for (let n = 1; n <= 3; n++) {
      world.takeAtRandom(rng);
      expect(world.aliveCount).toBe(3 - n);
      expect(world.caughtCount).toBe(n);
    }
    world.takeAtRandom(rng);
    expect(world.caughtCount).toBe(3);
  });
});

describe('a blindfold', () => {
  it('hides predators and nothing else', () => {
    const world = hunted();
    place(world, 0, 700, 500);
    const thinker = new Thinker(randomBrains(1, 1));
    thinker.think(world, 0);
    const open = [...thinker.inputs];
    thinker.blindfolded = true;
    thinker.think(world, 0);
    expect(Math.max(...open.slice(PREDATOR_AT, PREDATOR_AT + RAYS))).toBeGreaterThan(0);
    const expected = open.map((v, i) => (i >= PREDATOR_AT && i < PREDATOR_AT + RAYS ? 0 : v));
    expect([...thinker.inputs]).toEqual(expected);
  });
});

describe('sensing predators', () => {
  const danger = (world: World): number[] => {
    const out = new Float64Array(INPUTS);
    sense(world, 0, out);
    return [...out].slice(PREDATOR_AT, PREDATOR_AT + RAYS);
  };

  it('works in every direction, including behind', () => {
    for (const heading of [0, 1.3, -2.8]) {
      for (let slice = 0; slice < RAYS; slice++) {
        const world = hunted();
        const angle = heading + (slice - 3) * DANGER_WIDTH;
        place(world, 0, 800 - Math.cos(angle) * 110, 500 - Math.sin(angle) * 110, heading);
        danger(world).forEach((v, s) => expect(v).toBeCloseTo(s === slice ? 0.5 : 0, 6));
      }
    }
  });

  it('is blocked by land and limited by distance', () => {
    const world = hunted();
    place(world, 0, 650, 500);
    expect(Math.max(...danger(world))).toBeGreaterThan(0);
    world.land.add(725, 500, 20);
    expect(Math.max(...danger(world))).toBe(0);
    place(world, 0, 800, 500 + VIEW_RANGE + 1);
    expect(Math.max(...danger(world))).toBe(0);
  });
});

describe('the scripted predator', () => {
  it('sees living prey ahead, but not behind', () => {
    const world = hunted();
    const out = new Float64Array(HUNTER_INPUTS);
    place(world, 0, 910, 500);
    senseAsPredator(world, 0, out);
    expect(out[PREY_AT + 3]).toBeCloseTo(0.5);
    place(world, 0, 690, 500);
    senseAsPredator(world, 0, out);
    expect(Math.max(...out.subarray(PREY_AT, PREY_AT + RAYS))).toBe(0);
  });

  it('chases down a slow creature', () => {
    const world = hunted();
    place(world, 0, 900, 600);
    world.topSpeed[0] = 40;
    const chaser = new Chaser(1, 1);
    for (let t = 0; t < 150 && world.alive[0]; t++) world.step(always(0, 1), chaser);
    expect(world.caught[0]).toBe(1);
  });

  it('stays in the water, and gives the same run every time', () => {
    const run = (): string => {
      const world = new World({ ...DEFAULT_SETTINGS, predators: 6 });
      const prey = new Wander(1, world.count);
      const chaser = new Chaser(1, 6);
      let violations = 0;
      for (let t = 0; t < 900; t++) {
        world.step(prey, chaser);
        for (let p = 0; p < 6; p++) {
          const x = world.predators.x[p]!;
          if (world.land.touches(x, world.predators.y[p]!, PREDATOR.radius - 0.5)) violations++;
          if (x < PREDATOR.radius || x > WORLD_WIDTH - PREDATOR.radius) violations++;
        }
      }
      expect(violations).toBe(0);
      expect(world.caughtCount).toBeGreaterThan(0);
      return world.fingerprint();
    };
    expect(run()).toBe(run());
  });
});
