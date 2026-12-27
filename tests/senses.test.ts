import { describe, expect, it } from 'vitest';
import { WORLD_WIDTH } from '../src/sim/config.ts';
import {
  ENERGY_AT, FOOD_AT, INPUTS, RAY_WIDTH, RAYS, sense, SPEED_AT, VIEW_RANGE, WALL_AT,
} from '../src/sim/senses.ts';
import type { World } from '../src/sim/world.ts';
import { emptyWorld, place } from './helpers.ts';

function worldWithFood(...food: [number, number][]): World {
  const world = emptyWorld({ foodCapacity: 10 });
  food.forEach(([x, y], f) => {
    world.foodX[f] = x;
    world.foodY[f] = y;
  });
  world.foodCount = food.length;
  world.foodGrid.rebuild(world.foodX, world.foodY, world.foodCount);
  place(world, 0, 800, 500);
  return world;
}

const look = (world: World): number[] => {
  const out = new Float64Array(INPUTS);
  sense(world, 0, out);
  return [...out];
};
const foodSeen = (world: World): number[] => look(world).slice(FOOD_AT, FOOD_AT + RAYS);
const wallsSeen = (world: World): number[] => look(world).slice(WALL_AT, WALL_AT + RAYS);

describe('senses', () => {
  it('sees food in the ray that points at it, whatever way it faces', () => {
    for (const heading of [-3, -1, 0, 0.7, 2.5]) {
      for (let ray = 0; ray < RAYS; ray++) {
        const angle = heading + (ray - 3) * RAY_WIDTH;
        const world = worldWithFood([800 + Math.cos(angle) * 110, 500 + Math.sin(angle) * 110]);
        world.heading[0] = heading;
        foodSeen(world).forEach((v, r) => expect(v).toBeCloseTo(r === ray ? 0.5 : 0, 6));
      }
    }
  });

  it('reports the nearest food in a ray', () => {
    expect(foodSeen(worldWithFood([955, 500], [844, 500]))[3]).toBeCloseTo(0.8);
  });

  it('cannot see behind itself or out of range', () => {
    expect(foodSeen(worldWithFood([700, 500], [800 + VIEW_RANGE + 1, 500]))).toEqual(Array(RAYS).fill(0));
  });

  it('measures land, which hides food behind it', () => {
    const world = worldWithFood([980, 500]);
    expect(foodSeen(world)[3]).toBeGreaterThan(0);
    world.land.add(930, 500, 20);
    expect(wallsSeen(world)[3]).toBeCloseTo(0.5);
    expect(foodSeen(world)[3]).toBe(0);
  });

  it('sees the edge of the world', () => {
    const world = emptyWorld();
    place(world, 0, WORLD_WIDTH - 55, 500);
    expect(wallsSeen(world)[3]).toBeCloseTo(0.75);
  });

  it('feels its energy, and its speed as a share of its own top speed', () => {
    const world = emptyWorld();
    world.energy[0] = 25;
    world.topSpeed[0] = 80;
    world.speed[0] = 40;
    expect(look(world)[ENERGY_AT]).toBeCloseTo(0.25);
    expect(look(world)[SPEED_AT]).toBeCloseTo(0.5);
  });
});
