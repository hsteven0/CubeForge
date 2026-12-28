// The timer: hold Space, let go to start, press to stop.
// With an inspection, letting go starts that, and one more press starts the solve.
//
// It works with the times of the key presses themselves. They are right even when the window was busy
// and only gets to them later.

export type Phase = 'idle' | 'holding' | 'ready' | 'inspecting' | 'running' | 'stopped';

/** How long to hold before letting go starts the timer, in ms. */
export const HOLD = 500;

interface Events {
  changed: (phase: Phase) => void;
  /** The solve is over. Times are in ms, cut off after hundredths like in competitions. */
  finished: (time: number, inspection: number | null) => void;
  /** The key that stopped it was let go, so the next solve can begin. */
  released: () => void;
}

/** The clock isn't this exact. The difference of two of its times can be 1999.9999999998 when it is really 2000. */
const NOTHING = 0.001;
/** Cut off, not rounded. */
export const cutOff = (ms: number) => Math.floor((Math.max(0, ms) + NOTHING) / 10) * 10;

export class SolveTimer {
  private readonly events: Events;
  private readonly inspects: boolean;
  private pressedAt = 0;
  private becomesReady: ReturnType<typeof setTimeout> | undefined;
  phase: Phase = 'idle';
  /** When the solve started, on the same clock as performance.now(). */
  startedAt = 0;
  /** When the inspection started, or null without one. */
  inspectedFrom: number | null = null;

  constructor(events: Events, inspects = false) {
    this.events = events;
    this.inspects = inspects;
  }

  /** Space went down. `at` is the time of the key press, not of now. */
  press(at: number): void {
    if (this.phase === 'idle') {
      this.pressedAt = at;
      this.inspectedFrom = null;
      this.go('holding');
      this.becomesReady = setTimeout(() => this.go('ready'), Math.max(0, HOLD - (performance.now() - at)));
    } else if (this.phase === 'inspecting') {
      this.startedAt = at;
      this.go('running');
    } else if (this.phase === 'running') {
      const time = cutOff(at - this.startedAt);
      this.go('stopped');
      this.events.finished(time, this.inspection);
    }
  }

  /** Space was let go. */
  release(at: number): void {
    if (this.phase === 'holding' || this.phase === 'ready') {
      clearTimeout(this.becomesReady);
      if (at - this.pressedAt >= HOLD) {
        if (this.inspects) this.inspectedFrom = at;
        else this.startedAt = at;
        this.go(this.inspects ? 'inspecting' : 'running');
      } else this.go('idle');
    } else if (this.phase === 'stopped') {
      this.go('idle');
      this.events.released();
    }
  }

  private get inspection(): number | null {
    return this.inspectedFrom === null ? null : cutOff(this.startedAt - this.inspectedFrom);
  }

  /** A turn of a smart cube or with the keyboard starts the solve, also during an inspection. */
  startAt(at: number): void {
    if (this.phase === 'running' || this.phase === 'stopped') return;
    if (this.phase !== 'inspecting') this.inspectedFrom = null;
    clearTimeout(this.becomesReady);
    this.startedAt = at;
    this.go('running');
  }

  /** The cube is done. `time` is by its own clock, when that is known. */
  stopAt(at: number, time: number | null): void {
    if (this.phase !== 'running') return;
    this.go('idle');
    this.events.finished(cutOff(time ?? at - this.startedAt), this.inspection);
  }

  /** Gives up. Nothing is saved, and letting go of Space afterwards does nothing. */
  cancel(): void {
    clearTimeout(this.becomesReady);
    if (this.phase === 'stopped') this.release(0);
    else if (this.phase !== 'idle') this.go('idle');
  }

  /** The window can't see keys any more, so it would never hear that Space was let go. */
  looseKeys(): void {
    if (this.phase !== 'running' && this.phase !== 'inspecting') this.cancel();
  }

  private go(phase: Phase): void {
    this.phase = phase;
    this.events.changed(phase);
  }
}
