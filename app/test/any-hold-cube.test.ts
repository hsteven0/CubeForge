import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { applyMoves, SOLVED } from '../src/cube/cube.ts';
import { inverse, parseAlgorithm } from '../src/cube/notation.ts';
import { fairPick, makeScramble } from '../src/scramble/makeScramble.ts';
import { prepareSolver } from '../src/scramble/solver.ts';
import { breakDown } from '../src/smart/breakdown/breakdown.ts';
import { angleOf, holdFor } from '../src/smart/hold.ts';
import { type Held, HOLDS } from '../src/smart/HoldFinder.ts';
import { nameOf, ownTurns, SENSORS, Someone, target, tick, undone } from './someone.ts';

// The whole path: packets of the simulated cube, its session, the smart cube, and what a page gets to know.

before(() => prepareSolver());
const USUAL: Held = { top: 'White', front: 'Green' };

/** A walk that goes from every hold to every other one, and stays in each one once: 576 steps. */
function everyPair(): number[] {
  const left = HOLDS.map(() => HOLDS.map((_, i) => i));
  const stack = [0], walk: number[] = [];
  while (stack.length) { const next = left[stack.at(-1)!].pop(); if (next === undefined) walk.push(stack.pop()!); else stack.push(next); }
  return walk.reverse();
}

for (const sensor of SENSORS) {
  test(`577 scrambles in a row, from every hold to every other one, sensor ${sensor}: never a wrong turn, and only the real colors`, async () => {
    const walk = everyPair(); assert.equal(walk.length, 577);
    const one = new Someone(5, HOLDS[walk[0]], sensor);
    await one.connect();
    const scrambles = Array.from({ length: 24 }, () => makeScramble('any', fairPick, 0));
    for (const [n, i] of walk.entries()) {
      one.hold(HOLDS[i]);
      const scramble = scrambles[n % 24], held = HOLDS[i];
      one.following.aim(target(scramble), false, true);
      const what = `${sensor}, scramble ${n}, ${nameOf(held)}: ${scramble.join(' ')}`;
      assert.equal(one.following.status.hold, 'new', what);
      await one.turn(scramble, () => {
        const { back, hold, mode } = one.following.status;
        assert.deepEqual(back, [], what);
        if (hold === 'found') assert.deepEqual(one.cube.colors, held, what); else assert.equal(hold, 'finding', what);
        assert.ok(mode === 'scramble' || mode === 'ready', what);
        assert.equal(one.shown, one.cube.position, `${what}: the screen shows it too`);
      });
      // Usually after two moves, but a rare scramble fits two ways for ten.
      assert.equal(one.following.status.hold, 'found', what);
      assert.equal(one.following.status.mode, 'ready', what); assert.deepEqual(one.cube.colors, held, what); assert.equal(one.following.scrambled, null, what);
      assert.equal(one.shown, applyMoves(SOLVED, scramble), what);
      if (sensor !== 'missing') assert.ok(angleOf(one.cube.rotation()!) < 40, `${what}: the cube on screen is straight, ${angleOf(one.cube.rotation()!)}`);
      // The solve. Only every eighth is looked at closely, because that takes longer.
      await one.turn(inverse(scramble));
      assert.equal(one.finished.length, n + 1, what);
      const recording = one.following.takeRecording()!;
      assert.deepEqual([recording.top, recording.front, recording.start], [held.top, held.front, applyMoves(SOLVED, scramble)], what);
      if (n % 8 === 0 && sensor !== 'drifting') assert.ok(breakDown(recording, recording.moves.at(-1)!.time! + 1, null).cards.flatMap((c) => c.items).every((x) => x.kind === 'move'), `${what}: no rotation in the replay`);
    }
  });
}

