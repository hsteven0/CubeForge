import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HELD, planFor } from '../src/beginner/plan.ts';
import { isSolved, piecesOf } from '../src/beginner/pieces.ts';
import { cubeForStep } from '../src/beginner/stepCubes.ts';
import { SOLVED } from '../src/cube/cube.ts';
import type { Color } from '../src/cube/colors.ts';
import { type Move, wayBack } from '../src/cube/notation.ts';
import { colorTurn, realState } from '../src/smart/beginner.ts';
import { connected, follow, isAccepted, isDoneUpTo, nextTurns, OWN, ownName, pick, random, solutionOf, tick } from './follow-guide.ts';

test('50 whole solves with a real cube: fast, wrong, both ways and with a lost connection, and the screen is always the same', async () => {
  const seen = { fast: 0, back: 0, on: 0, lost: 0, moved: 0 };
  for (let n = 0; n < 50; n++) {
    const isHard = n < 20;
    const { link, cube } = await connected(...pick([['White', 'Green'], ['Yellow', 'Orange'], ['Red', 'Blue'], ['Blue', 'White']] as [Color, Color][]));
    for (let i = 0; i < 25; i++) link.turn(pick(OWN));
    await tick();
    const it = follow(cube, planFor(realState(cube)!));
    // Every one of the hard ones gets all of it, in a random order.
    const trouble = (isHard ? ['fast', 'fast', 'back', 'on', 'lost', 'moved'] as const : []).toSorted(() => random() - 0.5);
    for (let i = 0; !it.guide.isOver; i++) {
      assert.ok(i < 600, 'it goes on');
      if (it.isWaiting && (random() < 0.5 || it.status.at === it.status.plan.chunks.length - 1)) { it.pass(); continue; }
      const kind = trouble.length && random() < 0.25 ? trouble.pop()! : 'usual';
      if (kind !== 'usual') seen[kind]++;
      const make = (moves: readonly Move[]) => moves.forEach((m) => link.turn(ownName(m)));
      if (kind === 'usual') make(nextTurns(it.guide, 1));
      else if (kind === 'fast') make(nextTurns(it.guide, 4 + Math.floor(random() * 12)));
      else if (kind === 'back' || kind === 'on') {
        const wrong = [pick(OWN), pick(OWN)].map(colorTurn);
        const { at } = it.status;
        make(wrong);
        it.settle();
        if (it.status.back.length && kind === 'on') it.guide.replan();
        else make(wrong.toReversed().map(wayBack));
        it.settle();
        // If the first one ended a part, taking it back is asked for again.
        if (kind === 'back' && !it.isWaiting) assert.ok(it.status.back.length <= (it.status.at === at ? 0 : 1), `${wrong} ${it.status.back}`);
        // Both were right by chance, so now taking them back was wrong.
        if (it.status.back.length) it.guide.replan();
      } else {
        const at = it.guide.position;
        it.news.length = 0;
        link.drop();
        await tick();
        assert.equal(cube.status.phase, 'lost');
        assert.equal(it.guide.position, at, 'the place is kept');
        if (kind === 'moved') for (const m of [pick(OWN), pick(OWN), pick(OWN)]) link.cube.turn('URFDLB'.indexOf(m[0]), m.endsWith("'") ? 1 : 0);
        for (let k = 0; !cube.position; k++) { assert.ok(k < 200); link.advertise(); await tick(2); }
        assert.equal(it.news.length > 0, true);
        if (kind === 'lost') assert.equal(it.news.at(-1), true, 'it goes on in the same place');
      }
      it.settle();
      // The app compares both a moment after every turn. That must not call off what comes next.
      const { isWaiting } = it;
      if (!it.guide.isOver) assert.equal(it.guide.meet(realState(cube)!), true);
      assert.equal(it.isWaiting, isWaiting);
      // And a moment later it looks whether the step was done in another way. With the plan's turns that's never so.
      if (kind === 'usual') { const { plan } = it.status; it.guide.catchUp(); assert.equal(it.status.plan, plan); assert.equal(it.isWaiting, isWaiting); }
    }
    assert.ok(isSolved(piecesOf(it.screen.state, HELD)));
    assert.equal(realState(cube), SOLVED);
    cube.disconnect();
  }
  assert.deepEqual(seen, { fast: 40, back: 20, on: 20, lost: 20, moved: 20 });
});

