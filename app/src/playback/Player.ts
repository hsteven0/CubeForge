// Plays an algorithm on a cube, one turn after another. It draws nothing itself.

import { applyMove, applyMoves, type CubeState, turnBack } from '../cube/cube.ts';
import { FACES } from '../cube/geometry.ts';
import { inverse, join, type Move } from '../cube/notation.ts';
import { onTheWay, plainStep } from '../scramble/plainTurns.ts';

/** Whatever shows the turns. */
export interface Turner {
  setState(state: CubeState): void;
  /** `done` is called once the turn has ended. */
  turn(move: Move, duration: number, done: () => void): void;
  /** Ends the turn in progress at once. */
  finish(): void;
}

export interface PlayerStatus {
  /** How many moves have started. The tile of the last one is lit. */
  step: number;
  length: number;
  playing: boolean;
  /** The move that was clicked, until the cube gets there. */
  goal: number | null;
  /** Turns of a real cube that left the algorithm, and lead back to it. */
  back: readonly Move[];
  /** The next move is a half turn, or one of two layers, and part of it is done. */
  half: boolean;
  /** A real cube did the algorithm to the end. */
  followed: boolean;
}

export const NOT_PLAYING: PlayerStatus = { step: 0, length: 0, playing: false, goal: null, back: [], half: false, followed: false };
/** How long a turn of a real cube takes on screen, in ms. */
const FOLLOW = 100;

/** Longest time for jumping to a move that was clicked. */
const LONGEST_JUMP = 2000;
/** A preview is always animated, and never very slow. */
const PREVIEW = { fastest: 120, slowest: 320 };

export class Player {
  private readonly cube: Turner;
  /** Read again for every move, so the speed can change while playing. */
  private readonly moveTime: () => number;
  private readonly changed: (status: PlayerStatus) => void;
  private moves: readonly Move[] = [];
  private start: CubeState = '';
  /** Without a step it is a preview, which leaves the tiles alone. */
  private waiting: { move: Move; step: number | null }[] = [];
  private previewing = false;
  private previewLimit = PREVIEW.slowest;
  private limit = Infinity;
  private turning = false;
  private status: PlayerStatus = NOT_PLAYING;
  /** Where a real cube is now, with the cube turned back. Null while it does what the player says. */
  private real: CubeState | null = null;
  /** What it turned since it last was somewhere on the algorithm. */
  private loose: Move[] = [];
  /** Where the algorithm is after each move, with the cube turned back unless someone types. */
  private places: CubeState[] = [];
  /** The keyboard turns it, which can also do rotations, slices and wide moves. */
  private typing = false;
  /** What was typed, with how it was before. */
  private typed: { move: Move; step: number; real: CubeState | null; loose: Move[]; half: boolean }[] = [];

  constructor(cube: Turner, moveTime: () => number, changed: (status: PlayerStatus) => void) {
    this.cube = cube;
    this.moveTime = moveTime;
    this.changed = changed;
  }

  /** Shows an algorithm, with the first `step` moves already done. */
  load(start: CubeState, moves: readonly Move[], step = 0): void {
    this.start = start;
    this.moves = moves;
    this.places = [];
    this.jump(Math.min(step, moves.length));
  }

  rewind(): void {
    this.jump(0);
  }

  /** Play, or pause, which ends the turn in progress at once. After the last move it starts over. */
  togglePlay(): void {
    if (this.status.playing) {
      this.stop();
      return;
    }
    if (this.status.step >= this.moves.length) this.rewind();
    this.run(this.moves.length, null, Infinity);
  }

  stepBy(steps: number): void {
    this.stop();
    this.run(this.status.step + steps, null, LONGEST_JUMP);
  }

  /** Clicking a move goes there. Clicking the current one undoes it. */
  clickMove(number: number): void {
    this.stop();
    if (number === this.status.step) this.run(number - 1, null, LONGEST_JUMP);
    else this.run(number, number, LONGEST_JUMP);
  }

  /**
   * A turn of a real cube. The tiles go along as long as it does the algorithm. It only knows its sides, so rotations
   * don't count and a slice is two turns.
   */
  follow(move: Move): void {
    this.followAs(move, false, FOLLOW);
  }

  /** A turn with the keyboard. Here the moves have to be the very same ones. */
  type(move: Move): void {
    this.followAs(move, true, Math.min(this.moveTime(), FOLLOW));
  }

  /** Takes back the last turn that was typed. */
  untype(): void {
    const last = this.typed.at(-1);
    if (!last || !this.typing) return;
    this.stop();
    const { move, step, real, loose, half } = last;
    this.typed.pop();
    this.cube.setState(this.real ?? this.state);
    this.real = real;
    this.loose = loose;
    this.cube.turn(inverse([move])[0], Math.min(this.moveTime(), FOLLOW), () => {});
    this.update({ step, back: half ? [] : inverse(loose), half, followed: false });
  }

