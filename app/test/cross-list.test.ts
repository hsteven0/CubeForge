// The list of solutions: compared with the examples of the design, and checked on random cubes.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { type Slot, SLOTS } from '../src/cases/cases.ts';
import { algSpeed } from '../src/cross/algSpeed.ts';
import { allSolutions, TooLong } from '../src/cross/allSolutions.ts';
import { COSTS, LIST } from '../src/cross/costs.ts';
import { LEVELS, type Level, LIMITS, MOVES } from '../src/cross/difficulty.ts';
import { findList, listFor, solveFromHere } from '../src/cross/find.ts';
import { asUsual, type Front, FRONTS, inHands, ONLY_USUAL, slotInHands, TURN_TO } from '../src/cross/holding.ts';
import { difference, makeList, rateTurns, seeing } from '../src/cross/list.ts';
import { CROSS_TYPES, type CrossType, lengthsFor, PAIRS_IN, USUAL_OPTIONS } from '../src/cross/options.ts';
import { CrossSolver } from '../src/cross/solver.ts';
import { wordsFor } from '../src/cube/colorNames.ts';
import { type Color, COLORS, isSideOf, sideColors } from '../src/cube/colors.ts';
import { applyMoves, SOLVED, turnBack } from '../src/cube/cube.ts';
import { type Move, parseAlgorithm } from '../src/cube/notation.ts';
import { FACE_TURNS, toPieces } from '../src/cube/pieces.ts';
import { newPlan } from '../src/pages/cross/Planning.ts';
import { copyText, reasonsFor, thumbText } from '../src/pages/cross/words.ts';
import { fairPick, makeScramble, randomPosition } from '../src/scramble/makeScramble.ts';
import { crossGlow } from '../src/smart/glow.ts';
import { crossGoal } from '../src/smart/goals.ts';
import { hasCross } from './cross-check.ts';

const load = (name: string) => new Uint8Array(readFileSync(`tables/${name}.tbl`));
const tables = { cross: load('cross'), xcross: load('xcross') };
const solver = new CrossSolver(tables);
const DESIGN = new URL('../../design/cross/', import.meta.url);
/** The design isn't on GitHub. */
const noDesign = !existsSync(DESIGN) && 'the design folder is not here';
/** With other costs than the first ones the examples can't be the same any more. */
const FIRST = { thumbOnTop: 0.8, thumbAtBottom: 0.8, thumbOnBack: 1.1, regrip: 1.5, backTurn: 0.7, moreHalfTurns: 0.8, otherFront: 0.9, notHomeAtEnd: 0.7, pairInFront: 0.8 };
const isAdjusted = JSON.stringify(COSTS) !== JSON.stringify(FIRST) && 'the costs were adjusted';

test('algSpeed gives the same numbers as the original', { skip: noDesign }, async () => {
  const old = await import(new URL('algSpeed.js', DESIGN).href);
  const starts: [number, number, number][] = old.startsOf();
  const toStart = ([left, right, cost]: [number, number, number]) => ({ grips: [left, right] as const, cost });
  for (let i = 0; i < 4000; i++) {
    const letters = i % 4 ? 'URFDLB' : 'URFDLBudrlfbMESxyz';
    const moves = Array.from({ length: 1 + fairPick(13) }, () => letters[fairPick(letters.length)] + ['', '2', "'"][fairPick(3)]);
    const text = moves.join(' ');
    const [one, all] = [old.algSpeed(starts[i % 5], text, true), old.algSpeed(null, text, true)];
    const same = (mine: ReturnType<typeof algSpeed>, theirs: any) => assert.deepEqual([mine.speed, mine.regrips, [...mine.start], [...mine.end]], [theirs.v, theirs.regrips, theirs.start, theirs.end], text);
    same(algSpeed(moves, [toStart(starts[i % 5])]), one);
    same(algSpeed(moves, starts.map(toStart)), all);
  }
});

