// Entering the colors of a cube, one side after the other. Everything goes to the square that pulses. It draws nothing itself.

import { type Color, COLORS } from '../../cube/colors.ts';
import type { Move } from '../../cube/notation.ts';
import { CENTERS, type Colors, countOf, isFull, type Verdict } from './checking.ts';

/** The sides in the order they are entered. */
export interface Side {
  /** Its place in FACES. */
  face: number;
  /** How the whole cube is turned to have it in front, and the turns that get there from the side before. */
  held: readonly Move[];
  turns: readonly Move[];
  color: Color;
  /** The color on top then. */
  top: Color;
  /** How to get there. */
  title: string;
}
export const SIDES: readonly Side[] = [
  { face: 2, held: [], turns: [], color: 'Green', top: 'Yellow', title: 'Green faces you, yellow is on top' },
  { face: 1, held: ['y'], turns: ['y'], color: 'Orange', top: 'Yellow', title: 'Turn the whole cube to the left' },
  { face: 5, held: ['y2'], turns: ['y'], color: 'Blue', top: 'Yellow', title: 'Turn it to the left again' },
  { face: 4, held: ["y'"], turns: ['y'], color: 'Red', top: 'Yellow', title: 'And to the left once more' },
  { face: 0, held: ["x'"], turns: ['y', "x'"], color: 'Yellow', top: 'Blue', title: 'Turn it to the left, then tip it towards you' },
  { face: 3, held: ['x'], turns: ['x2'], color: 'White', top: 'Green', title: 'Tip it away from you, twice' },
];
export const squaresOf = ({ face }: Side) => Array.from({ length: 9 }, (_, i) => face * 9 + i);
const LAST = SIDES.length - 1;

export interface EntryStatus {
  /** What someone entered, and the centers. */
  typed: Colors;
  /** The same with everything that can only be one color. */
  seen: Colors;
  /** Which of SIDES it's about. */
  side: number;
  /** How to hold it, the squares, or what came out. */
  at: 'hold' | 'fill' | 'end';
  /** The square that pulses, 0 to 8 on this side. Null when nothing is missing. */
  square: number | null;
  /** It went back to a side that wasn't complete. */
  isBack: boolean;
  /** No real cube looks like this, but it isn't known yet why. */
  isOdd: boolean;
  /** Nothing gets filled in by itself any more, because it didn't match. */
  isAlone: boolean;
  verdict: Verdict | null;
}

/** Both are slow enough for a worker. */
export interface Thinking {
  certain(colors: Colors): Promise<Colors | null>;
  check(colors: Colors): Promise<Verdict>;
}

/** With fewer colors than this nothing is certain yet, and it would only take time. */
const WORTH_A_LOOK = 20;
/** Going through the colors of a square isn't an answer yet, for this many ms. */
const STILL_CHOOSING = 600;

const START: EntryStatus = { typed: CENTERS, seen: CENTERS, side: 0, at: 'hold', square: null, isBack: false, isOdd: false, isAlone: false, verdict: null };

export class ColorEntry {
  private readonly thinking: Thinking;
  private readonly wait: (ms: number, work: () => void) => () => void;
  private readonly watchers = new Set<() => void>();
  /** The squares of this side in the order they were filled. */
  private filled: number[] = [];
  private stopWaiting: () => void = () => {};
  /** One thing after the other, so that a fast typist's colors never go to the wrong square. */
  private queue: Promise<void> = Promise.resolve();
  /** Goes up when everything starts over. */
  private round = 0;
  status: EntryStatus = START;

  constructor(thinking: Thinking, wait: (ms: number, work: () => void) => () => void) {
    this.thinking = thinking;
    this.wait = wait;
  }

  readonly subscribe = (watcher: () => void): (() => void) => {
    this.watchers.add(watcher);
    return () => void this.watchers.delete(watcher);
  };
  private set(change: Partial<EntryStatus>): void {
    this.status = { ...this.status, ...change };
    this.watchers.forEach((w) => w());
  }
  private inOrder(work: () => void | Promise<void>): Promise<void> {
    const { round } = this;
    return this.queue = this.queue.then(() => (round === this.round ? work() : undefined)).catch(() => {});
  }
  /** Once everything so far is done. */
  settled(): Promise<void> {
    return this.queue;
  }

  private get squares(): number[] {
    return squaresOf(SIDES[this.status.side]);
  }
  private gap(seen: Colors): number | null {
    const at = this.squares.findIndex((i) => !seen[i]);
    return at < 0 ? null : at;
  }
  missing(side: number, { seen } = this.status): number {
    return squaresOf(SIDES[side]).filter((i) => !seen[i]).length;
  }

