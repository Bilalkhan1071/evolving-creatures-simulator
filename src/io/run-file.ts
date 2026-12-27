import type { Checkpoint } from '../sim/evolution.ts';
import { BRAIN_SIZE } from '../sim/thinker.ts';

/**
 * Saved runs. The file holds a population at the start of a generation and the
 * settings around it. Loading one and running it repeats the original exactly,
 * so a replay is the real simulation, not a recording.
 */
const FORMAT = 'evolving-creatures-run';
const VERSION = 2;

export function saveRun(run: Checkpoint): string {
  const { population, ...rest } = run;
  return JSON.stringify({
    format: FORMAT,
    version: VERSION,
    ...rest,
    population: {
      size: population.size,
      brains: toBase64(population.brains),
      topSpeeds: toBase64(population.topSpeeds),
    },
  });
}

export function loadRun(text: string): Checkpoint {
  let file: Record<string, unknown> & { population: Record<string, unknown> };
  try {
    file = JSON.parse(text);
  } catch {
    throw new Error('This file is not valid JSON.');
  }
  if (file?.['format'] !== FORMAT) throw new Error('This file is not a saved run.');
  if (file['version'] !== VERSION) {
    throw new Error(`This run was saved as version ${String(file['version'])}. Only version ${VERSION} can be opened.`);
  }
  const { settings, evolution, generation, history } = file as unknown as Checkpoint;
  const size = Number(file.population?.['size']);
  const brains = fromBase64(file.population?.['brains']);
  const topSpeeds = fromBase64(file.population?.['topSpeeds']);
  const complete =
    settings?.creatures === size &&
    typeof evolution?.seconds === 'number' &&
    Number.isInteger(generation) &&
    Array.isArray(history) &&
    topSpeeds.length === size &&
    brains.length === size * BRAIN_SIZE &&
    brains.every(Number.isFinite) &&
    topSpeeds.every(Number.isFinite);
  if (!complete) throw new Error('This saved run is damaged or incomplete.');
  return { settings, evolution, generation, history, population: { size, brains, topSpeeds } };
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
