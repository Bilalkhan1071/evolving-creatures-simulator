/** Everything a world depends on. The same settings always give the same world. */
export interface Settings {
  seed: number;
  creatures: number;
  /** Most food the world can hold at once. */
  foodCapacity: number;
  /** Pieces of food that regrow each second, while below capacity. */
  foodPerSecond: number;
  islands: number;
  predators: number;
}

export const DEFAULT_SETTINGS: Readonly<Settings> = {
  seed: 1,
  creatures: 150,
  foodCapacity: 260,
  foodPerSecond: 9,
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
  minTopSpeed: 30,
  maxTopSpeed: 140,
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
  moving: 0.0004,
  /** Times top speed squared. A fast body costs more even at rest. */
  upkeep: 0.0001,
} as const;
