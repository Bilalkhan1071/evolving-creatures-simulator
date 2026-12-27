import { BODY, ENERGY, WORLD_HEIGHT, WORLD_WIDTH } from '../sim/config.ts';
import { PREDATOR } from '../sim/predators.ts';
import {
  DANGER_WIDTH,
  FOOD_AT,
  HUNTER_WALL_AT,
  PREDATOR_AT,
  PREY_AT,
  RAY_WIDTH,
  RAYS,
  VIEW_RANGE,
  WALL_AT,
} from '../sim/senses.ts';
import {
  F_ALIVE,
  F_CAUGHT,
  F_ENERGY,
  F_HEADING,
  F_TOP_SPEED,
  F_X,
  F_Y,
  FIELDS,
  PREDATOR_FIELDS,
  type Frame,
  type Inspection,
  type LandShape,
} from '../worker/protocol.ts';

export const INK = '#13232e';
export const MAGENTA = '#a3195b';
export const DANGER_RED = '#c9341c';
const FOOD_GREEN = '#0f7a55';
const DEEP = '#fbfdfb';
const LAND = '#eccf8f';
/** Depth bands, deepest first: distance from shore, and tint. */
const BANDS: readonly [number, string][] = [
  [64, '#e6f3f7'],
  [34, '#cbe6f0'],
  [13, '#a6d4e6'],
];
const FONT = '"Alegreya Sans", sans-serif';

/** Draws the world as a nautical chart. It only reads frames, never the simulation. */
export class ChartRenderer {
  private readonly ctx: CanvasRenderingContext2D;
  /** Water, land, and markings change rarely, so they are drawn once and copied. */
  private readonly base = document.createElement('canvas');
  private land: LandShape = { x: [], y: [], r: [] };
  private width = 0;
  private height = 0;
  private dpr = 1;
  private scale = 1;
  private left = 0;
  private top = 0;
  /** On tall screens the chart is turned a quarter turn, so it fills the width. */
  private turned = false;

  constructor(private readonly canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('This browser cannot draw to a canvas.');
    this.ctx = ctx;
  }

  setLand(land: LandShape): void {
    this.land = land;
    this.drawBase();
  }

  resize(width: number, height: number, dpr: number): void {
    this.width = width;
    this.height = height;
    // Beyond 2x, extra pixels cost time that nobody can see.
    this.dpr = Math.min(dpr, 2);
    const margin = Math.min(width, height) < 500 ? 12 : 26;
    const w = width - margin * 2;
    const h = height - margin * 2;
    const upright = Math.min(w / WORLD_WIDTH, h / WORLD_HEIGHT);
    const turned = Math.min(w / WORLD_HEIGHT, h / WORLD_WIDTH);
    this.turned = turned > upright;
    this.scale = Math.max(upright, turned, 0.01);
    this.left = (width - (this.turned ? WORLD_HEIGHT : WORLD_WIDTH) * this.scale) / 2;
    this.top = (height - (this.turned ? WORLD_WIDTH : WORLD_HEIGHT) * this.scale) / 2;
    for (const c of [this.canvas, this.base]) {
      c.width = Math.round(width * this.dpr);
      c.height = Math.round(height * this.dpr);
    }
    this.drawBase();
  }

  private sx(x: number, y: number): number {
    return this.left + (this.turned ? WORLD_HEIGHT - y : x) * this.scale;
  }

  private sy(x: number, y: number): number {
    return this.top + (this.turned ? x : y) * this.scale;
  }

  /** The living creature or predator nearest a point on the canvas, or null if none is close. */
  pick(px: number, py: number, frame: Frame): { kind: 'prey' | 'hunter'; index: number } | null {
    let best: { kind: 'prey' | 'hunter'; index: number } | null = null;
    let bestDistance = 28; // Pixels: roomy enough for a fingertip.
    const consider = (kind: 'prey' | 'hunter', index: number, x: number, y: number): void => {
      const d = Math.hypot(this.sx(x, y) - px, this.sy(x, y) - py);
      if (d < bestDistance) {
        best = { kind, index };
        bestDistance = d;
      }
    };
    const c = frame.creatures;
    for (let i = 0, k = 0; k < c.length; i++, k += FIELDS) {
      if (c[k + F_ALIVE]) consider('prey', i, c[k + F_X]!, c[k + F_Y]!);
    }
    const p = frame.predators;
    for (let i = 0, k = 0; k < p.length; i++, k += PREDATOR_FIELDS) {
      consider('hunter', i, p[k]!, p[k + 1]!);
    }
    return best;
  }

