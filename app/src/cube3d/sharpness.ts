// Draws the cube a bit less sharp while it moves, but only when drawing can't keep up. It goes by nothing but how fast the pictures come:
// not by the battery, and not by what kind of device it is. Nothing of it is saved.

/** How sharp each step is: 0.5 has half as many pixels in each direction. */
const STEPS = [1, 0.76, 0.6, 0.48];
/** Longer than this between two pictures, in ms, is slow: less than 48 a second. */
const SLOW = 21;
/**
 * The pace is measured in pieces of this many ms. A slow graphics card often makes a quick picture and then a very slow one, and within a
 * piece that evens out.
 */
const PIECE = 100;
/** How many pieces it takes to judge. A new step is judged sooner, so a mistake doesn't last. */
const WATCH = 10;
const TRY = 6;
/** Right after a change the pictures come unevenly, because the ones before it are still on their way. So this long, in ms, they don't count. */
const SETTLE = 200;
/** After a pause this long, like in a hidden tab, it starts watching from the beginning. */
const PAUSE = 1000;
/** A step that doesn't make it at least this much faster doesn't help. */
const HELPS = 0.9;
/** This much slower than what couldn't be helped is a new problem. */
const WORSE = 1.25;
/** How long it must have been smooth, in ms of movement, before it tries to be sharper. Every step down doubles it, so it never goes up and down. */
const FIRST_WAIT = 5000;
const LONGEST_WAIT = 5 * 60_000;

/** The one in the middle, so a hiccup doesn't count. */
const middle = (paces: number[]) => paces.toSorted((a, b) => a - b)[Math.floor(paces.length / 2)];

export class Sharpness {
  private step = 0;
  private last: number | null = null;
  /** The piece being measured. */
  private piece = { time: 0, pictures: 0 };
  /** The time from one picture to the next, for each finished piece. */
  private paces: number[] = [];
  private settling = 0;
  /** What was just changed, and how fast it was before that. */
  private trying: { up: boolean; before: number } | null = null;
  /** Something else holds the pictures back to this pace, like a phone in low power mode. Being less sharp doesn't help then. */
  private limit: number | null = null;
  private smooth = 0;
  private wait = FIRST_WAIT;
  private isPaused = false;

  /** How sharp to draw a moving cube now. One that stands still is always fully sharp. */
  get now(): number {
    return STEPS[this.step];
  }

  /** Another style is easier or harder to draw, so nothing from before counts. */
  startOver(): void {
    Object.assign(this, { step: 0, last: null, piece: { time: 0, pictures: 0 }, paces: [], settling: 0, trying: null, limit: null, smooth: 0, wait: FIRST_WAIT });
  }

  /** While something else keeps the graphics card busy, how fast the pictures come says nothing about the cube. */
  pause(isPaused: boolean): void {
    this.isPaused = isPaused;
    this.forget();
    this.last = null;
  }

  /** For every refresh of the screen while a cube moves, also when there was nothing new to draw. */
  refreshed(at: number): void {
    if (this.isPaused) return;
    const time = this.last === null ? 0 : at - this.last;
    this.last = at;
    if (!time) return;
    if (time > PAUSE) {
      this.forget();
      return;
    }
    if (this.settling > 0) {
      this.settling -= time;
      return;
    }
    this.piece.time += time;
    this.piece.pictures++;
    if (this.piece.time < PIECE) return;
    this.paces.push(this.piece.time / this.piece.pictures);
    this.piece = { time: 0, pictures: 0 };
    const { length } = this.paces;
    if (length < (this.trying ? TRY : WATCH)) return;
    const pace = middle(this.paces);
    this.forget();
    this.judge(pace, length * PIECE);
  }

  private forget(): void {
    this.piece = { time: 0, pictures: 0 };
    this.paces = [];
  }

  /** The cube stands still. The time until it moves again doesn't count. */
  rest(): void {
    this.last = null;
  }

  private judge(pace: number, watched: number): void {
    const { trying } = this;
    this.trying = null;
    if (trying && !trying.up) {
      if (pace <= trying.before * HELPS) this.wait = Math.min(LONGEST_WAIT, this.wait * 2);
      else {
        this.limit = trying.before;
        this.change(-1);
        return;
      }
    } else if (trying && pace > SLOW && pace > trying.before / HELPS) {
      this.wait = Math.min(LONGEST_WAIT, this.wait * 2);
      this.change(1);
      return;
    }
    if (pace <= SLOW) this.limit = null;
    if (pace > SLOW && (this.limit === null || pace > this.limit * WORSE)) {
      this.smooth = 0;
      if (this.step === STEPS.length - 1) return;
      this.trying = { up: false, before: pace };
      this.change(1);
      return;
    }
    this.smooth += watched;
    if (!this.step || this.smooth < this.wait) return;
    this.trying = { up: true, before: pace };
    this.change(-1);
  }

  private change(steps: number): void {
    this.step += steps;
    this.settling = SETTLE;
    this.smooth = 0;
  }
}

/** One for the whole app, because there is only one big cube at a time. */
export const sharpness = new Sharpness();
