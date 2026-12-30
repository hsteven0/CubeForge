import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ALL_TURNS, nextQuestion, numberOf, ruleFor, sayTurn, TurnDemo } from '../src/beginner/turns.ts';
import { applyMove, applyMoves, type CubeState, SOLVED } from '../src/cube/cube.ts';
import type { Move } from '../src/cube/notation.ts';
import type { PausingTurner } from '../src/playback/Player.ts';
import { seededRandom } from './fake-cube.ts';

/** Turns end only when the test says so. */
class SlowCube implements PausingTurner {
  state = '';
  running: { move: Move; done: () => void } | null = null;
  setState(state: CubeState) { this.running = null; this.state = state; }
  turn(move: Move, _: number, done: () => void) { this.finish(); this.running = { move, done }; }
  finish() { const r = this.running; this.running = null; if (r) { this.state = applyMove(this.state, r.move); r.done(); } }
  hold() { return false; }
  resume() {}
  reverse() {}
}
function setup() {
  const cube = new SlowCube();
  let later: (() => void) | null = null;
  const demo = new TurnDemo({ cube, turnTime: () => 1000, changed: () => {}, later: (_, work) => { later = work; return () => { later = null; }; } });
  /** A little further: a turn ends, or what waits happens. */
  const go = () => { if (cube.running) cube.finish(); else { const work = later; later = null; work?.(); } };
  return { cube, demo, go, settle: () => { while (demo.status.at !== 'done') go(); assert.equal(cube.state, demo.position); } };
}
const random = seededRandom(5);
const pick = <T>(from: readonly T[]): T => from[Math.floor(random() * from.length)];
/** Where the centers of the sides are, and the sticker in the middle of an edge on the front, top and right. */
const [U, R, F, D, L, B] = [4, 13, 22, 31, 40, 49];

test('the 21 turns do what their name and their words say', () => {
  assert.equal(new Set(ALL_TURNS).size, 21);
  // A sticker, and where someone who looks from the front sees it go: the way in the words is a place on the next side.
  const goes: Record<string, [from: number, to: number]> = {
    // The top to the left: the top row in front goes to the left side. And so on, always a sticker in the middle of a row.
    'the top to the left': [F - 3, L - 3], 'the top to the right': [F - 3, R - 3], 'the bottom to the right': [F + 3, R + 3], 'the bottom to the left': [F + 3, L + 3],
    'the right side up': [F + 1, U + 1], 'the right side down': [F + 1, D + 1], 'the left side down': [F - 1, D - 1], 'the left side up': [F - 1, U - 1],
    // The front turns like a clock: what's on top of it goes to the right.
    'the front to the right': [U + 3, R - 1], 'the front to the left': [U + 3, L + 1],
    // Clockwise for someone who looks at the back, whose right is the left side.
    'the back clockwise': [U - 3, L - 1], 'the back counterclockwise': [U - 3, R + 1],
    'the whole cube to the left': [F, L], 'the whole cube to the right': [F, R],
  };
  const marked = (at: number) => [...SOLVED].map((_, i) => (i === at ? 'X' : '.')).join('');
  for (const move of ALL_TURNS) {
    const words = sayTurn(move).replace('Turn ', '');
    if (move.includes('2')) {
      assert.match(words, / twice$/);
      assert.equal(applyMove(SOLVED, move), applyMoves(SOLVED, [move[0], move[0]]));
      assert.equal(words.replace(' twice', ''), sayTurn(move[0]).replace(/^Turn (the \w+(?: side| cube)?) .*/, '$1'));
    } else {
      const way = goes[words];
      assert.ok(way, `${move}: ${words}`);
      assert.equal(applyMove(marked(way[0]), move)[way[1]], 'X', `${move}: ${words}`);
    }
    // Only that layer moves.
    const still = move[0] === 'y' ? [U, D] : [U, R, F, D, L, B];
    assert.ok(still.every((i) => applyMove(SOLVED, move)[i] === SOLVED[i]));
    assert.match(ruleFor(move), move.includes('2') ? /[Hh]alf a turn/ : move.endsWith("'") ? /counterclockwise/ : / clockwise/);
    assert.equal(ALL_TURNS[numberOf(move) - 1], move);
  }
});

test('200 times in a random order, also quickly, every click counts and the cube is always right', () => {
  for (let n = 0; n < 200; n++) {
    const { demo, settle, go } = setup();
    let right = SOLVED;
    for (let i = 0; i < 12; i++) {
      const move = pick(ALL_TURNS);
      const how = random();
      right = applyMove(right, move);
      if (how < 0.75) demo.show(move); else demo.made(move, 100);
      assert.equal(demo.position, right);
      assert.equal(demo.status.move, move);
      // Sometimes the next one comes before this one is done, at any moment.
      if (random() < 0.4) settle(); else for (let k = Math.floor(random() * 5); k; k--) if (demo.status.at !== 'done') go();
      if (random() < 0.15) { demo.again(); settle(); assert.equal(demo.position, right); }
    }
    settle();
    assert.equal(demo.position, right);
    demo.reset();
    assert.deepEqual([demo.position, demo.status.move], [SOLVED, null]);
  }
});

test('a button fills up in halves for a double turn, and an arrow comes before each', () => {
  const { demo, go } = setup();
  demo.show('F2');
  const seen: string[] = [];
  while (demo.status.at !== 'done') { const { at, fill } = demo.status; seen.push(`${at} ${fill ? `${fill.from}-${fill.to}` : ''}`.trim()); go(); }
  assert.deepEqual(seen, ['arrow', 'turning 0-50', 'between', 'turning 50-100']);
});

test('Practice never asks for the same side twice in a row', () => {
  let last: Move | null = null;
  const asked = new Set<Move>();
  for (let i = 0; i < 500; i++) {
    const next = nextQuestion(last, random);
    assert.notEqual(next[0], last?.[0]);
    asked.add(last = next);
  }
  assert.equal(asked.size, 15);
});
