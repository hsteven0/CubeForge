import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { type Slot, SLOTS } from '../src/cases/cases.ts';
import { findPosition } from '../src/cross/findPosition.ts';
import { isGoalDone, undoesGoal } from '../src/cross/goal.ts';
import { changeOptions, CROSS_TYPES, DIFFICULTIES, lengthsFor, makesOthers, PAIRS_IN, readOptions, USUAL_OPTIONS } from '../src/cross/options.ts';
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

for (const type of CROSS_TYPES) test(`${type}: every difficulty gives a right scramble, a shortest solution of the right length and the right pairs`, () => {
  for (const difficulty of [...DIFFICULTIES, 'Random'] as const) for (let n = 0; n < 12; n++) {
    const pairs = SLOTS.filter(() => fairPick(3) === 0).slice(0, PAIRS_IN[type]);
    const base = { ...USUAL_OPTIONS, type, pairs };
    const options = difficulty === 'Random' ? { ...base, scrambles: 'random' as const } : changeOptions(base, difficulty === 'Custom' ? { longest: 3 + n } : { difficulty });
    const lengths = lengthsFor(options);
    const { position, slots, solution } = findPosition(solver, { pairs, count: PAIRS_IN[type], lengths }, fairPick);
    assert.ok(pairs.every((s) => slots.includes(s)) && new Set(slots).size === PAIRS_IN[type]);
    assert.ok(solution.length >= (lengths?.[0] ?? 1) && solution.length <= (lengths?.[1] ?? 14), `${difficulty} ${solution.length}`);
    const scramble = makeScramble({ set: 'cross', position, slots, shortest: solution.length }, fairPick, 0);
    assert.deepEqual(toPieces(applyMoves(SOLVED, scramble)), position);
    assert.ok(!hasCross(scramble, slots, sideColors('White', 'Green')), 'not solved yet');
    assert.ok(hasCross([...scramble, ...solution], slots, sideColors('White', 'Green')));
    assert.ok(!scramble.join(' ').endsWith(inverse(solution).join(' ')));
  }
});

test('options: difficulty sets the longest solution, and a number by hand makes it Custom', () => {
  const x = USUAL_OPTIONS;
  assert.deepEqual(lengthsFor(x), [7, 8]);
  assert.equal(changeOptions(x, { difficulty: 'Hard' }).longest, 10);
  assert.equal(changeOptions(x, { type: 'Cross' }).longest, 6);
  assert.equal(changeOptions(changeOptions(x, { difficulty: 'Hard' }), { type: 'XX-Cross' }).longest, 12);
  const mine = changeOptions(x, { longest: 9 });
  assert.deepEqual([mine.difficulty, lengthsFor(mine)], ['Custom', [1, 9]]);
  assert.equal(changeOptions(mine, { type: 'Cross' }).longest, 8, 'a cross never needs more');
  assert.equal(changeOptions(x, { longest: 0 }).longest, 3);
  assert.equal(lengthsFor(changeOptions(x, { scrambles: 'random' })), null);
  assert.deepEqual(changeOptions({ ...x, type: 'XX-Cross', pairs: ['FL', 'BR'] }, { type: 'X-Cross' }).pairs, ['FL']);
  assert.ok(!makesOthers(x, changeOptions(x, { competition: true })));
  assert.ok(makesOthers(x, changeOptions(x, { pairs: [] })));
});

test('damaged options become the usual ones', () => {
  assert.deepEqual(readOptions(undefined), USUAL_OPTIONS);
  assert.deepEqual(readOptions({ type: 'Y', pairs: ['XX', 'FR', 'FR', 3], difficulty: 'Custom', longest: 99, competition: 'yes' }),
    { ...USUAL_OPTIONS, pairs: ['FR'], difficulty: 'Custom', longest: 10 });
  const mine = changeOptions(USUAL_OPTIONS, { type: 'XX-Cross', pairs: ['BL'], difficulty: 'Easy', competition: true });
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
