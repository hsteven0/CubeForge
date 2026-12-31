// What a smart cube does on a page with a scramble: turning the scramble, starting and stopping the timer, and
// remembering the solve. It knows nothing about the page itself.

import { applyMoves, type CubeState, SOLVED } from '../cube/cube.ts';
import type { Move } from '../cube/notation.ts';
import { combine, inverseOf, type Pieces, toPieces, toState } from '../cube/pieces.ts';
import type { Rotation } from '../cube3d/camera.ts';
import { average } from './breakdown/rotations.ts';
import { SolveClock } from './clock.ts';
import type { Recording } from './recording.ts';
import { holdFor } from './hold.ts';
import { type Held, HoldFinder, type HoldStage } from './HoldFinder.ts';
import { ScrambleGuide } from './ScrambleGuide.ts';
import type { CubeJump, CubeTurn, SmartCube } from './SmartCube.ts';

export interface Target {
  /** The scramble from solved, and where it leads. */
  moves: readonly Move[];
  state: CubeState;
  isDone: (state: CubeState) => boolean;
}

export interface FollowStatus {
  /** off: no cube. making: working out a scramble from how the cube is now. over: just solved. */
  mode: 'off' | 'making' | 'scramble' | 'ready' | 'solving' | 'over';
  /** The scramble to turn, which starts from how the cube was. */
  moves: readonly Move[];
  tiles: readonly ('done' | 'now' | 'half' | '')[];
  /** The move that was done last, or -1. */
  last: number;
  back: readonly Move[];
  /** The cube wasn't solved, so this scramble isn't the usual one. */
  isRoute: boolean;
  /** The case is on screen and the real cube stays as it is. */
  skipped: boolean;
  /** What is known about how the cube is held, while a scramble may be turned in any way. */
  hold: HoldStage | null;
  /** The colors on top and in front, once only one way is left. */
  held: Held | null;
}

/** How a solve ended. Times are in ms. */
export interface Finish {
  /** When, on this PC's clock. */
  at: number;
  /** By the cube's own clock, when it both started and ended with a turn whose time is known. */
  time: number | null;
  /** The last turn got lost on the way, so the end is a little later than it was. */
  isLate: boolean;
}

interface Events {
  changed: () => void;
  /** Asks whether a turn starts the solve now. */
  mayStart: () => boolean;
  started: (at: number) => void;
  finished: (finish: Finish) => void;
  /** A turn to show, or a whole new position. */
  show: (state: CubeState, move: Move | null) => void;
}

/** Works out a scramble from one position to another. */
export type FindRoute = (from: Pieces, target: Target) => Promise<Move[]>;

/** With more turns to take back than this, a new scramble from here is quicker. */
const LOST = 8;
/** This many of the last turns of a scramble tell how the cube is held. */
const POSES = 8;
const OFF: FollowStatus = { mode: 'off', moves: [], tiles: [], last: -1, back: [], isRoute: false, skipped: false, hold: null, held: null };
const NOTHING: Pieces = toPieces(SOLVED);
const STRAIGHT: Rotation = { w: 1, x: 0, y: 0, z: 0 };

export class Following {
  private readonly cube: SmartCube;
  private readonly findRoute: FindRoute;
  private readonly events: Events;
  private readonly stops: (() => void)[];
  private target: Target | null = null;
  private skip = false;
  private guide: ScrambleGuide | null = null;
  /** The cube may be held in any way, and this finds out which one. */
  private any = false;
  private finder: HoldFinder | null = null;
  private hold: HoldStage | null = null;
  /** The hold changes because of the turns, and not because someone chose other colors. */
  private isFinding = false;
  /**
   * The scramble that really leads to where the cube is, when that isn't the one on screen: it wasn't solved at the start, and held in
   * another way. Null otherwise.
   */
  scrambled: readonly Move[] | null = null;
  private round = 0;
  /** Put in front of the cube's position to get the one on screen. Only differs with a skipped scramble. */
  private base: Pieces = NOTHING;
  private recording: Recording | null = null;
  /** How the cube was held at the last turns of the scramble. The letters only fit when it is held as asked. */
  private poses: Rotation[] = [];
  private startedAt = 0;
  private clock = new SolveClock(0, null);
  /** Whether the solve started with a turn whose time is known. */
  private isExact = false;
  status: FollowStatus = OFF;

