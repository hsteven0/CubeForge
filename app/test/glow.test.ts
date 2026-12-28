import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { applyMove, applyMoves, type CubeState, holdStraight, ROTATIONS, SOLVED, startOf } from '../src/cube/cube.ts';
import type { Face } from '../src/cube/geometry.ts';
import { toPieces } from '../src/cube/pieces.ts';
import { breakDown } from '../src/smart/breakdown/breakdown.ts';
import { seededRandom } from './fake-cube.ts';
import { blocksFirst, METHODS } from './other-methods.ts';
import { goesIn, namesOf } from '../src/smart/breakdown/goesIn.ts';

interface Known { name: string; turns: string; steps: [name: string, turns: string][]; glow: { inAfter: number; pieces: string[] }[] }
/** Real solves with the right answers, with the cross at the bottom. They aren't on GitHub, so there these tests are skipped. */
const FILE = new URL('../../design/glow/solves.json', import.meta.url);
const SOLVES = existsSync(FILE) ? (JSON.parse(readFileSync(FILE, 'utf8')) as Known[]) : [];
const options = { skip: !SOLVES.length && 'the design folder is not here' };
const sort = (letters: string) => [...letters].sort().join('');
const nameOf = (piece: string) => { const [kind, where] = [piece.slice(0, piece.lastIndexOf(' ')), piece.slice(piece.lastIndexOf(' ') + 1)]; return sort(kind === 'edge' ? where : `D${where}`); };
const statesOf = (start: CubeState, turns: readonly string[]) => turns.reduce((all, t) => [...all, applyMove(all.at(-1)!, t)], [start]);

test('15 real solves: which pieces go in when, and the names of the steps', options, () => {
  assert.equal(SOLVES.length, 15);
  for (const { name, turns: text, steps, glow } of SOLVES) {
    const turns = text.split(' ');
    const found = goesIn(statesOf(startOf(turns), turns).map(toPieces), turns, 'D', [...turns.keys(), turns.length])!;
    assert.deepEqual(found.groups.map((g) => [g.at, g.pieces.toSorted()]), glow.map((g) => [g.inAfter, g.pieces.map(nameOf).sort()]), name);
    let at = 0;
    const ends = steps.map(([n, moves]) => [n, at += moves.split(' ').length]);
    assert.deepEqual(namesOf(found).map((s) => [s.name, s.to]), ends.slice(0, -1), name);
  }
});

test('the same solves as recordings, for all 24 ways to hold the cube', options, () => {
  for (const { name, turns: text, steps, glow } of SOLVES) for (const way of ROTATIONS) {
    // What each side is called when it's held that way.
    const seen = applyMoves(SOLVED, way);
    const called = (side: string) => 'URFDLB'[[4, 13, 22, 31, 40, 49].findIndex((i) => seen[i] === side)];
    const moves = text.split(' ').map((m) => called(m[0]) + m.slice(1));
    // Twice the same turn in a row are two moves here, so there was a pause between them.
    let time = 0;
    const quarters = moves.flatMap((m, i) => (m.endsWith('2') ? [m[0], m[0]] : [m]).map((move, k) => ({ move, recovered: false, time: time += i && !k && m[0] === moves[i - 1][0] ? 600 : 100 })));
    const found = breakDown({ top: 'White', front: 'Green', start: startOf(moves), incomplete: false, held: [], moves: quarters }, time, null);
    assert.equal(found.why, null, name);
    const first = steps.slice(0, -1);
    assert.deepEqual(found.cards.slice(0, first.length).map((c) => c.name), first.map((s) => s[0]), `${name}, ${way}`);
    let done = 0;
    assert.deepEqual(found.cards.slice(0, first.length).map((c) => c.end), first.map((s) => quarters[(done += s[1].split(' ').reduce((sum, m) => sum + (m.endsWith('2') ? 2 : 1), 0)) - 1].time), name);
    const named = (piece: string) => sort([...nameOf(piece)].map(called).join(''));
    assert.deepEqual(found.glow!.groups.map((g) => g.pieces.toSorted()), glow.map((g) => g.pieces.map(named).sort()), name);
    assert.equal(holdStraight(applyMoves(startOf(moves), quarters.map((q) => q.move))), SOLVED);
  }
});

test('only the cross and some pairs, as in the Planner', () => {
  const turns = "R' F D' R D' R'".split(' ');
  const found = goesIn(statesOf(startOf(turns), turns).map(toPieces), turns, 'D' as Face, [...turns.keys(), turns.length], [])!;
  assert.equal(found.end, 6);
  assert.deepEqual(found.groups.flatMap((g) => g.pieces).sort(), ['BD', 'DF', 'DL', 'DR']);
  const pairs = goesIn(statesOf(startOf(turns), turns).map(toPieces), turns, 'D' as Face, [...turns.keys(), turns.length], ['BR'])!;
  assert.deepEqual(pairs.groups.flatMap((g) => g.pieces).sort(), ['BD', 'BDR', 'BR', 'DF', 'DL', 'DR']);
});

// By chance the right side can be done without any turn of its own. Then it really is a cross with three pairs.
test('people who build blocks first hardly ever get an XXX-Cross', () => {
  const random = seededRandom(7);
  for (const method of METHODS) {
    const seen: Record<string, number> = {};
    for (let n = 0; n < 200; n++) {
      const moves = blocksFirst(method, random);
      const { cards } = breakDown({ top: 'White', front: 'Green', start: startOf(moves), incomplete: false, held: [], moves: moves.map((move, i) => ({ move, time: i * 150, recovered: false })) }, moves.length * 150, null);
      seen[cards[0].name] = (seen[cards[0].name] ?? 0) + 1;
    }
    assert.ok((seen['XXX-Cross'] ?? 0) <= 10 && !seen['XXXX-Cross'], `${method}: ${JSON.stringify(seen)}`);
    assert.ok(seen['All moves'] >= 100, `${method}: ${JSON.stringify(seen)}`);
  }
});
