import { BRAIN_SIZE, clones, handWiredBrain, randomBrains, Thinker } from '../sim/thinker.ts';
import { World } from '../sim/world.ts';
import {
  FIELDS,
  type Frame,
  type FromWorker,
  type Inspection,
  type Stats,
  type ToWorker,
} from './protocol.ts';

/** How long to simulate between checks for new messages, in milliseconds. */
const FAST_FORWARD_CHUNK = 40;

let world: World | null = null;
let thinker: Thinker | null = null;
let selected = 0;
let worldId = 0;
let fastForwarding = false;

function post(message: FromWorker, transfer: Transferable[] = []): void {
  self.postMessage(message, { transfer });
}

function measure(w: World): Stats {
  let energy = 0;
  let topSpeed = 0;
  for (let i = 0; i < w.count; i++) {
    if (!w.alive[i]) continue;
    energy += w.energy[i]!;
    topSpeed += w.topSpeed[i]!;
  }
  const n = Math.max(1, w.aliveCount);
  return {
    tick: w.tick,
    alive: w.aliveCount,
    food: w.foodCount,
    meanEnergy: energy / n,
    meanTopSpeed: topSpeed / n,
    fingerprint: w.fingerprint(),
  };
}

function inspect(w: World, t: Thinker): Inspection | null {
  if (w.aliveCount === 0) return null;
  // When the followed creature dies, move on to the next living one.
  while (!w.alive[selected]) selected = (selected + 1) % w.count;
  t.think(w, selected);
  return {
    creature: selected,
    inputs: t.inputs.slice(),
    hidden: t.hidden.slice(),
    outputs: t.outputs.slice(),
    weights: t.brains.slice(selected * BRAIN_SIZE, (selected + 1) * BRAIN_SIZE),
  };
}

function capture(w: World, t: Thinker): Frame {
  const creatures = new Float32Array(w.count * FIELDS);
  for (let i = 0, k = 0; i < w.count; i++) {
    creatures[k++] = w.x[i]!;
    creatures[k++] = w.y[i]!;
    creatures[k++] = w.heading[i]!;
    creatures[k++] = w.energy[i]!;
    creatures[k++] = w.topSpeed[i]!;
    creatures[k++] = w.alive[i]!;
  }
  const food = new Float32Array(w.foodCount * 2);
  for (let f = 0; f < w.foodCount; f++) {
    food[f * 2] = w.foodX[f]!;
    food[f * 2 + 1] = w.foodY[f]!;
  }
  return { stats: measure(w), creatures, food, inspection: inspect(w, t) };
}

function sendFrame(w: World, t: Thinker): void {
  const frame = capture(w, t);
  post({ type: 'frame', world: worldId, frame }, [frame.creatures.buffer, frame.food.buffer]);
}

function fastForward(): void {
  if (!fastForwarding || !world || !thinker) return;
  const startTick = world.tick;
  const start = performance.now();
  let elapsed = 0;
  // The clock decides how much work fits in a chunk. It never affects a tick's result.
  while (elapsed < FAST_FORWARD_CHUNK && world.aliveCount > 0) {
    for (let t = 0; t < 20 && world.aliveCount > 0; t++) world.step(thinker);
    elapsed = performance.now() - start;
  }
  const ticksPerSecond = elapsed > 0 ? ((world.tick - startTick) / elapsed) * 1000 : 0;
  post({ type: 'progress', world: worldId, stats: measure(world), ticksPerSecond });
  if (world.aliveCount > 0) setTimeout(fastForward, 0);
  else fastForwarding = false;
}

self.onmessage = (event: MessageEvent<ToWorker>): void => {
  const message = event.data;
  switch (message.type) {
    case 'load': {
      fastForwarding = false;
      worldId = message.world;
      world = new World(message.settings);
      thinker = new Thinker(
        message.brains === 'random'
          ? randomBrains(message.settings.seed, world.count)
          : clones(handWiredBrain(), world.count),
      );
      selected = 0;
      const { x, y, r } = world.land;
      post({ type: 'loaded', world: worldId, land: { x, y, r }, frame: capture(world, thinker) });
      break;
    }
    case 'select':
      if (!world || !thinker) return;
      selected = message.creature % world.count;
      post({ type: 'inspected', world: worldId, inspection: inspect(world, thinker) });
      break;
    case 'run':
      if (!world || !thinker) return;
      for (let t = 0; t < message.ticks; t++) world.step(thinker);
      sendFrame(world, thinker);
      break;
    case 'fastForward': {
      const wasRunning = fastForwarding;
      fastForwarding = message.on;
      if (message.on && !wasRunning) fastForward();
      // Leaving fast-forward: show where the world ended up.
      if (!message.on && world && thinker) sendFrame(world, thinker);
      break;
    }
  }
};
