/**
 * Turns uneven display frames into fixed simulation ticks.
 *
 * The display asks the worker for ticks slightly ahead of time, then draws
 * between the two frames around the current moment. Motion stays smooth at any
 * refresh rate, and wall-clock time only ever decides how many ticks to run,
 * never what happens inside one.
 */
export interface Timed {
  stats: { tick: number };
}

export class Playback<F extends Timed> {
  private frames: F[] = [];
  /** The moment on screen, in ticks. Usually between two whole ticks. */
  private position = 0;
  private waiting = false;

  reset(frame: F): void {
    this.frames = [frame];
    this.position = frame.stats.tick;
    this.waiting = false;
  }

  receive(frame: F): void {
    this.frames.push(frame);
    this.waiting = false;
  }

  /**
   * Moves the clock forward by `ticks` (often a fraction). Returns how many
   * ticks to request from the worker now, or 0.
   */
  advance(ticks: number): number {
    const newest = this.frames[this.frames.length - 1];
    if (!newest) return 0;
    // If the worker falls behind, wait for it. Never skip or guess.
    this.position = Math.min(this.position + ticks, newest.stats.tick);
    while (this.frames.length > 1 && this.frames[1]!.stats.tick <= this.position) {
      this.frames.shift();
    }
    if (this.waiting) return 0;
    // Stay about two display frames ahead, and always at least one tick.
    const target = Math.ceil(this.position + ticks * 2 + 1);
    const missing = target - newest.stats.tick;
    if (missing <= 0) return 0;
    this.waiting = true;
    return missing;
  }

  /** Moves straight to the newest frame, for single steps and after fast-forward. */
  jumpToNewest(): void {
    const newest = this.frames[this.frames.length - 1];
    if (newest) {
      this.frames = [newest];
      this.position = newest.stats.tick;
    }
  }

  /** The two frames around the current moment, and how far between them it is. */
  view(): { from: F; to: F; mix: number } | null {
    const from = this.frames[0];
    if (!from) return null;
    const to = this.frames[1] ?? from;
    const span = to.stats.tick - from.stats.tick;
    return { from, to, mix: span > 0 ? (this.position - from.stats.tick) / span : 0 };
  }
}
