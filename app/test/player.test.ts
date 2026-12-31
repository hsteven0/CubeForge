import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyMove, applyMoves, SOLVED, startOf } from '../src/cube/cube.ts';
import { allSpots, builtIn } from '../src/cases/cases.ts';
import { FACES } from '../src/cube/geometry.ts';
import { parseAlgorithm, wayBack } from '../src/cube/notation.ts';
import { plainStep } from '../src/scramble/plainTurns.ts';
import { nextTile, NOT_PLAYING, type PausingTurner, Player, type PlayerStatus } from '../src/playback/Player.ts';

/** Turns end only when the test says so. */
class SlowCube implements PausingTurner {
  state = '';
  times: number[] = [];
  private running: { move: string; done: () => void } | null = null;
  setState(state: string) { this.running = null; this.state = state; }
  turn(move: string, time: number, done: () => void) {
    this.finish();
    this.times.push(time);
    if (time <= 0) { this.state = applyMove(this.state, move); done(); } else this.running = { move, done };
  }
  finish() {
    const r = this.running;
    this.running = null;
    if (r) { this.state = applyMove(this.state, r.move); r.done(); }
  }
  held = false;
  hold() { return this.held = !!this.running; }
  resume() { this.held = false; }
  reverse(done: () => void) {
    const { move } = this.running!;
    this.state = applyMove(this.state, move);
    this.running = { move: wayBack(move), done };
    this.held = false;
  }
  get turning() { return this.running?.move; }
  get busy() { return !!this.running; }
}

const MOVES = parseAlgorithm("R U2' R2' F r F' U2' M' F x F'");
const START = startOf(MOVES);
function setup(time = 100) {
  const cube = new SlowCube();
  const seen: PlayerStatus[] = [];
  const speed = { time };
  const player = new Player(cube, () => speed.time, (s) => seen.push(s));
  player.load(START, MOVES);
  const now = () => seen.at(-1)!;
  /** The cube must always be exactly where the lit tile says. */
  const settle = () => { while (cube.busy) cube.finish(); assert.equal(cube.state, applyMoves(START, MOVES.slice(0, now().step))); assert.equal(player.state, cube.state); };
  return { cube, player, now, settle, speed };
}

test('a tile lights up when its turn starts', () => {
  const { player, now, cube } = setup();
  player.togglePlay();
  assert.equal(now().step, 1);
  assert.equal(cube.state, START, 'the first turn has not ended yet');
  assert.ok(now().playing);
});

test('playing to the end, then again from the start', () => {
  const { player, now, settle } = setup();
  player.togglePlay();
  settle();
  assert.deepEqual(now(), { ...NOT_PLAYING, step: 11, length: 11 });
  player.togglePlay();
  assert.equal(now().step, 1);
  settle();
  assert.equal(now().step, 11);
});

test('pausing stops in the middle of a turn, and playing goes on from there to the end', () => {
  const { player, now, cube, settle } = setup();
  player.togglePlay();
  cube.finish();
  cube.finish();
  assert.equal(now().step, 3);
  player.togglePlay();
  const fill = { tile: 3, from: 0, to: 100 };
  assert.deepEqual(now(), { ...NOT_PLAYING, step: 3, length: 11, held: true, runs: true, fill });
  assert.equal(cube.turning, "R2'");
  player.togglePlay();
  assert.deepEqual(now(), { ...NOT_PLAYING, step: 3, length: 11, playing: true, runs: true, fill });
  assert.equal(cube.held, false);
  settle();
  assert.deepEqual(now(), { ...NOT_PLAYING, step: 11, length: 11 });
});

test('one step from the middle of a turn finishes it, or takes it back the way it came', () => {
  for (const [way, step] of [[1, 3], [-1, 2]] as const) {
    const { player, now, cube, settle } = setup();
    player.togglePlay();
    cube.finish();
    cube.finish();
    player.togglePlay();
    player.stepBy(way);
    assert.deepEqual([now().step, now().playing, now().held], [step, true, false]);
    assert.equal(cube.turning, way > 0 ? "R2'" : 'R2');
    settle();
    assert.deepEqual(now(), { ...NOT_PLAYING, step, length: 11 }, 'and nothing after that');
  }
  // The same while it goes back.
  const { player, now, cube, settle } = setup();
  player.stepBy(1);
  settle();
  player.stepBy(-1);
  player.togglePlay();
  assert.deepEqual([cube.turning, now().step, now().fill], ["R'", 0, { tile: 1, from: 100, to: 0 }]);
  player.stepBy(1);
  settle();
  assert.equal(now().step, 1);
  // Anything else first ends the turn.
  player.togglePlay();
  player.togglePlay();
  player.clickMove(7);
  settle();
  assert.deepEqual(now(), { ...NOT_PLAYING, step: 7, length: 11 });
});

