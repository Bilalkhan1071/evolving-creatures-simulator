import '@fontsource/alegreya-sans/latin-400.css';
import '@fontsource/alegreya-sans/latin-400-italic.css';
import '@fontsource/alegreya-sans/latin-700.css';
import './style.css';

import { ChartRenderer } from '../render/chart.ts';
import { BrainView, describe } from '../render/brain-view.ts';
import { ProgressCharts } from '../render/progress.ts';
import { drawSymbols } from '../render/symbols.ts';
import { DEFAULT_SETTINGS, DT, type Settings } from '../sim/config.ts';
import { DEFAULT_EVOLUTION } from '../sim/evolution.ts';
import type { BrainKind, Frame, FromWorker, Inspection, Stats, ToWorker } from '../worker/protocol.ts';
import { Playback } from './playback.ts';

function element<T extends HTMLElement>(id: string): T {
  const found = document.getElementById(id);
  if (!found) throw new Error(`Missing element: ${id}`);
  return found as T;
}

const sea = element('sea');
const overlay = element('overlay');
const playButton = element<HTMLButtonElement>('play');
const stepButton = element<HTMLButtonElement>('step');
const fastButton = element<HTMLButtonElement>('fast');
const seedInput = element<HTMLInputElement>('seed');
const creaturesSelect = element<HTMLSelectElement>('creatures');
const status = element('status');

const predatorsSelect = element<HTMLSelectElement>('predators');
const brainsSelect = element<HTMLSelectElement>('brains');
const nextHunterButton = element<HTMLButtonElement>('next-hunter');
const chartCanvas = element<HTMLCanvasElement>('chart');
const renderer = new ChartRenderer(chartCanvas);
const brainCanvas = element<HTMLCanvasElement>('brain');
const brainView = new BrainView(brainCanvas);
const progress = new ProgressCharts(element('charts'), element('progress-rows'));
const playback = new Playback<Frame>();
const worker = new Worker(new URL('../worker/sim.worker.ts', import.meta.url), { type: 'module' });
const send = (message: ToWorker): void => worker.postMessage(message);

let worldId = 0;
let ready = false;
// People who prefer reduced motion get a still map until they press Play.
let playing = !matchMedia('(prefers-reduced-motion: reduce)').matches;
let fastForwarding = false;
let stepping = false;
let extinct = false;
let speed = 1;
let needsDraw = true;
/** True until the first map of a newly loaded world arrives. */
let fresh = true;
let inspection: Inspection | null = null;

function load(settings: Settings, brains: BrainKind, huntersLearn: boolean): void {
  ready = false;
  fresh = true;
  progress.clear(huntersLearn);
  element('progress').hidden = brains !== 'evolving';
  element('sample').hidden = brains !== 'evolving' || settings.creatures !== DEFAULT_SETTINGS.creatures;
  extinct = false;
  stepping = false;
  setFastForward(false, false);
  send({ type: 'load', world: ++worldId, settings, brains, huntersLearn });
}

function draw(): void {
  const view = playback.view();
  if (!view) return;
  renderer.draw(view.from, view.to, view.mix, inspection);
  brainView.draw(inspection);
}

function showThought(): void {
  element('thought').textContent = inspection ? describe(inspection, !playing) : 'No creature is left to follow.';
}

function showStats(stats: Stats): void {
  const living = stats.alive > 0;
  const evolving = stats.generation > 0;
  const seconds = Math.floor(stats.tick * DT);
  element('generation').textContent = evolving ? String(stats.generation) : '–';
  element('time').textContent = evolving ? `${seconds} of ${DEFAULT_EVOLUTION.seconds} s` : `${seconds} s`;
  element('tick').textContent = String(stats.tick);
  element('caught').textContent = String(stats.caught);
  element('alive').textContent = String(stats.alive);
  element('food').textContent = String(stats.food);
  element('energy').textContent = living ? stats.meanEnergy.toFixed(0) : '–';
  element('top-speed').textContent = living ? stats.meanTopSpeed.toFixed(1) : '–';
  element('fingerprint').textContent = stats.fingerprint;
  if (evolving && fastForwarding) {
    overlay.textContent = `Generation ${stats.generation}\nThe map is off while evolution runs ahead.`;
  }
  // While evolving, an empty map just means the next generation is about to start.
  if (!living && !evolving && !extinct) {
    extinct = true;
    playing = false;
    setFastForward(false);
    status.textContent = `No creatures were left after ${seconds} seconds.`;
    updateButtons();
  }
}

function updateButtons(): void {
  playButton.textContent = playing ? 'Pause' : 'Play';
  playButton.disabled = extinct || fastForwarding;
  stepButton.disabled = extinct || fastForwarding || playing;
  fastButton.disabled = extinct;
  fastButton.setAttribute('aria-pressed', String(fastForwarding));
}

function setPlaying(on: boolean): void {
  if (extinct || fastForwarding) return;
  playing = on;
  status.textContent = on ? '' : 'Paused.';
  if (!on) {
    // The worker runs slightly ahead of the screen. Settle on where it really is.
    playback.jumpToNewest();
    const view = playback.view();
    if (view) showStats(view.from.stats);
    showThought();
    needsDraw = true;
  }
  updateButtons();
}

function setFastForward(on: boolean, notifyWorker = true): void {
  if (on !== fastForwarding) {
    fastForwarding = on;
    if (notifyWorker) send({ type: 'fastForward', on });
  }
  overlay.hidden = !on;
  if (on) overlay.textContent = 'Fast-forwarding…';
  updateButtons();
}

function step(): void {
  if (!ready || playing || extinct || fastForwarding || stepping) return;
  stepping = true;
  playback.jumpToNewest();
  send({ type: 'run', ticks: 1 });
}