  constructor(cube: SmartCube, findRoute: FindRoute, events: Events) {
    this.cube = cube;
    this.findRoute = findRoute;
    this.events = events;
    let connected = cube.status.phase === 'connected';
    this.stops = [
      cube.on('turn', (turn) => this.onTurn(turn)),
      cube.on('jump', (jump) => this.onJump(jump)),
      cube.on('sample', (rotation, at) => this.recording?.held.push({ ...rotation, time: Math.max(0, at - this.startedAt) })),
      cube.subscribe(() => {
        const now = cube.status.phase === 'connected';
        if (connected && !now && this.status.mode !== 'solving') this.set(OFF);
        connected = now;
      }),
    ];
  }

  stop(): void {
    this.round++;
    this.stops.forEach((s) => s());
  }

  /** The position on screen, or null when the page should show its own. */
  get shown(): CubeState | null {
    const real = this.cube.position;
    return real === null || this.status.mode === 'off' ? null : this.base === NOTHING ? real : toState(combine(this.base, toPieces(real)));
  }

  /** What to scramble to now. With `skip` the case just appears on screen. With `any` the cube can be held in any way. */
  aim(target: Target | null, skip: boolean, any = false): void {
    this.target = target;
    this.skip = skip;
    this.any = any && !skip;
    this.recording = null;
    this.restart();
  }

  private restart(): void {
    const round = ++this.round;
    this.poses = [];
    this.guide = this.finder = this.hold = null;
    this.scrambled = null;
    this.base = NOTHING;
    const { target } = this;
    const now = this.cube.position;
    if (now === null || !target) {
      this.set(OFF);
      return;
    }
    if (this.skip) {
      this.pin();
      this.set({ ...OFF, mode: 'ready', skipped: true });
    } else if (now === target.state) this.guideAlong(new ScrambleGuide(target.moves, true), target.moves, false);
    else if (now === SOLVED) this.guideAlong(new ScrambleGuide(target.moves), target.moves, false);
    else {
      this.set({ ...OFF, mode: 'making', isRoute: true });
      this.findRoute(toPieces(now), target).then((moves) => {
        if (round !== this.round) return;
        // Turned in the meantime. Then it has to be worked out again.
        if (this.cube.position !== now) this.restart();
        else this.guideAlong(new ScrambleGuide(moves), moves, true);
      }, () => {
        if (round === this.round) setTimeout(() => { if (round === this.round) this.restart(); }, 1000);
      });
    }
    const { shown } = this;
    if (shown) this.events.show(shown, null);
  }

  private guideAlong(guide: ScrambleGuide, moves: readonly Move[], isRoute: boolean): void {
    this.guide = guide;
    if (this.any && !guide.status.finished) {
      this.finder = new HoldFinder(moves, this.cube.colors, () => this.cube.seenHold);
      this.guide = this.finder.guide;
      this.hold = this.finder.stage;
    }
    const { tiles, last, back, finished } = guide.status;
    this.set({ mode: finished ? 'ready' : 'scramble', moves, tiles, last, back, isRoute, skipped: false, ...this.known });
  }

  /** What the page may say about how the cube is held. */
  private get known(): Pick<FollowStatus, 'hold' | 'held'> {
    return { hold: this.hold, held: this.hold === 'found' ? this.cube.colors : null };
  }

  /** Makes the case appear on screen, however the real cube is now. */
  private pin(): void {
    this.base = combine(toPieces(this.target!.state), inverseOf(toPieces(this.cube.position!)));
  }

  /** The solve starts now, without a turn. */
  begin(at: number): void {
    if (this.status.mode !== 'ready') return;
    this.record(at, null);
  }

  /** It was scrambled before, and someone turned on from there. So the scramble isn't asked for again. */
  resume(): void {
    if (!this.target || this.cube.position === null) return;
    this.round++;
    this.guide = new ScrambleGuide(this.target.moves, true);
    this.finder = this.hold = null;
    this.base = NOTHING;
    this.status = { ...OFF, moves: this.target.moves, tiles: this.guide.status.tiles };
    this.record(this.cube.now(), null);
  }

  /** The timer was stopped by hand, or someone gave up. */
  end(): void {
    if (this.status.mode === 'solving') this.set({ ...this.status, mode: 'over' });
  }

  /** The recording of the solve that just ended. */
  takeRecording(): Recording | null {
    const { recording } = this;
    this.recording = null;
    return recording;
  }

  private record(at: number, on: number | null): void {
    this.startedAt = at;
    this.clock = new SolveClock(at, on);
    this.isExact = on !== null;
    const { top, front } = this.cube.colors;
    const rotation = this.cube.rotation();
    this.recording = { top, front, start: this.shown!, moves: [], held: rotation ? [{ ...rotation, time: 0 }] : [], asAsked: average(this.poses), incomplete: false };
    this.set({ ...this.status, mode: 'solving' });
  }