  draw(from: Frame, to: Frame, mix: number, inspection: Inspection | null): void {
    const { ctx, dpr } = this;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(this.base, 0, 0);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (inspection) this.drawVision(from, to, mix, inspection);
    this.drawFood(from);
    this.drawCreatures(from, to, mix);
    this.drawPredators(from, to, mix);
  }

  private drawPredators(from: Frame, to: Frame, mix: number): void {
    const { ctx } = this;
    const a = from.predators;
    const b = to.predators;
    const size = Math.max(6.5, PREDATOR.radius * this.scale * 1.25);
    const hunting = new Path2D();
    const resting = new Path2D();
    for (let k = 0; k < a.length; k += PREDATOR_FIELDS) {
      const x = a[k]! + (b[k]! - a[k]!) * mix;
      const y = a[k + 1]! + (b[k + 1]! - a[k + 1]!) * mix;
      const heading = between(a[k + 2]!, b[k + 2]!, mix) + (this.turned ? Math.PI / 2 : 0);
      predatorShape(a[k + 3] ? resting : hunting, this.sx(x, y), this.sy(x, y), heading, size);
    }
    ctx.lineJoin = 'round';
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = INK;
    ctx.fillStyle = DANGER_RED;
    ctx.fill(hunting);
    ctx.stroke(hunting);
    ctx.fillStyle = '#ffffff';
    ctx.fill(resting);
    ctx.strokeStyle = DANGER_RED;
    ctx.stroke(resting);
  }

  /** Vision, drawn like the light sectors around a lighthouse. */
  private drawVision(from: Frame, to: Frame, mix: number, seen: Inspection): void {
    const { ctx } = this;
    const isPrey = seen.kind === 'prey';
    const fields = isPrey ? FIELDS : PREDATOR_FIELDS;
    const a = isPrey ? from.creatures : from.predators;
    const b = isPrey ? to.creatures : to.predators;
    // Both layouts begin with x, y, and heading.
    const k = seen.index * fields;
    if (k >= a.length || (isPrey && !a[k + F_ALIVE])) return;
    const x = a[k]! + (b[k]! - a[k]!) * mix;
    const y = a[k + 1]! + (b[k + 1]! - a[k + 1]!) * mix;
    const px = this.sx(x, y);
    const py = this.sy(x, y);
    const heading = between(a[k + 2]!, b[k + 2]!, mix) + (this.turned ? Math.PI / 2 : 0);
    const wallAt = isPrey ? WALL_AT : HUNTER_WALL_AT;
    const targetAt = isPrey ? FOOD_AT : PREY_AT;

    ctx.save();
    ctx.beginPath();
    ctx.rect(
      this.left,
      this.top,
      (this.turned ? WORLD_HEIGHT : WORLD_WIDTH) * this.scale,
      (this.turned ? WORLD_WIDTH : WORLD_HEIGHT) * this.scale,
    );
    ctx.clip();
    ctx.strokeStyle = MAGENTA;
    ctx.lineWidth = 1;
    for (let ray = 0; ray < RAYS; ray++) {
      const start = heading + (ray - RAYS / 2) * RAY_WIDTH;
      // Undo the scaling in senses.ts: 1 is touching, 0 is out of range.
      const reach = (1 - seen.inputs[wallAt + ray]!) * VIEW_RANGE * this.scale;
      const food = seen.inputs[targetAt + ray]!;
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.arc(px, py, reach, start, start + RAY_WIDTH);
      ctx.closePath();
      ctx.fillStyle = 'rgba(163, 25, 91, 0.05)';
      ctx.fill();
      ctx.globalAlpha = 0.45;
      ctx.stroke();
      ctx.globalAlpha = 1;
      if (food > 0) {
        // Shade out to the food or prey this ray reports. Closer shades darker.
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.arc(px, py, (1 - food) * VIEW_RANGE * this.scale, start, start + RAY_WIDTH);
        ctx.closePath();
        ctx.fillStyle = `rgba(163, 25, 91, ${0.12 + food * 0.35})`;
        ctx.fill();
      }
    }
    // Predators are sensed all around, so mark the slice each one is in.
    ctx.strokeStyle = DANGER_RED;
    ctx.lineWidth = 3;
    for (let slice = 0; isPrey && slice < RAYS; slice++) {
      const near = seen.inputs[PREDATOR_AT + slice]!;
      if (near <= 0) continue;
      const start = heading + (slice - RAYS / 2) * DANGER_WIDTH;
      ctx.beginPath();
      ctx.arc(px, py, (1 - near) * VIEW_RANGE * this.scale, start, start + DANGER_WIDTH);
      ctx.stroke();
    }
    ctx.restore();

    ctx.strokeStyle = MAGENTA;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(px, py, Math.max(isPrey ? 10 : 15, BODY.radius * this.scale * (isPrey ? 2.4 : 3.6)), 0, Math.PI * 2);
    ctx.stroke();
  }

