import type { Settings } from '../sim/config.ts';

/** Numbers stored per creature in Frame.creatures, in this order. */
export const FIELDS = 6;
export const F_X = 0;
export const F_Y = 1;
export const F_HEADING = 2;
export const F_ENERGY = 3;
export const F_TOP_SPEED = 4;
export const F_ALIVE = 5;

export interface Stats {
  tick: number;
  alive: number;
  food: number;
  /** Averages over living creatures; 0 when none are left. */
  meanEnergy: number;
  meanTopSpeed: number;
  fingerprint: string;
}

/** Everything needed to draw one moment. */
export interface Frame {
  stats: Stats;
  creatures: Float32Array;
  /** x and y of each piece of food, alternating. */
  food: Float32Array;
  /** The selected creature, or null once nobody is left. */
  inspection: Inspection | null;
}

/** One creature's senses and brain at one moment. */
export interface Inspection {
  creature: number;
  inputs: Float64Array;
  hidden: Float64Array;
  outputs: Float64Array;
  weights: Float64Array;
}

export type BrainKind = 'handWired' | 'random';

export interface LandShape {
  x: number[];
  y: number[];
  r: number[];
}

export type ToWorker =
  /** `world` numbers each load, so replies about an earlier world can be ignored. */
  | { type: 'load'; world: number; settings: Settings; brains: BrainKind }
  /** Follow one creature, or the next living one after it. */
  | { type: 'select'; creature: number }
  | { type: 'run'; ticks: number }
  | { type: 'fastForward'; on: boolean };

export type FromWorker =
  | { type: 'loaded'; world: number; land: LandShape; frame: Frame }
  | { type: 'frame'; world: number; frame: Frame }
  | { type: 'inspected'; world: number; inspection: Inspection | null }
  | { type: 'progress'; world: number; stats: Stats; ticksPerSecond: number };
