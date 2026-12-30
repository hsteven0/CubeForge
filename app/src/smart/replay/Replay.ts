// Plays a recorded solve: every turn at its real time, and the cube turning the way it was held. It draws nothing itself.

import type { Rotation } from '../../cube3d/camera.ts';
import { applyMove, type CubeState } from '../../cube/cube.ts';
import { type Move, wayBack } from '../../cube/notation.ts';
import { type Fill, NOT_PLAYING, type PlayerStatus, type Turner } from '../../playback/Player.ts';
import type { Breakdown } from '../breakdown/breakdown.ts';
import { goingIn, type PieceName, withCenters } from '../breakdown/goesIn.ts';
import { between, multiply, opposite } from '../hold.ts';
import type { Recording } from '../recording.ts';

export interface ReplayStatus extends PlayerStatus {
  /** Which card is lit. Null after the end. */
  card: number | null;
  /** The pieces that go in next, while they should glow. */
  glow: readonly PieceName[];
}

interface Cube extends Turner { setRotation(rotation: Rotation | null): void }

interface Outside {
  cube: Cube;
  /** How fast time goes, 1 for real time. */
  pace: () => number;
  /** How long a turn takes when going so many moves, in ms. */
  turnTime: (moves: number) => number;
  changed: (status: ReplayStatus) => void;
  /** The running time in ms. It changes with every picture, so it doesn't go through the status. */
  showTime: (time: number) => void;
}

/** A turn never takes longer than this on screen at normal speed, in ms, and leaves a little room before the next. */
const TURN = { longest: 160, shortest: 20, part: 0.8 };

const NOTHING: readonly PieceName[] = [];

export class Replay {
  private readonly outside: Outside;
  private readonly breakdown: Breakdown;
  private readonly held: Recording['held'];
  /** How it was held as asked, so that is straight on screen. */
  private readonly straight: Rotation | null;
  private readonly total: number;
  /** The position after each move. Turns of two opposite sides can be mixed, so a move isn't always done before the next one begins. */
  private readonly states: CubeState[] = [];
  /** Up to which quarter turn everything is done by then. */
  private readonly lastOf: number[] = [];
  /** How many moves are done at the end of each card. */
  private readonly doneBy: number[];
  private readonly withCenters = new Map<readonly PieceName[], readonly PieceName[]>();
  private jumpedTo: number | null = 0;
  /** How many quarter turns are done on screen, also with their movement. */
  private finished = 0;
  private frame = 0;
  status: ReplayStatus;

  constructor(recording: Recording, breakdown: Breakdown, total: number, outside: Outside) {
    this.outside = outside;
    this.breakdown = breakdown;
    this.total = total;
    this.held = recording.held;
    this.straight = recording.asAsked ?? recording.held[0] ?? null;
    let state = recording.start;
    for (let step = 0; step <= breakdown.moves; step++) {
      this.states.push(state = breakdown.quarters.reduce((s, q) => (q.number === step ? applyMove(s, q.move) : s), state));
      this.lastOf.push(breakdown.quarters.findLastIndex((q) => q.number <= step));
    }
    let done = 0;
    this.doneBy = breakdown.cards.map((c) => done += c.moves);
    this.status = { ...NOT_PLAYING, length: breakdown.moves, card: 0, glow: [] };
  }

  /** Shows the start, or wherever it is now. */
  show(): void {
    this.settle();
  }

  dispose(): void {
    cancelAnimationFrame(this.frame);
  }

  /** The real time after this many moves. */
  timeAt(step: number): number {
    return step <= 0 ? 0 : step >= this.status.length ? this.total : this.breakdown.quarters[this.lastOf[step]].time;
  }

  /** How the cube was held, with that much room between the samples filled in. */
  heldAt(time: number): Rotation | null {
    const { held, straight } = this;
    if (!straight || !held.length) return null;
    let i = held.findIndex((h) => h.time > time);
    if (i < 0) i = held.length;
    const [a, b] = [held[Math.max(0, i - 1)], held[Math.min(held.length - 1, i)]];
    const now = a === b ? a : between(a, b, Math.max(0, Math.min(1, (time - a.time) / (b.time - a.time || 1))));
    return multiply(opposite(straight), now);
  }

  togglePlay(): void {
    if (this.status.playing) {
      this.settle();
      return;
    }
    if (this.status.step >= this.status.length) this.rewind();
    this.play();
  }

  rewind(): void {
    this.jumpedTo = 0;
    this.go(0);
  }

  /** To the start of a card. There it stops, also when it was playing. */
  jumpTo(card: number): void {
    this.jumpedTo = card;
    this.go(card ? this.doneBy[card - 1] : 0);
  }

  stepBy(steps: number): void {
    this.settle();
    this.run(this.status.step + steps, null);
  }

  /** Clicking a move goes there. Clicking the current one undoes it. */
  clickMove(number: number): void {
    this.settle();
    if (number === this.status.step) this.run(number - 1, null);
    else this.run(number, number);
  }

  // ----------------------------------------------------------------