interface ListOf { see: Level; z: number; l: { m: string; k: number; v: number; g: number; e: number; b: number; s: number[]; x: Slot[] }[] }
interface Example extends ListOf { t: CrossType; p: Slot[]; s: string; n: number; w: number[]; f?: ListOf }
test('all 186 examples: the same lists, ratings, grips and difficulty, for pairs at random and for picked ones', { skip: noDesign || isAdjusted }, () => {
  const examples: Example[] = JSON.parse(readFileSync(new URL('examples.json', DESIGN), 'utf8'));
  assert.deepEqual([examples.length, examples.filter((e) => e.f).length], [186, 156]);
  for (const { t, p, s, n, w, f, ...any } of examples) {
    const position = toPieces(applyMoves(SOLVED, s.split(' ')));
    assert.equal(t, CROSS_TYPES[p.length]);
    assert.equal(f !== undefined, p.length > 0);
    const compare = (wanted: ListOf, fronts?: readonly Front[]) => {
      const { solutions, shortest, easiest, level } = listFor(tables, solver, position, p, undefined, fronts);
      assert.deepEqual([shortest, easiest, level], [n, wanted.z, wanted.see], s);
      assert.deepEqual(solutions.map((x) => ({
        m: x.moves.join(' '), k: x.front, v: Number(x.rating.toFixed(1)), g: x.regrips, e: Number(x.endsHome), b: p.filter((slot) => slotInHands(slot, x.front)[0] === 'B').length, s: [...x.start], x: x.also,
      })), wanted.l, s);
      return solutions[easiest];
    };
    const { moves, front } = compare(any);
    const seen = seeing(position, asUsual(moves, front).map((m) => FACE_TURNS.indexOf(m)), front, p);
    assert.deepEqual([Number(seen.value.toFixed(1)), seen.cross, seen.pairs, seen.flipped, seen.hidden], w, s);
    if (f) compare(f, ONLY_USUAL);
  }
});

test('the limits are the ones of the design', { skip: noDesign }, () => {
  const limits: Record<string, number[]> = JSON.parse(readFileSync(new URL('limits.json', DESIGN), 'utf8'));
  const mine = CROSS_TYPES.flatMap((type) => LIMITS[type].map(({ from, to, medium }) => [`${type} ${from}-${to}`, [...medium]]));
  assert.deepEqual(Object.fromEntries(mine), limits);
});

test('all solutions: every one is right, none is there twice, and none is missing', () => {
  for (let n = 0; n < 30; n++) {
    const slots = SLOTS.filter(() => fairPick(2)).slice(0, n % 3);
    const position = toPieces(applyMoves(SOLVED, Array.from({ length: 4 }, () => FACE_TURNS[fairPick(18)])));
    const shortest = solver.solve(position, slots)!.length;
    if (!shortest) continue;
    const longest = Math.min(4, shortest + 1);
    const found = allSolutions(tables, solver, position, slots, longest).map((l) => l.map((t) => FACE_TURNS[t]).join(' '));
    // The same without any table, which stops at the first moment it's solved too.
    const plain: string[] = [];
    const goal = crossGoal(slots);
    const state = (moves: Move[]) => applyMoves(SOLVED, moves);
    const from = makeScramble({ set: 'cross', position, slots, shortest }, fairPick, 0);
    const go = (moves: Move[], last: number) => {
      if (goal(state([...from, ...moves]))) return void plain.push(moves.join(' '));
      if (moves.length === Math.min(3, longest)) return;
      for (let t = 0; t < 18; t++) { const f = Math.floor(t / 3); if (f !== last && f + 3 !== last) go([...moves, FACE_TURNS[t]], f); }
    };
    if (n < 6) { go([], -1); assert.deepEqual(plain.sort(), found.filter((l) => l.split(' ').length <= 3).sort()); }
    assert.equal(new Set(found).size, found.length);
  }
  assert.throws(() => allSolutions(tables, solver, toPieces(applyMoves(SOLVED, parseAlgorithm("R U F2 L' B D2 R' F U2 L B' D R2 F'"))), ['FR', 'BL'], 13, performance.now() - 1), TooLong);
});

const WAYS = COLORS.flatMap((top) => COLORS.filter((front) => isSideOf(top, front)).map((front) => [top, front] as [Color, Color]));
test('random cubes: every solution in a list really solves it, as it is held, for all 24 ways, and it follows the rules', () => {
  for (let n = 0; n < 72; n++) {
    const position = randomPosition('any', fairPick);
    const slots = SLOTS.toSorted(() => fairPick(3) - 1).slice(0, n % 3);
    const { solutions, shortest, easiest } = listFor(tables, solver, position, slots);
    const scramble = makeScramble({ set: 'cross', position, slots, shortest }, fairPick, 0);
    const state = applyMoves(SOLVED, scramble);
    assert.ok(solutions.length >= 1 && solutions.length <= LIST.most && solutions[easiest]);
    assert.ok(solutions.some((s) => s.moves.length === shortest), 'one of the shortest is there');
    solutions.forEach((s, i) => {
      const usual = asUsual(s.moves, s.front);
      assert.deepEqual(inHands(usual, s.front), s.moves);
      assert.ok(hasCross([...scramble, ...usual], slots, sideColors(...WAYS[n % 24])));
      // The same with the whole cube really turned first.
      assert.ok(crossGoal(slots)(turnBack(applyMoves(state, [...(s.front ? [TURN_TO[s.front]] : []), ...s.moves]))));
      assert.ok(s.moves.length === shortest || s.moves.length === shortest + 1);
      if (i > 0 && i < solutions.length - 1) assert.ok(s.rating >= solutions[i - 1].rating);
      for (const other of s.also) assert.ok(hasCross([...scramble, ...usual], [...slots, other], sideColors('White', 'Green')));
      // What glows is known for every one of them.
      assert.ok(crossGlow(state, usual, slots)!.first.length > 0);
      assert.ok(reasonsFor(s).length > 0);
    });
    solutions.slice(0, -1).forEach((a, i) => solutions.slice(i + 1, -1).forEach((b) => assert.ok(difference(asUsual(a.moves, a.front), asUsual(b.moves, b.front)) >= LIST.apart)));
  }
});

