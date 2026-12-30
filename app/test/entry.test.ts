import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CENTERS, certain, check, type Colors, stateOf } from '../src/beginner/entry/checking.ts';
import { ColorEntry, SIDES, squaresOf } from '../src/beginner/entry/ColorEntry.ts';
import { HELD, planFor } from '../src/beginner/plan.ts';
import { type Color, COLORS } from '../src/cube/colors.ts';
import { inWords, wordsFor } from '../src/cube/colorNames.ts';
import { applyMoves, type CubeState, PIECE_PLACES, SOLVED } from '../src/cube/cube.ts';
import type { Face } from '../src/cube/geometry.ts';
import { seededRandom } from './fake-cube.ts';

const random = seededRandom(40);
const below = (n: number) => Math.floor(random() * n);
const pick = <T>(from: readonly T[]): T => from[below(from.length)];
const scrambled = (): CubeState => applyMoves(SOLVED, Array.from({ length: 25 }, (_, i) => 'URFDLB'[(i * 7 + below(5)) % 6] + pick(['', "'", '2'])));
const colorsOf = (state: CubeState): Color[] => [...state].map((letter) => HELD[letter as Face]);

function setup() {
  const waits: (() => void)[] = [];
  const entry = new ColorEntry({ certain: async (c) => certain(c), check: async (c) => check(c) }, (_, work) => { waits.push(work); return () => { waits.length = 0; }; });
  return { entry, waits };
}
/** Someone who reads what is asked for, and looks at their cube. Squares that are filled in already are compared. */
async function typeIn(entry: ColorEntry, cube: Colors): Promise<void> {
  for (let i = 0; entry.status.at !== 'end'; i++) {
    assert.ok(i < 30);
    const { side } = entry.status;
    if (entry.status.at === 'hold') await entry.holds();
    const squares = squaresOf(SIDES[side]);
    for (let k = 0; entry.status.square !== null; k++) {
      assert.ok(k < 9);
      await entry.fill(cube[squares[entry.status.square]]!);
    }
    if (squares.some((s) => entry.status.seen[s] !== cube[s])) { await entry.doesNotMatch(); continue; }
    await entry.next();
  }
}

test('200 random cubes typed in side by side are accepted and right, nothing that was filled in goes away, and it never goes back', async () => {
  let saved = 0;
  for (let n = 0; n < 200; n++) {
    const state = scrambled();
    const cube = colorsOf(state);
    const { entry } = setup();
    let count = 0;
    const fill = entry.fill.bind(entry);
    entry.fill = (c) => { count++; return fill(c); };
    let last = entry.status;
    entry.subscribe(() => {
      const now = entry.status;
      if (now.at !== 'end') {
        assert.ok(last.seen.every((c, i) => !c || now.seen[i] === c), 'it stays');
        assert.ok(now.seen.every((c, i) => !c || c === cube[i]), 'and is right');
        assert.ok(now.side >= last.side && !now.isBack && !now.isOdd);
      }
      last = now;
    });
    await typeIn(entry, cube);
    const { verdict } = entry.status;
    assert.deepEqual(verdict?.colors, cube);
    assert.deepEqual([verdict?.turned, verdict?.problem], [[], null]);
    assert.equal(stateOf(verdict!.colors!), state);
    assert.ok(planFor(state).chunks.length);
    saved += 48 - count;
  }
  assert.ok(saved / 200 > 6, `${saved / 200} squares filled in by themselves`);
});

const TURN = [6, 3, 0, 7, 4, 1, 8, 5, 2];
test('100 cubes with one side entered turned are put right, and it says which one', async () => {
  let same = 0;
  for (let n = 0; n < 100; n++) {
    const cube = colorsOf(scrambled());
    const side = below(6);
    let its = cube.slice(side * 9, side * 9 + 9);
    for (let q = 1 + below(3); q--;) its = TURN.map((i) => its[i]);
    const entered = cube.map((c, i) => (Math.floor(i / 9) === side ? its[i % 9] : c));
    if (entered.join() === cube.join()) { same++; continue; }
    const { entry } = setup();
    // Whatever would be filled in by itself is what they see, so they enter it as they hold it.
    await typeIn(entry, entered);
    const { verdict } = entry.status;
    assert.deepEqual(verdict?.colors, cube, `${n}`);
    assert.deepEqual(verdict?.turned, [cube[side * 9 + 4]]);
  }
  assert.ok(same < 3);
});

/** Never taken for a cube that is fine as it was entered. */
const isRefused = (cube: Colors) => {
  const { colors, turned, problem, isSolved } = check(cube);
  assert.ok(!isSolved && (!colors || turned.length > 0));
  if (colors) { assert.notDeepEqual(colors, cube); assert.ok(planFor(stateOf(colors)).chunks.length); } else assert.ok(problem);
  return { hidden: colors !== null, problem };
};
const [CORNERS, EDGES] = [3, 2].map((n) => PIECE_PLACES.filter((places) => places.length === n));
const moved = (cube: Colors, from: readonly number[], to: readonly number[]) => cube.map((c, i) => (to.includes(i) ? cube[from[to.indexOf(i)]] : c));

