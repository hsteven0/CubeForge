// The page about the turns: what each one is called and means, and a cube that shows them.

import { applyMove, type CubeState, SOLVED } from '../cube/cube.ts';
import { type Move, wayBack } from '../cube/notation.ts';
import type { Fill, PausingTurner } from '../playback/Player.ts';
import { gapFor, SLOW } from './Guide.ts';
import { sayMove } from './plan.ts';

/** Under the names of their sides. The last ones turn the whole cube. */
export const TURN_GROUPS = ([['R', 'Right'], ['L', 'Left'], ['U', 'Up'], ['D', 'Down'], ['F', 'Front'], ['B', 'Back'], ['y', 'Cube']] as const)
  .map(([letter, name]) => ({ name, moves: [letter, `${letter}'`, `${letter}2`] as readonly Move[] }));
export const ALL_TURNS = TURN_GROUPS.flatMap((g) => g.moves);

const isDouble = (move: Move) => move.includes('2');
const isBack = (move: Move) => move.endsWith("'");
/** From behind, left and right would be the wrong way round, so the back is told like a clock. */
export const sayTurn = (move: Move) => (move[0] === 'B' ? `Turn the back ${isDouble(move) ? 'twice' : isBack(move) ? 'counterclockwise' : 'clockwise'}` : sayMove(move));
/** Why it's called that. */
export function ruleFor(move: Move): string {
  if (move[0] === 'y') return isDouble(move) ? 'Half a turn of the whole cube. The back is in front then.' : `A small y is the whole cube, ${isBack(move) ? 'counter' : ''}clockwise if you look from above.`;
  return isDouble(move) ? 'The 2 means twice. It’s half a turn, so the direction doesn’t matter.'
    : isBack(move) ? 'The small line means counterclockwise, if you look straight at that side.' : 'A letter alone means clockwise, if you look straight at that side.';
}
/** From where a side can be seen while it turns. */
export function lookAt(move: Move): readonly [yaw: number, pitch: number] {
  const looks: Record<string, readonly [number, number]> = { L: [-45, 30], B: [135, 30], D: [45, -32], U: [45, 38] };
  return looks[move[0]] ?? [45, 30];
}

/** What Practice asks for. From the usual side, the back can't be told apart well enough. */
const ASKED = ['R', "R'", 'U', "U'", 'F', "F'", 'L', "L'", 'D', "D'", 'R2', 'U2', 'F2', 'y', "y'"];
/** Always another side than the last one. */
export function nextQuestion(last: Move | null, random = Math.random): Move {
  const others = ASKED.filter((m) => m[0] !== last?.[0]);
  return others[Math.floor(random() * others.length)];
}

export interface DemoStatus {
  /** The last turn, or null for the cube at the beginning. */
  move: Move | null;
  /** The arrow shows the way first. A double turn has two parts with an arrow each. */
  at: 'arrow' | 'turning' | 'between' | 'done';
  fill: Fill | null;
  /** The cube before the turn. */
  before: CubeState;
}
interface Outside {
  cube: PausingTurner;
  turnTime: () => number;
  changed: (status: DemoStatus) => void;
  later: (ms: number, work: () => void) => () => void;
}
/** So long the arrow is there before the turn, and so long it takes to take one back, in ms. */
const ARROW = 700;
const BACK = 260;

/** Shows one turn after another, each from wherever the cube is. Nothing gets lost when they come quickly. */
export class TurnDemo {
  private readonly outside: Outside;
  private waiting: (() => void) | null = null;
  /** Where the cube is once everything is done. */
  position: CubeState = SOLVED;
  status: DemoStatus = { move: null, at: 'done', fill: null, before: SOLVED };

  constructor(outside: Outside) {
    this.outside = outside;
    this.reset();
  }

  /** The solved cube, like at the beginning. */
  reset(): void {
    this.stop();
    this.position = SOLVED;
    this.outside.cube.setState(SOLVED);
    this.update({ move: null, at: 'done', fill: null, before: SOLVED });
  }

  /** The arrow, and then the turn. */
  show(move: Move): void {
    this.finish();
    this.begin(move);
  }

  /** The same one again: it's taken back quickly first. */
  again(): void {
    const { move, at, before } = this.status;
    if (!move) return;
    this.stop();
    const start = () => {
      this.position = before;
      this.outside.cube.setState(before);
      this.begin(move);
    };
    if (at !== 'done') return start();
    this.update({ at: 'arrow', fill: null });
    this.outside.cube.turn(wayBack(move), BACK, start);
  }

  /** Someone made it, with the mouse or on a real cube. */
  made(move: Move, time: number): void {
    this.finish();
    const before = this.position;
    this.position = applyMove(before, move);
    this.update({ move, at: 'turning', fill: { tile: numberOf(move), from: 0, to: 100 }, before });
    this.outside.cube.turn(move, time, () => this.update({ at: 'done', fill: null }));
  }

  /** Whatever is on its way is done at once. */
  finish(): void {
    if (this.status.at === 'done') return;
    this.stop();
    this.outside.cube.setState(this.position);
    this.update({ at: 'done', fill: null });
  }

  dispose(): void {
    this.stop();
  }

  private begin(move: Move): void {
    const before = this.position;
    this.position = applyMove(before, move);
    this.update({ move, at: 'arrow', fill: null, before });
    this.wait(ARROW, () => (isDouble(move) ? this.quarter(move, 0) : this.turn(move, 0, 100, () => this.update({ at: 'done', fill: null }))));
  }
  private quarter(move: Move, part: 0 | 1): void {
    this.turn(move[0], part * 50, part * 50 + 50, () => {
      if (part) return this.update({ at: 'done', fill: null });
      this.update({ at: 'between', fill: null });
      const time = this.outside.turnTime();
      if (time < SLOW) this.quarter(move, 1);
      else this.wait(gapFor(time), () => this.quarter(move, 1));
    });
  }
  private turn(quarter: Move, from: number, to: number, done: () => void): void {
    this.update({ at: 'turning', fill: { tile: numberOf(this.status.move!), from, to } });
    this.outside.cube.turn(quarter, this.outside.turnTime(), done);
  }

  private stop(): void {
    this.waiting?.();
    this.waiting = null;
  }
  private wait(ms: number, work: () => void): void {
    this.waiting = this.outside.later(ms, () => {
      this.waiting = null;
      work();
    });
  }
  private update(change: Partial<DemoStatus>): void {
    this.status = { ...this.status, ...change };
    this.outside.changed(this.status);
  }
}
/** Its place among all buttons, from 1. */
export const numberOf = (move: Move) => ALL_TURNS.indexOf(move) + 1;
