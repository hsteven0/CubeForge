import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { type Example, EXAMPLES } from '../src/beginner/cases.ts';
import { type Chunk, STEPS } from '../src/beginner/chunk.ts';
import { possibleColors, stickerKey } from '../src/beginner/knownColors.ts';
import { afterMoves, isSolved, nameOf, type Pieces, pieceAt, SIDES, setUp, solvedPieces, stickerOf } from '../src/beginner/pieces.ts';
import { solve, withoutTurningCube } from '../src/beginner/solver.ts';
import type { Color } from '../src/cube/colors.ts';
import { inverse, type Move } from '../src/cube/notation.ts';

const seeded = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const random = seeded(10);
const pick = <T>(from: readonly T[]): T => from[Math.floor(random() * from.length)];
function randomMoves(count = 25): Move[] {
  const moves: Move[] = [];
  while (moves.length < count) {
    const side = pick([...'URFDLB']);
    if (moves.at(-1)?.[0] !== side) moves.push(side + pick(['', "'", '2']));
  }
  return moves;
}
/** In the first three steps an example is one piece. Later ones go on until their step is done. */
function exampleChunks({ step, front, setup }: Example): { start: Pieces; chunks: Chunk[] } {
  const start = setUp(front, setup);
  const chunks = solve(start);
  return { start, chunks: step < 3 ? chunks.slice(0, 1) : chunks.filter((c) => c.step === step) };
}

const FRONTS: Color[] = ['Green', 'Orange', 'Blue', 'Red'];

test('there are 23 cases, and each example is the case it is named after', () => {
  assert.equal(EXAMPLES.length, 23);
  for (const example of EXAMPLES) {
    const { chunks } = exampleChunks(example);
    assert.equal(`${chunks[0].step} ${chunks[0].part}`, `${example.step} ${example.part}`);
  }
});

test('each example goes on until its step is done', () => {
  for (const example of EXAMPLES) {
    const { start, chunks } = exampleChunks(example);
    const after = afterMoves(start, chunks.flatMap((c) => c.moves));
    const name = `${STEPS[example.step]}, ${example.part}`;
    if (example.step < 3) {
      // One piece at a time. Bringing it up or taking it out is a step on the way, so there it only has to have moved on.
      assert.equal(chunks.length, 1, name);
      const { goesTo, pieces } = chunks[0];
      if (goesTo) assert.equal(nameOf(after.find((p) => p.at.join() === goesTo.join())!), pieces[0], name);
    } else if (example.step < 6) assert.ok(solve(after).every((c) => c.step > example.step), name);
    else assert.ok(isSolved(after), name);
  }
});

/** What the prototype calls the same things. */
interface Old { step: number; part: string; names: string[]; pre: number; ms: Move[]; t: string; why: string; dn?: string; tt?: (string | 0)[] | null; cen?: Color[]; box?: number[][] | null; box2?: number[][] | null; res?: number[][]; pat?: string; face?: Color; thru?: string; mark?: unknown; moved?: unknown; pair?: { n: number; name: string }; to: number[] | null }
interface Prototype { solve(pieces: unknown): Old[]; solved(top?: Color, front?: Color): { p: number[]; s: { c: Color; n: number[] }[] }[]; run(pieces: unknown, moves: readonly Move[]): { p: number[]; s: { c: Color; n: number[] }[] }[]; flat(moves: readonly Move[]): Move[] }
const FOLDER = new URL('../../design/beginner/', import.meta.url);
const isHere = existsSync(FOLDER);
const read = (name: string) => readFileSync(new URL(name, FOLDER), 'utf8');
const old = isHere ? (new Function(`${read('solver.js')}\n${read('colors.js')}\nreturn { BEG, KNOW };`)() as { BEG: Prototype; KNOW: (known: Record<string, Color>) => Record<string, Color[]> | null }) : null;
const options = { skip: !isHere && 'the design folder is not here' };