worker.onmessage = (event: MessageEvent<FromWorker>): void => {
  const message = event.data;
  if (message.world !== worldId) return;
  switch (message.type) {
    case 'newMap':
      ready = true;
      playback.reset(message.frame);
      inspection = message.frame.inspection;
      showThought();
      renderer.setLand(message.land);
      nextHunterButton.disabled = !message.huntersThink;
      progress.add(message.records);
      if (fresh) status.textContent = playing ? '' : 'Ready. Press Play to start.';
      fresh = false;
      stepping = false;
      showStats(message.frame.stats);
      updateButtons();
      break;
    case 'frame':
      playback.receive(message.frame);
      inspection = message.frame.inspection;
      if (!playing || fastForwarding) {
        playback.jumpToNewest();
        showStats(message.frame.stats);
        showThought();
      }
      stepping = false;
      break;
    case 'inspected':
      inspection = message.inspection;
      showThought();
      break;
    case 'progress':
      if (!fastForwarding) return;
      progress.add(message.records);
      showStats(message.stats);
      break;
  }
  needsDraw = true;
};
worker.onerror = (event): void => {
  status.textContent = `The simulation stopped: ${event.message || 'the worker could not start'}. Reload to try again.`;
};

let lastTime = 0;
let lastReadout = 0;
let framesDrawn = 0;

function onFrame(now: number): void {
  requestAnimationFrame(onFrame);
  // After a stall, carry on from here instead of rushing to catch up.
  const elapsed = Math.min((now - lastTime) / 1000, 0.1);
  lastTime = now;

  const running = ready && playing && !fastForwarding;
  if (running) {
    const ticks = playback.advance((elapsed / DT) * speed);
    if (ticks > 0) send({ type: 'run', ticks });
    needsDraw = true;
  }

  const view = playback.view();
  if (needsDraw && view && !fastForwarding) {
    draw();
    needsDraw = false;
    framesDrawn++;
  }

  // Numbers that change 60 times a second cannot be read.
  if (now - lastReadout >= 500) {
    if (running && view) {
      showStats(view.from.stats);
      showThought();
    }
    element('fps').textContent = running
      ? ((framesDrawn * 1000) / (now - lastReadout)).toFixed(0)
      : '–';
    framesDrawn = 0;
    lastReadout = now;
  }
}

function resize(): void {
  renderer.resize(chartCanvas.clientWidth, chartCanvas.clientHeight, devicePixelRatio);
  brainView.resize(brainCanvas.clientWidth, brainCanvas.clientHeight, devicePixelRatio);
  // Draw at once: resizing a canvas clears it.
  draw();
}

function loadFromForm(): void {
  const brains = brainsSelect.value as BrainKind;
  // Hunters can only learn alongside prey that are evolving too.
  const huntersLearn = predatorsSelect.value === 'learning' && brains === 'evolving';
  const creatures = Number(creaturesSelect.value);
  // A crowd needs more food, though there is not room for ten times as much.
  const extra = creatures > DEFAULT_SETTINGS.creatures ? 4 : 1;
  load({
    ...DEFAULT_SETTINGS,
    seed: seedInput.valueAsNumber,
    creatures,
    foodCapacity: DEFAULT_SETTINGS.foodCapacity * extra,
    foodPerSecond: DEFAULT_SETTINGS.foodPerSecond * extra,
    predators: predatorsSelect.value === 'none' ? 0 : 6,
  }, brains, huntersLearn);
}

playButton.addEventListener('click', () => setPlaying(!playing));
chartCanvas.addEventListener('click', (event) => {
  const view = playback.view();
  if (!view || fastForwarding) return;
  const picked = renderer.pick(event.offsetX, event.offsetY, view.from);
  if (!picked) return;
  if (picked.kind === 'hunter' && nextHunterButton.disabled) {
    status.textContent = 'This hunter follows a script, so it has no brain to show.';
    return;
  }
  send({ type: 'select', ...picked });
});
/** Shows the next one of the kind already on screen, or the first of the other kind. */
function selectNext(kind: 'prey' | 'hunter'): void {
  send({ type: 'select', kind, index: inspection?.kind === kind ? inspection.index + 1 : 0 });
}
element('next').addEventListener('click', () => selectNext('prey'));
nextHunterButton.addEventListener('click', () => selectNext('hunter'));
stepButton.addEventListener('click', step);
fastButton.addEventListener('click', () => setFastForward(!fastForwarding));
for (const input of document.querySelectorAll<HTMLInputElement>('input[name="speed"]')) {
  input.addEventListener('change', () => (speed = Number(input.value)));
}
element<HTMLFormElement>('world-form').addEventListener('submit', (event) => {
  event.preventDefault();
  playing = true;
  loadFromForm();
});
element('random').addEventListener('click', () => {
  // Choosing a seed is the one place for real randomness. The simulation only sees the result.
  seedInput.value = String(Math.floor(Math.random() * 1_000_000));
  playing = true;
  loadFromForm();
});

document.addEventListener('keydown', (event) => {
  const target = event.target as HTMLElement;
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  if (target.closest('button, input, select')) return;
  if (event.key === ' ') {
    event.preventDefault();
    setPlaying(!playing);
  } else if (event.key === '.') {
    step();
  }
});

// The browser already stops drawing in a hidden tab, and drawing is what asks for
// ticks. Only fast-forward runs on its own, so it has to be stopped here.
document.addEventListener('visibilitychange', () => {
  if (document.hidden && fastForwarding) setFastForward(false);
});

new ResizeObserver(resize).observe(sea);
void document.fonts.load('italic 16px "Alegreya Sans"').then(resize);
drawSymbols();
updateButtons();
loadFromForm();
requestAnimationFrame(onFrame);
