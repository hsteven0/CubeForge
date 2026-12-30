// Someone with a simulated smart cube who solves it with a guide, and the page that follows it.
import assert from 'node:assert/strict';
import { after } from 'node:test';
import { Guide, type GuideStatus, type Kind } from '../src/beginner/Guide.ts';
import type { Chunk } from '../src/beginner/chunk.ts';
import { groupOf, HELD, type Plan, planFor } from '../src/beginner/plan.ts';
import type { Color } from '../src/cube/colors.ts';
import { applyMove, applyMoves, type CubeState, ROTATIONS, SOLVED } from '../src/cube/cube.ts';
import { PLACES } from '../src/cube/geometry.ts';
import type { Move } from '../src/cube/notation.ts';
import type { PausingTurner } from '../src/playback/Player.ts';
import { colorTurn, realState, watchHold } from '../src/smart/beginner.ts';
import { SmartCube } from '../src/smart/SmartCube.ts';
import { watchWholeTurns } from '../src/smart/WholeTurns.ts';
import { FakeLink, seededRandom } from './fake-cube.ts';

export const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
/** Another set of cubes with SEED=… */
export const random = seededRandom(Number(process.env.SEED ?? 77));
export const pick = <T>(from: readonly T[]): T => from[Math.floor(random() * from.length)];
const people: SmartCube[] = [];
after(() => people.forEach((c) => c.disconnect()));

/** Turns end only when the next one comes, or when the test says so. */
class SlowCube implements PausingTurner {
  state = '';
  private running: { move: Move; done: () => void } | null = null;
  setState(state: CubeState) { this.running = null; this.state = state; }
  turn(move: Move, _: number, done: () => void) { this.finish(); this.running = { move, done }; }
  finish() { const r = this.running; this.running = null; if (r) { this.state = applyMove(this.state, r.move); r.done(); } }
  hold() { return false; }
  resume() {}
  reverse() {}
}

/** Someone who turns a real cube, and the page that follows it. How they hold it, and what the settings say, doesn't matter. */
export async function connected(top: Color, front: Color) {
  const link = new FakeLink();
  const cube = new SmartCube(link, { load: () => null, save: () => {} }, { nothingFound: 40, firstReport: 60, retry: 3, battery: 5000 });
  people.push(cube);
  cube.setHold(top, front);
  await cube.connect({ address: FakeLink.ADDRESS, name: 'GAN i4' });
  assert.equal(cube.status.phase, 'connected');
  return { link, cube };
}
/** The cube's own name for a turn that is called this while yellow is on top and green in front. */
export const OWN = ['U', 'R', 'F', 'D', 'L', 'B'].flatMap((f) => [f, `${f}'`]);
export const ownName = (move: Move) => OWN.find((o) => colorTurn(o) === move)!;

export function follow(cube: SmartCube, plan: Plan, kind: Kind = 'guide') {
  const screen = new SlowCube();
  let later: (() => void) | null = null;
  let status!: GuideStatus;
  const guide = new Guide(plan, { cube: screen, turnTime: () => 1000, changed: (s) => { status = s; }, later: (_, work) => { later = work; return () => { later = null; }; } }, { kind });
  const news: boolean[] = [];
  cube.on('turn', ({ own }) => guide.turnColor(colorTurn(own)));
  cube.on('jump', () => news.push(guide.meet(realState(cube)!)));
  watchWholeTurns(cube, () => guide);
  watchHold(cube, () => guide);
  const straight = (s: CubeState) => ROTATIONS.map((r) => applyMoves(s, r)).find((x) => x[4] === 'U' && x[22] === 'F');
  return {
    guide, screen, news, get status() { return status; },
    settle: () => {
      for (let i = 0; i < 5; i++) screen.finish();
      assert.equal(screen.state, guide.position);
      assert.equal(straight(screen.state), realState(cube), 'the screen has the same state as the cube');
    },
    get isWaiting() { return later !== null; },
    pass: () => { const work = later; later = null; work?.(); },
  };
}
export const CENTERS = [4, 13, 22, 31, 40, 49];
/** The next turns of a plan by the colors of the sides, without turning the whole cube. */
export function nextTurns(guide: Guide, count: number): Move[] {
  const { plan, at, step, half } = guide.status;
  let state = guide.position;
  const turns: Move[] = [];
  let first = true;
  for (let k = at; k < plan.chunks.length && turns.length < count; k++) for (const move of plan.chunks[k].moves.slice(k === at ? step : 0)) {
    const isHalf = first && half;
    first = false;
    if (move[0] !== 'y') {
      const color = state[CENTERS['URFDLB'.indexOf(move[0])]];
      if (isHalf) turns.push(color + half.slice(1));
      else if (move.includes('2')) { const way = pick(['', "'"]); turns.push(color + way, color + way); } else turns.push(color + move.slice(1));
    }
    state = applyMove(state, isHalf ? half : move);
    if (turns.length >= count) break;
  }
  return turns;
}