  /** Follows the recorded clock, so pauses and fast bursts look the way they were. */
  private play(): void {
    const { cube, pace, showTime } = this.outside;
    const { quarters } = this.breakdown;
    // Quarters that belong to a move that's done already are left out.
    const from = this.status.step;
    let next = quarters.findIndex((q) => q.number > from);
    if (next < 0) next = quarters.length;
    let time = this.timeAt(this.status.step);
    let last = performance.now();
    this.finished = next;
    this.update({ playing: true, goal: null, ...this.during(this.cardAt(time)) });
    const draw = () => {
      const now = performance.now();
      const speed = pace();
      time += (now - last) * speed;
      last = now;
      let { step } = this.status;
      let fill: Fill | undefined;
      while (next < quarters.length && quarters[next].time <= time) {
        if (quarters[next].number <= from) {
          next++;
          this.finished++;
          continue;
        }
        const gap = ((quarters[next + 1]?.time ?? quarters[next].time + 200) - quarters[next].time) / speed;
        const part = this.fillOf(next);
        cube.turn(quarters[next].move, Math.max(TURN.shortest, Math.min(gap * TURN.part, TURN.longest / speed)), () => {
          this.finished++;
          // Between the two turns of a double one, its tile stays half full.
          if (this.status.fill === part) this.update({ fill: part.to < 100 ? { ...part, from: part.to } : null });
        });
        fill = part;
        step = Math.max(step, quarters[next].number);
        next++;
      }
      cube.setRotation(this.heldAt(time));
      showTime(Math.min(time, this.total));
      const seen = this.during(this.cardAt(time));
      if (fill || step !== this.status.step || seen.card !== this.status.card || seen.glow !== this.status.glow) {
        this.jumpedTo = null;
        this.update({ step, ...seen, ...(fill && { fill }) });
      }
      // The last turn still gets its time on screen.
      if (time >= this.total + TURN.longest && next >= quarters.length) this.settle();
      else this.frame = requestAnimationFrame(draw);
    };
    draw();
  }

  /** What a quarter turn does with the tile of its move. */
  private fillOf(quarter: number): Fill {
    const { quarters } = this.breakdown;
    const { number } = quarters[quarter];
    const same = quarters.flatMap((q, i) => (q.number === number ? [i] : []));
    const done = same.indexOf(quarter);
    return { tile: number, from: (done / same.length) * 100, to: ((done + 1) / same.length) * 100 };
  }

  /** While playing, looking before a step already belongs to it. */
  private cardAt(time: number): number {
    const { cards } = this.breakdown;
    const at = cards.findIndex((c) => time < c.end - 1);
    return at < 0 ? cards.length - 1 : at;
  }

  private quartersBy(card: number): number {
    return card < 0 ? 0 : this.lastOf[this.doneBy[card]] + 1;
  }

  /** What is lit during a card. A step only ends when its last turn is done on screen, so until then the one before stays. */
  private during(card: number): Pick<ReplayStatus, 'card' | 'glow'> {
    while (card > 0 && this.finished < this.quartersBy(card - 1)) card--;
    return { card, glow: this.glowIn(card) };
  }

  private glowIn(card: number | null): readonly PieceName[] {
    const { glow } = this.breakdown;
    if (!glow || card === null) return NOTHING;
    const pieces = goingIn(glow, this.finished, this.quartersBy(card - 1), this.quartersBy(card));
    if (!pieces.length) return NOTHING;
    if (card) return pieces;
    // The same list every time, so nobody thinks that something changed.
    let all = this.withCenters.get(pieces);
    if (!all) this.withCenters.set(pieces, all = withCenters(pieces, glow.bottom));
    return all;
  }

  /** While it stands still, the card of the last move, or the one that was clicked. */
  private cardOf(step: number): number | null {
    const { jumpedTo, doneBy } = this;
    if (jumpedTo !== null && step === (jumpedTo ? doneBy[jumpedTo - 1] : 0)) return jumpedTo;
    return step >= this.status.length ? null : doneBy.findIndex((d) => step <= d && d > 0);
  }

  /** Stops, exactly after the last move. */
  private settle(): void {
    this.go(this.status.step);
  }

  private go(step: number): void {
    cancelAnimationFrame(this.frame);
    const { cube, showTime } = this.outside;
    cube.setState(this.states[step]);
    const time = this.timeAt(step);
    cube.setRotation(this.heldAt(time));
    showTime(time);
    this.finished = this.lastOf[step] + 1;
    const card = this.cardOf(step);
    this.update({ step, playing: false, goal: null, fill: null, card, glow: this.glowIn(card) });
  }

  /** Every move on the way, one after another, with the cube turning along. */
  private run(target: number, goal: number | null): void {
    const { cube, turnTime, showTime } = this.outside;
    const to = Math.max(0, Math.min(this.status.length, target));
    const way = Math.sign(to - this.status.step);
    if (!way) return;
    const duration = turnTime(Math.abs(to - this.status.step));
    const one = () => {
      const { step } = this.status;
      if (step === to) {
        this.settle();
        return;
      }
      const next = step + way;
      const move = this.wholeMove(Math.max(step, next));
      const [from, until] = [this.timeAt(step), this.timeAt(next)];
      // What is lit stays until the turn is done.
      this.finished = this.lastOf[step] + 1;
      const card = this.cardOf(step);
      this.jumpedTo = null;
      this.update({ step: next, playing: true, goal, fill: way > 0 ? { tile: next, from: 0, to: 100 } : { tile: step, from: 100, to: 0 }, card, glow: this.glowIn(card) });
      const began = performance.now();
      cube.turn(way > 0 ? move : wayBack(move), duration, () => {});
      const glide = () => {
        const part = duration > 0 ? Math.min(1, (performance.now() - began) / duration) : 1;
        const time = from + (until - from) * part;
        cube.setRotation(this.heldAt(time));
        showTime(time);
        if (part < 1) this.frame = requestAnimationFrame(glide);
        else one();
      };
      glide();
    };
    one();
  }

  /** A move as the cube itself names it, with both quarters of a half turn, in the direction it was turned. */
  private wholeMove(number: number): Move {
    const parts = this.breakdown.quarters.filter((q) => q.number === number);
    return parts.length > 1 ? `${parts[0].move[0]}2${parts[0].move.slice(1)}` : parts[0].move;
  }

  private update(change: Partial<ReplayStatus>): void {
    this.status = { ...this.status, ...change };
    this.outside.changed(this.status);
  }
}