const frame = (box?: number[][] | null) => (box ? { side: box[0], places: box.slice(1) } : undefined);
const fromOld = (o: Old) => ({
  step: o.step, part: o.part, pieces: o.names, moves: o.ms, ready: o.pre, title: o.t, why: o.why, done: o.dn, titles: o.tt?.map((t) => t || null), centers: o.cen,
  frame: frame(o.box), smallFrame: frame(o.box2), frameAfter: frame(o.res), pattern: o.pat, finished: o.face, seenThrough: o.thru, marks: o.mark, arrows: o.moved ?? undefined,
  pair: o.pair && { from: o.pair.n, corner: o.pair.name }, goesTo: o.to,
});
/** Through JSON, so that 0 and -0 are the same, and things that aren't there too. In alphabetical order. */
const plain = (value: object): unknown => JSON.parse(JSON.stringify(Object.fromEntries(Object.entries(value).toSorted(([a], [b]) => (a < b ? -1 : 1)))));
const sameAs = (mine: Chunk[], theirs: Old[], what: string) => assert.deepEqual(mine.map(plain), theirs.map((o) => plain(fromOld(o))), what);

test('the solver gives the same as the prototype on 1,000 random cubes, and solves them all', options, () => {
  const seen = new Set<string>();
  for (let n = 0; n < 1000; n++) {
    const [front, scramble] = [FRONTS[n % 4], randomMoves()];
    const start = setUp(front, scramble);
    const mine = solve(start);
    sameAs(mine, old!.BEG.solve(old!.BEG.run(old!.BEG.solved('Yellow', front), scramble)), `${front} ${scramble.join(' ')}`);
    const moves = mine.flatMap((c) => c.moves);
    assert.ok(isSolved(afterMoves(start, moves)), scramble.join(' '));
    assert.deepEqual(withoutTurningCube(moves), old!.BEG.flat(moves));
    mine.forEach((c) => seen.add(`${c.step} ${c.part}`));
  }
  // They came by all 23 cases, and nothing else.
  assert.deepEqual([...seen].toSorted(), EXAMPLES.map((e) => `${e.step} ${e.part}`).toSorted());
});

test('and for every case', options, () => {
  for (const { front, setup } of EXAMPLES) sameAs(solve(setUp(front, setup)), old!.BEG.solve(old!.BEG.run(old!.BEG.solved('Yellow', front), setup)), setup.join(' '));
});

test('a random cube can be set up from a solved one by going back', () => {
  for (let n = 0; n < 50; n++) {
    const start = setUp('Green', randomMoves());
    const back = afterMoves(solvedPieces(), inverse(withoutTurningCube(solve(start).flatMap((c) => c.moves))));
    const text = (pieces: Pieces) => pieces.map((p) => `${p.at.join()} ${p.stickers.map((s) => `${s.color} ${s.side.map((v) => v || 0)}`).toSorted().join()}`).toSorted();
    assert.deepEqual(text(back), text(start));
  }
});

const stickersOf = (pieces: Pieces) => pieces.filter((p) => p.stickers.length > 1).flatMap((p) => p.stickers.map((s) => [stickerKey(p.at, s.side), s.color] as const));

test('what is certain about a half known cube is the same as in the prototype', options, () => {
  for (let n = 0; n < 40; n++) {
    const all = stickersOf(afterMoves(solvedPieces(), randomMoves()));
    const known: Record<string, Color> = Object.fromEntries(all.filter(() => random() < (n % 4) * 0.25 + 0.2));
    // Now and then one sticker is wrong.
    if (n % 5 === 4) known[pick(all)[0]] = pick(FRONTS);
    const mine = possibleColors(known);
    assert.deepEqual(mine, old!.KNOW(known));
    if (n % 5 !== 4) for (const [key, color] of all) assert.ok(mine![key].includes(color));
  }
});

test('a cube that cannot exist is noticed', () => {
  const flipped = Object.fromEntries(stickersOf(solvedPieces()));
  const edge = pieceAt(solvedPieces(), SIDES.U, SIDES.F);
  const [a, b] = edge.stickers.map((s) => stickerKey(edge.at, s.side));
  [flipped[a], flipped[b]] = [flipped[b], flipped[a]];
  assert.equal(possibleColors(flipped), null);
  assert.ok(stickerOf(edge, 'Yellow'));
});
