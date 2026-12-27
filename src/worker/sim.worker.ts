import { Chaser } from '../sim/chaser.ts';
import { Evolution, type GenerationRecord } from '../sim/evolution.ts';
import { BRAIN_SIZE, clones, handWiredBrain, randomBrains, Thinker } from '../sim/thinker.ts';
import { World } from '../sim/world.ts';
import {
  FIELDS,
  PREDATOR_FIELDS,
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
let hunter: Chaser | null = null;
/** Set only while evolving. It then owns the world and the brains. */
let evolution: Evolution | null = null;
let unsent: GenerationRecord[] = [];
let selected = 0;
let worldId = 0;
let fastForwarding = false;

function post(message: FromWorker, transfer: Transferable[] = []): void {
  self.postMessage(message, { transfer });
}

/** Advances one tick. Returns true if a new generation, and so a new map, began. */
function step(): boolean {
  if (!evolution) {
    world!.step(thinker!, hunter!);
    return false;
  }
  if (!evolution.step()) return false;
  unsent.push(evolution.history[evolution.history.length - 1]!);
  world = evolution.world;
  thinker = evolution.thinker;
  // Children are ordered with the elites first, so this follows the best brain so far.
  selected = 0;
  return true;
}

function takeRecords(): GenerationRecord[] {
  const records = unsent;
  unsent = [];
  return records;
}

function sendMap(w: World, t: Thinker): void {
  const { x, y, r } = w.land;
  const frame = capture(w, t);
  post({ type: 'newMap', world: worldId, land: { x, y, r }, frame, records: takeRecords() }, [
    frame.creatures.buffer,
    frame.food.buffer,
  ]);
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
    generation: evolution?.generation ?? 0,
    tick: w.tick,
    alive: w.aliveCount,
    caught: w.caughtCount,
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
    creatures[k++] = w.caught[i]!;
  }
  const food = new Float32Array(w.foodCount * 2);
  for (let f = 0; f < w.foodCount; f++) {
    food[f * 2] = w.foodX[f]!;
    food[f * 2 + 1] = w.foodY[f]!;
  }
  const { predators: p } = w;
  const predators = new Float32Array(p.count * PREDATOR_FIELDS);
  for (let i = 0; i < p.count; i++) {
    predators.set([p.x[i]!, p.y[i]!, p.heading[i]!, p.resting[i]! > 0 ? 1 : 0], i * PREDATOR_FIELDS);
  }
  return { stats: measure(w), creatures, food, predators, inspection: inspect(w, t) };
}

function sendFrame(w: World, t: Thinker): void {
  const frame = capture(w, t);
  post({ type: 'frame', world: worldId, frame }, [frame.creatures.buffer, frame.food.buffer]);
}

function fastForward(): void {
  if (!fastForwarding || !world || !thinker) return;
  const start = performance.now();
  // The clock decides how much work fits in a chunk. It never affects a tick's result.
  while (performance.now() - start < FAST_FORWARD_CHUNK && world.aliveCount > 0) {
    for (let t = 0; t < 20 && world.aliveCount > 0; t++) step();
  }
  post({ type: 'progress', world: worldId, stats: measure(world), records: takeRecords() });
  if (world.aliveCount > 0) setTimeout(fastForward, 0);
  else fastForwarding = false;
}

self.onmessage = (event: MessageEvent<ToWorker>): void => {
  const message = event.data;
  switch (message.type) {
    case 'load': {
      fastForwarding = false;
      worldId = message.world;
      unsent = [];
      selected = 0;
      if (message.brains === 'evolving') {
        evolution = Evolution.start(message.settings);
        world = evolution.world;
        thinker = evolution.thinker;
      } else {
        evolution = null;
        world = new World(message.settings);
        hunter = new Chaser(message.settings.seed, message.settings.predators);
        thinker = new Thinker(
          message.brains === 'random'
            ? randomBrains(message.settings.seed, world.count)
            : clones(handWiredBrain(), world.count),
        );
      }
      sendMap(world, thinker);
      break;
    }
    case 'select':
      if (!world || !thinker) return;
      selected = message.creature % world.count;
      post({ type: 'inspected', world: worldId, inspection: inspect(world, thinker) });
      break;
    case 'run':
      if (!world || !thinker) return;
      for (let t = 0; t < message.ticks; t++) {
        if (!step()) continue;
        // Stop at the start of the new generation, so none of it goes unseen.
        sendMap(world, thinker);
        return;
      }
      sendFrame(world, thinker);
      break;
    case 'fastForward': {
      const wasRunning = fastForwarding;
      fastForwarding = message.on;
      if (message.on && !wasRunning) fastForward();
      // Leaving fast-forward: show where the world ended up.
      if (!message.on && world && thinker) sendMap(world, thinker);
      break;
    }
  }
};