  private onTurn(turn: CubeTurn): void {
    const { mode } = this.status;
    if (mode === 'solving') {
      this.follow(turn);
      return;
    }
    if (mode === 'ready' && this.events.mayStart()) {
      // From before this turn.
      const start = this.beforeTurn(turn.move);
      this.record(turn.at, turn.cubeTime);
      this.recording!.start = start;
      this.events.started(turn.at);
      this.follow(turn);
      return;
    }
    if (this.status.skipped && mode === 'ready') {
      this.pin(); // Turns before the start don't count, so the case stays as it is.
      return;
    }
    // After the last move, a turn too many is a wrong turn as well.
    if (this.guide && (mode === 'scramble' || mode === 'ready')) {
      let { move } = turn;
      if (!this.finder) this.guide.turn(move);
      else if (this.find(this.finder, turn.own)) {
        // Nothing on screen says so. The turn goes on as if it had been held like that all the time.
        const { top, front } = this.cube.colors;
        move = holdFor(top, front).move(turn.own);
        this.events.show(this.beforeTurn(move), null);
      }
      // There is more than one way to get somewhere.
      if (this.cube.position === this.target!.state && !this.guide.status.finished) {
        this.guide = new ScrambleGuide(this.status.moves, true);
        this.finder = null;
        if (this.hold !== 'found') this.hold = null;
      }
      const { tiles, last, back, finished } = this.guide.status;
      const rotation = back.length ? null : this.cube.rotation();
      if (rotation) this.poses = [...this.poses, rotation].slice(-POSES);
      if (back.length > LOST) this.restart();
      else {
        this.set({ ...this.status, mode: finished ? 'ready' : 'scramble', tiles, last, back, ...this.known });
        if (finished && mode === 'scramble') this.lineUp();
      }
      if (this.shown) this.events.show(this.shown, move);
      return;
    }
    const { shown } = this;
    if (shown) this.events.show(shown, turn.move);
  }

  /** Tells the finder about a turn. Returns whether another way to hold the cube is on screen now. */
  private find(finder: HoldFinder, own: Move): boolean {
    const isOther = finder.turn(own);
    this.guide = finder.guide;
    if (isOther) {
      this.isFinding = true;
      this.cube.setHold(finder.held.top, finder.held.front);
      this.isFinding = false;
      this.poses = [];
    }
    if (finder.stage === 'found' && this.hold !== 'found' && this.cube.trustTurns()) this.poses = [];
    this.hold = finder.stage;
    return isOther;
  }

  /** At the end of a scramble it's certain how the cube is held, so the one on screen lines up with it. */
  private lineUp(): void {
    if (!this.hold) return;
    this.cube.recenter(average(this.poses));
    if (this.poses.length) this.poses = [STRAIGHT];
    const state = this.cube.position!;
    if (state === this.target!.state) return;
    const { round } = this;
    void this.findRoute(NOTHING, { ...this.target!, moves: [], state }).then((moves) => { if (round === this.round) this.scrambled = moves; }, () => {});
  }

  private beforeTurn(move: Move): CubeState {
    const undo = move.endsWith("'") ? move[0] : `${move}'`;
    return applyMoves(this.shown!, [undo]);
  }

  private follow(turn: CubeTurn): void {
    const { cubeTime, at, recovered, move } = turn;
    const time = cubeTime === null ? null : this.clock.since(cubeTime, at);
    this.recording!.moves.push({ move, time, recovered });
    const { shown } = this;
    if (!shown) return;
    this.events.show(shown, move);
    if (this.target!.isDone(shown)) this.finish({ at, time: this.isExact ? time : null, isLate: cubeTime === null });
  }

  private finish(finish: Finish): void {
    this.set({ ...this.status, mode: 'over' });
    this.events.finished(finish);
  }

  private onJump({ state, lostTurns, reason }: CubeJump): void {
    if (this.isFinding) return;
    if (this.status.mode === 'solving') {
      if (reason === 'held') return;
      if (lostTurns) {
        this.recording!.incomplete = true;
        this.recording!.gap ??= this.recording!.moves.length;
      }
      const { shown } = this;
      if (!shown) return;
      this.events.show(shown, null);
      if (lostTurns && this.target!.isDone(shown)) this.finish({ at: this.cube.now(), time: null, isLate: true });
      return;
    }
    if (this.status.mode === 'over') {
      this.events.show(this.shown ?? state, null);
      return;
    }
    this.restart();
  }

  private set(status: FollowStatus): void {
    this.status = status;
    this.events.changed();
  }
}
