import assert from 'node:assert/strict';
import { test } from 'node:test';
import { allSpots, builtIn, CASES, type Spot, spotOf, spotState } from '../src/cases/cases.ts';
import { applyMoves, holdStraight, SOLVED } from '../src/cube/cube.ts';
import { PLACES } from '../src/cube/geometry.ts';
import { inverse, type Move, parseAlgorithm } from '../src/cube/notation.ts';
import { combine, FACE_TURNS, isOdd, toPieces, toState, TURN_PIECES } from '../src/cube/pieces.ts';
import { fairPick, makeScramble, randomPosition } from '../src/scramble/makeScramble.ts';
import { givesAway, plainTurns, type Step } from '../src/scramble/plainTurns.ts';
import { ScrambleLine } from '../src/scramble/ScrambleLine.ts';
import { StickerCube } from './sticker-cube.ts';

const FACES = 'URFDLB';
const MANY = Number(process.env.SCRAMBLES ?? 300);
const wantedFor = (spot: Spot, algorithms = builtIn(spot)) => ({ set: spot.set, slot: spot.slot, state: spotState(spot), algorithms });
const asMoves = (steps: Step[]) => steps.flatMap(({ axis, amounts }) => amounts.flatMap((n, i) => (n ? [FACES[axis + i * 3] + ['', '', '2', "'"][n]] : [])));

test('pieces and stickers describe the same cube', () => {
  for (let i = 0; i < 100; i++) {
    const moves = Array.from({ length: 30 }, () => FACE_TURNS[fairPick(18)]);
    const state = applyMoves(SOLVED, moves);
    assert.equal(toState(toPieces(state)), state);
    assert.equal(toState(moves.reduce((p, m) => combine(p, TURN_PIECES[FACE_TURNS.indexOf(m)]), toPieces(SOLVED))), state);
  }
});

test('plain turns do the same as wide moves, slices and rotations', () => {
  for (const spot of allSpots()) for (const a of builtIn(spot)) {
    const moves = parseAlgorithm(a);
    const plain = asMoves(plainTurns(moves));
    const start = spotState(spot);
    assert.equal(holdStraight(applyMoves(start, plain)), applyMoves(start, plain));
    // The algorithm may end with the cube held differently. As solved it is the same.
    assert.equal(holdStraight(applyMoves(applyMoves(SOLVED, inverse(plain)), moves)), SOLVED, a);
  }
});

test('an algorithm backwards is recognised, also behind other moves', () => {
  const t = plainTurns(parseAlgorithm("R U R' U' R' F R2 U' R' U' R U R' F'"));
  const backwards = inverse(parseAlgorithm("R U R' U' R' F R2 U' R' U' R U R' F'"));
  assert.ok(givesAway(plainTurns(backwards), [t]));
  assert.ok(givesAway(plainTurns(["U'", 'L2', ...backwards]), [t]));
  assert.ok(givesAway(plainTurns(["D", ...inverse(parseAlgorithm("U r U R' U' r' F R F'"))]), [plainTurns(parseAlgorithm("r U R' U' r' F R F'"))]) === false, 'another turn at the end is another scramble');
  assert.ok(givesAway(plainTurns(inverse(parseAlgorithm("L F R' F' L' F R F'"))), [plainTurns(parseAlgorithm("r U R' U' r' F R F'"))]), 'written without the wide move');
  assert.ok(!givesAway(plainTurns(backwards.with(3, 'D')), [t]));
  // Here R' hides behind a turn of the opposite side.
  assert.ok(givesAway(plainTurns(parseAlgorithm("B2 L2 R' F' L F' L' F2 R")), [plainTurns(parseAlgorithm("l' U2 L U L' U l"))]));
});

/** Runs a scramble on the separate sticker cube and compares it with the picture of the case. */
function endsInCase(spot: Spot, moves: Move[]): boolean {
  const seen = new StickerCube().apply(moves.join(' ')).facelets();
  const picture = spotState(spot);
  const pieceLetters = (state: string, i: number) => PLACES.flatMap((p, k) => (String(p.cubie) === String(PLACES[i].cubie) ? [state[k]] : [])).join('');
  return PLACES.every(({ cubie }, i) => {
    if (spot.set === 'pll') return seen[i] === picture[i];
    if (cubie[1] === 1 && spot.set === 'oll') return (seen[i] === 'U') === (picture[i] === 'U');
    // For F2L: wherever the picture has a top layer piece, any top layer piece is fine. The rest must be equal.
    if (pieceLetters(picture, i).includes('U')) return pieceLetters(seen, i).includes('U');
    return seen[i] === picture[i];
  });
}