test('a picked pair stays where it was picked: nothing turns the whole cube, for every pair and every two pairs', async () => {
  const both = SLOTS.flatMap((a, i) => SLOTS.slice(i + 1).map((b) => [a, b]));
  const choices = [...SLOTS.map((s) => ({ count: 1, pairs: [s] })), ...SLOTS.map((s) => ({ count: 2, pairs: [s] })), ...both.map((pairs) => ({ count: 2, pairs }))];
  for (const { count, pairs } of choices) for (let n = 0; n < 12; n++) {
    const { position, slots, list } = (await findList(tables, solver, { pairs, count, lengths: null, see: 'Any' }, fairPick))!;
    assert.ok(slots.length === count && pairs.every((s) => slots.includes(s)));
    const scramble = makeScramble({ set: 'cross', position, slots, shortest: list.shortest }, fairPick, 0);
    const colors = sideColors(...WAYS[(n * 5 + pairs.length) % 24]);
    assert.ok(list.solutions.some((s) => s.moves.length === list.shortest));
    for (const { front, moves } of list.solutions) {
      assert.equal(front, 0);
      assert.ok(hasCross([...scramble, ...moves], slots, colors), `${pairs} ${scramble.join(' ')} / ${moves.join(' ')}`);
    }
  }
});

test('without a picked pair another side may be in front, also when a cross remembers one', async () => {
  for (const { count, pairs } of [{ count: 0, pairs: ['BR'] as Slot[] }, { count: 1, pairs: [] }, { count: 2, pairs: [] }]) {
    let turned = 0;
    for (let n = 0; n < 25; n++) turned += (await findList(tables, solver, { pairs, count, lengths: null, see: 'Any' }, fairPick))!.list.solutions.filter((s) => s.front).length;
    assert.ok(turned > 0, `${count} pairs`);
  }
});

test('with only one solution there is a list of one', () => {
  const state = applyMoves(SOLVED, ['R']);
  const list = makeList('Cross', toPieces(state), [], [[FACE_TURNS.indexOf("R'")]]);
  assert.deepEqual([list.solutions.length, list.solutions[0].moves.length, list.easiest, list.shortest], [1, 1, 0, 1]);
  const real = listFor(tables, solver, toPieces(state), []);
  assert.ok(real.solutions[0].moves.length === 1);
});

for (const type of CROSS_TYPES) test(`${type}: every choice of moves and of how hard to see gives a cube that fits`, async () => {
  for (const { number } of MOVES[type]) for (const see of LEVELS) for (const pairs of [[], SLOTS.slice(0, PAIRS_IN[type]), SLOTS.slice(-PAIRS_IN[type] || 4)]) {
    const options = { type, moves: { ...USUAL_OPTIONS.moves, [type]: [number] } };
    const found = (await findList(tables, solver, { pairs, count: PAIRS_IN[type], lengths: lengthsFor(options), see }, fairPick))!;
    const again = listFor(tables, solver, found.position, found.slots, undefined, PAIRS_IN[type] && pairs.length ? ONLY_USUAL : FRONTS);
    assert.deepEqual(again, found.list);
    const { from, to } = MOVES[type].find((m) => m.number === number)!;
    assert.ok(again.shortest >= from && again.shortest <= to);
    assert.equal(again.level, see);
  }
});

test('with several numbers of moves on, each one comes up equally often, also when it has to be hard to see', async () => {
  for (const [type, picked, see] of [['Cross', [4, 7], 'Any'], ['X-Cross', [6, 8, 9], 'Any'], ['XX-Cross', [8, 9, 10], 'Any'], ['Cross', [4, 5, 6], 'Hard']] as const) {
    const count = PAIRS_IN[type];
    const lengths = lengthsFor({ type, moves: { ...USUAL_OPTIONS.moves, [type]: picked } });
    const times = picked.map(() => 0);
    const each = 30;
    const all = each * picked.length;
    for (let i = 0; i < all; i++) {
      const { list } = (await findList(tables, solver, { pairs: [], count, lengths, see }, fairPick))!;
      times[picked.findIndex((n) => { const { from, to } = MOVES[type].find((m) => m.number === n)!; return list.shortest >= from && list.shortest <= to; })]++;
    }
    // Five times the usual difference.
    for (const n of times) assert.ok(Math.abs(n - each) < 5 * Math.sqrt(each * (1 - 1 / picked.length)), `${type} ${picked}: ${times}`);
  }
});

