import type { Checkpoint, Population } from '../sim/evolution.ts';
import { HUNTER_INPUTS, INPUTS } from '../sim/senses.ts';
import { HIDDEN, HUNTER_BRAIN_SIZE, preyBrainSize } from '../sim/thinker.ts';

/**
 * Saved runs. The file holds a population at the start of a generation and the
 * settings around it. Loading one and running it repeats the original exactly,
 * so a replay is the real simulation, not a recording.
 */
const FORMAT = 'evolving-creatures-run';
const VERSION = 4;

interface PackedPopulation {
  size: number;
  brains: string;
  topSpeeds: string;
}
interface SavedRun extends Omit<Checkpoint, 'population' | 'hunters'> {
  format: string;
  version: number;
  population: PackedPopulation;
  hunters: PackedPopulation | null;
}

export function saveRun(run: Checkpoint): string {
  const { population, hunters, ...rest } = run;
  return JSON.stringify({
    format: FORMAT,
    version: VERSION,
    ...rest,
    population: pack(population),
    hunters: hunters && pack(hunters),
  });
}

function pack({ size, brains, topSpeeds }: Population): PackedPopulation {
  return { size, brains: toBase64(brains), topSpeeds: toBase64(topSpeeds) };
}

/** Returns null if anything is missing or damaged. */
function unpack(packed: PackedPopulation | undefined, inputs: number, hidden: number, brainSize: number): Population | null {
  const size = Number(packed?.size);
  const brains = fromBase64(packed?.brains);
  const topSpeeds = fromBase64(packed?.topSpeeds);
  const complete =
    size > 0 &&
    topSpeeds.length === size &&
    brains.length === size * brainSize &&
    brains.every(Number.isFinite) &&
    topSpeeds.every(Number.isFinite);
  return complete ? { size, inputs, hidden, brains, topSpeeds } : null;
}

export function loadRun(text: string): Checkpoint {
  let file: Partial<SavedRun> | null;
  try {
    file = JSON.parse(text);
  } catch {
    throw new Error('This file is not valid JSON.');
  }
  if (file?.format !== FORMAT) throw new Error('This file is not a saved run.');
  if (file.version !== VERSION) {
    throw new Error(`This run was saved as version ${String(file.version)}. Only version ${VERSION} can be opened.`);
  }
  const { settings, evolution, generation, history, toll } = file;
  const hidden = evolution?.hidden ?? HIDDEN;
  const population = unpack(file.population, INPUTS, hidden, preyBrainSize(hidden));
  const hunters = file.hunters ? unpack(file.hunters, HUNTER_INPUTS, HIDDEN, HUNTER_BRAIN_SIZE) : null;
  if (
    !population ||
    !settings ||
    evolution?.population !== population.size ||
    typeof evolution.seconds !== 'number' ||
    evolution.hunters !== (hunters?.size ?? 0) ||
    typeof generation !== 'number' ||
    !Array.isArray(history)
  ) {
    throw new Error('This saved run is damaged or incomplete.');
  }
  return { settings, evolution, generation, history, population, hunters, ...(toll && { toll }) };
}

function toBase64(values: Float32Array): string {
  const bytes = new Uint8Array(values.buffer, values.byteOffset, values.byteLength);
  let text = '';
  for (const byte of bytes) text += String.fromCharCode(byte);
  return btoa(text);
}

function fromBase64(value: unknown): Float32Array {
  if (typeof value !== 'string') return new Float32Array(0);
  try {
    const bytes = Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
    return new Float32Array(bytes.buffer, 0, Math.floor(bytes.length / 4));
  } catch {
    return new Float32Array(0);
  }
}
