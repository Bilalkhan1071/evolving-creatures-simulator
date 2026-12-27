import { BODY, DT, ENERGY, FOOD, WORLD_HEIGHT, WORLD_WIDTH, type Settings } from './config.ts';
import type { Controller } from './controller.ts';
import { PointGrid } from './grid.ts';
import { generateIslands, Land } from './land.ts';
import { clamp, cos, PI, sin, wrapAngle } from './math.ts';
import { PREDATOR, Predators } from './predators.ts';
import { Rng } from './rng.ts';

/**
 * The whole simulated world. It knows nothing about rendering, workers, or time
 * outside its own ticks.
 *
 * Creatures are stored as parallel arrays, one per property, rather than as
 * objects. Loops then read memory in order and create no garbage.
 */
export class World {
  readonly settings: Readonly<Settings>;
  readonly land = new Land();
  tick = 0;

  // One entry per creature.
  readonly count: number;
  readonly x: Float64Array;
  readonly y: Float64Array;
  /** Direction in radians. 0 points along +x, and positive turns toward +y. */
  readonly heading: Float64Array;
  readonly speed: Float64Array;
  readonly topSpeed: Float64Array;
  readonly energy: Float64Array;
  readonly eaten: Int32Array;
  readonly alive: Uint8Array;
  /** 1 if the creature hit land or the world's edge on the last tick. */
  readonly bumped: Uint8Array;
  aliveCount: number;
  /** 1 if a predator caught it. A dead creature that was not caught starved. */
  readonly caught: Uint8Array;
  caughtCount = 0;
  /** The tick of every catch, in order. */
  readonly catchTicks: number[] = [];

  readonly predators: Predators;

  // One entry per piece of food. Only the first foodCount are real.
  foodCount = 0;
  readonly foodX: Float64Array;
  readonly foodY: Float64Array;

  private readonly foodRng: Rng;
  /** Finds food by position. Up to date whenever controllers run. */
  readonly foodGrid: PointGrid;
  /** Scratch space for foodGrid queries. */
  readonly nearbyFood: Int32Array;
  private readonly patchX: number[] = [];
  private readonly patchY: number[] = [];
  /** Fraction of the next piece of food that has grown so far. */
  private growth = 0;
  /** True if the food index is out of date. */
  private foodChanged = false;

  // Scratch space, reused every tick.
  private readonly claimedBy: Int32Array;
  private readonly claimDistance: Float64Array;
  private readonly action = new Float64Array(2);
  private readonly actions: Float64Array;
  private readonly hunts: Float64Array;
  private readonly position = { x: 0, y: 0 };

  /** Without `topSpeeds`, bodies are random. */
  constructor(settings: Settings, topSpeeds?: ArrayLike<number>) {
    this.settings = { ...settings };
    const n = settings.creatures;
    const capacity = settings.foodCapacity;

    this.count = n;
    this.aliveCount = n;
    this.x = new Float64Array(n);
    this.y = new Float64Array(n);
    this.heading = new Float64Array(n);
    this.speed = new Float64Array(n);
    this.topSpeed = new Float64Array(n);
    this.energy = new Float64Array(n).fill(ENERGY.start);
    this.eaten = new Int32Array(n);
    this.alive = new Uint8Array(n).fill(1);
    this.bumped = new Uint8Array(n);
    this.caught = new Uint8Array(n);
    this.predators = new Predators(settings.predators);
    this.hunts = new Float64Array(settings.predators * 2);
    this.actions = new Float64Array(n * 2);

    this.foodX = new Float64Array(capacity);
    this.foodY = new Float64Array(capacity);
    this.nearbyFood = new Int32Array(capacity);
    this.claimedBy = new Int32Array(capacity);
    this.claimDistance = new Float64Array(capacity);
    this.foodGrid = new PointGrid(WORLD_WIDTH, WORLD_HEIGHT, 40, capacity);

    generateIslands(this.land, settings.islands, new Rng(settings.seed, 'islands'));

    const spawn = new Rng(settings.seed, 'spawn');
    const at = { x: 0, y: 0 };
    for (let i = 0; i < n; i++) {
      this.findWater(spawn, BODY.radius, at);
      this.x[i] = at.x;
      this.y[i] = at.y;
      this.heading[i] = spawn.range(-PI, PI);
      // Always draw, so that supplying bodies does not change where anyone starts.
      const random = spawn.range(BODY.minTopSpeed, BODY.maxTopSpeed);
      this.topSpeed[i] = topSpeeds ? topSpeeds[i]! : random;
    }

    const lairs = new Rng(settings.seed, 'predators');
    for (let p = 0; p < settings.predators; p++) {
      this.findWater(lairs, PREDATOR.radius, at);
      this.predators.x[p] = at.x;
      this.predators.y[p] = at.y;
      this.predators.heading[p] = lairs.range(-PI, PI);
    }

    this.foodRng = new Rng(settings.seed, 'food');
    for (let p = 0; p < FOOD.patches; p++) {
      this.findWater(this.foodRng, BODY.radius, at);
      this.patchX.push(at.x);
      this.patchY.push(at.y);
    }
    while (this.foodCount < capacity * settings.foodAtStart && this.growOne()) {
      // Keep adding.
    }
    this.foodGrid.rebuild(this.foodX, this.foodY, this.foodCount);
  }