  private drawFood(frame: Frame): void {
    const { ctx } = this;
    const r = Math.max(1.5, 2.6 * this.scale);
    ctx.fillStyle = FOOD_GREEN;
    ctx.beginPath();
    for (let k = 0; k < frame.food.length; k += 2) {
      const px = this.sx(frame.food[k]!, frame.food[k + 1]!);
      const py = this.sy(frame.food[k]!, frame.food[k + 1]!);
      ctx.moveTo(px + r, py);
      ctx.arc(px, py, r, 0, Math.PI * 2);
    }
    ctx.fill();
  }

  private drawCreatures(from: Frame, to: Frame, mix: number): void {
    const { ctx } = this;
    const a = from.creatures;
    const b = to.creatures;
    const size = Math.max(3.4, BODY.radius * this.scale);
    const quarter = this.turned ? Math.PI / 2 : 0;

    // One path per look is far cheaper than one path per creature.
    const wrecks = new Path2D();
    const catches = new Path2D();
    const looks = [new Path2D(), new Path2D(), new Path2D()];

    for (let k = 0; k < a.length; k += FIELDS) {
      const x = a[k + F_X]! + (b[k + F_X]! - a[k + F_X]!) * mix;
      const y = a[k + F_Y]! + (b[k + F_Y]! - a[k + F_Y]!) * mix;
      const px = this.sx(x, y);
      const py = this.sy(x, y);

      if (!a[k + F_ALIVE]) {
        if (a[k + F_CAUGHT]) {
          const s = size * 0.55;
          catches.moveTo(px - s, py - s);
          catches.lineTo(px + s, py + s);
          catches.moveTo(px + s, py - s);
          catches.lineTo(px - s, py + s);
          continue;
        }
        // The chart symbol for a wreck: a line with three crossbars.
        const s = size * 0.8;
        wrecks.moveTo(px - s, py);
        wrecks.lineTo(px + s, py);
        for (const [offset, half] of [[-0.5, 0.4], [0, 0.65], [0.5, 0.4]] as const) {
          wrecks.moveTo(px + offset * s, py - half * s);
          wrecks.lineTo(px + offset * s, py + half * s);
        }
        continue;
      }

      const heading = between(a[k + F_HEADING]!, b[k + F_HEADING]!, mix) + quarter;
      const energy = a[k + F_ENERGY]! / ENERGY.max;
      const path = looks[energy < 0.2 ? 0 : energy < 0.5 ? 1 : 2]!;
      const quickness =
        (a[k + F_TOP_SPEED]! - BODY.minTopSpeed) / (BODY.maxTopSpeed - BODY.minTopSpeed);
      hull(path, px, py, heading, size, quickness);
    }

    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(19, 35, 46, 0.4)';
    ctx.stroke(wrecks);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(201, 52, 28, 0.7)';
    ctx.stroke(catches);
    ctx.lineWidth = 1;

    const fills = ['#ffffff', '#7e98a6', INK];
    ctx.strokeStyle = INK;
    ctx.lineJoin = 'round';
    looks.forEach((path, look) => {
      ctx.fillStyle = fills[look]!;
      ctx.fill(path);
      ctx.stroke(path);
    });
  }

