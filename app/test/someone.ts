// Someone with a simulated smart cube who holds it in any way, and a page that follows it.
import { after } from 'node:test';
import type { Rotation } from '../src/cube3d/camera.ts';
import { applyMoves, type CubeState, SOLVED } from '../src/cube/cube.ts';
import type { Move } from '../src/cube/notation.ts';
import { FACE_TURNS, toPieces } from '../src/cube/pieces.ts';
import { fairPick, makeRoute } from '../src/scramble/makeScramble.ts';
import { type Finish, Following } from '../src/smart/Following.ts';
import { holdFor, multiply } from '../src/smart/hold.ts';
import { type Held, HOLDS } from '../src/smart/HoldFinder.ts';
import { SmartCube } from '../src/smart/SmartCube.ts';
import { FakeLink, seededRandom } from './fake-cube.ts';

export const nameOf = (h: Held) => `${h.top} ${h.front}`;
export const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
/** What the cube itself calls a move of someone who holds it like this, as quarter turns. A half turn goes either way. */
export const ownTurns = (held: Held, move: Move, random = () => 0): Move[] => {
  const wanted = move.replace("2'", '2');
  const own = FACE_TURNS.find((t) => holdFor(held.top, held.front).move(t) === wanted)!;
  return own.endsWith('2') ? Array<Move>(2).fill(random() < 0.5 ? own[0] : `${own[0]}'`) : [own];
};
export const undone = (own: Move) => (own.endsWith("'") ? own[0] : `${own}'`);
export const about = (axis: 0 | 1 | 2, degrees: number): Rotation => { const a = degrees * Math.PI / 360; const v = [0, 0, 0]; v[axis] = Math.sin(a); return { w: Math.cos(a), x: v[0], y: v[1], z: v[2] }; };
export const target = (moves: readonly Move[]) => ({ moves, state: applyMoves(SOLVED, moves), isDone: (s: CubeState) => s === SOLVED });

const people: SmartCube[] = [];
after(() => people.forEach((c) => c.disconnect()));

/** right, missing, still at the hold from before, somewhere else for every scramble, and turning away a bit with every turn. */
export const SENSORS = ['right', 'missing', 'stuck', 'wrong', 'drifting'] as const;
export type Sensor = (typeof SENSORS)[number];

export class Someone {
  /** Time only passes when they do something, so a second of turning takes no time here. */
  now = 1000;
  readonly link = new FakeLink(() => this.now + 5_000_000);
  readonly cube: SmartCube;
  readonly following: Following;
  readonly random: () => number;
  readonly finished: Finish[] = [];
  shown: CubeState = SOLVED;
  held: Held;
  /** What a sensor that is wrong believes. */
  private believed: Held;
  private readonly sensor: Sensor;
  /** The sensor has no idea where the screen is. */
  private readonly room: Rotation;
  private drift = 0;
  constructor(seed: number, held: Held, sensor: Sensor, startOnTurn = true) {
    this.random = seededRandom(seed);
    this.held = this.believed = held;
    this.sensor = sensor;
    this.room = about(1, 40 + seed * 7);
    this.cube = new SmartCube(this.link, { load: () => null, save: () => {} }, { nothingFound: 40, firstReport: 60, retry: 5, battery: 5000 }, () => this.now);
    people.push(this.cube);
    this.following = new Following(this.cube, async (from, goal) => makeRoute(from, toPieces(goal.state), 'any', fairPick, 0), {
      changed: () => {}, mayStart: () => startOnTurn, started: () => {}, finished: (f) => this.finished.push(f),
      show: (state, move) => { this.shown = move ? applyMoves(this.shown, [move]) : state; },
    });
  }
  async connect(): Promise<void> {
    await this.cube.look(); await tick(5);
    await this.cube.connect(this.cube.status.found[0]);
    this.look();
  }
  /** From now on they hold it like this. */
  hold(held: Held): void {
    this.believed = this.sensor === 'stuck' ? this.held : this.sensor === 'wrong' ? HOLDS[Math.floor(this.random() * 24)] : held;
    this.held = held;
  }
  /** What the sensor says about now: held a bit tilted, and never quite still. */
  look(): void {
    if (this.sensor === 'missing') return;
    const tilt = multiply(about(0, 18 + 6 * this.random()), about(2, 8 * (this.random() - 0.5)));
    this.link.hold(multiply(multiply(this.room, multiply(about(1, this.drift), tilt)), holdFor(this.believed.top, this.believed.front).axes));
    if (this.sensor === 'drifting') this.drift += 5;
  }
  /** One quarter turn by the cube's own name. */
  async turnOwn(own: Move): Promise<void> {
    this.now += 110; this.look(); this.now += 110; this.link.turn(own); await null;
  }
  async turn(moves: readonly Move[], each: () => void = () => {}): Promise<void> {
    for (const move of moves) for (const own of ownTurns(this.held, move, this.random)) { await this.turnOwn(own); each(); }
  }
}
