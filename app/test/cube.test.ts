import assert from 'node:assert/strict';
import { test } from 'node:test';
import { COLORS, frontFor, isSideOf, sideColors, type Color } from '../src/cube/colors.ts';
import { applyMove, applyMoves, holdStraight, isTopOriented, SOLVED, TurnableCube, turnOf } from '../src/cube/cube.ts';
import { inverse, parseAlgorithm, readAlgorithm, writeAlgorithm } from '../src/cube/notation.ts';
import { StickerCube } from './sticker-cube.ts';

const LETTERS = [...'UDRLFBMESudrlfbxyz'];
const ALL = LETTERS.flatMap((l) => ['', "'", '2', "2'"].map((a) => l + a));
const run = (text: string, from = SOLVED) => applyMoves(from, parseAlgorithm(text));
/** Repeatable random numbers. */
const random = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const scramble = (next: () => number, length: number) => Array.from({ length }, () => ALL[Math.floor(next() * ALL.length)]);

test('side turns match a separate cube made of stickers in space', () => {
  for (const f of 'URFDLB') for (const a of ['', "'", '2']) {
    assert.equal(run(f + a), new StickerCube().move(f + a).facelets(), f + a);
  }
  const next = random(7);
  for (let n = 0; n < 30; n++) {
    const moves = Array.from({ length: 30 }, () => 'URFDLB'[Math.floor(next() * 6)] + ['', "'", '2'][Math.floor(next() * 3)]).join(' ');
    assert.equal(run(moves), new StickerCube().apply(moves).facelets());
  }
});

test('wide turns, slices and rotations equal what cubers mean by them', () => {
  // A rotation leaves the cube solved and only renames sides, so these fully pin down each one.
  const same = { r: 'L x', l: "R x'", u: 'D y', d: "U y'", f: 'B z', b: "F z'", M: "R L' x'", E: "U D' y'", S: "F' B z" };
  const start = run("R U2 F' L D' B2 M u'");
  for (const [move, meaning] of Object.entries(same)) assert.equal(run(move, start), run(meaning, start), move);
  // x turns the cube like R: the front goes to the top. y like U: the front goes left. z like F: the top goes right.
  assert.equal(run('x')[4], 'F');
  assert.equal(run('y')[4 * 9 + 4], 'F');
  assert.equal(run('z')[9 + 4], 'U');
});

test('four quarter turns, or a move and its inverse, change nothing', () => {
  for (const m of ALL) {
    assert.equal(applyMoves(SOLVED, [m, m, m, m]), SOLVED, m);
    assert.equal(applyMoves(SOLVED, [m, ...inverse([m])]), SOLVED, m);
  }
  const next = random(11);
  for (let n = 0; n < 50; n++) {
    const moves = scramble(next, 40);
    const state = applyMoves(SOLVED, moves);
    assert.deepEqual([...state].sort(), [...SOLVED].sort());
    assert.equal(applyMoves(state, inverse(moves)), SOLVED);
  }
});

test("R2 and R2' end the same but turn opposite ways", () => {
  assert.equal(applyMove(SOLVED, 'R2'), applyMove(SOLVED, "R2'"));
  assert.equal(turnOf('R2').quarters, -turnOf("R2'").quarters);
});

test('undo takes back turns one by one', () => {
  const start = run("F R U");
  const cube = new TurnableCube(start);
  const states = [start];
  const moves = scramble(random(3), 25);
  for (const m of moves) {
    cube.turn(m);
    states.push(cube.state);
  }
  assert.deepEqual(cube.turns, moves);
  for (let i = moves.length - 1; i >= 0; i--) {
    assert.equal(cube.undo(), moves[i]);
    assert.equal(cube.state, states[i]);
  }
  assert.equal(cube.undo(), undefined);
  assert.equal(cube.state, start);
});

