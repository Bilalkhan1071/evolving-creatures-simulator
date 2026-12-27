import { describe, expect, it } from 'vitest';
import { BODY, DEFAULT_SETTINGS, DT, ENERGY, FOOD, WORLD_HEIGHT, WORLD_WIDTH } from '../src/sim/config.ts';
import { PI } from '../src/sim/math.ts';
import { Wander } from '../src/sim/wander.ts';
import { World } from '../src/sim/world.ts';
import { always, emptyWorld, place } from './helpers.ts';

function putFood(world: World, x: number, y: number): void {
  world.foodX[world.foodCount] = x;
  world.foodY[world.foodCount] = y;
  world.foodCount++;
  world.foodGrid.rebuild(world.foodX, world.foodY, world.foodCount);
}

/** Room for food, but none present and none growing. */
function worldForFood(creatures: number): World {
  const world = emptyWorld({ creatures, foodCapacity: 10 });
  world.foodCount = 0;
  return world;
}

describe('movement', () => {
  it('accelerates up to top speed and no further', () => {
    const world = emptyWorld();
    place(world, 0, 100, 500);
    world.topSpeed[0] = 60;
    world.step(always(0, 1));
    expect(world.speed[0]).toBeCloseTo(BODY.acceleration * DT);
    for (let t = 0; t < 60; t++) world.step(always(0, 1));
    expect(world.speed[0]).toBe(60);
  });

  it('brakes to a stop but never reverses', () => {
    const world = emptyWorld();
    place(world, 0, 800, 500);
    world.topSpeed[0] = 60;
    world.speed[0] = 60;
    for (let t = 0; t < 60; t++) world.step(always(0, -1));
    expect(world.speed[0]).toBe(0);
  });

  it('ignores commands beyond the allowed range', () => {
    const a = emptyWorld();
    const b = emptyWorld();
    a.step(always(1, 1));
    b.step(always(50, 50));
    expect(b.fingerprint()).toBe(a.fingerprint());
  });
});

describe('collisions', () => {
  it('stops a creature at the edge of the world', () => {
    const world = emptyWorld();
    place(world, 0, WORLD_WIDTH - 20, 500, 0);
    for (let t = 0; t < 90; t++) world.step(always(0, 1));
    expect(world.x[0]).toBe(WORLD_WIDTH - BODY.radius);
    expect(world.bumped[0]).toBe(1);
    expect(world.speed[0]).toBeCloseTo(0);
  });

  it('stops a creature at the shore', () => {
    const world = emptyWorld();
    world.land.add(800, 500, 50);
    place(world, 0, 700, 500, 0);
    for (let t = 0; t < 120; t++) world.step(always(0, 1));
    expect(world.x[0]).toBeCloseTo(800 - 50 - BODY.radius);
  });

  it('pushes a creature out even from the exact centre of an island', () => {
    const world = emptyWorld();
    world.land.add(800, 500, 50);
    place(world, 0, 800, 500);
    world.step(always(0, -1));
    expect(world.land.touches(world.x[0]!, world.y[0]!, BODY.radius - 0.01)).toBe(false);
  });

  it('never leaves a creature inside land or outside the world', () => {
    for (const seed of [1, 2, 3]) {
      const world = new World({ ...DEFAULT_SETTINGS, seed });
      const controller = new Wander(seed, world.count);
      let violations = 0;
      for (let t = 0; t < 600; t++) {
        world.step(controller);
        for (let i = 0; i < world.count; i++) {
          const x = world.x[i]!;
          const y = world.y[i]!;
          const inside =
            x >= BODY.radius &&
            x <= WORLD_WIDTH - BODY.radius &&
            y >= BODY.radius &&
            y <= WORLD_HEIGHT - BODY.radius;
          // Pinched between circles, the push-out can leave a tiny overlap.
          if (!inside || world.land.touches(x, y, BODY.radius - 0.5)) violations++;
        }
      }
      expect(violations).toBe(0);
    }
  });
});