test(`${MANY} trainer scrambles: right case, slot and angle, never an answer backwards, only single sides`, () => {
  const spots = allSpots();
  const lengths: Record<string, number[]> = {};
  for (let i = 0; i < MANY; i++) {
    const spot = spots[i % spots.length];
    const moves = makeScramble(wantedFor(spot), fairPick, 0);
    const text = `${spot.case.name} ${spot.slot}: ${moves.join(' ')}`;
    assert.ok(moves.every((m) => FACE_TURNS.includes(m)), text);
    assert.ok(moves.length >= 2 && moves.length <= 26, text);
    assert.ok(endsInCase(spot, moves), text);
    for (const a of builtIn(spot)) {
      // The hint solves it from there: the pair goes in, the top turns up, or everything is done.
      const end = holdStraight(applyMoves(applyMoves(SOLVED, moves), parseAlgorithm(a)));
      assert.ok(PLACES.every(({ cubie, normal }, k) => (cubie[1] === 1 && (spot.set === 'f2l' || (spot.set === 'oll' && normal[1] !== 1))) || end[k] === SOLVED[k]), `${text} then ${a}`);
      const back = asMoves(plainTurns(inverse(parseAlgorithm(a)))).join(' ');
      assert.ok(!moves.join(' ').endsWith(back), `${text} ends with ${a} backwards`);
    }
    (lengths[spot.set] ??= []).push(moves.length);
  }
});

test('an own algorithm is never the scramble backwards either', () => {
  // The shortest way to this case. Without the rule it would come up often.
  const spot = spotOf('pll', CASES.pll.find((c) => c.name === 'H Perm')!, 'FR');
  const own = makeScramble(wantedFor(spot), fairPick, 0);
  const answer = inverse(own).join(' ');
  for (let i = 0; i < 20; i++) assert.notEqual(makeScramble(wantedFor(spot, [answer]), fairPick, 0).join(' '), own.join(' '));
});

test(`${MANY} solve scrambles lead to a possible, random position`, () => {
  const seen = new Set<string>();
  for (let i = 0; i < MANY; i++) {
    const moves = makeScramble('any', fairPick, 0);
    assert.ok(moves.every((m, k) => FACE_TURNS.includes(m) && m[0] !== moves[k + 1]?.[0]), moves.join(' '));
    assert.ok(moves.length <= 24);
    const state = new StickerCube().apply(moves.join(' ')).facelets();
    assert.equal(applyMoves(SOLVED, moves), state);
    seen.add(state);
  }
  assert.equal(seen.size, MANY);
});

test('random positions are possible, and every piece is equally likely everywhere', () => {
  const rounds = 24000;
  const cornerAt = Array.from({ length: 8 }, () => Array(8).fill(0));
  const edgeAt = Array.from({ length: 12 }, () => Array(12).fill(0));
  const twist = Array.from({ length: 8 }, () => Array(3).fill(0));
  const flip = Array.from({ length: 12 }, () => Array(2).fill(0));
  let odd = 0;
  for (let n = 0; n < rounds; n++) {
    const p = randomPosition('any', fairPick);
    assert.equal(p.twists.reduce((a, b) => a + b) % 3, 0);
    assert.equal(p.flips.reduce((a, b) => a + b) % 2, 0);
    assert.equal(isOdd(p.corners), isOdd(p.edges));
    if (isOdd(p.corners)) odd++;
    p.corners.forEach((c, i) => { cornerAt[i][c]++; twist[i][p.twists[i]]++; });
    p.edges.forEach((e, i) => { edgeAt[i][e]++; flip[i][p.flips[i]]++; });
  }
  // Allows 6 standard deviations, so a fair result fails about once in a hundred million runs.
  const fair = (counts: number[], what: string) => counts.forEach((n) => {
    const p = 1 / counts.length;
    assert.ok(Math.abs(n - rounds * p) < 6 * Math.sqrt(rounds * p * (1 - p)), `${what}: ${counts}`);
  });
  cornerAt.forEach((c) => fair(c, 'corner'));
  edgeAt.forEach((c) => fair(c, 'edge'));
  twist.forEach((c) => fair(c, 'twist'));
  flip.forEach((c) => fair(c, 'flip'));
  fair([odd, rounds - odd], 'odd');
});

