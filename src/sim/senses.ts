import { ENERGY, WORLD_HEIGHT, WORLD_WIDTH } from './config.ts';
import { cos, PI, sin, TAU } from './math.ts';
import { PREDATOR } from './predators.ts';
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

// The same, for a predator.
export const PREY_AT = 0;
export const HUNTER_WALL_AT = RAYS;
export const HUNTER_SPEED_AT = RAYS * 2;
export const HUNTER_STAMINA_AT = RAYS * 2 + 1;
export const HUNTER_INPUTS = RAYS * 2 + 2;

/**
 * Creatures sense predators all around them, in seven wider slices. Slice 3 is
 * straight ahead, and slices 0 and 6 meet directly behind. If prey could not
 * notice a chase from behind, running faster would be their only defence, and
 * the experiment could give only one answer.
 */
export const DANGER_WIDTH = TAU / RAYS;

/** Slopes of the lines between neighbouring rays, in the creature's own frame. */
const EDGES = Float64Array.from({ length: RAYS + 1 }, (_, i) => {
  const angle = (i - RAYS / 2) * RAY_WIDTH;
  return sin(angle) / cos(angle);
});

const wall = new Float64Array(RAYS);
const food = new Float64Array(RAYS);
const danger = new Float64Array(RAYS);
const RAY_COS = Float64Array.from({ length: RAYS }, (_, k) => cos((k - (RAYS - 1) / 2) * RAY_WIDTH));
const RAY_SIN = Float64Array.from({ length: RAYS }, (_, k) => sin((k - (RAYS - 1) / 2) * RAY_WIDTH));
const DANGER_COS = Float64Array.from({ length: RAYS }, (_, k) => cos((k - (RAYS - 1) / 2) * DANGER_WIDTH));
const DANGER_SIN = Float64Array.from({ length: RAYS }, (_, k) => sin((k - (RAYS - 1) / 2) * DANGER_WIDTH));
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

  const c = cos(heading);
  const s = sin(heading);
  const visible = lookAtLand(world.land, x, y, c, s);
  food.fill(VIEW_RANGE);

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
    const ray = rayToward(ahead, right);
    if (ray < 0) continue;
    const d = Math.sqrt(d2);
    if (d < food[ray]! && d < wall[ray]!) food[ray] = d;
  }

  senseDanger(world, x, y, c, s, visible);
  for (let ray = 0; ray < RAYS; ray++) {
    out[FOOD_AT + ray] = 1 - food[ray]! / VIEW_RANGE;
    out[PREDATOR_AT + ray] = 1 - danger[ray]! / VIEW_RANGE;
    out[WALL_AT + ray] = 1 - wall[ray]! / VIEW_RANGE;
  }
  out[ENERGY_AT] = world.energy[i]! / ENERGY.max;
  // A share of its own top speed, so a brain still makes sense in another body.
  out[SPEED_AT] = world.speed[i]! / world.topSpeed[i]!;
}

/** Fills `out` with what a predator senses: prey, walls, its own speed, and its stamina. */
export function senseAsPredator(world: World, p: number, out: Float64Array): void {
  const { predators } = world;
  const x = predators.x[p]!;
  const y = predators.y[p]!;
  const heading = predators.heading[p]!;
  const c = cos(heading);
  const s = sin(heading);
  lookAtLand(world.land, x, y, c, s);
  const prey = food; // The same scratch space, holding distances to prey here.
  prey.fill(VIEW_RANGE);

  for (let i = 0; i < world.count; i++) {
    if (!world.alive[i]) continue;
    const dx = world.x[i]! - x;
    const dy = world.y[i]! - y;
    const d2 = dx * dx + dy * dy;
    if (d2 >= VIEW_RANGE * VIEW_RANGE) continue;
    const ray = rayToward(dx * c + dy * s, dy * c - dx * s);
    if (ray < 0) continue;
    const d = Math.sqrt(d2);
    if (d < prey[ray]! && d < wall[ray]!) prey[ray] = d;
  }
  for (let ray = 0; ray < RAYS; ray++) {
    out[PREY_AT + ray] = 1 - prey[ray]! / VIEW_RANGE;
    out[HUNTER_WALL_AT + ray] = 1 - wall[ray]! / VIEW_RANGE;
  }
  out[HUNTER_SPEED_AT] = predators.speed[p]! / PREDATOR.topSpeed;
  out[HUNTER_STAMINA_AT] = predators.stamina[p]! / PREDATOR.stamina;
}

/** Which forward ray covers a point, given how far ahead and to the right it is. -1 if none. */
function rayToward(ahead: number, right: number): number {
  if (ahead <= 0) return -1;
  let ray = -1;
  while (ray < RAYS && right >= ahead * EDGES[ray + 1]!) ray++;
  return ray < RAYS ? ray : -1;
}

/** Fills `danger` with the distance to the nearest predator in each slice. */
function senseDanger(world: World, x: number, y: number, c: number, s: number, visible: number): void {
  danger.fill(VIEW_RANGE);
  const { predators, land } = world;
  for (let p = 0; p < predators.count; p++) {
    const dx = predators.x[p]! - x;
    const dy = predators.y[p]! - y;
    const d2 = dx * dx + dy * dy;
    if (d2 >= VIEW_RANGE * VIEW_RANGE) continue;
    if (isHidden(land, visible, x, y, dx, dy, d2)) continue;
    const ahead = dx * c + dy * s;
    const right = dy * c - dx * s;
    // The slice whose middle points most nearly at the predator.
    let slice = 0;
    let best = -1e9;
    for (let k = 0; k < RAYS; k++) {
      const facing = ahead * DANGER_COS[k]! + right * DANGER_SIN[k]!;
      if (facing > best) {
        best = facing;
        slice = k;
      }
    }
    danger[slice] = Math.min(danger[slice]!, Math.sqrt(d2));
  }
}

/** True if land lies on the straight line to a point (dx, dy) away. */
function isHidden(land: Land, visible: number, x: number, y: number, dx: number, dy: number, d2: number): boolean {
  if (d2 === 0) return false;
  for (let k = 0; k < visible; k++) {
    const id = visibleLand[k]!;
    const lx = land.x[id]! - x;
    const ly = land.y[id]! - y;
    const r = land.r[id]!;
    // The point on the line that is nearest the circle's centre.
    const t = Math.max(0, Math.min(1, (lx * dx + ly * dy) / d2));
    const ex = lx - dx * t;
    const ey = ly - dy * t;
    if (ex * ex + ey * ey < r * r) return true;
  }
  return false;
}

/** Fills `wall` for each ray. Returns how many circles of land are near enough to see. */
function lookAtLand(land: Land, x: number, y: number, c: number, s: number): number {
  // Most land is out of sight. Ruling it out once is cheaper than once per ray.
  let visible = 0;
  for (let id = 0; id < land.count; id++) {
    const dx = land.x[id]! - x;
    const dy = land.y[id]! - y;
    const reach = VIEW_RANGE + land.r[id]!;
    if (dx * dx + dy * dy < reach * reach) visibleLand[visible++] = id;
  }
  for (let ray = 0; ray < RAYS; ray++) {
    // Rotate each ray's fixed direction by the heading, using the angle-sum formulas.
    const ux = c * RAY_COS[ray]! - s * RAY_SIN[ray]!;
    const uy = s * RAY_COS[ray]! + c * RAY_SIN[ray]!;
    wall[ray] = distanceToWall(land, visible, x, y, ux, uy);
  }
  return visible;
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

