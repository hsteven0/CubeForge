import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { type Slot, SLOTS } from '../src/cases/cases.ts';
import { findPosition } from '../src/cross/findPosition.ts';
import { isGoalDone, undoesGoal } from '../src/cross/goal.ts';
import { MOVES } from '../src/cross/difficulty.ts';
import {
  changeOptions, CROSS_TYPES, type CrossType, lengthsFor, makesOthers, movesInWords, numberLabel, optionsInWords, PAIRS_IN, readOptions, type Seen, toggleMoves, USUAL_OPTIONS,
} from '../src/cross/options.ts';
import { CrossSolver } from '../src/cross/solver.ts';
import { TABLE_BYTES, TABLE_NAMES, type TableName } from '../src/cross/tableInfo.ts';
import { buildCross, isIntact } from '../src/cross/tables.ts';
import { applyMoves, SOLVED } from '../src/cube/cube.ts';
import { COLORS, isSideOf, sideColors } from '../src/cube/colors.ts';
import { inverse, type Move, parseAlgorithm } from '../src/cube/notation.ts';
import { combine, FACE_TURNS, inverseOf, type Pieces, toPieces, TURN_PIECES } from '../src/cube/pieces.ts';
import { fairPick, makeScramble, randomPosition, SOLVED_PIECES } from '../src/scramble/makeScramble.ts';
import { readHistory } from '../src/state/history.ts';
import { hasCross } from './cross-check.ts';

const load = (name: TableName) => new Uint8Array(readFileSync(`tables/${name}.tbl`));
const solver = new CrossSolver({ cross: load('cross'), xcross: load('xcross') });
const after = (moves: readonly Move[], from = SOLVED_PIECES) => moves.reduce((p, m) => combine(p, TURN_PIECES[FACE_TURNS.indexOf(m)]), from);
const CHOICES: Slot[][] = [[], ...SLOTS.map((s) => [s]), ...SLOTS.flatMap((a, i) => SLOTS.slice(i + 1).map((b) => [a, b]))];

test('the tables are the right ones, and any change is noticed', async () => {
  for (const name of TABLE_NAMES) {
    const table = load(name);
    assert.equal(table.length, TABLE_BYTES[name]);
    assert.ok(await isIntact(name, table));
    assert.ok(!(await isIntact(name, table.slice(0, -1))));
    table[table.length >> 1] ^= 1;
    assert.ok(!(await isIntact(name, table)), 'one bit');
  }
  assert.ok(await isIntact('cross', buildCross()), 'built again it is the same');
});

test('taking a position back', () => {
  for (let i = 0; i < 50; i++) {
    const p = randomPosition('any', fairPick);
    assert.deepEqual(combine(p, inverseOf(p)), SOLVED_PIECES);
  }
});

test('solutions work for every choice of pairs, on the separate sticker cube, for all 24 ways to hold it', () => {
  const ways = COLORS.flatMap((top) => COLORS.filter((front) => isSideOf(top, front)).map((front) => [top, front] as const));
  assert.equal(ways.length, 24);
  for (const slots of CHOICES) for (const [top, front] of ways) {
    const scramble = Array.from({ length: 25 }, () => FACE_TURNS[fairPick(18)]);
    const solution = solver.solve(after(scramble), slots)!;
    assert.ok(hasCross([...scramble, ...solution], slots, sideColors(top, front)), `${scramble.join(' ')} ${slots}`);
  }
});

test('lengths equal a plain search without any table', () => {
  for (let n = 0; n < 24; n++) {
    const slots = [[], ['BL'], ['FR', 'BR'], ['FL', 'BR']][n % 4] as Slot[];
    const start = after(Array.from({ length: 4 }, () => FACE_TURNS[fairPick(18)]));
    let layer: Pieces[] = [start];
    let depth = 0;
    for (; !layer.some((p) => isGoalDone(p, slots)); depth++) layer = layer.flatMap((p) => TURN_PIECES.map((t) => combine(p, t)));
    assert.equal(solver.solve(start, slots)!.length, depth);
    if (depth > 1) assert.equal(solver.solve(start, slots, depth - 1), null, 'nothing shorter');
  }
});

test('a scramble that ends with a solution backwards is recognised', () => {
  const p = (text: string) => parseAlgorithm(text);
  const wouldGive = (text: string, slots: Slot[], n: number) => undoesGoal(SOLVED_PIECES, p(text), slots, n);
  assert.ok(wouldGive("U R U' R' F2 D", [], 2));
  assert.ok(wouldGive("U2 L U L' U' R2 D F'", [], 3), 'after moves that keep the cross');
  assert.ok(!wouldGive('U2 R L F', [], 1), 'undoing R L F takes more moves than that');
  assert.ok(wouldGive("R U' R' F2", ['FL'], 2) && !wouldGive("R U' R' F2", ['FR'], 1));
  // Undoing L2 alone would do, but R comes after it. The two can change places.
  assert.ok(undoesGoal(after(p("R'")), p('L2 R'), [], 1));
  assert.ok(!wouldGive("R F D L B U R F D L B", [], 6));
});