test('wrong turns through the whole path: caught with the way back, and the scramble goes on after it', async () => {
  for (const sensor of SENSORS) {
    const one = new Someone(6, USUAL, sensor);
    await one.connect();
    for (const held of HOLDS) {
      one.hold(held);
      const scramble = makeScramble('any', fairPick, 0);
      one.following.aim(target(scramble), false, true);
      // Somewhere after it's certain. A rare scramble fits two ways for longer than others.
      let at = 0;
      for (const least = 1 + Math.floor(one.random() * (scramble.length - 2)); at < least || one.following.status.hold !== 'found'; at++) await one.turn([scramble[at]]);
      assert.ok(at < scramble.length);
      const side = (m: string) => 'URFDLB'.indexOf(m[0]) % 3;
      const mistake = [...'URF'].find((f) => side(f) !== side(scramble[at]) && side(f) !== side(scramble[at - 1]))!;
      await one.turn([mistake]);
      assert.deepEqual([one.following.status.back, one.following.status.hold], [[`${mistake}'`], 'found'], `${sensor}, ${nameOf(held)}`);
      assert.deepEqual(one.cube.colors, held);
      await one.turn(one.following.status.back);
      assert.deepEqual(one.following.status.back, []);
      await one.turn(scramble.slice(at), () => assert.deepEqual(one.following.status.back, []));
      assert.equal(one.following.status.mode, 'ready');
      await one.turn(inverse(scramble));
    }
  }
});

test('back to where several ways were left the colors go away again, and at the start everything is possible', async () => {
  const one = new Someone(7, { top: 'Red', front: 'Blue' }, 'right');
  await one.connect();
  const scramble = parseAlgorithm("R U F2 L' D B2 R' F U2 L");
  one.following.aim(target(scramble), false, true);
  const seen: string[] = [];
  const turns = scramble.slice(0, 4).flatMap((m) => ownTurns(one.held, m));
  for (const own of turns) { seen.push(one.following.status.hold!); await one.turnOwn(own); }
  assert.deepEqual([seen[0], seen[1], one.following.status.hold], ['new', 'finding', 'found']);
  for (const own of turns.reverse()) { await one.turnOwn(undone(own)); assert.equal(one.following.status.hold, seen.pop()); assert.deepEqual(one.following.status.back, []); }
});

test('a turn too many after the scramble is a wrong turn, when the timer starts in another way', async () => {
  const one = new Someone(8, { top: 'Blue', front: 'Red' }, 'missing', false);
  await one.connect();
  const scramble = parseAlgorithm("R U F2 L' D B2 R' F U2 L");
  one.following.aim(target(scramble), false, true);
  await one.turn(scramble); assert.equal(one.following.status.mode, 'ready');
  await one.turn(['F']); assert.deepEqual([one.following.status.mode, one.following.status.back, one.following.status.hold], ['scramble', ["F'"], 'found']);
  await one.turn(["F'"]); assert.equal(one.following.status.mode, 'ready');
});

test('from an unsolved cube, held in another way: never a wrong turn, and the solve gets the right scramble', async () => {
  for (const sensor of SENSORS) for (const held of [HOLDS[4], HOLDS[11], HOLDS[22]]) {
    const one = new Someone(9, USUAL, sensor);
    one.link.turn("R U2 F' L");
    await one.connect();
    one.hold(held);
    const scramble = makeScramble('any', fairPick, 0);
    one.following.aim(target(scramble), false, true);
    for (let i = 0; i < 400 && one.following.status.mode === 'making'; i++) await tick(5);
    const { moves, isRoute } = one.following.status;
    assert.ok(isRoute);
    await one.turn(moves, () => assert.deepEqual(one.following.status.back, []));
    assert.equal(one.following.status.mode, 'ready');
    assert.deepEqual(one.cube.colors, held);
    for (let i = 0; i < 400 && !one.following.scrambled; i++) await tick(5);
    assert.equal(applyMoves(SOLVED, one.following.scrambled ?? scramble), one.cube.position);
  }
});

test('switched off, it works exactly as before: the chosen colors count', async () => {
  const one = new Someone(11, { top: 'Yellow', front: 'Red' }, 'right');
  await one.connect();
  const moves = parseAlgorithm("R U F2 L' D B2 R' F U2 L");
  one.following.aim(target(moves), false);
  await one.turn(moves.slice(0, 2));
  assert.deepEqual(one.cube.colors, USUAL);
  assert.ok(one.following.status.back.length > 0);
  assert.equal(one.following.status.hold, null);
  assert.notEqual(holdFor('Yellow', 'Red'), holdFor('White', 'Green'));
});