test('a tile fills up along with its turn, and undoing a double turn goes back the way it came', () => {
  const { player, now, cube } = setup();
  const settle = () => { while (cube.busy) cube.finish(); };
  player.clickMove(2);
  assert.deepEqual(now().fill, { tile: 1, from: 0, to: 100 });
  cube.finish();
  assert.deepEqual([cube.turning, now().fill], ["U2'", { tile: 2, from: 0, to: 100 }]);
  settle();
  assert.equal(now().fill, null);
  player.stepBy(-1);
  assert.deepEqual([cube.turning, now().fill], ['U2', { tile: 2, from: 100, to: 0 }]);
  settle();
  player.load(startOf(parseAlgorithm('U2 R')), parseAlgorithm('U2 R'));
  player.clickMove(1);
  settle();
  player.stepBy(-1);
  assert.equal(cube.turning, "U2'");
});

test('with a real cube or the keyboard, a double turn is half full after its first quarter', () => {
  for (const how of ['follow', 'type'] as const) {
    const { player, now, cube } = setup();
    const settle = () => { while (cube.busy) cube.finish(); };
    player.load(startOf(parseAlgorithm('R U2 F')), parseAlgorithm('R U2 F'));
    const seen = (move: string) => { player[how](move); const { step, half, fill } = now(); return [step, half, fill && [fill.tile, fill.from, fill.to]]; };
    assert.deepEqual(seen('R'), [1, false, [1, 0, 100]]);
    assert.deepEqual(seen('U'), [1, true, [2, 0, 50]]);
    settle();
    assert.equal(now().fill, null);
    assert.deepEqual(seen("U'"), [1, false, [2, 50, 0]]);
    seen('U');
    assert.deepEqual(seen('L'), [1, false, null], 'a wrong turn fills nothing');
    assert.deepEqual(seen("L'"), [1, true, null]);
    assert.deepEqual(seen('U'), [2, false, [2, 50, 100]]);
    if (how === 'follow') continue;
    settle();
    player.untype();
    assert.deepEqual([now().step, now().half, now().fill], [1, true, { tile: 2, from: 100, to: 50 }], 'taken back, it is half full again');
  }
});

test('clicking a move goes there, clicking it again undoes it', () => {
  const { player, now, settle } = setup();
  player.clickMove(7);
  assert.equal(now().goal, 7);
  settle();
  assert.deepEqual(now(), { ...NOT_PLAYING, step: 7, length: 11 });
  player.clickMove(7);
  settle();
  assert.equal(now().step, 6);
  player.clickMove(2);
  settle();
  assert.equal(now().step, 2);
});

test('single steps stop at both ends', () => {
  const { player, now, settle } = setup();
  player.stepBy(-1);
  assert.equal(now().step, 0);
  for (let i = 0; i < 14; i++) player.stepBy(1);
  settle();
  assert.equal(now().step, 11);
  player.rewind();
  settle();
  assert.equal(now().step, 0);
});

test('speed can change while playing, and jumps never take more than 2 seconds', () => {
  const { player, cube, settle, speed } = setup(600);
  player.togglePlay();
  speed.time = 50;
  cube.finish();
  assert.deepEqual(cube.times, [600, 50]);
  settle();
  cube.times = [];
  speed.time = 600;
  player.clickMove(1);
  settle();
  assert.equal(cube.times.length, 10);
  assert.ok(cube.times.reduce((a, b) => a + b) <= 2000.001);
});

test('without animation it goes straight to the end', () => {
  const { player, now, settle } = setup(0);
  player.togglePlay();
  assert.deepEqual(now(), { ...NOT_PLAYING, step: 11, length: 11 });
  settle();
});