for (const type of CROSS_TYPES) test(`${type}: every number of moves gives a right scramble, a shortest solution of the right length and the right pairs`, () => {
  const numbers = MOVES[type].map(({ number }) => number);
  for (const picked of [...numbers.map((n) => [n]), []]) for (let n = 0; n < 8; n++) {
    const pairs = SLOTS.filter(() => fairPick(3) === 0).slice(0, PAIRS_IN[type]);
    const lengths = lengthsFor({ type, moves: { ...USUAL_OPTIONS.moves, [type]: picked } })?.[0] ?? null;
    const { position, slots, solution } = findPosition(solver, { pairs, count: PAIRS_IN[type], lengths }, fairPick);
    assert.ok(pairs.every((s) => slots.includes(s)) && new Set(slots).size === PAIRS_IN[type]);
    const [number = null] = picked;
    const wanted = MOVES[type].find((m) => m.number === number);
    if (wanted) assert.ok(solution.length >= wanted.from && solution.length <= wanted.to, `${picked} ${solution.length}`);
    const scramble = makeScramble({ set: 'cross', position, slots, shortest: solution.length }, fairPick, 0);
    assert.deepEqual(toPieces(applyMoves(SOLVED, scramble)), position);
    assert.ok(!hasCross(scramble, slots, sideColors('White', 'Green')), 'not solved yet');
    assert.ok(hasCross([...scramble, ...solution], slots, sideColors('White', 'Green')));
    assert.ok(!scramble.join(' ').endsWith(inverse(solution).join(' ')));
  }
});

test('options: any numbers of moves together, and none or all of them mean any', () => {
  const x = USUAL_OPTIONS;
  const cross = changeOptions(x, { type: 'Cross' });
  assert.deepEqual([lengthsFor(x), lengthsFor(cross)], [[[7, 7], [8, 8]], [[5, 5], [6, 6]]]);
  const more = changeOptions(x, { moves: toggleMoves(x, 9) });
  assert.deepEqual([more.moves['X-Cross'], lengthsFor(more)!.at(-1), more.moves.Cross], [[7, 8, 9], [9, 10], x.moves.Cross]);
  const none = changeOptions(x, { moves: toggleMoves(changeOptions(x, { moves: toggleMoves(x, 7) }), 8) });
  const all = [6, 9].reduce((o, n) => changeOptions(o, { moves: toggleMoves(o, n) }), x);
  assert.deepEqual([lengthsFor(none), lengthsFor(all), makesOthers(none, all)], [null, null, false]);
  assert.deepEqual(changeOptions({ ...x, type: 'XX-Cross', pairs: ['FL', 'BR'] }, { type: 'X-Cross' }).pairs, ['FL']);
  assert.ok(!makesOthers(x, changeOptions(x, { competition: true })));
  assert.ok(makesOthers(x, changeOptions(x, { pairs: [] })) && makesOthers(x, changeOptions(x, { see: 'Hard' })));
  // What was picked for another type doesn't matter now.
  assert.ok(!makesOthers(x, changeOptions(x, { moves: { ...x.moves, Cross: [4] } })));
});

test('the numbers of moves in words', () => {
  const say = (type: CrossType, picked: number[], see: Seen = 'Any') => { const o = { ...USUAL_OPTIONS, type, see, moves: { ...USUAL_OPTIONS.moves, [type]: picked } }; return [movesInWords(o), optionsInWords(o)]; };
  assert.deepEqual(say('X-Cross', [7, 8]), ['7 or 8 moves', 'X-Cross, 7 or 8']);
  assert.deepEqual(say('Cross', []), [null, 'Cross']);
  assert.deepEqual(say('Cross', [4, 5, 6, 7], 'Hard'), [null, 'Cross, hard']);
  assert.deepEqual(say('Cross', [4, 5]), ['5 moves or fewer', 'Cross, 5 or fewer']);
  assert.deepEqual(say('XX-Cross', [10, 11], 'Easy'), ['10 moves or more', 'XX-Cross, 10+, easy']);
  assert.deepEqual(say('X-Cross', [6]), ['6 moves or fewer', 'X-Cross, 6 or fewer']);
  assert.deepEqual(say('Cross', [4, 6, 7]), ['up to 4, 6 or 7 or more moves', 'Cross, up to 4, 6 or 7+']);
  assert.deepEqual(MOVES['X-Cross'].map(({ number }) => numberLabel('X-Cross', number)), ['≤6', '7', '8', '9+']);
});