  /**
   * Advances the world by one fixed tick. `hunter` steers the predators, and is
   * needed only if there are any.
   */
  step(controller: Controller, hunter?: Controller): void {
    const { predators } = this;
    if (predators.count > 0 && !hunter) throw new Error('This world has predators, but nothing steers them.');
    // Everyone decides before anyone moves, so nobody reacts to a later moment
    // just because of where they sit in memory.
    for (let i = 0; i < this.count; i++) {
      if (!this.alive[i]) continue;
      controller.act(this, i, this.action);
      this.actions[i * 2] = this.action[0]!;
      this.actions[i * 2 + 1] = this.action[1]!;
    }
    for (let p = 0; p < predators.count; p++) {
      if (predators.resting[p]! > 0) continue;
      hunter!.act(this, p, this.action);
      this.hunts[p * 2] = this.action[0]!;
      this.hunts[p * 2 + 1] = this.action[1]!;
    }
    for (let i = 0; i < this.count; i++) {
      if (this.alive[i]) this.move(i, this.actions[i * 2]!, this.actions[i * 2 + 1]!);
    }
    for (let p = 0; p < predators.count; p++) this.prowl(p);
    this.hunt();
    this.eat();
    for (let i = 0; i < this.count; i++) {
      if (this.alive[i] && this.energy[i]! <= 0) this.die(i);
    }
    this.regrow();
    if (this.foodChanged) {
      this.foodGrid.rebuild(this.foodX, this.foodY, this.foodCount);
      this.foodChanged = false;
    }
    this.tick++;
  }

  private move(i: number, turn: number, accelerate: number): void {
    const heading = wrapAngle(this.heading[i]! + clamp(turn, -1, 1) * BODY.turnRate * DT);
    const top = this.topSpeed[i]!;
    const wanted = this.speed[i]! + clamp(accelerate, -1, 1) * BODY.acceleration * DT;
    const speed = clamp(wanted, 0, top);
    this.heading[i] = heading;

    const x0 = this.x[i]!;
    const y0 = this.y[i]!;
    const at = this.position;
    at.x = x0 + cos(heading) * speed * DT;
    at.y = y0 + sin(heading) * speed * DT;
    this.bumped[i] = this.land.pushOut(at, BODY.radius) ? 1 : 0;
    this.x[i] = at.x;
    this.y[i] = at.y;

    if (this.bumped[i]) {
      // Keep only the speed that produced real movement.
      const dx = this.x[i]! - x0;
      const dy = this.y[i]! - y0;
      this.speed[i] = Math.min(speed, Math.sqrt(dx * dx + dy * dy) / DT);
    } else {
      this.speed[i] = speed;
    }

    // Charge for the effort, so pushing against a wall is not free.
    this.energy[i]! -=
      (ENERGY.resting + ENERGY.moving * speed * speed + ENERGY.upkeep * top * top) * DT;
  }

