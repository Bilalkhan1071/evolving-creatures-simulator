import { describe, expect, it } from 'vitest';
import { Playback } from '../src/ui/playback.ts';

const frame = (tick: number): { stats: { tick: number } } => ({ stats: { tick } });

/** Plays for a while with a worker that replies after `latency` display frames. */
function play(ticksPerFrame: number, latency: number, displayFrames: number): number[] {
  const playback = new Playback<ReturnType<typeof frame>>();
  playback.reset(frame(0));
  let simTick = 0;
  const replies: { due: number; tick: number }[] = [];
  const positions: number[] = [];
  for (let f = 0; f < displayFrames; f++) {
    while (replies[0] && replies[0].due <= f) playback.receive(frame(replies.shift()!.tick));
    const wanted = playback.advance(ticksPerFrame);
    if (wanted > 0) {
      simTick += wanted;
      replies.push({ due: f + latency, tick: simTick });
    }
    const { from, to, mix } = playback.view()!;
    positions.push(from.stats.tick + (to.stats.tick - from.stats.tick) * mix);
  }
  return positions;
}

describe('Playback', () => {
  for (const speed of [0.25, 0.5, 1, 4]) {
    it(`never moves backwards and keeps pace at ${speed} ticks per frame`, () => {
      const positions = play(speed, 1, 400);
      for (let f = 1; f < positions.length; f++) {
        expect(positions[f]).toBeGreaterThanOrEqual(positions[f - 1]!);
      }
      expect(positions[399]).toBeGreaterThan(400 * speed * 0.97);
    });
  }

  it('waits for a slow worker instead of running ahead', () => {
    const playback = new Playback<ReturnType<typeof frame>>();
    playback.reset(frame(0));
    expect(playback.advance(1)).toBeGreaterThan(0);
    for (let f = 0; f < 50; f++) expect(playback.advance(1)).toBe(0);
    expect(playback.view()).toMatchObject({ mix: 0 });
  });

  it('jumps to the newest frame after a single step', () => {
    const playback = new Playback<ReturnType<typeof frame>>();
    playback.reset(frame(0));
    playback.receive(frame(1));
    playback.jumpToNewest();
    expect(playback.view()!.from.stats.tick).toBe(1);
  });
});
