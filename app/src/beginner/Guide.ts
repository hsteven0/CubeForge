// Goes through a plan, one turn after another: with a button, by itself, or along with whoever turns the cube. It draws nothing itself.

import { applyMove, applyMoves, type CubeState, holdStraight, ROTATIONS, SOLVED } from '../cube/cube.ts';
import type { Color } from '../cube/colors.ts';
import { FACES } from '../cube/geometry.ts';
import { inverse, join, type Move, wayBack } from '../cube/notation.ts';
import type { Chunk } from './chunk.ts';
import type { Fill, PausingTurner } from '../playback/Player.ts';
import { cornersOf, edgesOf, has, isHome, isSame, type Piece, pieceNamed, type Pieces, piecesOf, SIDES, stickerOf } from './pieces.ts';
import { endsGroup, groupOf, HELD, isHold, letterOf, placesIn, type Plan, planFor, planWithHold } from './plan.ts';

/** A turn that is on its way on screen. */
export interface Turning {
  move: Move;
  /** It belongs to the plan and goes on in it. Otherwise it goes back, or somewhere else. */
  isForward: boolean;
  /** Which part of a double turn it is. */
  part: 'whole' | 'first' | 'second';
  /** Someone made it with the mouse or the keyboard. */
  isByHand: boolean;
}

export interface GuideStatus {
  plan: Plan;
  /** Which chunk it's about. As many as there are when it's over. */
  at: number;
  /** How many of its moves have started. */
  step: number;
  /** One quarter of a double turn is done, in this direction. The other one is made the same way. */
  half: Move | null;
  /** What was turned that isn't in the plan, and leads back to it backwards. */
  back: readonly Move[];
  /** The turn that was clicked, until the cube gets there. */
  goal: number | null;
  /** It goes on by itself. */
  isPlaying: boolean;
  isHeld: boolean;
  turning: Turning | null;
  /** What is shown to someone who practices: nothing, the piece or the frame, or everything like in a guide. */
  help: Help;
  fill: Fill | null;
}

export type Help = 0 | 1 | 2;
/** A guide goes on until everything is done. A case can be done again and again. In Practice someone solves it their own way. */
export type Kind = 'guide' | 'case' | 'practice';

interface Outside {
  cube: PausingTurner;
  /** How long a turn takes, in ms. Read again for every turn. */
  turnTime: () => number;
  changed: (status: GuideStatus) => void;
  /** Does something later. Returns how to call it off. */
  later: (ms: number, work: () => void) => () => void;
}

/** A turn by hand, in ms on screen. */
const BY_HAND = 100;
/** The turn that brings yellow to the top is bigger, so the one on screen takes a bit longer to follow. */
const BY_HAND_WHOLE = 300;
/** From here on the arrow of each turn has time to be seen. Faster than that, playing doesn't wait in between. */
export const SLOW = 300;
/** Going to a turn that was clicked never takes longer. */
const LONGEST_JUMP = 2000;
/** How long the end of a part is shown to whoever turns along, in ms. The camera needs its time when it looks from below. */
const SHOWN = { usual: 3200, fromBelow: 5200 };
/** The last turn is made: a short moment, and it's solved. */
const LAST_MOMENT = 450;
/** What is waited between two turns, for the arrow of the next one, and a little more before a double turn. */
export const gapFor = (turnTime: number) => Math.min(1000, Math.max(500, turnTime * 0.95));
const BEFORE_DOUBLE = 400;

