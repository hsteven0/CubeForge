import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyMove, applyMoves, type CubeState, holdStraight, ROTATIONS, SOLVED } from '../src/cube/cube.ts';
import { COLORS, isSideOf, sideColors } from '../src/cube/colors.ts';
import { type Face, PLACES, rotate, type Vec } from '../src/cube/geometry.ts';
import { inverse } from '../src/cube/notation.ts';
import { makeScramble, fairPick } from '../src/scramble/makeScramble.ts';
import { asHandsSaw, waysHeld } from '../src/smart/breakdown/rotations.ts';
import { type Breakdown, breakDown, spreadTimes } from '../src/smart/breakdown/breakdown.ts';
import { pack, readRecording } from '../src/smart/recording.ts';
import { seededRandom } from './fake-cube.ts';
import { type MadeUp, madeUpSolve, type Options } from './made-up-solves.ts';

const MANY = Number(process.env.SOLVES ?? 300);
const SEED = Number(process.env.SEED ?? 1);

const PAIRS_WITH: Record<string, number> = { Cross: 0, 'X-Cross': 1, 'XX-Cross': 2, 'XXX-Cross': 3 };
/** How many pairs are in after a cross or pair step, going by its name. */
const pairsAfter = (name: string) => PAIRS_WITH[name] ?? 1 + ['first', 'second', 'third', 'fourth'].findLastIndex((w) => name.toLowerCase().includes(w));
/** Looking at the stickers only: how many pairs are in next to a whole cross, after turning the bottom layer the best way. */
function pairsIn(state: CubeState, bottom: string): number {
  const down = PLACES['URFDLB'.indexOf(bottom) * 9 + 4].normal;
  const depth = (c: readonly number[]) => c[0] * down[0] + c[1] * down[1] + c[2] * down[2];
  return Math.max(...[0, 1, 2, 3].map((n) => {
    const now = applyMoves(state, Array(n).fill(bottom));
    const isRight = (which: (c: readonly number[]) => boolean) => PLACES.every(({ cubie }, i) => !which(cubie) || now[i] === SOLVED[i]);
    if (!isRight((c) => depth(c) === 1 && c.filter(Boolean).length === 2)) return -1;
    // A slot is the edge in the middle layer, and the corner below it.
    const slots = PLACES.map((p) => p.cubie).filter((c, i, all) => depth(c) === 0 && c.filter(Boolean).length === 2 && all.indexOf(c) === i && all.findIndex((o) => String(o) === String(c)) === i);
    const whole = slots.filter((e) => isRight((c) => String(c) === String(e) || String(c) === String(e.map((v, k) => v + down[k]))));
    // Or halves of two pairs: the edge is where it belongs, and the corner in the same slot belongs next to the cross as it is turned now.
    const axis = down.findIndex(Boolean);
    const isStill = (cubie: readonly number[]) => PLACES.every((p, i) => String(p.cubie) !== String(cubie) || state[i] === SOLVED[i]);
    const halves = slots.filter((e) => {
      const below = rotate(e.map((v, k) => v + down[k]) as unknown as Vec, axis, (-down[axis] * n * Math.PI) / 2).map(Math.round);
      return isStill(e) && isRight((c) => c.every((v, k) => v === below[k]));
    });
    return Math.max(whole.length, halves.length);
  }));
}

/** Solves whose steps have other names than planned, because by chance a pair was in already. */
let others = 0;
/** Checks a breakdown against what is known about the solve. */
function check({ recording, total, steps, bottom }: MadeUp, found: Breakdown, what: string): void {
  assert.equal(found.why, null, what);
  const names = (all: { name: string; skipped?: boolean }[]) => all.map((c) => [c.name, c.skipped ?? false]);
  if (JSON.stringify(names(found.cards)) !== JSON.stringify(names(steps))) others++;
  assert.deepEqual(names(found.cards.slice(-2)), names(steps.slice(-2)), what);
  assert.equal(found.cards[0].about, sideColors(recording.top, recording.front)[bottom as Face].toLowerCase(), what);
  const timeOf = (to: number) => (to ? recording.moves[to - 1].time! : 0);
  const states = recording.moves.reduce((all, m) => [...all, applyMove(all.at(-1)!, m.move)], [recording.start]);
  let end = 0;
  let done = 0;
  found.cards.forEach((card, i) => {
    assert.equal(card.start, end, `${what}: ${card.name} starts`);
    done += card.items.reduce((sum, x) => sum + (x.kind === 'move' ? (x.move.endsWith('2') ? 2 : 1) : 0), 0);
    assert.equal(card.end, Math.max(end, timeOf(done)), `${what}: ${card.name} ends after its last turn`);
    end = card.end;
    assert.equal(card.moves, card.items.filter((x) => x.kind === 'move').length);
    if (i >= found.cards.length - 2) return;
    // Everything up to its name is really in, apart from turning the bottom layer, and that isn't later than planned.
    const pairs = pairsAfter(card.name);
    assert.ok(pairsIn(states[done], bottom) >= pairs, `${what}: ${card.name} is in`);
    assert.ok(done <= steps.find((s) => !/LL/.test(s.name) && pairsAfter(s.name) >= pairs)!.to, `${what}: ${card.name} isn't later than planned`);
  });
  assert.deepEqual(found.cards.slice(-2).map((c) => c.end), steps.slice(-2).map((s) => Math.max(timeOf(steps.at(-3)!.to), timeOf(s.to))), what);
  assert.equal(end, total);
  // What is on screen really solves it, done on a cube from the scramble, rotations included.
  const shown = found.cards.flatMap((c) => c.items.map((x) => x.move));
  assert.equal(holdStraight(applyMoves(recording.start, shown)), SOLVED, `${what}: ${shown.join(' ')}`);
}