  private drawBase(): void {
    const ctx = this.base.getContext('2d');
    if (!ctx || this.width === 0) return;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = DEEP;
    ctx.fillRect(0, 0, this.width, this.height);

    const w = (this.turned ? WORLD_HEIGHT : WORLD_WIDTH) * this.scale;
    const h = (this.turned ? WORLD_WIDTH : WORLD_HEIGHT) * this.scale;
    ctx.save();
    ctx.beginPath();
    ctx.rect(this.left, this.top, w, h);
    ctx.clip();

    // Drawing every circle in the line colour, then again slightly smaller in
    // the fill colour, leaves exactly the outline of their union.
    for (const [distance, tint] of BANDS) {
      this.fillLand(ctx, distance + 0.9 / this.scale, '#6aa9c2');
      this.fillLand(ctx, distance, tint);
    }
    this.drawGraticule(ctx, w, h);
    this.drawCompass(ctx);
    this.drawSoundings(ctx);
    this.fillLand(ctx, 1.5 / this.scale, INK);
    this.fillLand(ctx, 0, LAND);
    ctx.restore();

    this.drawBorder(ctx, w, h);
  }

  private fillLand(ctx: CanvasRenderingContext2D, grow: number, colour: string): void {
    const { x, y, r } = this.land;
    ctx.fillStyle = colour;
    ctx.beginPath();
    for (let i = 0; i < x.length; i++) {
      const px = this.sx(x[i]!, y[i]!);
      const py = this.sy(x[i]!, y[i]!);
      const pr = (r[i]! + grow) * this.scale;
      ctx.moveTo(px + pr, py);
      ctx.arc(px, py, pr, 0, Math.PI * 2);
    }
    ctx.fill();
  }

  private drawGraticule(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    ctx.strokeStyle = 'rgba(19, 35, 46, 0.13)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    const step = 200 * this.scale;
    for (let x = step; x < w - 1; x += step) {
      ctx.moveTo(this.left + x, this.top);
      ctx.lineTo(this.left + x, this.top + h);
    }
    for (let y = step; y < h - 1; y += step) {
      ctx.moveTo(this.left, this.top + y);
      ctx.lineTo(this.left + w, this.top + y);
    }
    ctx.stroke();
  }

  private distanceToLand(x: number, y: number): number {
    let best = 999;
    for (let i = 0; i < this.land.x.length; i++) {
      const d = Math.hypot(x - this.land.x[i]!, y - this.land.y[i]!) - this.land.r[i]!;
      best = Math.min(best, d);
    }
    return best;
  }

