import { WORLD_HEIGHT, WORLD_WIDTH } from './config.ts';
import { clamp, cos, sin, TAU } from './math.ts';
import type { Rng } from './rng.ts';

const CELL = 50;
const COLS = Math.ceil(WORLD_WIDTH / CELL);
const ROWS = Math.ceil(WORLD_HEIGHT / CELL);
/** Largest body the index supports. Circles are filed this much wider than they are. */
const MAX_BODY = 12;

/**
 * Walls, drawn as islands. All land is a union of circles: it looks organic, a
 * wall-drawing tool is just a trail of circles, and collisions are exact.
 */
export class Land {
  readonly x: number[] = [];
  readonly y: number[] = [];
  readonly r: number[] = [];
  /** For each cell, the circles a body centred in that cell might touch. */
  private readonly cells: number[][] = Array.from({ length: COLS * ROWS }, () => []);

  get count(): number {
    return this.x.length;
  }

  add(x: number, y: number, r: number): void {
    const id = this.x.length;
    this.x.push(x);
    this.y.push(y);
    this.r.push(r);
    const reach = r + MAX_BODY;
    const c0 = Math.max(0, Math.floor((x - reach) / CELL));
    const c1 = Math.min(COLS - 1, Math.floor((x + reach) / CELL));
    const r0 = Math.max(0, Math.floor((y - reach) / CELL));
    const r1 = Math.min(ROWS - 1, Math.floor((y + reach) / CELL));
    for (let row = r0; row <= r1; row++) {
      for (let col = c0; col <= c1; col++) this.cells[row * COLS + col]!.push(id);
    }
  }

  /** Circles that a body centred at this point might touch. */
  near(x: number, y: number): readonly number[] {
    const col = Math.max(0, Math.min(COLS - 1, Math.floor(x / CELL)));
    const row = Math.max(0, Math.min(ROWS - 1, Math.floor(y / CELL)));
    return this.cells[row * COLS + col]!;
  }

  /** True if a body of this radius would touch land. Radius must be at most 12. */
  touches(x: number, y: number, radius: number): boolean {
    for (const id of this.near(x, y)) {
      const dx = x - this.x[id]!;
      const dy = y - this.y[id]!;
      const reach = radius + this.r[id]!;
      if (dx * dx + dy * dy < reach * reach) return true;
    }
    return false;
  }

  /** Moves a body out of land and back inside the world. Returns true if it had to. */
  pushOut(at: { x: number; y: number }, radius: number): boolean {
    let { x, y } = at;
    let hit = false;
    // Leaving one circle can enter its neighbour, so repeat a few times.
    for (let pass = 0; pass < 4; pass++) {
      let moved = false;
      for (const id of this.near(x, y)) {
        const dx = x - this.x[id]!;
        const dy = y - this.y[id]!;
        const reach = radius + this.r[id]!;
        const d2 = dx * dx + dy * dy;
        // The small tolerance stops rounding from counting as a fresh hit.
        if (d2 >= reach * reach - 1e-6) continue;
        const d = Math.sqrt(d2);
        // Exactly at a centre there is no outward direction. Pick +x.
        x = this.x[id]! + (d > 0 ? dx / d : 1) * reach;
        y = this.y[id]! + (d > 0 ? dy / d : 0) * reach;
        moved = true;
      }
      const cx = clamp(x, radius, WORLD_WIDTH - radius);
      const cy = clamp(y, radius, WORLD_HEIGHT - radius);
      if (cx !== x || cy !== y) moved = true;
      x = cx;
      y = cy;
      if (!moved) break;
      hit = true;
    }
    at.x = x;
    at.y = y;
    return hit;
  }

  /** Distance from a point to the nearest shore; negative inside land. */
  distance(x: number, y: number): number {
    let best = 1e9;
    for (let id = 0; id < this.count; id++) {
      const dx = x - this.x[id]!;
      const dy = y - this.y[id]!;
      best = Math.min(best, Math.sqrt(dx * dx + dy * dy) - this.r[id]!);
    }
    return best;
  }
}

/** Each island is a short random walk that drops overlapping circles. */
export function generateIslands(land: Land, count: number, rng: Rng): void {
  const channel = 90;
  for (let island = 0; island < count; island++) {
    let x = 0;
    let y = 0;
    let placed = false;
    // Keep a navigable channel between islands. Give up on a crowded map.
    for (let attempt = 0; attempt < 40 && !placed; attempt++) {
      x = rng.range(140, WORLD_WIDTH - 140);
      y = rng.range(140, WORLD_HEIGHT - 140);
      placed = land.distance(x, y) > channel + 60;
    }
    if (!placed) continue;
    const earlier = land.count;
    const lobes = 3 + rng.int(5);
    let heading = rng.range(0, TAU);
    for (let i = 0; i < lobes; i++) {
      const r = rng.range(18, 42);
      let clear = true;
      for (let id = 0; id < earlier; id++) {
        const dx = x - land.x[id]!;
        const dy = y - land.y[id]!;
        if (Math.sqrt(dx * dx + dy * dy) < r + land.r[id]! + channel) clear = false;
      }
      if (clear) land.add(x, y, r);
      heading += rng.range(-1, 1);
      x += cos(heading) * r * 1.1;
      y += sin(heading) * r * 1.1;
    }
  }
}