const WAYS = COLORS.flatMap((top) => COLORS.filter((front) => isSideOf(top, front)).map((front) => [top, front] as const));

const KINDS: [name: string, options: Options][] = [
  ['usual', {}], ['X-Cross', { inCross: 1 }], ['XX-Cross', { inCross: 2 }], ['pairs together', { together: true }],
  ['OLL skipped', { skipOll: true }], ['PLL skipped', { skipPll: true }], ['PLL skipped, last top turn', { skipPll: true, lastTopTurn: true }],
  ['both skipped', { skipOll: true, skipPll: true }], ['both skipped, last top turn', { skipOll: true, skipPll: true, lastTopTurn: true }],
  ['two looks', { twoLooks: true }], ['last top turn', { lastTopTurn: true }],
];

test(`${MANY} made-up solves: every step, move and time as known, for all six colors and all 24 ways to hold the cube`, () => {
  const random = seededRandom(SEED);
  const bottoms = new Set<string>();
  const crosses = new Set<string>();
  let again = 0;
  for (let n = 0; n < MANY;) {
    const [name, options] = KINDS[n % KINDS.length];
    const solve = madeUpSolve(random, options);
    if (!solve) { assert.ok(again++ < MANY * 5, 'too many had to be made again'); continue; }
    // The colors on top and in front only change what a side is called.
    [solve.recording.top, solve.recording.front] = WAYS[n % 24];
    const found = breakDown(solve.recording, solve.total, null);
    check(solve, found, `solve ${n}, ${name}`);
    crosses.add(`${found.cards[0].about} ${WAYS[n % 24]}`);
    if (options.twoLooks) assert.deepEqual(found.cards.slice(-2).map((c) => c.about), ['two looks', 'two looks'], `solve ${n}`);
    bottoms.add(solve.bottom);
    n++;
  }
  assert.equal(bottoms.size, 6);
  assert.ok(others <= MANY * 0.03, `${others} with other names`);
  if (MANY >= 3000) assert.equal(crosses.size, 6 * 24, 'every color for every way to hold it');
});

test('names of moves for all 24 ways to hold it equal the ones of a separate cube', () => {
  ROTATIONS.forEach((rotation, way) => {
    for (const face of 'URFDLB') {
      const turned = applyMoves(applyMoves(SOLVED, [face]), rotation);
      assert.equal(applyMoves(applyMoves(SOLVED, rotation), [asHandsSaw(face, way)]), turned, `${rotation} ${face}`);
    }
  });
});

test('recordings survive being saved, and rotations too', () => {
  const random = seededRandom(5);
  for (let n = 0; n < 40; n++) {
    const solve = madeUpSolve(random, {});
    if (!solve) continue;
    const back = readRecording(JSON.parse(JSON.stringify(pack(solve.recording))));
    assert.ok(back);
    check(solve, breakDown(back, solve.total, null), `solve ${n}`);
  }
});

const usualSolve = (seed: number, options: Options = {}): MadeUp => {
  const random = seededRandom(seed);
  for (;;) { const solve = madeUpSolve(random, options); if (solve) return solve; }
};

test('rotations: tilting, wobbling and peeking are none, and with usual hands almost every move has the name the hands used', () => {
  const random = seededRandom(9);
  let moves = 0;
  let others = 0;
  for (let n = 0; n < 60; n++) {
    const solve = madeUpSolve(random, {});
    if (!solve) continue;
    const { recording, held, isMoving } = solve;
    const seen = waysHeld(recording.held, recording.moves.map((m) => m.time!), recording.asAsked!);
    held.forEach((h, i) => { if (!isMoving[i]) { moves++; if (asHandsSaw(h[0], seen[i]) + asHandsSaw(h[1], seen[i]) !== 'UF') others++; } });
  }
  assert.ok(others < moves * 0.01, `${others} of ${moves}`);
  // Held as asked all the time, with a lot of wobble and long peeks.
  const still = usualSolve(3, { hands: { wobble: 12, tilt: 30, drift: 1 } });
  const quiet = still.recording.held.map((s, i) => ({ ...still.recording.asAsked!, time: s.time, ...(i % 40 > 30 && { w: Math.cos(0.45), x: Math.sin(0.45), y: 0, z: 0 }) }));
  const straight = { w: 1, x: 0, y: 0, z: 0 };
  assert.ok(waysHeld(quiet.map((q, i) => (i % 40 > 30 ? q : { ...straight, time: q.time })), still.recording.moves.map((m) => m.time!), straight).every((w) => w === 0));
});