  startOver(): void {
    this.round++;
    this.stopWaiting();
    this.filled = [];
    this.queue = Promise.resolve();
    this.set(START);
  }

  /** The right side faces them. */
  holds(): Promise<void> {
    return this.inOrder(() => this.open(this.status.side));
  }

  /** One of the small sides. One without any color first says how to hold the cube. */
  goTo(side: number): Promise<void> {
    return this.inOrder(() => {
      if (side > this.status.side && this.missing(side) === 8 && this.status.at !== 'end') return;
      if (this.missing(side) === 8 && !this.status.verdict) this.set({ side, at: 'hold', square: null, isBack: false });
      else return this.open(side);
    });
  }

  private async open(side: number): Promise<void> {
    this.stopWaiting();
    this.filled = [];
    this.set({ side, at: 'fill' });
    await this.think();
    const gap = this.gap(this.status.seen);
    // With a wrong sticker on it, right there.
    const wrong = this.squares.findIndex((i, k) => k !== 4 && this.status.verdict?.marked.includes(i));
    this.set({ square: gap ?? (wrong < 0 ? null : wrong) });
  }

  private async think(): Promise<void> {
    this.stopWaiting();
    const { typed, isAlone } = this.status;
    if (isAlone || countOf(typed) < WORTH_A_LOOK) return this.set({ seen: typed, isOdd: false });
    const { round } = this;
    const seen = await this.thinking.certain(typed);
    if (round === this.round) this.set({ seen: seen ?? typed, isOdd: !seen && !isFull(typed) });
  }

  private put(square: number, color: Color | null): void {
    const { typed, seen } = this.status;
    const at = this.squares[square];
    const change = (colors: Colors) => colors.map((c, i) => (i === at ? color : c));
    this.filled = this.filled.filter((s) => s !== square);
    if (color) this.filled.push(square);
    this.set({ typed: change(typed), seen: change(seen) });
  }

  /** A color for the square that pulses. Then it goes on to the next one that's missing. */
  fill(color: Color): Promise<void> {
    return this.inOrder(async () => {
      const { at, square } = this.status;
      if (at !== 'fill' || square === null) return;
      this.put(square, color);
      await this.think();
      this.set({ square: this.gap(this.status.seen) });
    });
  }

  /** Takes the last color back. */
  back(): Promise<void> {
    return this.inOrder(async () => {
      const last = this.filled.at(-1);
      if (this.status.at !== 'fill' || last === undefined) return;
      this.put(last, null);
      await this.think();
      this.set({ square: last });
    });
  }

  /** The pulse goes there. On the pulsing square itself, the next color. */
  tap(square: number): Promise<void> {
    return this.inOrder(() => {
      if (this.status.at !== 'fill' || square === 4) return;
      if (this.status.square !== square) return this.set({ square });
      const now = this.status.seen[this.squares[square]];
      this.stopWaiting();
      this.put(square, COLORS[(now ? COLORS.indexOf(now) + 1 : 0) % COLORS.length]);
      // On the way through the colors nothing is worked out yet.
      this.stopWaiting = this.wait(STILL_CHOOSING, () => void this.inOrder(() => this.think()));
    });
  }

  /** Lets go of the square, and the pulse is where something is missing. */
  letGo(): Promise<void> {
    return this.inOrder(() => {
      if (this.status.at === 'fill') this.set({ square: this.gap(this.status.seen) });
    });
  }

  /** What was filled in by itself is wrong, so from now on someone enters every square. */
  doesNotMatch(): Promise<void> {
    return this.inOrder(() => {
      this.set({ isAlone: true, seen: this.status.typed, isOdd: false });
      return this.open(this.status.side);
    });
  }

  /** The next side, or what the cube is once all of them are there. */
  next(): Promise<void> {
    return this.inOrder(async () => {
      const { at, side } = this.status;
      if (at !== 'fill' || this.missing(side)) return;
      await this.think();
      const { seen, verdict } = this.status;
      if (this.missing(side)) return this.set({ square: this.gap(seen) });
      if (isFull(seen) && (side === LAST || verdict)) {
        const found = await this.thinking.check(seen);
        const colors = found.colors ?? seen;
        // What was put right is what counts from here on. It doesn't matter any more what was filled in by itself.
        return this.set({ at: 'end', verdict: found, square: null, isOdd: false, ...(found.colors ? { typed: colors, seen: colors, side: 0 } : { side: 0 }) });
      }
      const isBack = side === LAST;
      const next = isBack ? SIDES.findIndex((_, i) => this.missing(i)) : side + 1;
      this.set({ side: next, at: 'hold', square: null, isBack });
    });
  }

  /** Everything is there. Changes something in a cube that was fine. */
  change(): Promise<void> {
    return this.inOrder(() => this.open(0));
  }
}
