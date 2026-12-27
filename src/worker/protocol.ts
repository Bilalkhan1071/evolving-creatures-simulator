import type { Settings } from '../sim/config.ts';
import type { GenerationRecord } from '../sim/evolution.ts';

/** Numbers stored per creature in Frame.creatures, in this order. */
export const FIELDS = 7;
export const F_X = 0;
export const F_Y = 1;
export const F_HEADING = 2;
export const F_ENERGY = 3;
export const F_TOP_SPEED = 4;
export const F_ALIVE = 5;
export const F_CAUGHT = 6;

/** Numbers stored per predator in Frame.predators: x, y, heading, and 1 if it is resting. */
export const PREDATOR_FIELDS = 4;

export interface Stats {
  /** 0 when nothing is evolving. */
  generation: number;
  tick: number;
  alive: number;
  caught: number;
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
  predators: Float32Array;
  /** The selected creature, or null once nobody is left. */
  inspection: Inspection | null;
}

/** The senses and brain of one creature or one hunter at one moment. */
export interface Inspection {
  kind: 'prey' | 'hunter';
  index: number;
  inputs: Float64Array;
  hidden: Float64Array;
  outputs: Float64Array;
  weights: Float32Array;
}

/** 'evolving' begins random and improves. The others stay as they are. */
export type BrainKind = 'evolving' | 'handWired' | 'random';

export interface LandShape {
  x: number[];
  y: number[];
  r: number[];
}

export type ToWorker =
  /** `world` numbers each load, so replies about an earlier world can be ignored. */
  | { type: 'load'; world: number; settings: Settings; brains: BrainKind; huntersLearn: boolean }
  /** Follow one creature (or the next living one after it), or one hunter with a brain. */
  | { type: 'select'; kind: 'prey' | 'hunter'; index: number }
  | { type: 'run'; ticks: number }
  | { type: 'fastForward'; on: boolean };

export type FromWorker =
  /**
   * A new map: the first one, the next generation's, or wherever fast-forward
   * stopped. `records` holds the generations finished since the last message.
   */
  | { type: 'newMap'; world: number; huntersThink: boolean; land: LandShape; frame: Frame; records: GenerationRecord[] }
  | { type: 'frame'; world: number; frame: Frame }
  | { type: 'inspected'; world: number; inspection: Inspection | null }
  | { type: 'progress'; world: number; stats: Stats; records: GenerationRecord[] };
