// Plays an algorithm on a cube, one turn after another. It draws nothing itself.

import { applyMove, applyMoves, type CubeState, turnBack } from '../cube/cube.ts';
import { FACES } from '../cube/geometry.ts';
import { inverse, join, type Move, wayBack } from '../cube/notation.ts';
import { onTheWay, plainStep } from '../scramble/plainTurns.ts';

const isRotation = (move: Move | undefined) => move !== undefined && 'xyz'.includes(move[0]);

/** Whatever shows the turns. */
export interface Turner {
  setState(state: CubeState): void;
  /** `done` is called once the turn has ended. */
  turn(move: Move, duration: number, done: () => void): void;
  /** Ends the turn in progress at once. */
  finish(): void;
}
/** One that can also stop in the middle of a turn. */
export interface PausingTurner extends Turner {
  /** Stops the turn in progress where it is. False when nothing turns. */
  hold(): boolean;
  /** Goes on from there. */
  resume(): void;
  /** Takes it back from there, the way it came. */
  reverse(done: () => void): void;
}

/** The tile that fills up, or empties, along with the turn on screen: its number, and from where to where in percent. */
export interface Fill { tile: number; from: number; to: number }

export interface PlayerStatus {
  /** How many moves have started. The tile of the last one is lit. */
  step: number;
  length: number;
  playing: boolean;
  /** It plays, or goes several moves on. A single step isn't that. */
  runs: boolean;
  /** The move that was clicked, until the cube gets there. */
  goal: number | null;
  /** Turns of a real cube that left the algorithm, and lead back to it. */
  back: readonly Move[];
  /** The next move is a half turn, or one of two layers, and part of it is done. */
  half: boolean;
  /** A real cube did the algorithm to the end. */
  followed: boolean;
  /** Paused in the middle of a turn. */
  held: boolean;
  fill: Fill | null;
}

export const NOT_PLAYING: PlayerStatus = { step: 0, length: 0, playing: false, runs: false, goal: null, back: [], half: false, followed: false, held: false, fill: null };
/** Which move is next, or is being turned right now. None while it plays by itself, after a wrong turn, and at the end. */
export function nextTile({ step, length, playing, runs, back, fill }: PlayerStatus): number | null {
  if ((playing && runs) || back.length) return null;
  return fill?.tile ?? (step < length ? step + 1 : null);
}

/** How long a turn of a real cube takes on screen, in ms. */
const FOLLOW = 100;

/** Longest time for jumping to a move that was clicked. */
const LONGEST_JUMP = 2000;
/** A preview is always animated, and never very slow. */
const PREVIEW = { fastest: 120, slowest: 320 };

export class Player {
  private readonly cube: PausingTurner;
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

  /** A real cube can't feel a turn of the whole cube. With this, its tile waits for passRotation() or the first turn after it. */
  private readonly waitsForRotations: boolean;