test('looking for one can be stopped in between', async () => {
  const hard = { pairs: [], count: 0, lengths: [[1, 4]] as const, see: 'Hard' as const };
  let asked = 0;
  for (let i = 0; i < 40; i++) if ((await findList(tables, solver, hard, fairPick, async () => { asked++; return false; })) === null) break;
  assert.ok(asked > 0);
});

test('from here: it solves the cube the way it is held, also when there is no time to look for longer ones', () => {
  for (let n = 0; n < 40; n++) {
    const slots = SLOTS.slice(0, n % 3);
    const held = applyMoves(SOLVED, [...Array.from({ length: 12 }, () => FACE_TURNS[fairPick(18)]), ...[[], ['y'], ['x2'], ["z'", 'y']][n % 4]]);
    const names = [...'URFDLB'].map((side) => 'URFDLB'[[...'URFDLB'].findIndex((_, i) => held[i * 9 + 4] === side)]).join('');
    const position = toPieces(turnBack(held));
    const { length } = solver.solve(position, slots)!;
    // Without any time it gives up as soon as it looks at the clock, and there is still an answer.
    for (const time of [1000, -1]) {
      const found = solveFromHere(tables, solver, position, slots, names, time)!;
      assert.ok(crossGoal(slots)(turnBack(applyMoves(held, found.moves))));
      assert.deepEqual([...found.start], [0, 0]);
      assert.ok(found.moves.length === length || found.moves.length === length + 1);
    }
  }
  assert.equal(solveFromHere(tables, solver, toPieces(SOLVED), []), null);
});

test('one thumb on the back is only for a first half turn, and then it ends in home grip', () => {
  assert.deepEqual([...rateTurns(["B", "R'", 'D']).start], [0, 1], 'the example of the design');
  assert.equal(rateTurns(["B", "R'", 'D']).regrips, 0);
  for (let i = 0; i < 400; i++) {
    const moves = Array.from({ length: 2 + fairPick(6) }, () => FACE_TURNS[fairPick(18)]);
    const { start } = rateTurns(moves);
    if (start[1] === 2) assert.equal(moves[0], 'R2');
    if (start[0] === 2) assert.equal(moves[0], 'L2');
  }
});

test('the text to copy leads to the same cube, with any colors on top and in front', () => {
  for (const [top, front] of WAYS) {
    const position = randomPosition('any', fairPick);
    const slots = SLOTS.slice(0, fairPick(3));
    const list = listFor(tables, solver, position, slots);
    const moves = makeScramble({ set: 'cross', position, slots, shortest: list.shortest }, fairPick, 0);
    const scramble = { moves, state: applyMoves(SOLVED, moves), spot: null, wanted: 'any' as const, cross: { type: CROSS_TYPES[slots.length], pairs: slots, list } };
    const colors = { top, front, words: wordsFor(null) };
    list.solutions.forEach((solution, pick) => {
      const text = copyText({ ...newPlan(scramble), stage: 'solution', pick }, colors, 'r');
      const line = (name: string) => new RegExp(`^${name}: (.*?)(?: \\((.*)\\))?$`, 'm').exec(text)!;
      assert.equal(line('Scramble')[2], `${top.toLowerCase()} on top, ${front.toLowerCase()} in front`);
      const all = [line('Scramble'), line('Solution')].flatMap((l) => parseAlgorithm(l[1]));
      assert.ok(crossGoal(slots)(turnBack(applyMoves(SOLVED, all))), text);
      assert.equal(line('Solution')[2], `${solution.moves.length} moves`);
      const side = (['F', 'L', 'B', 'R'] as const)[solution.front];
      assert.equal(line('Start')[1], [...(solution.front ? [`${sideColors(top, front)[side].toLowerCase()} in front`] : []), (thumbText(solution) ?? 'home grip').replace(/^./, (c) => c.toLowerCase())].join(', '));
      assert.match(text, pick ? new RegExp(`Number ${pick + 1} of ${list.solutions.length}`) : /Nicest\./);
      assert.match(text, new RegExp(`${list.level} to see\\.`));
    });
    const solution = list.solutions[0];
    const here = { solution, usual: asUsual(solution.moves, solution.front), turn: TURN_TO[solution.front] };
    const text = copyText({ ...newPlan(scramble), stage: 'solution', here, own: ['R', 'U2'] }, colors, 'r');
    assert.match(text, new RegExp(`Then I turned: R U2${here.turn && ` ${here.turn}`}\n`));
  }
});