/** Only these are turned in beginner mode. */
const canBeTurned = (move: Move) => /^[UDLRFBy]['2]?$/.test(move);
const isDouble = (move: Move | undefined) => move !== undefined && move.includes('2');

/** The ways to turn the whole cube first, beginning with not at all. */
const WAYS = ['', 'y', "y'", 'y2'] as const;
/** The centers in the order of FACES. */
const CENTERS = [4, 13, 22, 31, 40, 49];
/** What a turn of the side with this center is called, as the cube is on screen. */
export const nameNow = (state: CubeState, own: Move): Move => FACES[CENTERS.findIndex((i) => state[i] === own[0])] + own.slice(1);

/** Where someone was before a turn by hand. */
interface Before { move: Move; step: number; half: Move | null; loose: Move[] }

export class Guide {
  private readonly outside: Outside;
  private places: CubeState[] = [];
  /** Where the cube is once the turn on screen is done. */
  private state: CubeState;
  /** What was turned by hand since the cube last was in the plan. */
  private loose: Move[] = [];
  private byHand: Before[] = [];
  /** In Practice without the moves, what was turned since the cube came. */
  private made: Move[] = [];
  private readonly kind: Kind;
  private waiting: (() => void) | null = null;
  /** What comes after the turn on screen. */
  private then: (() => void) | null = null;
  status: GuideStatus;

  constructor(plan: Plan, outside: Outside, { at = 0, step = 0, kind = 'guide', help = kind === 'practice' ? 0 : 2 }: { at?: number; step?: number; kind?: Kind; help?: Help } = {}) {
    this.outside = outside;
    this.kind = kind;
    this.state = plan.starts[at];
    this.status = { plan, at, step, half: null, back: [], goal: null, isPlaying: false, isHeld: false, turning: null, help, fill: null };
    this.show(at, step);
  }

  /** Any way that solves it counts, so nothing is wrong. */
  private get isFree(): boolean {
    return this.status.help < 2;
  }

  get isOver(): boolean {
    return this.status.at >= this.status.plan.chunks.length;
  }
  /** Everything this part is about is done, and the next one hasn't begun. */
  get isPartDone(): boolean {
    return isPartDone(this.status);
  }
  private get moves(): readonly Move[] {
    return this.status.plan.chunks[this.status.at]?.moves ?? [];
  }

  /** The big button: the next turn, or what comes after the last one. */
  next(): void {
    const { isHeld, isPlaying, turning, step } = this.status;
    if (this.isOver || this.isFree) return;
    if (isHeld) this.resume();
    else if (isPlaying || (turning && !turning.isByHand)) return;
    else if (step >= this.moves.length) this.goOnAfter();
    else {
      this.halt();
      if (step < this.moves.length) this.forward();
    }
  }

  /** Play, or a real pause, also in the middle of a turn. */
  togglePlay(): void {
    const { isHeld, isPlaying, turning } = this.status;
    if (this.isOver || this.isFree) return;
    if (isHeld) return this.resume();
    if (turning && !turning.isByHand && this.outside.cube.hold()) return this.update({ isHeld: true });
    if (isPlaying) return this.halt();
    this.halt();
    if (this.status.step >= this.moves.length) return;
    this.update({ isPlaying: true });
    this.forward();
  }

  /** After the last turn of a chunk. A case starts again after its last one. */
  private goOnAfter(): void {
    this.halt();
    const next = this.status.at + 1;
    if (this.kind === 'case' && next >= this.status.plan.chunks.length) this.show(0, 0);
    else this.show(next, 0, this.kind === 'practice' ? 0 : undefined);
  }

  /** The piece or the frame first, and then the moves. */
  showHelp(help: Help): void {
    this.halt();
    this.byHand = [];
    this.hint();
    this.update({ help });
  }

  private resume(): void {
    this.update({ isHeld: false });
    this.outside.cube.resume();
  }

  /** Takes one turn back, also from the middle of it. */
  stepBack(): void {
    const { turning, half, step } = this.status;
    if (this.isOver || this.isFree) return;
    if (turning && !turning.isByHand) return this.reverse();
    this.halt();
    if (this.status.back.length) return this.undo();
    if (half) return this.turnBack({ step, half: null }, wayBack(half), { tile: step + 1, from: 50, to: 0 });
    const last = this.moves[step - 1];
    if (!last) return;
    if (isDouble(last)) this.turnBack({ step: step - 1, half: last[0] }, `${last[0]}'`, { tile: step, from: 100, to: 50 });
    else this.turnBack({ step: step - 1, half: null }, wayBack(last), { tile: step, from: 100, to: 0 });
  }

  /** The turn on screen goes back to where it came from. */
  private reverse(): void {
    const { turning, step, half, fill } = this.status;
    const { move, isForward, part } = turning!;
    this.waiting?.();
    this.waiting = null;
    this.then = null;
    const back = wayBack(move);
    this.state = applyMove(this.state, back);
    const change: Partial<GuideStatus> = !isForward ? this.before! : part === 'first' ? { half: null } : { step: step - 1, half: part === 'second' ? move : null };
    this.update({
      ...change, isPlaying: false, isHeld: false, goal: null, fill: fill && { tile: fill.tile, from: fill.to, to: fill.from },
      turning: { move: back, isForward: false, part: 'whole', isByHand: false },
    });
    this.before = { step, half };
    this.outside.cube.reverse(() => this.ended());
  }
  /** What a turn back came from, in case it's taken back itself. */
  private before: Pick<GuideStatus, 'step' | 'half'> | null = null;

  private turnBack(change: Pick<GuideStatus, 'step' | 'half'>, move: Move, fill: Fill): void {
    this.before = { step: this.status.step, half: this.status.half };
    this.byHand = [];
    this.spin(move, this.outside.turnTime(), { ...change, back: [], fill, turning: { move, isForward: false, part: 'whole', isByHand: false } });
  }

  /** A turn with the mouse or the keyboard. It counts wherever it leads in the plan. */
  turn(move: Move): void {
    if (this.isOver || !canBeTurned(move)) return;
    // The turn before may still be on its way, and what comes after that one counts too.
    const before = this.status.turning?.isByHand ? this.then : null;
    this.halt();
    before?.();
    this.halt();
    if (this.isOver) return;
    const { step, half } = this.status;
    this.made.push(move);
    this.byHand.push({ move, step, half, loose: this.loose });
    this.loose = join(this.loose, [move]);
    this.follow(move);
  }

  /** The turn of the whole cube that comes next, while nothing else has to happen first and nothing turns. */
  get wholeTurn(): 'y' | "y'" | 'y2' | null {
    const { step, back, half, turning, isPlaying } = this.status;
    if (this.isOver || this.isFree || back.length || half || turning || isPlaying) return null;
    const move = this.moves[step];
    return move === 'y' || move === "y'" || move === 'y2' ? move : null;
  }

  /**
   * A turn of a real cube, named by the color of its side: the letter that color has while yellow is on top and green in front. On screen it's
   * always known where each color is, so it doesn't matter how the real cube is held. When its sensor didn't see a turn of the whole
   * cube (WholeTurns.ts), that counts as done as soon as a turn comes that fits after it.
   */
  turnColor(own: Move): void {
    this.finishTurns();
    if (this.isHolding) return this.turnWhileHolding(nameNow(this.state, own));
    // At the end of a part someone may simply go on.
    const { plan, at, step, back, half } = this.status;
    if (!this.isOver && step >= this.moves.length && !back.length && !half && this.kind !== 'case' && at + 1 < plan.chunks.length) this.goOnAfter();
    if (this.isOver) return;
    const fits = WAYS.map((way) => {
      const held = way ? applyMove(this.state, way) : this.state;
      const move = nameNow(held, own);
      return { way, move, isIn: this.placeOf(applyMove(held, move)) !== null };
    });
    const { way, move } = fits.find((f) => f.isIn) ?? fits[0];
    const make = () => this.turn(move);
    if (!way) return make();
    this.turn(way);
    if (!this.status.turning) return make();
    const { then } = this;
    this.then = () => {
      then?.();
      make();
    };
  }

  /** It waits for yellow to be on top, before the first step. */
  get isHolding(): boolean {
    return isHold(this.status.plan.chunks[this.status.at]);
  }

  /**
   * Yellow is on top of the real cube, and the steps begin. `front` is the color that's really in front, however someone got there. Without it, it's
   * the one that was planned. The cube on screen turns there too.
   */
  begin(front?: Color): void {
    if (!this.isHolding || this.status.turning) return;
    const { plan, at, step } = this.status;
    const left = plan.chunks[at].moves.slice(step);
    const after = applyMoves(this.state, left);
    const around = front ? WAYS.find((way) => (way ? applyMove(after, way) : after)[CENTERS[2]] === letterOf(front)) : '';
    const go = ([move, ...more]: readonly Move[]) => {
      if (!move) return this.replan(false);
      const isAsked = left.includes(move);
      this.spin(move, Math.min(this.outside.turnTime(), BY_HAND_WHOLE), {
        step: isAsked ? step + 1 : this.status.step, fill: isAsked ? { tile: step + 1, from: 0, to: 100 } : null, turning: { move, isForward: true, part: 'whole', isByHand: true },
      }, () => go(more));
    };
    go([...left, ...(around ? [around] : [])]);
  }

  /** A side was turned before yellow is on top. Then there's another plan, but the cube is still held the same way. */
  private turnWhileHolding(move: Move): void {
    const plan = planWithHold(applyMove(this.state, move));
    this.places = placesIn(plan, 0);
    this.spin(move, Math.min(this.outside.turnTime(), BY_HAND), { plan, at: 0, step: 0, turning: { move, isForward: false, part: 'whole', isByHand: true } });
  }

  /** Everything someone turned so far is on screen at once, with whatever comes after it. */
  finishTurns(): void {
    for (let i = 0; i < 9 && this.status.turning?.isByHand; i++) {
      const { then } = this;
      this.halt();
      then?.();
    }
    this.halt();
  }

  /**
   * Where a real cube is, held with yellow on top and green in front. When it's somewhere else than on screen, there is a new plan from there.
   * Returns whether it was the same.
   */
  meet(real: CubeState): boolean {
    // Turned as a whole like the one on screen.
    const held = (this.isHolding ? ROTATIONS : WAYS.map((way) => (way ? [way] : []))).map((way) => applyMoves(real, way)).find((s) => CENTERS.every((i) => s[i] === this.state[i])) ?? real;
    // Then nothing is disturbed, also not the short wait after the last turn.
    if (held === this.state) return true;
    this.finishTurns();
    this.state = held;
    this.made = [];
    this.replan();
    return false;
  }

  /**
   * After a short moment without turns of a real cube. Once the step it's at is done, in whatever way, there is a new plan that goes on with the
   * next one. The same when someone left the plan and did what this chunk is for in their own way. And a solved cube is always the end.
   */
  catchUp(): void {
    const { plan, at, step, back, half, turning } = this.status;
    if (this.kind !== 'guide' || this.isOver || (turning && !turning.isByHand)) return;
    // Before the first step there's nothing to catch up with, only the end.
    if (this.isHolding) {
      if (holdStraight(this.state) !== SOLVED) return;
      this.finishTurns();
      this.status = { ...this.status, plan: { chunks: [], starts: [this.state] } };
      return this.show(0, 0);
    }
    // It's done the way the plan says, and that goes on by itself.
    if (step >= this.moves.length && !back.length && !half) return;
    const now = planFor(this.state, plan.only);
    const isStepDone = !now.chunks.length || now.chunks[0].step > plan.chunks[at].step;
    if (!isStepDone && !((back.length || half) && this.isChunkDone(now))) return;
    this.finishTurns();
    this.made = [];
    this.replan();
  }

  /**
   * What this chunk is for is done in another way, or more pieces of its step are done than before. Another one of them may have come out on the
   * way. Everything from the steps before is still done.
   */
  private isChunkDone(now: Plan): boolean {
    const { plan, at } = this.status;
    const chunk = plan.chunks[at];
    const { step, part, pieces: [name] } = chunk;
    if (step > 2) return isLessLeft(now, chunk, leftIn(plan, step, at));
    if (now.chunks.length && now.chunks[0].step < step) return false;
    const [before, after] = [plan.starts[at], this.state].map((state) => piecesOf(state, HELD));
    const piece = pieceNamed(after, name);
    if (isThere(after, piece, chunk) || (part === 'out' && piece.at[1] === 1)) return true;
    // The first quarter of a double turn is still the plan's own, whatever it brings up on the way.
    return this.status.back.length > 0 && doneOf(after, chunk) > doneOf(before, chunk);
  }

  /** Takes back the last turn by hand. */
  undo(): void {
    if (this.isOver) return;
    const { turning } = this.status;
    if (this.isFree) {
      const then = this.then;
      this.halt();
      then?.();
      this.halt();
      const made = this.made.pop();
      if (made) this.follow(wayBack(made));
      return;
    }
    if (turning && !turning.isByHand) return this.stepBack();
    this.halt();
    this.made.pop();
    const last = this.byHand.pop();
    if (!last) return this.stepBack();
    const move = wayBack(last.move);
    this.loose = last.loose;
    const { step, half } = this.status;
    this.spin(move, Math.min(this.outside.turnTime(), BY_HAND), {
      step: last.step, half: last.half, back: inverse(last.loose), fill: this.status.back.length || last.loose.length ? null : fillFrom(step, half, last.step, last.half),
      turning: { move, isForward: false, part: 'whole', isByHand: true },
    });
  }

  private follow(move: Move): void {
    const { step, half } = this.status;
    const place = this.placeOf(applyMove(this.state, move));
    const isIn = place !== null;
    if (isIn) this.loose = [];
    const { step: to, quarter } = place ?? { step, quarter: null };
    this.spin(move, Math.min(this.outside.turnTime(), BY_HAND), {
      step: to, half: quarter, back: isIn || this.isFree ? [] : inverse(this.loose), fill: isIn && !this.status.back.length ? fillFrom(step, half, to, quarter) : null,
      turning: { move, isForward: isIn && (to > step || quarter !== null), part: quarter ? 'first' : half ? 'second' : 'whole', isByHand: true },
    }, () => {
      // With a hint for one piece the plan may be about another one now, so it has to look again.
      const isElsewhere = this.status.help === 1 && this.hinted?.chunk.pieces[0] !== this.status.plan.chunks[this.status.at].pieces[0];
      if (this.isFree && (!isIn || (isElsewhere && this.isHintOver(planFor(this.state, this.status.plan.only))))) this.replanQuietly();
      else this.followed();
    });
  }

  /** Where in the chunk this position is, also in the middle of a double turn. */
  private placeOf(state: CubeState): { step: number; quarter: Move | null } | null {
    const { step } = this.status;
    // The nearest one, because an algorithm can come by the same position twice.
    const found = [...this.places.keys()].filter((k) => this.places[k] === state).toSorted((a, b) => Math.abs(a - step) - Math.abs(b - step) || b - a)[0];
    if (found !== undefined) return { step: found, quarter: null };
    for (const [k, move] of this.moves.entries()) {
      if (!isDouble(move) || (k !== step && !(k > step && this.moves.slice(step, k).every((m) => m[0] === 'y')))) continue;
      const quarter = [move[0], `${move[0]}'`].find((q) => applyMove(this.places[k], q) === state);
      if (quarter) return { step: k, quarter };
    }
    return null;
  }

  /** After a turn by hand it goes on by itself, so nobody has to let go of the cube. */
  private followed(): void {
    const { plan, at, step, back, half } = this.status;
    if (step < this.moves.length) return;
    if (back.length || half) {
      // They went on turning already: carry on from there.
      if (endsGroup(plan, at)) this.replan();
      return;
    }
    if (this.kind === 'case') return;
    if (this.isFree) return this.show(at + 1, 0, 0);
    if (at + 1 >= plan.chunks.length) return;
    if (!endsGroup(plan, at)) return this.goOnAfter();
    const isFromBelow = ['cross', 'corners'].includes(groupOf(plan.chunks[at]));
    this.wait(isFromBelow ? SHOWN.fromBelow : SHOWN.usual, () => this.goOnAfter());
  }

  /** A new plan from where the cube is now. As long as yellow isn't on top, that still comes first. */
  replan(isHeldSame = true): void {
    this.halt();
    const waits = isHeldSame && this.isHolding;
    this.status = { ...this.status, plan: waits ? planWithHold(this.state) : planFor(this.state, this.status.plan.only) };
    this.show(0, 0);
  }

  /** Someone does it their own way. Once the piece is where it belongs, the next one starts without help again. */
  private replanQuietly(): void {
    const plan = planFor(this.state, this.status.plan.only);
    this.status = { ...this.status, plan };
    this.show(0, 0, this.isHintOver(plan) ? 0 : this.status.help);
  }
  /** What the hint was about is done, when this is what's left. */
  private isHintOver(now: Plan): boolean {
    const { hinted } = this;
    if (!hinted || !now.chunks.length) return true;
    const { chunk, left } = hinted;
    if (chunk.step > 2) return isLessLeft(now, chunk, left);
    // The plan may need it again later, so only the cube itself says whether it's there.
    const pieces = piecesOf(this.state, HELD);
    return now.chunks[0].step >= chunk.step && isThere(pieces, pieceNamed(pieces, chunk.pieces[0]), chunk);
  }
  /** What the help is about, and how much there was left to do. On the way there other pieces may have to move, and then it isn't over yet. */
  private hinted: { chunk: Chunk; left: number } | null = null;
  private hint(): void {
    const { plan, at } = this.status;
    this.hinted = at < plan.chunks.length ? { chunk: plan.chunks[at], left: leftIn(plan, plan.chunks[at].step, at) } : null;
  }

  /** A chunk from its start, or the end. */
  goTo(at: number): void {
    this.halt();
    this.made = [];
    this.show(Math.max(0, Math.min(this.status.plan.chunks.length, at)), 0, this.status.help || 1);
    this.hint();
  }

  /** Clicking a turn goes there. Clicking the last one that was made takes it back. */
  clickTurn(number: number): void {
    if (this.isOver) return;
    this.halt();
    this.toPlan();
    const { step } = this.status;
    const to = Math.max(0, Math.min(this.moves.length, number === step ? number - 1 : number));
    if (to === step) return;
    const way = Math.sign(to - step);
    const time = () => Math.min(this.outside.turnTime(), LONGEST_JUMP / Math.abs(to - step));
    if (number !== step) this.update({ goal: number });
    const one = () => {
      const now = this.status.step;
      if (now === to) return this.update({ goal: null });
      const move = way > 0 ? this.moves[now] : wayBack(this.moves[now - 1]);
      this.before = { step: now, half: null };
      this.spin(move, time(), {
        step: now + way, half: null, fill: way > 0 ? { tile: now + 1, from: 0, to: 100 } : { tile: now, from: 100, to: 0 },
        turning: { move, isForward: way > 0, part: 'whole', isByHand: false },
      }, one);
    };
    one();
  }

  /** Whatever turns by itself ends at once. */
  halt(): void {
    this.waiting?.();
    this.waiting = null;
    this.then = null;
    if (this.status.isPlaying || this.status.goal !== null) this.update({ isPlaying: false, goal: null });
    this.outside.cube.finish();
    if (this.status.turning || this.status.isHeld || this.status.fill) this.update({ turning: null, isHeld: false, fill: null });
  }

  /** After halting, for example because someone leaves the page. */
  dispose(): void {
    this.halt();
    this.waiting?.();
  }

  // ----------------------------------------------------------------

  private forward(): void {
    const time = this.outside.turnTime();
    if (this.status.back.length) this.toPlan();
    const { step, half, isPlaying } = this.status;
    const move = this.moves[step];
    this.loose = [];
    this.byHand = [];
    this.made = [];
    const isFast = isPlaying && time < SLOW;
    const after = () => this.goOn();
    if (half) {
      this.spin(half, time, { step: step + 1, half: null, fill: { tile: step + 1, from: 50, to: 100 }, turning: { move: half, isForward: true, part: 'second', isByHand: false } }, after);
    } else if (isDouble(move) && !isFast) {
      const quarter = move[0];
      this.spin(quarter, time, { half: quarter, fill: { tile: step + 1, from: 0, to: 50 }, turning: { move: quarter, isForward: true, part: 'first', isByHand: false } }, after);
    } else {
      this.spin(move, time, { step: step + 1, fill: { tile: step + 1, from: 0, to: 100 }, turning: { move, isForward: true, part: 'whole', isByHand: false } }, after);
    }
  }

  private goOn(): void {
    const { isPlaying, step, half } = this.status;
    if (!isPlaying) return;
    if (step >= this.moves.length) return this.update({ isPlaying: false });
    const time = this.outside.turnTime();
    if (time < SLOW) this.forward();
    else this.wait(gapFor(time) + (isDouble(this.moves[step]) && !half ? BEFORE_DOUBLE : 0), () => this.forward());
  }

  /** Back into the plan at once, wherever someone turned the cube. */
  private toPlan(): void {
    if (this.status.back.length || this.status.half) this.show(this.status.at, this.status.step);
  }

  private show(at: number, step: number, help = this.status.help): void {
    const { plan } = this.status;
    this.places = at < plan.chunks.length ? placesIn(plan, at) : [plan.starts[at]];
    this.loose = [];
    this.byHand = [];
    this.state = this.places[step];
    this.outside.cube.setState(this.state);
    this.update({ at, step, help, half: null, back: [], goal: null, turning: null, fill: null, isHeld: false });
  }

  private spin(move: Move, time: number, change: Partial<GuideStatus>, then: (() => void) | null = null): void {
    this.state = applyMove(this.state, move);
    this.then = then;
    this.update(change);
    this.outside.cube.turn(move, time, () => this.ended());
  }

  private ended(): void {
    const { then } = this;
    this.then = null;
    if (!this.status.turning) return;
    this.update({ turning: null, fill: null });
    const { plan, at, step, back, half } = this.status;
    then?.();
    // Nobody has to press anything for the end.
    if (this.status.at === at && this.status.plan === plan && this.kind !== 'case' && at === plan.chunks.length - 1 && step >= this.moves.length && !back.length && !half && !this.status.isPlaying) this.wait(LAST_MOMENT, () => this.show(at + 1, 0));
  }

  private wait(ms: number, work: () => void): void {
    this.waiting?.();
    this.waiting = this.outside.later(ms, () => {
      this.waiting = null;
      work();
    });
  }

  private update(change: Partial<GuideStatus>): void {
    this.status = { ...this.status, ...change };
    this.outside.changed(this.status);
  }

  /** Only for tests: where the cube really has to be. */
  get position(): CubeState {
    return this.state;
  }
}

const isWhiteUp = (edge: Piece) => stickerOf(edge, 'White') !== undefined && isSame(stickerOf(edge, 'White')!.side, SIDES.U);
/** The piece is where this chunk wants it. For the daisy that's on top, but one that is at home already is just as good. */
const isThere = (pieces: Pieces, piece: Piece, chunk: Chunk) => isHome(pieces, piece) || (groupOf(chunk) === 'daisy' && isWhiteUp(piece));
/** How many pieces of one of the steps 1 to 3 are done. For the daisy an edge that waits on top is, but for the cross only one at home. */
const doneOf = (pieces: Pieces, chunk: Chunk): number =>
  (chunk.step === 1 ? cornersOf(pieces).filter((c) => has(c, 'White')) : edgesOf(pieces).filter((e) => (chunk.step ? !has(e, 'White') && !has(e, 'Yellow') : has(e, 'White'))))
    .filter((p) => isThere(pieces, p, chunk)).length;
/** How much of a step is left to do, from one of its chunks on. */
const leftIn = ({ chunks }: Plan, step: number, from = 0) => chunks.slice(from).filter((c) => c.step === step).length;
/**
 * In steps 4 to 7: everything before this step is done, and less of it is left than when this chunk began. What comes after the step doesn't
 * count, because that changes by chance.
 */
const isLessLeft = (now: Plan, { step }: Chunk, left: number) => leftIn(now, step) < left && (!now.chunks.length || now.chunks[0].step >= step);

/** The end of a part, once nothing turns any more. */
export function isPartDone({ plan, at, step, back, half, turning, isPlaying, help }: GuideStatus): boolean {
  return help === 2 && at < plan.chunks.length && endsGroup(plan, at) && step >= plan.chunks[at].moves.length && !turning && !isPlaying && !back.length && !half;
}

/** Which tile a turn fills or empties. Half of a tile is one of two quarters. */
function fillFrom(step: number, half: Move | null, toStep: number, toHalf: Move | null): Fill | null {
  const [from, to] = [step * 100 + (half ? 50 : 0), toStep * 100 + (toHalf ? 50 : 0)];
  // More than one tile means that it got to another place.
  if (from === to || Math.abs(to - from) > 100) return null;
  const tile = Math.floor(Math.min(from, to) / 100) + 1;
  return { tile, from: from - (tile - 1) * 100, to: to - (tile - 1) * 100 };
}