/** Whether the first steps are done, looking only at the stickers. The sides are in the order of FACES, with yellow on top. */
export function isDoneUpTo(state: CubeState, step: number): boolean {
  const sides = [9, 18, 36, 45];
  const right = (at: number, places: readonly number[]) => places.every((i) => state[at + i] === state[at + 4]);
  const steps = [
    () => right(27, [1, 3, 5, 7]) && sides.every((s) => right(s, [7])), () => right(27, [0, 2, 6, 8]) && sides.every((s) => right(s, [6, 8])),
    () => sides.every((s) => right(s, [3, 5])), () => right(0, [1, 3, 5, 7]), () => right(0, [0, 2, 6, 8]), () => sides.every((s) => right(s, [0, 2])), () => sides.every((s) => right(s, [1])),
  ];
  return steps.slice(0, step + 1).every((isDone) => isDone());
}

/** All quarter turns that solve a position, by color, or only up to a step. */
export function solutionOf(start: CubeState, only?: number): Move[] {
  const plan = planFor(start, only);
  const solution: Move[] = [];
  plan.chunks.forEach((chunk, k) => {
    let state = plan.starts[k];
    for (const move of chunk.moves) {
      if (move[0] !== 'y') { const color = state[CENTERS['URFDLB'.indexOf(move[0])]]; solution.push(...(move.includes('2') ? [color, color] : [color + move.slice(1)])); }
      state = applyMove(state, move);
    }
  });
  return solution;
}

// What is done, looking only at the stickers, so without the pieces of the app. Yellow is on top, so its letter is U and the one of white is D.
const CENTER = (place: number) => Math.floor(place / 9) * 9 + 4;
/** The places of the stickers of every edge and corner. */
const SPOTS = [...Map.groupBy(PLACES.map((_, i) => i), (i) => PLACES[i].cubie.join()).values()].filter((spot) => spot.length > 1);
const lettersAt = (state: CubeState, spot: readonly number[]) => spot.map((i) => state[i]).toSorted().join('');
const spotOf = (state: CubeState, letters: string) => SPOTS.find((spot) => lettersAt(state, spot) === letters)!;
export const isHome = (state: CubeState, letters: string) => spotOf(state, letters).every((i) => state[i] === state[CENTER(i)]);
const isUp = (state: CubeState, letters: string) => letters.length === 2 && spotOf(state, letters).some((i) => i < 9 && state[i] === 'D');
const isOnTop = (state: CubeState, letters: string) => spotOf(state, letters).some((i) => i < 9);
const ALL = SPOTS.map((spot) => lettersAt(SOLVED, spot));
/** The pieces the first steps are about: the white edges, the white corners, and the edges in the middle. */
export const ABOUT = [ALL.filter((p) => p.length === 2 && p.includes('D')), ALL.filter((p) => p.length === 3 && p.includes('D')), ALL.filter((p) => p.length === 2 && !/[UD]/.test(p))];
const LETTER = Object.fromEntries(Object.entries(HELD).map(([letter, color]) => [color, letter]));
export const nameOf = (chunk: Chunk) => chunk.pieces[0].split(',').map((color) => LETTER[color]).toSorted().join('');

export const isPieceDone = (state: CubeState, chunk: Chunk) => {
  const name = nameOf(chunk);
  return isHome(state, name) || (groupOf(chunk) === 'daisy' && isUp(state, name)) || (chunk.part === 'out' && isOnTop(state, name));
};
/** The pieces that were finished when the chunk began and aren't any more. */
export const lost = (start: CubeState, state: CubeState, chunk: Chunk) => ABOUT.slice(0, chunk.step + 1).flat().filter((p) => {
  const isDaisy = groupOf(chunk) === 'daisy';
  if (isHome(start, p)) return !isHome(state, p) && !(isDaisy && isUp(state, p));
  return chunk.step === 0 && isUp(start, p) && !isUp(state, p) && !isHome(state, p);
});
/** How many pieces of this step are done. For the daisy, an edge that waits on top counts too. */
const doneIn = (state: CubeState, chunk: Chunk) => ABOUT[chunk.step].filter((p) => isHome(state, p) || (groupOf(chunk) === 'daisy' && isUp(state, p))).length;
/** What the app has to say about a cube that left the plan. `isHalf` in the middle of a double turn of the plan. */
export function isAccepted({ chunks, starts }: Plan, at: number, state: CubeState, isHalf = false): boolean {
  const [start, chunk] = [starts[at], chunks[at]];
  if (isDoneUpTo(state, chunk.step)) return true;
  if (chunk.step < 3) return (!chunk.step || isDoneUpTo(state, chunk.step - 1)) && (isPieceDone(state, chunk) || (!isHalf && doneIn(state, chunk) > doneIn(start, chunk)));
  // In the last steps only what's left in this step counts, and not what comes after it.
  const ofStep = (all: readonly Chunk[]) => all.filter((c) => c.step === chunk.step).length;
  return isDoneUpTo(state, chunk.step - 1) && ofStep(planFor(state).chunks) < ofStep(chunks.slice(at));
}