test('what was saved until 2.1 keeps its meaning', () => {
  const old = (change: object) => readOptions({ type: 'X-Cross', pairs: ['BR'], difficulty: 'Medium', longest: 8, scrambles: 'guaranteed', competition: false, ...change });
  assert.deepEqual(old({}), USUAL_OPTIONS);
  assert.deepEqual(old({ difficulty: 'Easy', longest: 6 }).moves, { Cross: [4], 'X-Cross': [6], 'XX-Cross': [8] });
  assert.deepEqual(old({ difficulty: 'Hard', longest: 10 }).moves, { Cross: [7], 'X-Cross': [9], 'XX-Cross': [11] });
  assert.deepEqual(old({ difficulty: 'Custom', longest: 7 }).moves['X-Cross'], [6, 7]);
  assert.deepEqual(old({ difficulty: 'Custom', longest: 3 }).moves, { Cross: [4], 'X-Cross': [6], 'XX-Cross': [8] }, 'the first number is the fewest there is');
  assert.deepEqual(old({ type: 'Cross', difficulty: 'Custom', longest: 8 }).moves.Cross, [], 'that was every cross');
  assert.deepEqual(old({ scrambles: 'random' }).moves, { Cross: [], 'X-Cross': [], 'XX-Cross': [] });
  assert.deepEqual([old({ competition: true, type: 'XX-Cross', pairs: ['FL', 'BR'] })].map((o) => [o.competition, o.type, o.pairs, o.see])[0], [true, 'XX-Cross', ['FL', 'BR'], 'Any']);
});

test('what the first step 13 saved: its shortest buttons are part of the first one now', () => {
  const old = (moves: object) => readOptions({ type: 'Cross', pairs: [], moves: { Cross: [], 'X-Cross': [], 'XX-Cross': [], ...moves }, see: 'Hard', competition: false });
  for (const [saved, now] of [[[3], [4]], [[4], [4]], [[3, 4], [4]], [[3, 6], [4, 6]], [[5, 7], [5, 7]], [[3, 4, 5, 6, 7], [4, 5, 6, 7]], [[], []]]) assert.deepEqual(old({ Cross: saved }).moves.Cross, now);
  for (const [saved, now] of [[[5], [6]], [[5, 6, 7], [6, 7]], [[7, 8], [7, 8]]]) assert.deepEqual(old({ 'X-Cross': saved }).moves['X-Cross'], now);
  assert.deepEqual(old({ 'XX-Cross': [8, 9] }).moves['XX-Cross'], [8, 9]);
  assert.equal(lengthsFor(old({ Cross: [3, 4, 5, 6, 7] })), null, 'all of them still mean any');
  assert.equal(old({}).see, 'Hard');
});

test('damaged options become the usual ones', () => {
  assert.deepEqual(readOptions(undefined), USUAL_OPTIONS);
  assert.deepEqual(readOptions({ type: 'Y', pairs: ['XX', 'FR', 'FR', 3], difficulty: 'constructor', competition: 'yes', see: 'x' }), { ...USUAL_OPTIONS, pairs: ['FR'] });
  assert.deepEqual(readOptions({ moves: { Cross: [99, 4, 'x', 4], 'X-Cross': 5 } }).moves, { ...USUAL_OPTIONS.moves, Cross: [4] });
  const mine = changeOptions(USUAL_OPTIONS, { type: 'XX-Cross', pairs: ['BL'], moves: { Cross: [4], 'X-Cross': [], 'XX-Cross': [8, 11] }, see: 'Easy', competition: true });
  assert.deepEqual(readOptions(JSON.parse(JSON.stringify(mine))), mine);
});

test('data from step 3 gets the new pages without changing anything it had', () => {
  const at = 1;
  const records = [
    { kind: 'session', id: 's1', value: { page: 'solve', input: 'cube', name: 'Mine', at } },
    { kind: 'solve', id: 'a', value: { session: 's1', at, time: 9000, penalty: '', scramble: 'R U', note: 'x' } },
    { kind: 'practice', id: 'oll', value: { cases: [1, 2], filter: null, mine: [1, 2], slots: ['FR'] } },
  ];
  const history = readHistory(records);
  assert.equal(history.solves.get('s1')?.[0].note, 'x');
  assert.equal(history.current.get('solve'), 's1');
  assert.deepEqual(history.practice.get('oll')?.cases, [1, 2]);
  assert.deepEqual(history.cross, USUAL_OPTIONS);
  const names = (['cross', 'x-cross', 'xx-cross'] as const).map((page) => history.sessions.get(history.current.get(page)!)?.name);
  assert.deepEqual(names, ['Cross', 'X-Cross', 'XX-Cross'], 'each type has its own times');
});

test('rare positions are fair too: each one a single turn away comes up as often as the others', () => {
  // Of the 18 turns, these 15 move the cross or the pair at the front right. U, U2 and U' don't.
  const each = new Map<string, number>();
  for (let i = 0; i < 3000; i++) { const [m] = findPosition(solver, { pairs: ['FR'], count: 1, lengths: [1, 1] }, fairPick).solution; each.set(m, (each.get(m) ?? 0) + 1); }
  assert.equal(each.size, 15);
  for (const [m, n] of each) assert.ok(Math.abs(n - 200) < 6 * Math.sqrt(200), `${m}: ${n} of 3000, expected 200`);
});
