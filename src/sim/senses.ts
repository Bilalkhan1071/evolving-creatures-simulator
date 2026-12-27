import { ENERGY, WORLD_HEIGHT, WORLD_WIDTH } from './config.ts';
import { cos, PI, sin } from './math.ts';
import type { Land } from './land.ts';
import type { World } from './world.ts';

export const RAYS = 7;
export const VIEW_RANGE = 220;
/** Angle covered by one ray. Together they span 175 degrees, straight ahead in the middle. */
export const RAY_WIDTH = (25 * PI) / 180;

// Where each sense sits in the input array. Ray 0 is the leftmost.
export const FOOD_AT = 0;
export const PREDATOR_AT = RAYS;
export const WALL_AT = RAYS * 2;
export const ENERGY_AT = RAYS * 3;
export const SPEED_AT = RAYS * 3 + 1;
export const INPUTS = RAYS * 3 + 2;

/** Slopes of the lines between neighbouring rays, in the creature's own frame. */
const EDGES = Float64Array.from({ length: RAYS + 1 }, (_, i) => {
  const angle = (i - RAYS / 2) * RAY_WIDTH;
  return sin(angle) / cos(angle);
});

const wall = new Float64Array(RAYS);
const food = new Float64Array(RAYS);
/** Circles of land close enough to see. Grows as needed. */
const visibleLand: number[] = [];

/**
 * Fills `out` with what a creature senses. All values run from 0 to 1, and
 * things that are closer read higher.
 *
 * Each ray reports the nearest food in its slice of the view. A line with no
 * width would slip past almost every small piece. Land and the world's edge are
 * measured along the middle of the slice, and hide any food behind them.
 */
export function sense(world: World, i: number, out: Float64Array): void {
  const x = world.x[i]!;
  const y = world.y[i]!;
  const heading = world.heading[i]!;

  // Most land is out of sight. Ruling it out once is cheaper than once per ray.
  const { land } = world;
  let visible = 0;
  for (let id = 0; id < land.count; id++) {
    const dx = land.x[id]! - x;
    const dy = land.y[id]! - y;
    const reach = VIEW_RANGE + land.r[id]!;
    if (dx * dx + dy * dy < reach * reach) visibleLand[visible++] = id;
  }

  for (let ray = 0; ray < RAYS; ray++) {
    const angle = heading + (ray - (RAYS - 1) / 2) * RAY_WIDTH;
    wall[ray] = distanceToWall(land, visible, x, y, cos(angle), sin(angle));
    food[ray] = VIEW_RANGE;
  }

  const c = cos(heading);
  const s = sin(heading);
  const nearby = world.nearbyFood;
  const n = world.foodGrid.query(x, y, VIEW_RANGE, nearby);
  for (let k = 0; k < n; k++) {
    const dx = world.foodX[nearby[k]!]! - x;
    const dy = world.foodY[nearby[k]!]! - y;
    const ahead = dx * c + dy * s;
    if (ahead <= 0) continue;
    const d2 = dx * dx + dy * dy;
    if (d2 >= VIEW_RANGE * VIEW_RANGE) continue;
    const right = dy * c - dx * s;
    let ray = -1;
    while (ray < RAYS && right >= ahead * EDGES[ray + 1]!) ray++;
    if (ray < 0 || ray >= RAYS) continue;
    const d = Math.sqrt(d2);
    if (d < food[ray]! && d < wall[ray]!) food[ray] = d;
  }

  for (let ray = 0; ray < RAYS; ray++) {
    out[FOOD_AT + ray] = 1 - food[ray]! / VIEW_RANGE;
    out[PREDATOR_AT + ray] = 0; // Predators arrive in milestone 5.
    out[WALL_AT + ray] = 1 - wall[ray]! / VIEW_RANGE;
  }
  out[ENERGY_AT] = world.energy[i]! / ENERGY.max;
  // A share of its own top speed, so a brain still makes sense in another body.
  out[SPEED_AT] = world.speed[i]! / world.topSpeed[i]!;
}

/** Distance along a direction to land or the world's edge, at most VIEW_RANGE. */
function distanceToWall(
  land: Land,
  visible: number,
  x: number,
  y: number,
  ux: number,
  uy: number,
): number {
  let best = VIEW_RANGE;
  if (ux > 0) best = Math.min(best, (WORLD_WIDTH - x) / ux);
  else if (ux < 0) best = Math.min(best, -x / ux);
  if (uy > 0) best = Math.min(best, (WORLD_HEIGHT - y) / uy);
  else if (uy < 0) best = Math.min(best, -y / uy);

  for (let k = 0; k < visible; k++) {
    const id = visibleLand[k]!;
    const dx = land.x[id]! - x;
    const dy = land.y[id]! - y;
    const r = land.r[id]!;
    // How far along the ray the circle's centre is, then how far off to the side.
    const along = dx * ux + dy * uy;
    if (along <= 0 || along - r >= best) continue;
    const aside2 = dx * dx + dy * dy - along * along;
    if (aside2 >= r * r) continue;
    best = Math.min(best, along - Math.sqrt(r * r - aside2));
  }
  return Math.max(0, best);
}