test('what does not matter does vary: 24 orders of corners in OLL, every top in F2L', () => {
  const oll = spotOf('oll', CASES.oll[0], 'FR');
  const orders = new Set(Array.from({ length: 2000 }, () => { const p = randomPosition(wantedFor(oll), fairPick); return `${p.corners.slice(0, 4)}/${p.edges.slice(0, 4)}`; }));
  assert.ok(orders.size > 280, `${orders.size} of 288`);
  const f2l = spotOf('f2l', CASES.f2l[3], 'BL');
  assert.ok(new Set(Array.from({ length: 2000 }, () => toState(randomPosition(wantedFor(f2l), fairPick)))).size > 1900);
});

test('the line of scrambles: next is ready ahead of time, previous goes back, restart forgets', async () => {
  let made = 0;
  const line = new ScrambleLine(async () => ({ moves: [FACE_TURNS[made++ % 18]], spot: null, wanted: 'any' }));
  const now = () => line.status;
  const settle = () => new Promise((r) => setTimeout(r));
  line.start();
  assert.equal(now().current, null);
  await settle();
  assert.deepEqual([now().current?.moves[0], now().hasPrevious], ['U', false]);
  line.next();
  assert.deepEqual([now().current?.moves[0], now().hasPrevious], ['U2', true], 'at once');
  await settle();
  line.previous(); line.previous();
  assert.deepEqual([now().current?.moves[0], now().hasPrevious], ['U', false]);
  line.next(); line.next();
  assert.equal(now().current?.moves[0], "U'");
  line.next(); line.next(); // The second one isn't ready yet.
  await settle(); await settle();
  assert.equal(now().current?.moves[0], 'R');
  line.restart(); line.restart();
  await settle(); await settle();
  assert.equal(now().hasPrevious, false);
  assert.ok(now().current);
});

test('a scramble that can not be made says so, and can be tried again', async () => {
  let broken = true;
  const line = new ScrambleLine(async () => { if (broken) throw new Error('no worker'); return { moves: ['R'], spot: null, wanted: 'any' }; });
  const now = () => line.status;
  line.start();
  await new Promise((r) => setTimeout(r));
  assert.equal(now().problem, 'no worker');
  broken = false;
  line.start();
  await new Promise((r) => setTimeout(r));
  assert.equal(now().current?.moves[0], 'R');
  assert.equal(now().problem, null);
});

test('a scramble that is being solved stays, also when the next one was asked for just before', async () => {
  const waiting: ((moves: Move[]) => void)[] = [];
  const line = new ScrambleLine(async () => ({ moves: await new Promise<Move[]>((done) => waiting.push(done)), spot: null, wanted: 'any' }));
  const settle = () => new Promise((r) => setTimeout(r));
  const shown = () => line.status.current?.moves[0];
  line.start();
  waiting.shift()!(['R']);
  await settle();
  line.next(); // The next one is not ready yet.
  line.stay(); // Space goes down.
  waiting.shift()!(['U']);
  await settle();
  assert.equal(shown(), 'R', 'the slow one arrives during the solve and has to wait');
  line.next();
  assert.equal(shown(), 'U', 'and it is there right after the solve');
});

test('newest skips what was already seen, and restarting without showing keeps the page empty', async () => {
  let n = 0;
  const line = new ScrambleLine(async () => ({ moves: [FACE_TURNS[n++]], spot: null, wanted: 'any' }));
  const settle = () => new Promise((r) => setTimeout(r));
  line.getReady();
  await settle();
  assert.deepEqual([line.status.current, line.wanted], [null, false]);
  line.newest(); await settle(); line.next(); await settle(); line.next(); await settle();
  line.previous(); line.previous();
  line.newest();
  assert.equal(line.status.current?.moves[0], FACE_TURNS[3]);
  await settle();
  line.restart(false);
  await settle();
  assert.equal(line.status.current, null);
});