test('wrong stickers, twisted corners, flipped edges and swapped pieces are never accepted', async () => {
  for (let n = 0; n < 100; n++) {
    const cube = colorsOf(scrambled());
    const at = pick(cube.map((_, i) => i).filter((i) => i % 9 !== 4));
    const wrong = cube.map((c, i) => (i === at ? pick(COLORS.filter((x) => x !== c)) : c));
    const { problem, hidden } = isRefused(wrong);
    assert.ok(!hidden && problem?.kind === 'counts');
    const { marked } = check(wrong);
    assert.ok(marked.includes(at), 'the wrong one is marked');
    if (n < 25) { const { entry } = setup(); await typeIn(entry, wrong); assert.ok(entry.status.verdict && !entry.status.verdict.colors); }
  }
  let hidden = 0;
  for (let n = 0; n < 50; n++) {
    const cube = colorsOf(scrambled());
    const [a, b, c] = pick(CORNERS);
    const twisted = isRefused(moved(cube, [b, c, a], [a, b, c]));
    const edge = pick(EDGES);
    const flipped = isRefused(moved(cube, [edge[1], edge[0]], edge));
    const kind = pick([CORNERS, EDGES]);
    const one = pick(kind);
    const other = pick(kind.filter((p) => p !== one));
    const swapped = isRefused(moved(moved(cube, [...other, ...one], [...one, ...other]), [], []));
    for (const r of [twisted, flipped, swapped]) if (r.hidden) hidden++; else assert.equal(r.problem?.kind, 'impossible');
  }
  assert.ok(hidden <= 3, `${hidden} of 150 look like a side that was held differently`);
});

test('a solved cube says so, a piece can be there twice, and nonsense is noticed', () => {
  assert.equal(check(colorsOf(SOLVED)).isSolved, true);
  const cube = colorsOf(SOLVED);
  const twice = moved(cube, EDGES[0], EDGES[3]);
  assert.ok(['counts', 'twice'].includes(check(twice).problem!.kind));
  assert.equal(check(cube.map((c, i) => (i % 9 === 4 ? c : COLORS[i % 6]))).colors, null);
});

test('clicking squares, going back, the colors of a square, and "it doesn’t match"', async () => {
  const { entry, waits } = setup();
  assert.deepEqual([entry.status.at, entry.status.seen], ['hold', CENTERS]);
  await entry.holds();
  assert.equal(entry.status.square, 0);
  await entry.fill('Red'); await entry.fill('Blue');
  assert.equal(entry.status.square, 2);
  await entry.tap(0);
  assert.equal(entry.status.square, 0);
  await entry.tap(0);
  assert.equal(entry.status.typed[18], COLORS[(COLORS.indexOf('Red') + 1) % 6]);
  waits.forEach((w) => w());
  await entry.letGo();
  assert.equal(entry.status.square, 2);
  await entry.back();
  assert.deepEqual([entry.status.square, entry.status.typed[18]], [0, null], 'the last one that was changed');
  await entry.goTo(3);
  assert.equal(entry.status.side, 0, 'not there yet');
  entry.startOver();
  assert.deepEqual(entry.status.typed, CENTERS);

  const cube = colorsOf(scrambled());
  for (let side = 0; side < 6; side++) {
    await entry.holds();
    while (entry.status.square !== null) await entry.fill(cube[squaresOf(SIDES[side])[entry.status.square]]!);
    if (squaresOf(SIDES[side]).some((s) => !entry.status.typed[s])) break;
    await entry.next();
  }
  assert.ok(entry.status.seen.filter(Boolean).length > entry.status.typed.filter(Boolean).length);
  await entry.doesNotMatch();
  assert.deepEqual(entry.status.seen, entry.status.typed);
  assert.notEqual(entry.status.square, null);
});

test('own sticker colors have their own names, each with a letter to type', () => {
  const standard = { White: '#f4f4f4', Yellow: '#ffd60a', Red: '#e21e24', Orange: '#ff7a00', Blue: '#145cf0', Green: '#0ea450' };
  assert.deepEqual(COLORS.map((c) => wordsFor(standard)[c].name), [...COLORS]);
  const pink = wordsFor({ ...standard, White: '#ff7fc8', Orange: '#8e44ff' });
  assert.deepEqual([pink.White, pink.Orange], [{ name: 'Pink', key: 0 }, { name: 'Purple', key: 1 }]);
  assert.equal(inWords('Bring the white and orange edge up. White is finished, the white cross too.', pink), 'Bring the pink and purple edge up. Pink is finished, the white cross too.');
  const blues = wordsFor({ ...standard, Green: '#64a5ff', Blue: '#0d2a8a' });
  assert.deepEqual([blues.Green.name, blues.Blue.name], ['Light blue', 'Dark blue']);
  assert.equal(new Set(COLORS.map((c) => blues[c].name[blues[c].key].toLowerCase())).size, 6);
  assert.equal(wordsFor(null).White.name, 'White');
});
