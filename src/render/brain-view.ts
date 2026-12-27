import { ENERGY_AT, FOOD_AT, INPUTS, PREDATOR_AT, RAYS, SPEED_AT, WALL_AT } from '../sim/senses.ts';
import type { Inspection } from '../worker/protocol.ts';
import { INK, MAGENTA } from './chart.ts';

const BLUE = '#1f5f86';
const FONT = '"Alegreya Sans", sans-serif';
const TOP = 12;
/** Outputs smaller than this are too gentle to call a turn or a change of speed. */
const STILL = 0.2;

/** Draws a network with the signals that are passing through it right now. */
export class BrainView {
  private readonly ctx: CanvasRenderingContext2D;
  private width = 0;
  private height = 0;
  private dpr = 1;

  constructor(private readonly canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('This browser cannot draw to a canvas.');
    this.ctx = ctx;
  }

  resize(width: number, height: number, dpr: number): void {
    this.width = width;
    this.height = height;
    this.dpr = Math.min(dpr, 2);
    this.canvas.width = Math.round(width * this.dpr);
    this.canvas.height = Math.round(height * this.dpr);
  }

  draw(seen: Inspection | null): void {
    const { ctx, width, height } = this;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    if (!seen || width === 0) return;
    const { inputs, hidden, outputs, weights } = seen;

    const inX = 74;
    const midX = inX + (width - 90 - inX) * 0.52;
    const outX = width - 90;
    // A small gap separates the groups of senses.
    const gap = 8;
    const row = (height - TOP * 2 - gap * 3) / (INPUTS - 1);
    const inY = (i: number): number =>
      TOP + i * row + gap * (i >= ENERGY_AT ? 3 : i >= WALL_AT ? 2 : i >= PREDATOR_AT ? 1 : 0);
    const midY = (h: number): number => TOP + 8 + (h * (height - TOP * 2 - 16)) / (hidden.length - 1);
    const outY = (o: number): number => height * (o === 0 ? 0.33 : 0.67);

    // Signal on a connection = the value leaving a neuron times the weight.
    ctx.lineCap = 'round';
    let w = 0;
    for (let h = 0; h < hidden.length; h++) {
      for (let i = 0; i < inputs.length; i++) {
        this.signal(inX, inY(i), midX, midY(h), inputs[i]! * weights[w++]!);
      }
      w++; // The bias belongs to the neuron, not to a connection.
    }
    for (let o = 0; o < outputs.length; o++) {
      for (let h = 0; h < hidden.length; h++) {
        this.signal(midX, midY(h), outX, outY(o), hidden[h]! * weights[w++]!);
      }
      w++;
    }
    ctx.setLineDash([]);

    for (let i = 0; i < inputs.length; i++) this.neuron(inX, inY(i), 3.4, inputs[i]!);
    for (let h = 0; h < hidden.length; h++) this.neuron(midX, midY(h), 6, hidden[h]!);
    for (let o = 0; o < outputs.length; o++) this.neuron(outX, outY(o), 9, outputs[o]!);

    ctx.fillStyle = INK;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'right';
    ctx.font = `400 14px ${FONT}`;
    const middle = (RAYS - 1) / 2;
    ctx.fillText('Food', inX - 10, inY(FOOD_AT + middle));
    ctx.fillText('Walls', inX - 10, inY(WALL_AT + middle));
    ctx.fillText('Energy', inX - 10, inY(ENERGY_AT) - 3);
    ctx.fillText('Speed', inX - 10, inY(SPEED_AT) + 3);
    ctx.fillText('Predators', inX - 10, inY(PREDATOR_AT + middle));
    ctx.textAlign = 'left';
    ctx.font = `700 14px ${FONT}`;
    ctx.fillText(turnWord(outputs[0]!), outX + 15, outY(0));
    ctx.fillText(paceWord(outputs[1]!), outX + 15, outY(1));
  }

  private signal(x0: number, y0: number, x1: number, y1: number, value: number): void {
    const strength = Math.min(1, Math.abs(value));
    if (strength < 0.03) return;
    const { ctx } = this;
    ctx.globalAlpha = 0.15 + strength * 0.75;
    ctx.lineWidth = 0.5 + strength * 2.5;
    ctx.strokeStyle = value > 0 ? MAGENTA : BLUE;
    // Dashes repeat what the colour says, for anyone who cannot tell them apart.
    ctx.setLineDash(value > 0 ? [] : [5, 5]);
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  /** Fills from the centre outward as activation grows. */
  private neuron(x: number, y: number, r: number, value: number): void {
    const { ctx } = this;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = INK;
    ctx.stroke();
    const size = r * Math.sqrt(Math.min(1, Math.abs(value)));
    if (size < 0.5) return;
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fillStyle = value > 0 ? MAGENTA : BLUE;
    ctx.fill();
  }
}

/** Joins phrases: "a", "a and b", "a, b, and c". */
function list(items: (string | false)[]): string {
  if (items.length < 3) return items.join(' and ');
  return `${items.slice(0, -1).join(', ')}, and ${items[items.length - 1]}`;
}

function turnWord(turn: number): string {
  if (Math.abs(turn) < STILL) return 'Straight';
  return turn < 0 ? 'Turn left' : 'Turn right';
}

function paceWord(push: number): string {
  if (Math.abs(push) < STILL) return 'Hold speed';
  return push > 0 ? 'Speed up' : 'Slow down';
}

/**
 * Says in words what the creature sees and, if asked, what it does about it.
 * Actions flicker too fast to read while the world is running, and the diagram
 * already shows them, so they are best left out until it is paused.
 */
export function describe(seen: Inspection, withAction: boolean): string {
  const nearest = (from: number, first: number, last: number): number =>
    Math.max(...seen.inputs.subarray(from + first, from + last + 1));
  const middle = (RAYS - 1) / 2;
  const places = (from: number, above: number): string => {
    const left = nearest(from, 0, middle - 1) > above;
    const right = nearest(from, middle + 1, RAYS - 1) > above;
    const ahead = nearest(from, middle, middle) > above;
    const sides = left && right ? 'on both sides' : left ? 'to its left' : right ? 'to its right' : '';
    return [ahead ? 'straight ahead' : '', sides].filter(Boolean).join(' and ');
  };
  const food = places(FOOD_AT, 0);
  const wall = places(WALL_AT, 0.6);
  const danger = seen.inputs.subarray(PREDATOR_AT, PREDATOR_AT + RAYS);
  const closest = danger.indexOf(Math.max(...danger));
  // Predators are sensed all around: slice 3 is ahead, and 0 and 6 are behind.
  const direction = ['behind it', 'to its left', 'to its left', 'ahead', 'to its right', 'to its right', 'behind it'];
  const predator = danger[closest]! > 0 ? `a predator ${direction[closest]}` : '';
  const sees = [predator, food && `food ${food}`, wall && `a wall close by ${wall}`].filter(Boolean);
  const text = `Creature ${seen.creature + 1} senses ${list(sees) || 'nothing nearby'}.`;
  if (!withAction) return text;
  const turn = seen.outputs[0]!;
  const push = seen.outputs[1]!;
  const steering = Math.abs(turn) < STILL ? 'go straight' : `turn ${turn < 0 ? 'left' : 'right'}`;
  const pace = Math.abs(push) < STILL ? 'hold its speed' : push > 0 ? 'speed up' : 'slow down';
  return `${text} It will ${steering} and ${pace}.`;
}