  /** Soundings, as on a real chart. Each number is the true distance to land, in body lengths. */
  private drawSoundings(ctx: CanvasRenderingContext2D): void {
    const size = Math.max(9, 15 * this.scale);
    const gap = this.scale < 0.45 ? 200 : 100;
    ctx.fillStyle = 'rgba(19, 35, 46, 0.42)';
    ctx.font = `italic 400 ${size}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let y = gap / 2, n = 0; y < WORLD_HEIGHT; y += gap) {
      for (let x = gap / 2; x < WORLD_WIDTH; x += gap, n++) {
        // Scatter them, so they do not read as a grid.
        const jx = x + (((n * 37) % 61) - 30) * (gap / 100);
        const jy = y + (((n * 53) % 47) - 23) * (gap / 100);
        const d = this.distanceToLand(jx, jy);
        if (d < 14) continue;
        ctx.fillText(String(Math.round(d / (BODY.radius * 2))), this.sx(jx, jy), this.sy(jx, jy));
      }
    }
  }

  /** A compass rose, placed in the widest stretch of open water. */
  private drawCompass(ctx: CanvasRenderingContext2D): void {
    let best = { x: 0, y: 0, room: 0 };
    for (let x = 100; x <= WORLD_WIDTH - 100; x += 25) {
      for (let y = 100; y <= WORLD_HEIGHT - 100; y += 25) {
        const room = Math.min(this.distanceToLand(x, y), x, y, WORLD_WIDTH - x, WORLD_HEIGHT - y);
        if (room > best.room) best = { x, y, room };
      }
    }
    const radius = Math.min(best.room * 0.8, 125) * this.scale;
    if (radius < 18) return;
    ctx.save();
    ctx.translate(this.sx(best.x, best.y), this.sy(best.x, best.y));
    // The chart may be turned, and north turns with it.
    if (this.turned) ctx.rotate(Math.PI / 2);
    ctx.globalAlpha = 0.5;
    ctx.strokeStyle = MAGENTA;
    ctx.fillStyle = MAGENTA;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (const r of [1, 0.66]) {
      ctx.moveTo(radius * r, 0);
      ctx.arc(0, 0, radius * r, 0, Math.PI * 2);
    }
    for (let d = 0; d < 360; d += 5) {
      const angle = (d * Math.PI) / 180;
      const inner = d % 30 === 0 ? 0.84 : d % 10 === 0 ? 0.91 : 0.95;
      ctx.moveTo(Math.cos(angle) * radius * inner, Math.sin(angle) * radius * inner);
      ctx.lineTo(Math.cos(angle) * radius, Math.sin(angle) * radius);
    }
    ctx.stroke();
    for (let q = 0; q < 4; q++) {
      const long = radius * (q === 0 ? 0.8 : 0.6);
      ctx.beginPath();
      ctx.moveTo(0, -long);
      ctx.lineTo(radius * 0.07, -radius * 0.07);
      ctx.lineTo(0, 0);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(0, -long);
      ctx.lineTo(-radius * 0.07, -radius * 0.07);
      ctx.lineTo(0, 0);
      ctx.stroke();
      ctx.rotate(Math.PI / 2);
    }
    ctx.restore();
  }

  /** The black and white scale around the edge. Each block is 100 units long. */
  private drawBorder(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    const { left, top } = this;
    const t = Math.min(w, h) < 450 ? 4 : 6;
    const step = 100 * this.scale;
    ctx.fillStyle = INK;
    for (let i = 0; i * step < w - 1; i++) {
      const length = Math.min(step, w - i * step);
      if (i % 2 === 0) ctx.fillRect(left + i * step, top - t, length, t);
      else ctx.fillRect(left + i * step, top + h, length, t);
    }
    for (let i = 0; i * step < h - 1; i++) {
      const length = Math.min(step, h - i * step);
      if (i % 2 === 0) ctx.fillRect(left - t, top + i * step, t, length);
      else ctx.fillRect(left + w, top + i * step, t, length);
    }
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1;
    ctx.strokeRect(left, top, w, h);
    ctx.strokeRect(left - t, top - t, w + t * 2, h + t * 2);
  }
}

/** Blends two angles, turning the short way round. */
function between(a: number, b: number, mix: number): number {
  let turn = b - a;
  if (turn > Math.PI) turn -= Math.PI * 2;
  else if (turn < -Math.PI) turn += Math.PI * 2;
  return a + turn * mix;
}

/** Adds a predator to a path: a broad arrowhead with a notched tail, unlike any hull. */
export function predatorShape(path: Path2D, x: number, y: number, heading: number, size: number): void {
  const c = Math.cos(heading);
  const s = Math.sin(heading);
  const points = [[1.5, 0], [-1, 0.95], [-0.45, 0], [-1, -0.95]] as const;
  points.forEach(([along, across], i) => {
    const px = x + (along * c - across * s) * size;
    const py = y + (along * s + across * c) * size;
    if (i === 0) path.moveTo(px, py);
    else path.lineTo(px, py);
  });
  path.closePath();
}

/** Adds a boat-shaped outline to a path. Quicker bodies get longer hulls. */
export function hull(
  path: Path2D,
  x: number,
  y: number,
  heading: number,
  size: number,
  quickness: number,
): void {
  const c = Math.cos(heading);
  const s = Math.sin(heading);
  const half = size * (0.95 + quickness * 0.85);
  const beam = size * 0.58;
  const px = (along: number, across: number): number => x + along * c - across * s;
  const py = (along: number, across: number): number => y + along * s + across * c;
  path.moveTo(px(half, 0), py(half, 0));
  path.quadraticCurveTo(
    px(half * 0.3, beam * 1.25), py(half * 0.3, beam * 1.25),
    px(-half, beam * 0.7), py(-half, beam * 0.7),
  );
  path.lineTo(px(-half, -beam * 0.7), py(-half, -beam * 0.7));
  path.quadraticCurveTo(
    px(half * 0.3, -beam * 1.25), py(half * 0.3, -beam * 1.25),
    px(half, 0), py(half, 0),
  );
  path.closePath();
}
