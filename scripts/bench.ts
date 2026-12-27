/** Measures simulation speed without a browser: npm run bench */
import { cpus } from 'node:os';
import { DEFAULT_SETTINGS } from '../src/sim/config.ts';
import { clones, handWiredBrain, Thinker } from '../src/sim/thinker.ts';
import { World } from '../src/sim/world.ts';

const TICKS = 2000;

console.log(`${cpus()[0]?.model ?? 'unknown CPU'}, Node ${process.version}, ${TICKS} ticks per row\n`);
for (const creatures of [150, 500, 1000]) {
  // Enough food that nobody starves, so every tick simulates nearly the full population.
  const settings = {
    ...DEFAULT_SETTINGS,
    creatures,
    foodCapacity: Math.max(1500, creatures * 2),
    foodPerSecond: Math.max(1500, creatures * 2),
  };
  const run = (): { ms: number; alive: number } => {
    const world = new World(settings);
    const controller = new Thinker(clones(handWiredBrain(), creatures));
    const start = performance.now();
    for (let t = 0; t < TICKS; t++) world.step(controller);
    return { ms: performance.now() - start, alive: world.aliveCount };
  };
  run(); // Warm up the JIT compiler.
  const { ms, alive } = run();
  console.log(
    `${String(creatures).padStart(5)} creatures  ${(ms / TICKS).toFixed(3)} ms per tick  ` +
      `${Math.round((TICKS / ms) * 1000).toLocaleString()} ticks per second  (${alive} alive at end)`,
  );
}
