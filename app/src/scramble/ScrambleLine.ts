import type { Slot, Spot } from '../cases/cases.ts';
import type { SolutionList } from '../cross/list.ts';
import type { CrossType } from '../cross/options.ts';
import { applyMoves, type CubeState, SOLVED } from '../cube/cube.ts';
import type { Move } from '../cube/notation.ts';
import type { Wanted } from './makeScramble.ts';

export interface Scramble {
  moves: Move[];
  /** The cube after it. */
  state: CubeState;
  /** The case it leads to, on Trainer pages. */
  spot: Spot | null;
  /** What it was made for. */
  wanted: Wanted;
  /** What to solve and the nicest ways to do it, on the Cross page. */
  cross?: { type: CrossType; pairs: readonly Slot[]; list: SolutionList };
}

/** Makes one scramble for whatever is being practiced right now. */
export type Maker = () => Promise<Omit<Scramble, 'state'>>;

export interface LineStatus {
  /** Null while the first one is still being made. */
  current: Scramble | null;
  hasPrevious: boolean;
  problem: string | null;
  /** Someone asked for another one, which is still being made. */
  isComing: boolean;
}

/** The scrambles of one page: the ones before, the one on screen, and the next one, made ahead of time. */
export class ScrambleLine {
  private readonly make: Maker;
  private readonly past: Scramble[] = [];
  private at = -1;
  private ahead: Scramble | null = null;
  private making = false;
  /** Someone asked for the next one before it was ready. */
  private wantsNext = false;
  /** Goes up when what is being practiced changes, so older results are ignored. */
  private round = 0;
  private problem: string | null = null;
  private readonly listeners = new Set<() => void>();
  status: LineStatus = { current: null, hasPrevious: false, problem: null, isComing: false };

  constructor(make: Maker) {
    this.make = make;
  }

  /** Whether there is a scramble on screen, or will be as soon as it is made. */
  get wanted(): boolean {
    return this.at >= 0 || this.wantsNext;
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };

  /** Makes sure there is a scramble, the first time a page opens. */
  start(): void {
    if (this.at < 0 && !this.wantsNext) this.next();
    else if (this.problem) this.prepare();
  }

  /** Makes one ahead of time, without showing it yet. */
  getReady(): void {
    this.prepare();
  }

  /** The one on screen is being solved, so it stays, even when someone asked for the next one just before. */
  stay(): void {
    if (this.at < 0 || !this.wantsNext) return;
    this.wantsNext = false;
    this.changed();
  }

  /** A new one, also after going back to an older one. */
  newest(): void {
    this.at = this.past.length - 1;
    this.next();
  }

  /** Forgets everything, because something else is being practiced now. Shows a new one, unless there was none yet. */
  restart(show = true): void {
    this.round++;
    this.past.length = 0;
    this.at = -1;
    this.ahead = null;
    this.making = false;
    this.wantsNext = false;
    if (show) this.next();
    else {
      this.prepare();
      this.changed();
    }
  }

  /** Back to how it was before anyone opened the page. */
  forget(): void {
    this.round++;
    this.past.length = 0;
    this.at = -1;
    this.ahead = null;
    this.making = this.wantsNext = false;
    this.problem = null;
    this.changed();
  }

  /** Swaps the one on screen for a new one. The ones before it stay. */
  replaceCurrent(): void {
    this.round++;
    this.past.length = Math.max(0, this.at);
    this.at = this.past.length;
    this.ahead = null;
    this.making = false;
    this.next();
  }

  next(): void {
    if (this.at < this.past.length - 1) this.at++;
    else if (this.ahead) {
      this.past.push(this.ahead);
      this.at = this.past.length - 1;
      this.ahead = null;
    } else this.wantsNext = true;
    this.prepare();
    this.changed();
  }

  previous(): void {
    if (this.at <= 0) return;
    this.wantsNext = false;
    this.at--;
    this.changed();
  }

  private prepare(): void {
    if (this.ahead || this.making) return;
    this.making = true;
    // It's being tried again, so the old problem isn't true any more.
    if (this.problem !== null) {
      this.problem = null;
      this.changed();
    }
    const { round } = this;
    this.make().then((made) => {
      if (round !== this.round) return;
      this.making = false;
      this.problem = null;
      this.ahead = { ...made, state: applyMoves(SOLVED, made.moves) };
      if (this.wantsNext) {
        this.wantsNext = false;
        this.next();
      }
    }, (error: Error) => {
      if (round !== this.round) return;
      this.making = false;
      this.problem = error.message;
      this.changed();
    });
  }

  private changed(): void {
    this.status = { current: this.past[this.at] ?? null, hasPrevious: this.at > 0 && this.past.length > 0, problem: this.problem, isComing: this.wantsNext && this.problem === null };
    this.listeners.forEach((l) => l());
  }
}
