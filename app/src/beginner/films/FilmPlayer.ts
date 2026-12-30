// Plays a film: it knows the time, makes the turns, and says what belongs on screen. It draws nothing itself. Whoever shows it calls `tick` for
// every picture, so a film never waits for something else.

import { applyMoves, type CubeState, SOLVED } from '../../cube/cube.ts';
import type { Move } from '../../cube/notation.ts';
import type { PausingTurner } from '../../playback/Player.ts';
import { HELD } from '../plan.ts';
import { type Piece, piecesOf } from '../pieces.ts';
import { type Film, type Look, type Scene, timeOf } from './film.ts';

export interface FilmStatus {
  scene: number;
  isHeld: boolean;
  /** The last scene is over. */
  isOver: boolean;
  /** Which picture on the left, turn on the right and big turn it is now. */
  picture: number | null;
  hasList: boolean;
  /** How many of the turns to remember are done, and with `isNow` the next one is happening. */
  done: number;
  isNow: boolean;
  big: number | null;
}

interface Outside {
  cube: PausingTurner;
  changed: (status: FilmStatus) => void;
  /** A turn is over, in the middle of the picture that shows it. Whatever is drawn over the cube has to be up to date right now. */
  ended: () => void;
  /** Nothing moves: each scene only shows how it ends. */
  isStill?: boolean;
}

/** After a break, like in a window that was hidden, a film goes on where it was. In seconds. */
const LONGEST_STEP = 0.1;
/** So long before a turn its arrow of glass appears, in seconds. */
const ARROW_BEFORE = 0.95;

const softly = (t: number) => t * t * (3 - 2 * t);
const within = (v: number) => Math.max(0, Math.min(1, v));

export class FilmPlayer {
  readonly film: Film;
  /** The cube at the beginning of each scene, and at the end of the last one. */
  readonly starts: readonly CubeState[];
  private readonly outside: Outside;
  status: FilmStatus = { scene: 0, isHeld: false, isOver: false, picture: null, hasList: false, done: 0, isNow: false, big: null };
  /** In the scene, in seconds. */
  time = 0;
  /** So many of its turns have begun. */
  made = 0;
  /** The one on screen right now. */
  turning: Move | null = null;
  private position: CubeState = SOLVED;
  private pieces: { of: CubeState; list: readonly Piece[] } | null = null;

  constructor(film: Film, outside: Outside) {
    this.film = film;
    this.outside = outside;
    const starts = [applyMoves(SOLVED, film.setup)];
    for (const { turns = [] } of film.scenes) starts.push(applyMoves(starts.at(-1)!, turns.map(([, move]) => move)));
    this.starts = starts;
    this.go(0);
  }

  get scene(): Scene {
    return this.film.scenes[this.status.scene];
  }
  /** The pieces, without the turn on screen. */
  get now(): readonly Piece[] {
    if (this.pieces?.of !== this.position) this.pieces = { of: this.position, list: piecesOf(this.position, HELD) };
    return this.pieces.list;
  }
  /** How much of the scene has passed, from 0 to 1. */
  get part(): number {
    return this.outside.isStill ? 1 : within(this.time / this.scene.lasts);
  }

  /** Any scene, with exactly the cube it starts with. */
  go(scene: number): void {
    const { film: { scenes }, outside: { cube, isStill } } = this;
    if (!scenes[scene]) return;
    const { turns = [], lines, frame, lasts } = scenes[scene];
    this.turning = null;
    this.position = this.starts[isStill ? scene + 1 : scene];
    this.made = isStill ? turns.length : 0;
    // At its end, but before the marks disappear.
    this.time = isStill ? Math.min(lasts - 0.35, ...(lines ? [lines.to - 0.6] : []), ...(frame ? [frame.to - 0.01] : [])) : 0;
    cube.setState(this.position);
    this.update({ scene, isHeld: false, isOver: isStill === true && scene === scenes.length - 1 });
  }

  togglePlay(): void {
    if (this.outside.isStill || this.status.isOver) return;
    const isHeld = !this.status.isHeld;
    // Also in the middle of a turn.
    if (this.turning) {
      if (isHeld) this.outside.cube.hold();
      else this.outside.cube.resume();
    }
    this.update({ isHeld });
  }

  /** So many seconds later. */
  tick(seconds: number): void {
    const { status: { isHeld, isOver, scene }, film: { scenes } } = this;
    if (isHeld || isOver || this.outside.isStill) return;
    this.time += Math.min(LONGEST_STEP, seconds);
    const { turns = [], lasts } = this.scene;
    // One after another, also after a picture that took long.
    while (!this.turning && this.made < turns.length && this.time >= turns[this.made][0]) this.turn(turns[this.made++]);
    if (this.time >= lasts && !this.turning && this.made === turns.length) {
      if (scene < scenes.length - 1) this.go(scene + 1);
      else this.update({ isOver: true });
    } else this.update({});
  }

  private turn(next: NonNullable<Scene['turns']>[number]): void {
    const [, move] = next;
    this.turning = move;
    this.outside.cube.turn(move, timeOf(this.scene, next), () => {
      this.position = applyMoves(this.position, [move]);
      this.turning = null;
      this.update({});
      this.outside.ended();
    });
  }

  /** Where to look from now. */
  get look(): Look {
    const { scene: { camera }, time } = this;
    if (this.outside.isStill) return camera.at(-1)!;
    let i = 0;
    while (i < camera.length - 2 && time > camera[i + 1][0]) i++;
    const [from, to] = [camera[i], camera[i + 1]];
    const part = softly(within((time - from[0]) / (to[0] - from[0])));
    const at = (k: number) => from[k] + (to[k] - from[k]) * part;
    return [time, at(1), at(2), at(3)];
  }

  /** The place in the list of the arrow of glass that says what comes next, or of the turn. */
  get arrowFor(): { move: Move; isGoing: boolean; drawn: number } | null {
    const { scene: { arrow, turns = [] }, made, time, turning } = this;
    if (arrow !== 'glass') return null;
    if (turning) return { move: turning, isGoing: true, drawn: 1 };
    const next = turns[made];
    const left = next ? next[0] - time : Infinity;
    return left < ARROW_BEFORE ? { move: next[1], isGoing: false, drawn: 0.5 - 0.5 * Math.cos(Math.PI * within(1 - (left - 0.1) / (ARROW_BEFORE - 0.1))) } : null;
  }

  private update(change: Partial<FilmStatus>): void {
    const next: FilmStatus = { ...this.status, ...change };
    const { film: { list, scenes }, time, made, turning } = this;
    const { pictures, listFrom, turns = [], big } = scenes[next.scene];
    const latest = (all: readonly number[]) => all.findLastIndex((from) => time >= from);
    next.picture = pictures ? pictures[latest(pictures.map(([from]) => from))]?.[1] ?? null : null;
    next.big = big ? latest(big.map((b) => b.from)) : null;
    if (next.big === -1) next.big = null;
    next.hasList = listFrom !== undefined && time >= listFrom;
    // The list only follows when these are the turns that happen.
    const isListed = next.hasList && turns.length === list?.moves.length && made <= turns.length;
    const last = turns[made - 1];
    if (isListed && !turning && this.arrowFor) [next.done, next.isNow] = [made, true];
    else if (isListed && last && (made < turns.length || turning || time < last[0] + (last[2] ?? 0) / 1000)) [next.done, next.isNow] = [made - 1, true];
    else [next.done, next.isNow] = [0, false];
    const isSame = (Object.keys(next) as (keyof FilmStatus)[]).every((key) => next[key] === this.status[key]);
    this.status = next;
    if (!isSame) this.outside.changed(next);
  }
}