test('holding straight names every side after its own center', () => {
  const state = run("R U R' F2");
  assert.equal(holdStraight(state), state, 'a cube that is already straight stays the same');
  for (const turn of ['x', "y'", 'z2', 'x y', "z' x2 y"]) {
    assert.equal(holdStraight(run(turn)), SOLVED, turn);
    const held = holdStraight(run(turn, state));
    assert.deepEqual([4, 13, 22, 31, 40, 49].map((i) => held[i]).join(''), 'URFDLB');
    // Turning on from there and renaming at the end gives the same cube as renaming first.
    assert.equal(holdStraight(run("L' u M", run(turn, state))), holdStraight(run("L' u M", held)));
  }
});

test('reading accepts both wide styles and messy text', () => {
  const reads = (text: string, ...moves: string[]) => assert.deepEqual(readAlgorithm(text), { moves }, text);
  reads("R U R' U'", 'R', 'U', "R'", "U'");
  reads("Rw U Rw' Uw2 r2'", 'r', 'U', "r'", 'u2', "r2'");
  reads("(R U R' U) (R U2 R')", 'R', 'U', "R'", 'U', 'R', 'U2', "R'");
  reads("RUR'U'RwM2x'", 'R', 'U', "R'", "U'", 'r', 'M2', "x'");
  reads('R’ U‘ F′', "R'", "U'", "F'");
  reads("R'2 U3 F3'", "R2'", "U'", 'F');
  reads('  [R,U]. ', 'R', 'U');
  reads('');
});

test('reading stops at the first thing that is not a move', () => {
  assert.deepEqual(readAlgorithm("R U X F"), { moves: ['R', 'U'], unreadable: 'X' });
  assert.deepEqual(readAlgorithm("R''"), { moves: ["R'"], unreadable: "'" });
  assert.deepEqual(readAlgorithm('Mw'), { moves: ['M'], unreadable: 'w' });
  assert.throws(() => parseAlgorithm('R Q'));
});

test('writing in either style reads back as the same moves', () => {
  for (const style of ['r', 'Rw'] as const) assert.deepEqual(readAlgorithm(writeAlgorithm(ALL, style)).moves, ALL);
  assert.equal(writeAlgorithm(["r'", 'U2', 'R', 'M', 'x', "f2'"], 'Rw'), "Rw' U2 R M x Fw2'");
});

test('colors of the sides match a real cube for every way of holding it', () => {
  // Where each color points on a white-top, red-front cube, from the old app.
  const AT: Record<Color, number[]> = { White: [0, 1, 0], Yellow: [0, -1, 0], Red: [0, 0, 1], Orange: [0, 0, -1], Blue: [1, 0, 0], Green: [-1, 0, 0] };
  const cross = (a: number[], b: number[]) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  let ways = 0;
  for (const top of COLORS) for (const front of COLORS) {
    const right = COLORS.find((c) => String(AT[c].map((v) => v + 0)) === String(cross(AT[top], AT[front]).map((v) => v + 0)));
    assert.equal(isSideOf(top, front), !!right);
    if (!right) continue;
    ways++;
    const c = sideColors(top, front);
    assert.equal(c.R, right);
    assert.equal(new Set(Object.values(c)).size, 6);
  }
  assert.equal(ways, 24);
  assert.deepEqual(sideColors('White', 'Green'), { U: 'White', D: 'Yellow', F: 'Green', B: 'Blue', R: 'Red', L: 'Orange' });
  for (const top of COLORS) for (const front of COLORS) assert.ok(isSideOf(top, frontFor(top, front)));
});

test('an oriented top is recognised, and nearly oriented ones are not', () => {
  assert.ok(isTopOriented(SOLVED));
  assert.ok(isTopOriented(run("R U R' U' R' F R2 U' R' U' R U R' F' y")));
  assert.ok(!isTopOriented(run("R U R' U R U2 R'")));
  assert.ok(!isTopOriented(run('R')));
  assert.ok(!isTopOriented(run('D')));
});