test('random clicking always leaves the cube where the tiles say', () => {
  let seed = 5;
  const next = (n: number) => (seed = (seed * 16807) % 2147483647) % n;
  const { player, settle, speed, cube } = setup();
  for (let i = 0; i < 3000; i++) {
    speed.time = next(4) ? 100 : 0;
    [() => player.togglePlay(), () => player.stepBy(1), () => player.stepBy(-1), () => player.clickMove(1 + next(11)), () => cube.finish(), () => next(9) || player.rewind()][next(6)]();
    if (!next(5)) settle();
  }
  settle();
  assert.equal(applyMoves(START, MOVES).length, SOLVED.length);
});

test('a real cube does an algorithm: the tiles follow every built-in one, also through slices, wide moves and rotations', () => {
  for (const spot of allSpots()) for (const text of builtIn(spot)) {
    const moves = parseAlgorithm(text);
    const seen: PlayerStatus[] = [];
    const cube = new SlowCube();
    const player = new Player(cube, () => 0, (s) => seen.push(s));
    player.load(startOf(moves), moves);
    const quarters = moves.map((m, i) => plainStep(applyMoves(SOLVED, moves.slice(0, i)), m)).flatMap(({ axis, amounts }) => amounts.flatMap((n, i) => { const f = FACES[axis + i * 3]; return n === 3 ? [`${f}'`] : Array(n).fill(f) as string[]; }));
    let last = 0;
    for (const q of quarters) {
      player.follow(q);
      const { step, back } = seen.at(-1)!;
      assert.deepEqual(back, [], `${text}: ${q} is part of it`);
      assert.ok(step >= last, text);
      last = step;
    }
    while (cube.busy) cube.finish();
    // Rotations at the very end can't be seen by a cube, so those tiles may be reached early or not at all.
    const { step } = seen.at(-1)!;
    assert.ok(moves.slice(step).every((m) => /[xyz]/.test(m)), `${text} ended at ${step} of ${moves.length}`);
  }
});

test('a real cube leaves the algorithm: what to undo, and playing goes on from the last right place', () => {
  const { cube, player, now } = setup();
  player.load(startOf(parseAlgorithm("R U2 F'")), parseAlgorithm("R U2 F'"));
  player.follow('R'); assert.deepEqual([now().step, now().back, now().half], [1, [], false]);
  player.follow("U'"); assert.deepEqual([now().step, now().half], [1, true]);
  player.follow("U'"); assert.deepEqual([now().step, now().half], [2, false]);
  player.follow('D'); player.follow('L'); assert.deepEqual([now().step, now().back], [2, ["L'", "D'"]]);
  player.stepBy(-1); cube.finish(); assert.deepEqual([now().step, now().back], [1, []]);
  assert.equal(cube.state, applyMoves(startOf(parseAlgorithm("R U2 F'")), ['R']));
  player.follow('U'); player.follow('U'); player.follow("F'"); assert.equal(now().followed, true); assert.equal(now().step, 3);
});

test('the ring: on the next move, on the one that turns until it is done, and nowhere while it plays or after a wrong turn', () => {
  const { player, cube, now, settle } = setup();
  const n = MOVES.length;
  assert.equal(nextTile(now()), 1, 'from the start');
  player.stepBy(1);
  assert.equal(nextTile(now()), 1, 'it stays while the move turns');
  cube.finish();
  assert.equal(nextTile(now()), 2);
  player.stepBy(-1);
  assert.equal(nextTile(now()), 1, 'also when it is taken back');
  settle();
  player.clickMove(4);
  assert.equal(nextTile(now()), null, 'several moves on their way');
  settle();
  assert.equal(nextTile(now()), 5);
  player.togglePlay();
  while (now().playing) { assert.equal(nextTile(now()), null, 'Play'); cube.finish(); }
  assert.deepEqual([now().step, nextTile(now())], [n, null], 'nothing is left');
  player.stepBy(-1);
  settle();
  player.togglePlay();
  assert.equal(nextTile(now()), null, 'Play with only one move left');
  settle();
  player.rewind();
  player.togglePlay();
  player.togglePlay();
  assert.ok(now().held);
  assert.equal(nextTile(now()), 1, 'paused in the middle of it');
  player.rewind();
  player.type('R');
  settle();
  player.type('D');
  assert.equal(nextTile(now()), null, 'a wrong turn');
  player.untype();
  settle();
  assert.equal(nextTile(now()), 2);
});
