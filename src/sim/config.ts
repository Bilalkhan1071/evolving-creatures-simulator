/** Everything a world depends on. The same settings always give the same world. */
export interface Settings {
  seed: number;
  creatures: number;
  /** Most food the world can hold at once. */
  foodCapacity: number;
  /** Share of that food present when the world begins. */
  foodAtStart: number;
  /** Pieces of food that regrow each second, while below capacity. */
  foodPerSecond: number;
  islands: number;
  predators: number;
}

export const DEFAULT_SETTINGS: Readonly<Settings> = {
  seed: 1,
  creatures: 50,
  foodCapacity: 260,
  foodAtStart: 0.3,
  foodPerSecond: 15,
  islands: 7,
  predators: 0,
};

export const WORLD_WIDTH = 1600;
export const WORLD_HEIGHT = 1000;

/** Simulated seconds per tick. Fixed, whatever the display or speed setting. */
export const DT = 1 / 30;

export const BODY = {
  radius: 6,
  /** Radians per second at full turn. */
  turnRate: 3.5,
  /** Speed gained or lost per second at full throttle or brake. */
  acceleration: 120,
  /** Top speeds in the first generation lie between these. */
  minTopSpeed: 30,
  maxTopSpeed: 140,
  /** Evolution can go this far. High enough that no run should reach it. */
  topSpeedLimit: 220,
} as const;

export const FOOD = {
  radius: 3,
  energy: 20,
  patches: 9,
  patchSpread: 110,
  /** Share of food that lands anywhere at all, outside the patches. */
  scattered: 0.25,
} as const;

/** Energy costs, per second. See docs/decisions/0005. */
export const ENERGY = {
  max: 100,
  start: 60,
  /** Paid just for being alive. */
  resting: 0.6,
  /** Times speed squared. Going twice as fast costs four times as much. */
  moving: 0.0008,
  /** Times top speed squared. A fast body costs more even at rest. */
  upkeep: 0.0002,
} as const;
