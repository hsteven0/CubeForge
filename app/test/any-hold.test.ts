import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyMoves, type CubeState, SOLVED } from '../src/cube/cube.ts';
import { type Move, parseAlgorithm } from '../src/cube/notation.ts';
import { angleOf, holdFor, multiply, opposite } from '../src/smart/hold.ts';
import { type Held, HoldFinder, HOLDS, isSame } from '../src/smart/HoldFinder.ts';
import { seededRandom } from './fake-cube.ts';
import { nameOf, ownTurns, undone } from './someone.ts';

// The finder alone. With a whole cube: any-hold-cube.test.ts.

const SCRAMBLES = ["R U F2 L' D B2 R' F U2 L", "U2 R F' U L2 B D' R2 F U'", "R2 U2 F2 R2 D' L B' U R' F2", "L R' U D2 F B' R U2 L' D", "U D' R2 L2 F B2 U' D2 L R"].map(parseAlgorithm);
const USUAL: Held = { top: 'White', front: 'Green' };
const QUARTERS = [...'URFDLB'].flatMap((f) => [f, `${f}'`]);
const side = (m: Move) => 'URFDLB'.indexOf(m[0]) % 3;

/** Worked out in another way than the finder does: every position of the cube, by its own names, that is on the way of this scramble when it's held like this. */
function wayOf(moves: readonly Move[], held: Held): Set<CubeState> {
  const own = moves.map((m) => ownTurns(held, m));
  const seen = new Set<CubeState>([SOLVED]);
  let state = SOLVED;
  for (let i = 0; i < own.length;) {
    // Two moves of opposite sides go in any order, and a half turn either way.
    const n = i + 1 < own.length && side(moves[i]) === side(moves[i + 1]) ? 2 : 1;
    const parts = own.slice(i, i + n).map((turns): Move[][] => (turns.length === 2 ? [[], [turns[0]], [undone(turns[0])], turns] : [[], turns]));
    for (const a of parts[0]) for (const b of parts[1] ?? [[]]) seen.add(applyMoves(state, [...a, ...b]));
    state = applyMoves(state, own.slice(i, i + n).flat());
    i += n;
  }
  return seen;
}
const ways = new Map(SCRAMBLES.map((moves) => [moves, HOLDS.map((held) => wayOf(moves, held))]));
const names = (holds: readonly Held[]) => holds.map(nameOf).join(', ');

test('a correctly turned scramble never shows a wrong turn: any hold, after any hold, whatever the sensor says', () => {
  const random = seededRandom(1);
  let last = 0;
  for (const moves of SCRAMBLES) for (const real of HOLDS) for (const before of HOLDS) for (const sees of ['nothing', 'right', 'the old one', 'wrong', 'anything'] as const) {
    const wrong = HOLDS[(HOLDS.indexOf(real) + 1 + Math.floor(random() * 23)) % 24];
    const seen = () => (sees === 'nothing' ? null : sees === 'right' ? real : sees === 'the old one' ? before : sees === 'wrong' ? wrong : HOLDS[Math.floor(random() * 24)]);
    const finder = new HoldFinder(moves, before, seen);
    const what = `${moves.join(' ')} held ${nameOf(real)}, before that ${nameOf(before)}, the sensor sees ${sees}`;
    assert.equal(finder.stage, 'new'); assert.equal(finder.left.length, 24);
    let state = SOLVED, left = HOLDS, n = 0;
    for (const move of moves) for (const own of ownTurns(real, move, random)) {
      finder.turn(own); n++;
      state = applyMoves(state, [own]);
      left = left.filter((h) => ways.get(moves)![HOLDS.indexOf(h)].has(state));
      assert.deepEqual(finder.guide.status.back, [], what);
      assert.equal(names(finder.left), names(left), what);
      assert.ok(left.some((h) => isSame(h, real)) && left.some((h) => isSame(h, finder.held)), what);
      assert.equal(finder.stage, left.length === 1 ? 'found' : 'finding', what);
      if (left.length === 1) assert.ok(isSame(finder.held, real), what);
      else { last = Math.max(last, n); if (sees === 'right') assert.ok(isSame(finder.held, real), what); if (sees === 'nothing' && left.some((h) => isSame(h, before))) assert.ok(isSame(finder.held, before), what); }
    }
    assert.ok(finder.guide.status.finished, what);
  }
  // The last scramble is made to stay open for long.
  assert.ok(last <= 8, `it was open after ${last} quarter turns`);
});

test('while several are left: the sensor’s, then the one from before, then the closest one', () => {
  const moves = SCRAMBLES[0];
  const apart = (a: Held, b: Held) => angleOf(multiply(opposite(holdFor(a.top, a.front).axes), holdFor(b.top, b.front).axes));
  for (const real of HOLDS) for (const before of HOLDS) {
    const [own] = ownTurns(real, moves[0]);
    const right = HOLDS.find((h) => !isSame(h, real) && ownTurns(h, moves[0])[0] === own)!, impossible = HOLDS.find((h) => ownTurns(h, moves[0])[0] !== own)!;
    const helped = new HoldFinder(moves, before, () => right); helped.turn(own); assert.ok(isSame(helped.held, right));
    const alone = new HoldFinder(moves, before, () => impossible); alone.turn(own);
    if (alone.left.some((h) => isSame(h, before))) assert.ok(isSame(alone.held, before));
    else for (const h of alone.left) assert.ok(apart(alone.held, before) <= apart(h, before) + 1);
  }
});