  constructor(cube: PausingTurner, moveTime: () => number, changed: (status: PlayerStatus) => void, waitsForRotations = false) {
    this.waitsForRotations = waitsForRotations;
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

  /**
   * The same for a real cube that is in this position now. Whoever calls this shows it, so nothing changes on the cube on screen. When the
   * position is on the algorithm, the tiles start there.
   */
  attach(start: CubeState, moves: readonly Move[], real: CubeState): void {
    this.start = start;
    this.moves = moves;
    this.places = [];
    this.waiting = [];
    this.typed = [];
    this.loose = [];
    this.previewing = this.turning = this.typing = false;
    this.real = turnBack(real);
    this.update({ ...NOT_PLAYING, step: Math.max(0, this.placesFor(turnBack).indexOf(this.real)), length: moves.length });
  }

  /** The next move turns the whole cube, and someone was seen doing that. A real cube doesn't feel it. */
  passRotation(): void {
    const { step, back } = this.status;
    if (this.real && !this.typing && !back.length && isRotation(this.moves[step])) this.update({ step: step + 1 });
  }

  /** Everything since the start, also what isn't part of the algorithm. */
  get turned(): Move[] {
    return [...this.moves.slice(0, this.status.step), ...this.loose];
  }

  private placesFor(straight: (state: CubeState) => CubeState): CubeState[] {
    if (!this.places.length) {
      let state = this.start;
      this.places = [state, ...this.moves.map((m) => state = applyMove(state, m))].map(straight);
    }
    return this.places;
  }

  rewind(): void {
    this.jump(0);
  }

  /** Play, or pause, also in the middle of a turn. After the last move it starts over. */
  togglePlay(): void {
    if (this.status.playing) {
      if (this.cube.hold()) this.update({ playing: false, held: true });
      else this.stop();
      return;
    }
    if (this.status.held) {
      this.goOn();
      return;
    }
    if (this.status.step >= this.moves.length) this.rewind();
    this.run(this.moves.length, null, Infinity, true);
  }

  private goOn(): void {
    this.update({ playing: true, held: false });
    this.cube.resume();
  }

  /** Whatever turns by itself ends at once, because someone took hold of the cube. */
  halt(): void {
    this.stop();
  }

  stepBy(steps: number): void {
    if (this.status.held) {
      this.stepHeld(steps);
      return;
    }
    this.stop();
    this.run(this.status.step + steps, null, LONGEST_JUMP);
  }

  /** One step from the middle of a turn: the same way finishes it, and the other way takes it back from exactly there. */
  private stepHeld(steps: number): void {
    const { tile, from, to } = this.status.fill!;
    const way = to > from ? 1 : -1;
    this.waiting = [];
    if (Math.sign(steps) === way) {
      this.update({ goal: null, runs: false });
      this.goOn();
      return;
    }
    this.update({ step: this.status.step - way, playing: true, runs: false, held: false, goal: null, fill: { tile, from: to, to: from } });
    this.cube.reverse(() => this.ended());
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
    this.show(wayBack(move), Math.min(this.moveTime(), FOLLOW), { step, back: half ? [] : inverse(loose), half, followed: false });
  }

  private followAs(move: Move, typing: boolean, duration: number): void {
    this.stop();
    if (this.previewing || (this.real && this.typing !== typing)) this.jump(this.status.step);
    if (this.typing !== typing) this.places = [];
    this.typing = typing;
    const straight = typing ? (state: CubeState) => state : turnBack;
    this.placesFor(straight);
    const before = this.real ?? straight(this.state);
    if (typing) this.typed.push({ move, step: this.status.step, real: this.real, loose: this.loose, half: this.status.half });
    const now = applyMove(before, move);
    this.real = now;
    this.loose = join(this.loose, [move]);
    this.cube.setState(before);

    // A cube can't feel a rotation, so those are done as soon as it gets there.
    const pastRotations = (at: number) => { while (this.places[at + 1] === this.places[at]) at++; return at; };
    const step = pastRotations(this.status.step);
    // The nearest one, because an algorithm can come by the same position twice.
    const found = [...this.places.keys()].filter((k) => this.places[k] === now).toSorted((a, b) => Math.abs(a - step) - Math.abs(b - step) || b - a)[0];
    // Half of the next turn can look like a place further on, when the way back to a scramble and its solution begin with the same side.
    const isHalf = this.waitsForRotations && found !== undefined && Math.abs(found - step) > 1 && this.isOnTheWay(step, now);
    if (found !== undefined && !isHalf) {
      this.loose = [];
      const at = this.waitsForRotations ? found : pastRotations(found);
      this.show(move, duration, { step: at, back: [], half: false, followed: at === this.moves.length }, step, found);
      return;
    }
    const half = this.isOnTheWay(step, now);
    this.show(move, duration, { step: half ? step : this.status.step, back: half ? [] : inverse(this.loose), half, followed: false });
  }

  /** A turn someone made, with what it changes. */
  private show(move: Move, duration: number, change: Pick<PlayerStatus, 'step' | 'back' | 'half' | 'followed'>, from = this.status.step, to = change.step): void {
    const fill = this.status.back.length || change.back.length ? null : fillFor({ step: from, half: this.status.half }, { step: to, half: change.half });
    this.update({ ...change, fill });
    this.cube.turn(move, duration, () => { if (fill && this.status.fill === fill) this.update({ fill: null }); });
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
    this.update({ playing: false, goal: null, held: false, fill: null });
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

  private run(target: number, goal: number | null, longest: number, isPlay = false): void {
    if (this.previewing || this.real) this.jump(this.status.step);
    this.update({ followed: false });
    const from = this.status.step;
    const to = Math.max(0, Math.min(this.moves.length, target));
    if (to === from) return;
    this.waiting = to > from
      ? this.moves.slice(from, to).map((move, i) => ({ move, step: from + i + 1 }))
      : this.moves.slice(to, from).toReversed().map((move, i) => ({ move: wayBack(move), step: from - i - 1 }));
    this.limit = longest / this.waiting.length;
    this.update({ playing: true, runs: isPlay || this.waiting.length > 1, goal });
    this.next();
  }

  private next(): void {
    // A loop, so skipping the animation of a long algorithm doesn't nest calls.
    while (!this.turning) {
      const turn = this.waiting.shift();
      if (!turn) {
        if (this.status.playing || this.status.held) this.update({ playing: false, goal: null, held: false, fill: null });
        return;
      }
      this.turning = true;
      // The tile lights up when its turn starts, not when it ends.
      if (turn.step !== null) this.update({ step: turn.step, fill: turn.step > this.status.step ? { tile: turn.step, from: 0, to: 100 } : { tile: turn.step + 1, from: 100, to: 0 } });
      let instant = true;
      const time = this.previewing ? Math.max(PREVIEW.fastest, Math.min(this.moveTime(), this.previewLimit)) : Math.min(this.moveTime(), this.limit);
      this.cube.turn(turn.move, time, () => {
        if (instant) this.turning = false;
        else this.ended();
      });
      instant = false;
    }
  }

  private ended(): void {
    this.turning = false;
    if (this.status.held) this.waiting = [];
    this.next();
  }

  private update(change: Partial<PlayerStatus>): void {
    this.status = { ...this.status, ...change };
    if (!this.status.playing && !this.status.held) this.status.runs = false;
    this.changed(this.status);
  }

  /** Where the cube is once the turn in progress ends. */
  get state(): CubeState {
    return applyMoves(this.start, this.moves.slice(0, this.status.step));
  }
}

/** Which tile a turn on the algorithm fills or empties, from how it was before. Half of a tile is one of two quarter turns. */
function fillFor(before: Pick<PlayerStatus, 'step' | 'half'>, after: Pick<PlayerStatus, 'step' | 'half'>): Fill | null {
  const [from, to] = [before, after].map(({ step, half }) => step * 100 + (half ? 50 : 0));
  // More than one tile means that it got back to another place.
  if (from === to || Math.abs(to - from) > 100) return null;
  const tile = Math.floor(Math.min(from, to) / 100) + 1;
  return { tile, from: from - (tile - 1) * 100, to: to - (tile - 1) * 100 };
}