test('without knowing how it was held at the start, no rotation is shown', () => {
  const { recording, total } = usualSolve(11);
  delete recording.asAsked;
  recording.held = recording.held.map((s) => ({ ...s, w: s.x, x: s.w }));
  assert.ok(breakDown(recording, total, null).cards.every((c) => c.items.every((i) => i.kind === 'move')));
});

test('a solve in another way is not split, and shows its moves', () => {
  for (let n = 0; n < 60; n++) {
    const scramble = makeScramble('any', fairPick, 0);
    const moves = inverse(scramble).flatMap((m) => (m.endsWith('2') ? [m[0], m[0]] : [m]));
    const found = breakDown({ top: 'White', front: 'Green', start: applyMoves(SOLVED, scramble), incomplete: false, held: [], moves: moves.map((move, i) => ({ move, time: i * 200, recovered: false })) }, moves.length * 200, null);
    if (found.why === null) continue; // Very rarely one looks just like a real solve.
    assert.deepEqual([found.why, found.cards.length, found.cards[0].name, found.moves], ['other-method', 1, 'All moves', scramble.length]);
  }
  const { recording, total } = usualSolve(4);
  assert.equal(breakDown({ ...recording, moves: recording.moves.slice(0, -2) }, total, null).why, 'not-solved', 'stopped by hand');
});

test('turns without a time are spread between the ones around them', () => {
  assert.deepEqual(spreadTimes([0, null, null, 300, null], 500), [0, 100, 200, 300, 500]);
  assert.deepEqual(spreadTimes([null, null, 300], 300), [100, 200, 300]);
  assert.deepEqual(spreadTimes([null, null], 400), [200, 400]);
});

test('lost turns: they are marked, the steps stay right, and a time that isn\'t exact says so', () => {
  const solve = usualSolve(21);
  const { recording, total, steps } = solve;
  const lost = [steps[1].to - 1, steps[2].from + 1, recording.moves.length - 1];
  for (const i of lost) recording.moves[i] = { ...recording.moves[i], time: null, recovered: true };
  const found = breakDown(recording, total, null);
  assert.deepEqual(found.cards.map((c) => c.name), steps.map((s) => s.name));
  assert.equal(found.recovered, 3);
  assert.deepEqual(found.cards.map((c) => c.isAbout), steps.map((_, i) => i === 1 || i === 2 || i === steps.length - 1));
  assert.equal(found.cards.flatMap((c) => c.items).filter((i) => i.kind === 'move' && i.recovered).length, 3);
  assert.ok(found.quarters.every((q, i) => q.time >= (found.quarters[i - 1]?.time ?? 0)));
});

test('an incomplete recording only shows what is certain', () => {
  const { recording, total, steps } = usualSolve(33);
  const old = breakDown({ ...recording, incomplete: true }, total, null);
  assert.deepEqual([old.why, old.cards.length, old.cards[0].name, old.cards[0].group], ['incomplete', 1, 'The moves that arrived', null]);
  // Turns went missing during the third pair.
  const gap = steps[3].from + 2;
  const moves = recording.moves.toSpliced(gap, 5);
  const found = breakDown({ ...recording, moves, incomplete: true, gap }, total, null);
  assert.deepEqual(found.cards.map((c) => c.name), ['Cross', 'First pair', 'Second pair', 'The rest, as far as it arrived']);
  assert.deepEqual(found.cards.map((c) => c.group), ['cross', 'f2l', 'f2l', null]);
  const early = breakDown({ ...recording, moves: recording.moves.toSpliced(3, 5), incomplete: true, gap: 3 }, total, null);
  assert.equal(early.cards.length, 1, 'too early to know the cross color');
});

test('practice of one step is that one step', () => {
  const { recording, total } = usualSolve(8);
  const found = breakDown(recording, total, { group: 'oll', name: 'OLL 21' });
  assert.deepEqual([found.cards.length, found.cards[0].name, found.cards[0].group, found.why], [1, 'OLL 21', 'oll', null]);
});

test('a damaged recording is noticed, whatever is wrong with it', () => {
  const saved = JSON.parse(JSON.stringify(pack(usualSolve(2).recording)));
  assert.ok(readRecording(saved));
  const broken: Record<string, unknown>[] = [
    { version: 2 }, { start: saved.start.replace('U', 'D') }, { start: 'x' }, { moves: '' }, { moves: 'R 0 X 100' }, { moves: 'R 0 U' }, { moves: 'R 500 U 100' }, { moves: 7 },
    { held: '%%%' }, { held: 'AAAA' }, { held: btoa('\0'.repeat(12)) }, { top: 'Pink' }, { front: saved.top }, { incomplete: 'no' }, { gap: 9999 }, { asAsked: [1, 1, 1, 1] },
  ];
  for (const change of broken) assert.equal(readRecording({ ...saved, ...change }), null, JSON.stringify(change).slice(0, 60));
  for (const value of [null, undefined, 'text', 3, [], {}]) assert.equal(readRecording(value), null);
});