test('a wrong turn is one, with the way back, in every hold and at every move, and taking it back gives the same ways as before', () => {
  const random = seededRandom(2);
  let several = 0;
  for (const moves of SCRAMBLES) for (const real of HOLDS) for (const seen of [null, real, HOLDS[9]]) for (let at = 0; at < moves.length; at++) {
    const finder = new HoldFinder(moves, HOLDS[Math.floor(random() * 24)], () => seen);
    let state = SOLVED;
    for (const move of moves.slice(0, at)) for (const own of ownTurns(real, move, random)) { finder.turn(own); state = applyMoves(state, [own]); }
    const before = names(finder.left);
    // Only turns that fit none of the ways that are left can be noticed.
    const mistakes = QUARTERS.filter((t) => !finder.left.some((h) => ways.get(moves)![HOLDS.indexOf(h)].has(applyMoves(state, [t]))));
    if (!mistakes.length) continue;
    const mistake = mistakes[Math.floor(random() * mistakes.length)];
    const { held } = finder;
    finder.turn(mistake);
    const what = `${moves.join(' ')} at ${at} in ${nameOf(real)}: ${mistake}`;
    assert.ok(finder.guide.status.back.length, what); assert.equal(names(finder.left), before, what); if (at) assert.ok(isSame(finder.held, held), what); // The sensor is asked with the first turn.
    // The way back, turned by its names in the hold on screen, leads to somewhere right.
    const { back } = finder.guide.status;
    if (finder.stage === 'found') { assert.ok(isSame(finder.held, real)); assert.equal(back.length, 1, what); } else several++;
    // A second and a third one, and everything back.
    const more = ['U', 'R', 'F'].map((f) => (random() < 0.5 ? f : `${f}'`)).filter((t) => side(t) !== side(mistake)).slice(0, 1 + Math.floor(random() * 2));
    for (const own of more) finder.turn(own);
    assert.equal(names(finder.left), before, what);
    for (const own of [...more].reverse()) finder.turn(undone(own));
    assert.deepEqual(finder.guide.status.back, back, what);
    finder.turn(undone(mistake));
    assert.deepEqual(finder.guide.status.back, [], what); assert.equal(names(finder.left), before, what); if (at) assert.ok(isSame(finder.held, held), what);
    for (const move of moves.slice(at)) for (const own of ownTurns(real, move, random)) { finder.turn(own); assert.deepEqual(finder.guide.status.back, [], what); }
    assert.ok(finder.guide.status.finished && isSame(finder.held, real), what);
  }
  assert.ok(several > 20, `${several} while several were left`);
});

test('the way back, as it is shown, leads back', () => {
  const random = seededRandom(3);
  for (const moves of SCRAMBLES) for (const real of HOLDS) for (let at = 3; at < moves.length; at++) {
    const finder = new HoldFinder(moves, USUAL);
    for (const move of moves.slice(0, at)) for (const own of ownTurns(real, move, random)) finder.turn(own);
    if (finder.stage !== 'found') continue;
    for (let i = 0; i < 5; i++) finder.turn(QUARTERS[Math.floor(random() * 12)]);
    for (let i = 0; finder.guide.status.back.length && i < 30; i++) for (const own of ownTurns(real, finder.guide.status.back[0], random)) finder.turn(own);
    assert.deepEqual(finder.guide.status.back, []);
    assert.ok(finder.stage !== 'found' || isSame(finder.held, real));
  }
});

test('going back turn by turn gives the same ways as on the way there, and all 24 at the start', () => {
  const random = seededRandom(4);
  for (const moves of SCRAMBLES) for (const real of HOLDS) for (const old of [USUAL, real, HOLDS[17]]) {
    const finder = new HoldFinder(moves, old, () => old);
    const turns = moves.flatMap((m) => ownTurns(real, m, random));
    const seen: string[] = [];
    for (const own of turns) { seen.push(`${finder.stage} ${names(finder.left)} ${nameOf(finder.held)}`); finder.turn(own); }
    for (const own of [...turns].reverse()) { finder.turn(undone(own)); assert.deepEqual(finder.guide.status.back, []); assert.equal(`${finder.stage} ${names(finder.left)} ${nameOf(finder.held)}`, seen.pop()); }
    assert.equal(finder.stage, 'new'); assert.equal(finder.left.length, 24);
    // And then the same scramble in another way.
    const other = HOLDS[Math.floor(random() * 24)];
    for (const own of moves.flatMap((m) => ownTurns(other, m, random))) { finder.turn(own); assert.deepEqual(finder.guide.status.back, []); }
    assert.ok(isSame(finder.held, other));
  }
});