  private followAs(move: Move, typing: boolean, duration: number): void {
    this.stop();
    if (this.previewing || (this.real && this.typing !== typing)) this.jump(this.status.step);
    if (this.typing !== typing) this.places = [];
    this.typing = typing;
    const straight = typing ? (state: CubeState) => state : turnBack;
    if (!this.places.length) {
      let state = this.start;
      this.places = [state, ...this.moves.map((m) => state = applyMove(state, m))].map(straight);
    }
    const before = this.real ?? straight(this.state);
    if (typing) this.typed.push({ move, step: this.status.step, real: this.real, loose: this.loose, half: this.status.half });
    const now = applyMove(before, move);
    this.real = now;
    this.loose = join(this.loose, [move]);
    this.cube.setState(before);
    this.cube.turn(move, duration, () => {});

    // A cube can't feel a rotation, so those are done as soon as it gets there.
    const pastRotations = (at: number) => { while (this.places[at + 1] === this.places[at]) at++; return at; };
    const step = pastRotations(this.status.step);
    // The nearest one, because an algorithm can come by the same position twice.
    const found = [...this.places.keys()].filter((k) => this.places[k] === now).toSorted((a, b) => Math.abs(a - step) - Math.abs(b - step) || b - a)[0];
    if (found !== undefined) {
      this.loose = [];
      const at = pastRotations(found);
      this.update({ step: at, back: [], half: false, followed: at === this.moves.length });
      return;
    }
    const half = this.isOnTheWay(step, now);
    this.update({ step: half ? step : this.status.step, back: half ? [] : inverse(this.loose), half, followed: false });
  }

  private isOnTheWay(step: number, now: CubeState): boolean {
    if (step >= this.moves.length) return false;
    if (this.typing) {
      const [letter] = this.moves[step];
      return this.moves[step].includes('2') && [letter, `${letter}'`].some((quarter) => applyMove(this.places[step], quarter) === now);
    }
    const { axis, amounts } = plainStep(applyMoves(this.start, this.moves.slice(0, step)), this.moves[step]);
    const turned = (state: CubeState, side: number, n: number) => applyMoves(state, Array(n).fill(FACES[axis + side * 3]));
    return onTheWay(amounts[0]).some((a) => onTheWay(amounts[1]).some((b) => turned(turned(this.places[step], 0, a), 1, b) === now));
  }

  /** Something else was drawn on the cube. Before playing it goes back to the algorithm. */
  letGo(): void {
    this.stop();
    this.previewing = true;
  }

  /** Shows other moves on the cube, for example while someone types them. A turn takes at most `slowest` ms. */
  preview(start: CubeState, moves: readonly Move[], slowest = PREVIEW.slowest): void {
    this.stop();
    this.previewLimit = slowest;
    this.previewing = true;
    this.cube.setState(start);
    this.waiting = moves.map((move) => ({ move, step: null }));
    this.next();
  }

  /** Back to the algorithm that was shown before. */
  endPreview(): void {
    if (this.previewing) this.jump(this.status.step);
  }

  private stop(): void {
    this.waiting = [];
    this.cube.finish();
    this.turning = false;
    this.update({ playing: false, goal: null });
  }

  private jump(step: number): void {
    this.previewing = false;
    this.waiting = [];
    this.turning = false;
    this.real = null;
    this.loose = [];
    this.typed = [];
    this.update({ ...NOT_PLAYING, step, length: this.moves.length });
    this.cube.setState(this.state);
  }

  private run(target: number, goal: number | null, longest: number): void {
    if (this.previewing || this.real) this.jump(this.status.step);
    this.update({ followed: false });
    const from = this.status.step;
    const to = Math.max(0, Math.min(this.moves.length, target));
    if (to === from) return;
    this.waiting = to > from
      ? this.moves.slice(from, to).map((move, i) => ({ move, step: from + i + 1 }))
      : inverse(this.moves.slice(to, from)).map((move, i) => ({ move, step: from - i - 1 }));
    this.limit = longest / this.waiting.length;
    this.update({ playing: true, goal });
    this.next();
  }

  private next(): void {
    // A loop, so skipping the animation of a long algorithm doesn't nest calls.
    while (!this.turning) {
      const turn = this.waiting.shift();
      if (!turn) {
        if (this.status.playing) this.update({ playing: false, goal: null });
        return;
      }
      this.turning = true;
      // The tile lights up when its turn starts, not when it ends.
      if (turn.step !== null) this.update({ step: turn.step });
      let instant = true;
      const time = this.previewing ? Math.max(PREVIEW.fastest, Math.min(this.moveTime(), this.previewLimit)) : Math.min(this.moveTime(), this.limit);
      this.cube.turn(turn.move, time, () => {
        this.turning = false;
        if (!instant) this.next();
      });
      instant = false;
    }
  }

  private update(change: Partial<PlayerStatus>): void {
    this.status = { ...this.status, ...change };
    this.changed(this.status);
  }

  /** Where the cube is once the turn in progress ends. */
  get state(): CubeState {
    return applyMoves(this.start, this.moves.slice(0, this.status.step));
  }
}
