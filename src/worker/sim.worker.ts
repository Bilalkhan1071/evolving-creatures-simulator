import { Chaser } from '../sim/chaser.ts';
import type { Controller } from '../sim/controller.ts';
import {
  DEFAULT_EVOLUTION,
  Evolution,
  HUNTER_POPULATION,
  type GenerationRecord,
} from '../sim/evolution.ts';
import { clones, handWiredBrain, randomBrains, Thinker } from '../sim/thinker.ts';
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
/** A Thinker if hunters have brains, otherwise the script. */
let hunter: Controller | null = null;
/** Set only while evolving. It then owns the world and the brains. */
let evolution: Evolution | null = null;
let unsent: GenerationRecord[] = [];
let selected = 0;
/** Follow a hunter instead of a creature. */
let followHunter = false;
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
  show(evolution);
  return true;
}

/** Puts a group on the map and follows the best brain of the generation before. */
function show(run: Evolution): void {
  const group = run.shown;
  world = group.world;
  thinker = group.prey;
  hunter = group.hunter;
  // Children are ordered with the elites first, so creature 0 has the best brain.
  if (!followHunter) selected = group.members.indexOf(0);
}

function takeRecords(): GenerationRecord[] {
  const records = unsent;
  unsent = [];
  return records;
}

function sendMap(w: World, t: Thinker): void {
  const { x, y, r } = w.land;
  const frame = capture(w, t);
  const huntersThink = hunter instanceof Thinker;
  post({ type: 'newMap', world: worldId, huntersThink, land: { x, y, r }, frame, records: takeRecords() }, [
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
  if (followHunter && hunter instanceof Thinker) {
    selected %= w.predators.count;
    return snapshot(w, hunter, 'hunter');
  }
  followHunter = false;
  if (w.aliveCount === 0) return null;
  selected %= w.count;
  // When the followed creature dies, move on to the next living one.
  while (!w.alive[selected]) selected = (selected + 1) % w.count;
  return snapshot(w, t, 'prey');
}

function snapshot(w: World, t: Thinker, kind: 'prey' | 'hunter'): Inspection {
  t.think(w, selected);
  return {
    kind,
    index: selected,
    inputs: t.inputs.slice(),
    hidden: t.hidden.slice(),
    outputs: t.outputs.slice(),
    weights: t.brains.slice(selected * t.size, (selected + 1) * t.size),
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
  // An evolving run goes on after the group on show has died out.
  const over = (): boolean => !evolution && world!.aliveCount === 0;
  while (performance.now() - start < FAST_FORWARD_CHUNK && !over()) {
    for (let t = 0; t < 20 && !over(); t++) step();
  }
  post({ type: 'progress', world: worldId, stats: measure(world!), records: takeRecords() });
  if (over()) fastForwarding = false;
  else setTimeout(fastForward, 0);
}

self.onmessage = (event: MessageEvent<ToWorker>): void => {
  const message = event.data;
  switch (message.type) {
    case 'load': {
      fastForwarding = false;
      worldId = message.world;
      unsent = [];
      selected = 0;
      followHunter = false;
      if (message.brains === 'evolving') {
        evolution = Evolution.start(message.settings, {
          ...DEFAULT_EVOLUTION,
          population: Math.max(DEFAULT_EVOLUTION.population, message.settings.creatures),
          hunters: message.huntersLearn ? HUNTER_POPULATION : 0,
        });
        show(evolution);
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
      sendMap(world!, thinker!);
      break;
    }
    case 'select':
      if (!world || !thinker) return;
      followHunter = message.kind === 'hunter';
      selected = message.index;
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