  private prowl(p: number): void {
    const { predators, position: at } = this;
    if (predators.resting[p]! > 0) {
      predators.resting[p] = Math.max(0, predators.resting[p]! - DT);
      this.recover(p);
      return;
    }
    const turn = clamp(this.hunts[p * 2]!, -1, 1);
    const push = clamp(this.hunts[p * 2 + 1]!, -1, 1);
    const heading = wrapAngle(predators.heading[p]! + turn * PREDATOR.turnRate * DT);
    const easy = PREDATOR.topSpeed * PREDATOR.easyPace;
    const step = PREDATOR.acceleration * DT;
    // A winded predator slows to an easy pace, at the rate it could brake.
    const limit = predators.winded[p]
      ? Math.max(easy, predators.speed[p]! - step)
      : PREDATOR.topSpeed;
    const speed = clamp(predators.speed[p]! + push * step, 0, limit);
    if (speed > easy) {
      predators.stamina[p] = Math.max(0, predators.stamina[p]! - DT);
      if (predators.stamina[p] === 0) predators.winded[p] = 1;
    } else {
      this.recover(p);
    }
    const x0 = predators.x[p]!;
    const y0 = predators.y[p]!;
    at.x = x0 + cos(heading) * speed * DT;
    at.y = y0 + sin(heading) * speed * DT;
    const bumped = this.land.pushOut(at, PREDATOR.radius);
    const dx = at.x - x0;
    const dy = at.y - y0;
    predators.heading[p] = heading;
    predators.speed[p] = bumped ? Math.min(speed, Math.sqrt(dx * dx + dy * dy) / DT) : speed;
    predators.x[p] = at.x;
    predators.y[p] = at.y;
  }

  private recover(p: number): void {
    const { stamina, winded } = this.predators;
    stamina[p] = Math.min(PREDATOR.stamina, stamina[p]! + PREDATOR.recovery * DT);
    if (stamina[p]! >= PREDATOR.stamina * PREDATOR.secondWind) winded[p] = 0;
  }

  /**
   * Kills one living creature chosen at random, as if a predator had caught it.
   * Used by the control condition in which death by predator cannot be avoided.
   */
  takeAtRandom(rng: Rng): void {
    if (this.aliveCount === 0) return;
    let skip = rng.int(this.aliveCount);
    for (let i = 0; i < this.count; i++) {
      if (this.alive[i] && skip-- === 0) {
        // This runs between ticks, so the death belongs to the one just finished.
        this.markCaught(i, this.tick - 1);
        return;
      }
    }
  }

  private markCaught(i: number, tick = this.tick): void {
    this.caught[i] = 1;
    this.caughtCount++;
    this.catchTicks.push(tick);
    this.die(i);
  }

  /** Each hungry predator catches the nearest creature it touches, then stops to eat. */
  private hunt(): void {
    const { predators } = this;
    const reach = PREDATOR.radius + BODY.radius;
    for (let p = 0; p < predators.count; p++) {
      if (predators.resting[p]! > 0) continue;
      let prey = -1;
      let nearest = reach * reach;
      for (let i = 0; i < this.count; i++) {
        if (!this.alive[i]) continue;
        const dx = this.x[i]! - predators.x[p]!;
        const dy = this.y[i]! - predators.y[p]!;
        const d2 = dx * dx + dy * dy;
        if (d2 < nearest) {
          nearest = d2;
          prey = i;
        }
      }
      if (prey < 0) continue;
      this.markCaught(prey);
      predators.caught[p]!++;
      predators.speed[p] = 0;
      predators.resting[p] = PREDATOR.rest;
    }
  }

  /**
   * Each piece of food goes to the nearest creature touching it. Handing it to
   * whichever creature comes first in the array would favour low indices, and
   * that hidden bias would leak into evolution.
   */
  private eat(): void {
    const reach = BODY.radius + FOOD.radius;
    this.claimedBy.fill(-1);
    this.claimDistance.fill(reach * reach);

    for (let i = 0; i < this.count; i++) {
      if (!this.alive[i]) continue;
      const n = this.foodGrid.query(this.x[i]!, this.y[i]!, reach, this.nearbyFood);
      for (let k = 0; k < n; k++) {
        const f = this.nearbyFood[k]!;
        const dx = this.foodX[f]! - this.x[i]!;
        const dy = this.foodY[f]! - this.y[i]!;
        const d2 = dx * dx + dy * dy;
        if (d2 < this.claimDistance[f]!) {
          this.claimDistance[f] = d2;
          this.claimedBy[f] = i;
        }
      }
    }

    // Backwards, because removing food moves the last piece into the gap.
    for (let f = this.foodCount - 1; f >= 0; f--) {
      const i = this.claimedBy[f]!;
      if (i < 0) continue;
      this.energy[i] = Math.min(ENERGY.max, this.energy[i]! + FOOD.energy);
      this.eaten[i]!++;
      this.foodChanged = true;
      const last = --this.foodCount;
      this.foodX[f] = this.foodX[last]!;
      this.foodY[f] = this.foodY[last]!;
    }
  }