describe('energy', () => {
  it('charges rest, upkeep, and movement as documented', () => {
    const world = emptyWorld();
    place(world, 0, 100, 500);
    world.topSpeed[0] = 60;
    world.speed[0] = 60;
    world.step(always(0, 0));
    const perSecond = ENERGY.resting + ENERGY.moving * 3600 + ENERGY.upkeep * 3600;
    expect(world.energy[0]).toBeCloseTo(ENERGY.start - perSecond * DT);
  });

  it('charges a faster body more, even at rest', () => {
    const world = emptyWorld({ creatures: 2 });
    world.topSpeed[0] = 40;
    world.topSpeed[1] = 120;
    world.step(always(0, 0));
    expect(world.energy[1]).toBeLessThan(world.energy[0]!);
  });

  it('charges full effort for pushing against a wall', () => {
    const world = emptyWorld();
    place(world, 0, WORLD_WIDTH - BODY.radius, 500, 0);
    world.topSpeed[0] = 60;
    world.speed[0] = 60;
    world.step(always(0, 1));
    const spent = ENERGY.start - world.energy[0]!;
    expect(spent).toBeGreaterThan(ENERGY.moving * 3600 * DT);
  });

  it('kills a creature that runs out, and leaves the body where it died', () => {
    const world = emptyWorld({ creatures: 2 });
    world.energy[0] = 1e-6;
    world.step(always(0, 1));
    expect(world.alive[0]).toBe(0);
    expect(world.alive[1]).toBe(1);
    expect(world.aliveCount).toBe(1);
    const x = world.x[0];
    world.step(always(0, 1));
    expect(world.x[0]).toBe(x);
    expect(world.aliveCount).toBe(1);
  });
});

describe('food', () => {
  it('feeds a creature that touches it, up to the maximum', () => {
    const world = worldForFood(1);
    place(world, 0, 400, 500);
    putFood(world, 400 + BODY.radius + FOOD.radius - 1, 500);
    world.step(always(0, 0));
    expect(world.foodCount).toBe(0);
    expect(world.eaten[0]).toBe(1);
    expect(world.energy[0]).toBeGreaterThan(ENERGY.start + FOOD.energy - 1);

    world.energy[0] = ENERGY.max;
    putFood(world, 400, 500);
    world.step(always(0, 0));
    expect(world.energy[0]).toBe(ENERGY.max);
  });

  it('ignores food just out of reach', () => {
    const world = worldForFood(1);
    place(world, 0, 400, 500);
    putFood(world, 400 + BODY.radius + FOOD.radius + 0.1, 500);
    world.step(always(0, 0));
    expect(world.foodCount).toBe(1);
  });

  it('goes to the nearest creature, whatever order they are stored in', () => {
    for (const nearest of [0, 1]) {
      const world = worldForFood(2);
      place(world, nearest, 400, 500);
      place(world, 1 - nearest, 408, 500, PI);
      putFood(world, 402, 500);
      world.step(always(0, 0));
      expect(world.eaten[nearest]).toBe(1);
      expect(world.eaten[1 - nearest]).toBe(0);
    }
  });

  it('regrows at the set rate and stops at capacity', () => {
    const world = emptyWorld({ foodCapacity: 50, foodPerSecond: 10 });
    world.alive[0] = 0; // Nobody left to eat it.
    world.foodCount = 0;
    for (let t = 0; t < 90; t++) world.step(always(0, 0));
    expect(Math.abs(world.foodCount - 30)).toBeLessThanOrEqual(1);
    for (let t = 0; t < 300; t++) world.step(always(0, 0));
    expect(world.foodCount).toBe(50);
  });
});

describe('determinism', () => {
  const run = (seed: number, ticks: number): string => {
    const world = new World({ ...DEFAULT_SETTINGS, seed });
    const controller = new Wander(seed, world.count);
    for (let t = 0; t < ticks; t++) world.step(controller);
    return world.fingerprint();
  };

  it('gives the same fingerprint for the same seed', () => {
    expect(run(5, 1000)).toBe(run(5, 1000));
  });

  it('gives different fingerprints for different seeds', () => {
    expect(run(5, 100)).not.toBe(run(6, 100));
  });

  it('matches a recorded fingerprint on every platform', () => {
    // If you changed the rules on purpose, update this value. If you did not,
    // something made the simulation behave differently.
    expect(run(1, 3600)).toBe('3de721f3');
  });
});