test('20 solves where some steps are done in another way, and 5 that are finished in another way', async () => {
  const seen = { other: 0, wrong: 0, finished: 0 };
  const others = Array<number>(7).fill(0);
  for (let n = 0; n < 25; n++) {
    const { link, cube } = await connected(...pick([['White', 'Green'], ['Yellow', 'Orange'], ['Red', 'Blue']] as [Color, Color][]));
    const finishAt = n < 20 ? -1 : [0, 2, 3, 5, 6][n - 20];
    // Sometimes a step is done by luck, and then there's nothing to finish in another way.
    do for (let i = 0; i < 25; i++) link.turn(pick(OWN));
    while (finishAt >= 0 && !planFor(realState(cube)!).chunks.some((c) => c.step === finishAt));
    await tick();
    const it = follow(cube, planFor(realState(cube)!));
    const make = (moves: readonly Move[]) => moves.forEach((m) => link.turn(ownName(m)));
    const steps = n < 20 ? new Set([n % 7, (n + 3) % 7]) : new Set<number>();
    for (let i = 0; !it.guide.isOver; i++) {
      assert.ok(i < 600, 'it goes on');
      if (it.isWaiting) { it.pass(); continue; }
      const { step } = it.status.plan.chunks[it.status.at];
      const isLast = step === finishAt;
      if (it.status.step > 0 && (steps.delete(step) || isLast)) {
        // A wrong turn first. It says how to go back, also after a short moment.
        let wrong: Move;
        do {
          wrong = colorTurn(pick(OWN));
          make([wrong]);
          it.settle();
          // A turn that does what was asked in another way isn't wrong, like an edge that goes straight into the cross.
          const { plan: asked, at } = it.status;
          if (!it.status.back.length || isAccepted(asked, at, it.guide.position, it.status.half !== null)) { make([wayBack(wrong)]); it.settle(); }
        } while (!it.status.back.length);
        assert.equal(isDoneUpTo(it.guide.position, step), false);
        const { plan } = it.status;
        it.guide.catchUp();
        assert.equal(it.status.plan, plan);
        assert.ok(it.status.back.length > 0);
        seen.wrong++;
        // Then someone solves it from there their own way, with a break in the middle.
        const own = solutionOf(it.guide.position, isLast ? undefined : step);
        make(own.slice(0, own.length >> 1));
        it.settle();
        if (!isDoneUpTo(it.guide.position, step)) { it.guide.catchUp(); assert.equal(it.guide.isOver, false); }
        make(own.slice(own.length >> 1));
        it.settle();
        assert.ok(isDoneUpTo(it.guide.position, isLast ? 6 : step));
        if (it.isWaiting) it.pass();
        it.guide.catchUp();
        it.settle();
        assert.deepEqual(it.status.back, [], 'nothing to go back');
        if (isLast) { assert.equal(it.guide.isOver, true); seen.finished++; } else {
          assert.ok(it.guide.isOver || it.status.plan.chunks[it.status.at].step > step, 'it goes on with the next step');
          seen.other++;
          others[step]++;
        }
        continue;
      }
      make(nextTurns(it.guide, 1));
      it.settle();
      it.guide.catchUp();
    }
    assert.ok(isSolved(piecesOf(it.screen.state, HELD)));
    assert.equal(realState(cube), SOLVED);
    cube.disconnect();
  }
  assert.equal(seen.finished, 5);
  assert.ok(seen.other >= 20 && others.every((count) => count > 0), `${JSON.stringify(seen)} ${others}`);
});

test('Practice on a real cube: every way counts, and a turn of the whole cube is never needed', async () => {
  for (let step = 0; step < 7; step++) {
    const { link, cube } = await connected('White', 'Green');
    const plan = cubeForStep(step, random);
    // The real cube is where this step begins.
    for (const m of solutionOf(plan.starts[0]).toReversed().map(wayBack)) link.turn(ownName(m));
    await tick();
    const it = follow(cube, planFor(realState(cube)!, step), 'practice');
    it.settle();
    for (let i = 0; !it.guide.isOver; i++) {
      assert.ok(i < 400);
      if (i % 9 === 5 && i < 40) { const m = colorTurn(pick(OWN)); link.turn(ownName(m)); it.settle(); assert.deepEqual(it.status.back, []); if (!it.guide.isOver) link.turn(ownName(wayBack(m))); } else link.turn(ownName(nextTurns(it.guide, 1)[0]));
      it.settle();
      if (it.isWaiting) it.pass();
    }
    assert.ok(planFor(it.guide.position, step).chunks.length === 0);
    cube.disconnect();
  }
});