  private die(i: number): void {
    this.alive[i] = 0;
    this.energy[i] = 0;
    this.speed[i] = 0;
    this.aliveCount--;
  }

  private regrow(): void {
    if (this.foodCount >= this.settings.foodCapacity) {
      // Growth does not pile up while the world is full.
      this.growth = 0;
      return;
    }
    this.growth += this.settings.foodPerSecond * DT;
    while (this.growth >= 1) {
      this.growth -= 1;
      if (this.foodCount < this.settings.foodCapacity) this.growOne();
    }
  }

  /** Adds one piece of food, usually near a patch. Returns false if no spot was found. */
  private growOne(): boolean {
    const rng = this.foodRng;
    for (let attempt = 0; attempt < 30; attempt++) {
      let x: number;
      let y: number;
      if (rng.next() < FOOD.scattered) {
        x = rng.range(0, WORLD_WIDTH);
        y = rng.range(0, WORLD_HEIGHT);
      } else {
        const p = rng.int(FOOD.patches);
        // Adding uniform draws approximates a bell curve: dense centre, thin edge.
        x = this.patchX[p]! + (rng.next() + rng.next() + rng.next() - 1.5) * FOOD.patchSpread;
        y = this.patchY[p]! + (rng.next() + rng.next() + rng.next() - 1.5) * FOOD.patchSpread;
      }
      // Leave room for a body, so every piece can be reached.
      if (!this.isWater(x, y, BODY.radius)) continue;
      this.foodX[this.foodCount] = x;
      this.foodY[this.foodCount] = y;
      this.foodChanged = true;
      this.foodCount++;
      return true;
    }
    return false;
  }

  private isWater(x: number, y: number, radius: number): boolean {
    return (
      x >= radius &&
      y >= radius &&
      x <= WORLD_WIDTH - radius &&
      y <= WORLD_HEIGHT - radius &&
      !this.land.touches(x, y, radius)
    );
  }

  private findWater(rng: Rng, radius: number, out: { x: number; y: number }): void {
    for (let attempt = 0; attempt < 1000; attempt++) {
      out.x = rng.range(radius, WORLD_WIDTH - radius);
      out.y = rng.range(radius, WORLD_HEIGHT - radius);
      if (this.isWater(out.x, out.y, radius)) return;
    }
    throw new Error('No open water left to place anything in.');
  }

  /**
   * A short code for the complete state. Two worlds with the same fingerprint
   * agree to the last bit, which is how determinism is tested.
   */
  fingerprint(): string {
    let h = 0x811c9dc5 | 0;
    const mix = (view: ArrayBufferView, bytesUsed = view.byteLength): void => {
      const bytes = new Uint8Array(view.buffer, view.byteOffset, bytesUsed);
      for (let i = 0; i < bytes.length; i++) h = Math.imul(h ^ bytes[i]!, 0x01000193);
    };
    mix(Float64Array.of(this.tick, this.foodCount, this.growth, ...this.foodRng.state()));
    for (const field of [this.x, this.y, this.heading, this.speed, this.topSpeed, this.energy]) {
      mix(field);
    }
    if (this.predators.count > 0) {
      const { x, y, heading, speed, resting, stamina, caught } = this.predators;
      for (const field of [x, y, heading, speed, resting, stamina]) mix(field);
      mix(caught);
    }
    mix(this.eaten);
    mix(this.alive);
    mix(this.foodX, this.foodCount * 8);
    mix(this.foodY, this.foodCount * 8);
    return (h >>> 0).toString(16).padStart(8, '0');
  }
}
