import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { builtIn, type Case, CASES, spotOf, spotState, topPicture } from '../src/cases/cases.ts';
import { applyMoves, holdStraight, isTopOriented, SOLVED } from '../src/cube/cube.ts';
import { parseAlgorithm } from '../src/cube/notation.ts';

/** The old app's own moves for reaching each case, written separately from the algorithms. */
const setups: Record<string, string> = JSON.parse(readFileSync(new URL('./fixtures/old-setups.json', import.meta.url), 'utf8')).oll;
const picture = (state: string) => JSON.stringify(topPicture(state, 'oll'));
const caseState = (c: Case) => spotState(spotOf('oll', c, 'FR'));

test('there are 57 cases, numbered 1 to 57', () => {
  assert.deepEqual(CASES.oll.map((c) => c.number), Array.from({ length: 57 }, (_, i) => i + 1));
});

for (const c of CASES.oll) {
  test(`${c.name}: every algorithm solves it, and the picture is right`, () => {
    const fromSetup = holdStraight(applyMoves(SOLVED, parseAlgorithm(setups[c.number])));
    assert.ok(!isTopOriented(fromSetup), 'the case is not already solved');
    for (const a of builtIn(spotOf('oll', c, 'FR'))) {
      assert.ok(isTopOriented(applyMoves(fromSetup, parseAlgorithm(a))), `${a} solves the old app's setup`);
      assert.ok(isTopOriented(applyMoves(caseState(c), parseAlgorithm(a))), `${a} solves what we show`);
    }
    assert.equal(picture(caseState(c)), picture(fromSetup));
  });
}

test('all 57 pictures are different, however the top is turned', () => {
  const seen = new Set<string>();
  for (const c of CASES.oll) {
    const turned = ['', 'y', 'y2', "y'"].map((y) => picture(holdStraight(applyMoves(caseState(c), parseAlgorithm(y)))));
    seen.add(turned.sort()[0]);
  }
  assert.equal(seen.size, 57);
});
