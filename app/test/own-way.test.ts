import assert from 'node:assert/strict';
import { test } from 'node:test';
import { groupOf, HELD, planFor } from '../src/beginner/plan.ts';
import { isSolved, piecesOf } from '../src/beginner/pieces.ts';
import type { Color } from '../src/cube/colors.ts';
import { applyMove, applyMoves, type CubeState, SOLVED } from '../src/cube/cube.ts';
import type { Move } from '../src/cube/notation.ts';
import { colorTurn, realState } from '../src/smart/beginner.ts';
import { ABOUT, connected, follow, isAccepted, isDoneUpTo, isHome, isPieceDone, lost, nameOf, nextTurns, OWN, ownName, pick, solutionOf, tick } from './follow-guide.ts';

const SIDES = [...'URFDLB'];
const QUARTERS = SIDES.flatMap((side) => [side, `${side}'`]);
/** The shortest quarter turns to something, or null when it's too far. They're named with yellow on top and the center that is in front now. */
function search(start: CubeState, most: number, isRight: (state: CubeState) => boolean): Move[] | null {
  let ends: [CubeState, Move[]][] = [[start, []]];
  const seen = new Set([start]);
  for (let n = 0; n < most; n++) {
    const next: typeof ends = [];
    for (const [state, moves] of ends) for (const move of QUARTERS) {
      const to = applyMove(state, move);
      if (seen.has(to)) continue;
      seen.add(to);
      if (isRight(to)) return [...moves, move];
      next.push([to, [...moves, move]]);
    }
    ends = next;
  }
  return null;
}
const ALGORITHMS = ["F U R U' R' F'", "F R U R' U' F'", "R U2 R' U' R U' R'", "R U R' U R U2 R'", "R2 U R U R' U' R' U' R' U R'", "R U' R U R U R U' R' U' R2", "F R U' R' U' R U R' F' R U R' U' R' F R F'",
  "R U R'", "R U' R'", "F' U F", "F' U' F", "U R U' R' F R' F' R", "U' F' U F R' F R F'"].map((text) => text.split(' ').flatMap((m) => (m.endsWith('2') ? [m[0], m[0]] : [m])));
const AROUND = 'FRBL';
/** Known turns from every side, with the top turned before and after. */
const TRICKS = ALGORITHMS.flatMap((moves) => [0, 1, 2, 3].flatMap((k) => {
  const seen = moves.map((m) => (AROUND.includes(m[0]) ? AROUND[(AROUND.indexOf(m[0]) + k) % 4] + m.slice(1) : m));
  return [[], ['U'], ["U'"], ['U', 'U']].flatMap((before) => [[], ['U'], ["U'"]].map((after) => [...before, ...seen, ...after]));
}));
const trick = (start: CubeState, isRight: (state: CubeState) => boolean, isNotOnTheWay: (state: CubeState) => boolean = () => true) =>
  // The last steps have to be solved to know whether there's less left, which takes long. So only some are tried there.
  (isDoneUpTo(start, 2) ? Array.from({ length: 80 }, () => pick(TRICKS)) : TRICKS).find((moves) => isRight(applyMoves(start, moves)) && moves.every((_, k) => isNotOnTheWay(applyMoves(start, moves.slice(0, k + 1))))) ?? null;

/** Turns to such a position that don't lead through the end of the plan's own ones. Near ones for the cross, and known turns for the rest. */
const find = (isRight: (state: CubeState) => boolean, step: number, start: CubeState, inEnd: ReadonlySet<CubeState>) =>
  (step ? trick(start, isRight, (s) => !inEnd.has(s)) : search(start, 3, isRight));

/** Two or more things to do from this step on, and everything before it is done. */
function nearlySolved(step: number): Move[] {
  const some = step === 6 ? TRICKS.filter((_, i) => [4, 5].includes(Math.floor(i / 48))) : TRICKS;
  for (;;) {
    const moves = [pick(some), pick(some), pick(some)].flat();
    if (!isDoneUpTo(applyMoves(SOLVED, moves), step - 1)) continue;
    const { chunks } = planFor(applyMoves(SOLVED, moves));
    if (chunks.length > 1 && chunks[0].step === step && (step < 5 || chunks[0].part === 'none')) return moves;
  }
}
async function someone(from?: number) {
  const { link, cube } = await connected(...pick([['White', 'Green'], ['Yellow', 'Orange'], ['Red', 'Blue']] as [Color, Color][]));
  if (from) nearlySolved(from).forEach((m) => link.turn(ownName(m)));
  else for (let i = 0; i < 25; i++) link.turn(pick(OWN));
  await tick();
  const it = follow(cube, planFor(realState(cube)!));
  /** By the names on screen, which only the centers decide. */
  const colorsOf = (moves: readonly Move[]) => {
    const centers = it.guide.position;
    return moves.flatMap((m) => (m.endsWith('2') ? [m[0], m[0]] : [m])).map((m) => centers[SIDES.indexOf(m[0]) * 9 + 4] + m.slice(1));
  };
  const make = (moves: readonly Move[]) => byColor(colorsOf(moves));
  const byColor = (moves: readonly Move[]) => { moves.forEach((m) => link.turn(ownName(m))); it.settle(); };
  return { cube, it, make, byColor, colorsOf };
}

test('single pieces done another way in each of the seven steps go on without "Go back", also another piece of the step, or while another one comes out', async () => {
  const groups: Record<string, number> = {};
  /** Another piece in steps 1 to 3, and the asked one while another comes out. */
  const others = Array<number>(6).fill(0);
  const seen = { other: 0, direct: 0, out: 0, lost: 0, whichever: 0, middle: 0, half: 0 };
  for (let n = 0; n < 36; n++) {
    const isNearlySolved = n >= 20;
    const { cube, it, make, byColor, colorsOf } = await someone(isNearlySolved ? 5 + (n % 2) : undefined);
    let wasLost = false;
    // Otherwise they could swap two pieces forever.
    let swaps = 0;
    let lately = 0;
    for (let i = 0, last: unknown = null; !it.guide.isOver; i++) {
      assert.ok(i < 700, 'it goes on');
      if (it.isWaiting) { it.pass(); continue; }
      const { plan, at, step } = it.status;
      const chunk = plan.chunks[at];
      const isNew = step === 0 && last !== chunk;
      last = chunk;
      if (!isNew || (!isNearlySolved && n % 3 === at % 3)) {
        // One quarter at a time, so also in the middle of a double turn.
        for (const quarter of nextTurns(it.guide, 1)) {
          byColor([quarter]);
          if (it.status.half) seen.half++;
          const { plan: before } = it.status;
          it.guide.catchUp();
          assert.equal(it.status.plan, before, 'the plan’s own turns never set it off');
        }
        continue;
      }
      const start = it.guide.position;
      const places = [start];
      for (const m of chunk.moves) places.push(applyMove(places.at(-1)!, m));
      // Turned as a whole it's still the same place.
      const inPlan = new Set(places.flatMap((p) => ['', 'y', "y'", 'y2'].map((way) => (way ? applyMove(p, way) : p))));
      const inEnd = new Set(['', 'y', "y'", 'y2'].map((way) => (way ? applyMove(places.at(-1)!, way) : places.at(-1)!)));
      const isAnother = (state: CubeState) => !inPlan.has(state) && !isDoneUpTo(state, chunk.step) && isAccepted(plan, at, state);
      // An edge straight into the cross, when that's near.
      const direct = groupOf(chunk) === 'daisy' && n % 2 ? search(start, 3, (s) => isAnother(s) && isHome(s, nameOf(chunk)) && !lost(start, s, chunk).length) : null;
      const isFirst = !direct && chunk.step < 3 && chunk.part !== 'out' && swaps < 4;
      // The piece is right, but one from the steps before is out.
      const spoiled = isFirst && chunk.step > 0 && !wasLost && n % 3 === 0
        ? TRICKS.flatMap((t) => QUARTERS.map((q) => [...t, q])).find((t) => { const s = applyMoves(start, t); return !inPlan.has(s) && isPieceDone(s, chunk) && !isDoneUpTo(s, chunk.step - 1) && !t.some((_, k) => inEnd.has(applyMoves(start, t.slice(0, k + 1)))); }) ?? null : null;
      // Another piece than asked, or the right one while another one of the step comes out.
      const whichever = isFirst && n % 3 === 1 ? find((s) => isAnother(s) && !isPieceDone(s, chunk), chunk.step, start, inEnd) : null;
      const cameOut = isFirst && !chunk.step && n % 3 === 2 ? search(start, 3, (s) => isAnother(s) && isPieceDone(s, chunk) && lost(start, s, chunk).length > 0) : null;
      // In steps 2 and 3 that takes two known ways, one after the other and without a break.
      if (isFirst && chunk.step && n % 3 !== 1 && lately !== chunk.step) {
        const isIn = (s: CubeState) => !inEnd.has(s) && isPieceDone(s, chunk) && isDoneUpTo(s, chunk.step - 1);
        const first = TRICKS.find((t) => isIn(applyMoves(start, t)));
        const then = first && TRICKS.find((t) => { const s = applyMoves(start, [...first, ...t]); return isIn(s) && lost(start, s, chunk).length > 0; });
        if (then) {
          lately = chunk.step;
          make([...first, ...then]);
          if (it.status.plan === plan && it.status.at === at && it.status.back.length) {
            it.guide.catchUp();
            assert.notEqual(it.status.plan, plan, 'the new plan brings it back');
            assert.deepEqual(it.status.back, []);
            assert.ok(it.status.plan.chunks.length > 0);
            others[chunk.step + 3]++;
          } else if (it.status.back.length) it.guide.replan(); // It led through the plan's own way.
          continue;
        }
      }
      if (spoiled) {
        make(spoiled);
        if (it.isWaiting || !it.status.back.length) { byColor(nextTurns(it.guide, 1)); continue; }
        const { plan: before, back } = it.status;
        it.guide.catchUp();
        assert.equal(it.status.plan, before, 'something is lost, so it stays');
        assert.deepEqual(it.status.back, back);
        wasLost = true;
        seen.lost++;
        // Going back leads into the plan again.
        for (let k = 0; it.status.back.length; k++) { assert.ok(k < 40); make([it.status.back[0]]); }
        continue;
      }
      const isClean = (s: CubeState) => isAnother(s) && (chunk.step > 2 || !lost(start, s, chunk).length);
      // Also in the middle of a clean way another piece can be out for a moment, and with a break there it goes on.
      const way = swaps > 6 ? null : direct ?? whichever ?? cameOut ?? trick(start, isClean, (s) => !inEnd.has(s)) ?? (chunk.step === 0 ? search(start, 3, isClean) : null);
      if (!way) { byColor(nextTurns(it.guide, 1)); continue; }
      // With a break after every turn.
      let isIn = false;
      for (const [k, move] of colorsOf(way).entries()) {
        byColor([move]);
        const { status } = it;
        if (status.plan !== plan || status.at !== at) { isIn = true; break; }
        const isOff = status.back.length > 0 || status.half !== null;
        const should = isOff && isAccepted(plan, at, it.guide.position, status.half !== null);
        it.guide.catchUp();
        assert.equal(it.status.plan !== plan, should, `${groupOf(chunk)} ${chunk.part}: ${way.slice(0, k + 1).join(' ')}`);
        if (should) {
          assert.deepEqual([it.status.at, it.status.step, it.status.back, it.status.half], [0, 0, [], null], 'a new plan from here');
          groups[groupOf(chunk)] = (groups[groupOf(chunk)] ?? 0) + 1;
          if (direct) seen.direct++;
          if (chunk.part === 'out') seen.out++;
          if (whichever && !isPieceDone(it.guide.position, chunk)) { seen.whichever++; others[chunk.step]++; }
          if (chunk.step < 3 && lost(start, it.guide.position, chunk).length) { swaps++; if (cameOut) others[3]++; }
          seen.other++;
          isIn = true;
          break;
        }
        seen.middle++;
      }
      assert.ok(isIn);
    }
    assert.ok(isSolved(piecesOf(it.screen.state, HELD)));
    assert.equal(realState(cube), SOLVED);
    cube.disconnect();
  }
  const what = JSON.stringify([groups, seen, others]);
  assert.equal(Object.keys(groups).length, 8, what);
  assert.ok(Object.values(groups).every((count) => count >= 3), what);
  assert.ok(seen.direct >= 5 && seen.out >= 3 && seen.lost >= 3 && others.every((count) => count > 0) && seen.half >= 30, what);
  if (process.env.SHOW) console.log(what);
});

test('the second half of the cross: another edge that goes down first counts, also while one on top comes out', async () => {
  const seen = { clean: 0, cameOut: 0, nothing: 0 };
  for (let n = 0; n < 24; n++) {
    const { cube, it, byColor, colorsOf } = await someone();
    while (groupOf(it.status.plan.chunks[it.status.at]) === 'daisy') if (it.isWaiting) it.pass(); else byColor(nextTurns(it.guide, 1));
    const { plan, at } = it.status;
    const chunk = plan.chunks[at];
    if (groupOf(chunk) !== 'cross' || it.status.step) { cube.disconnect(); continue; }
    const start = it.guide.position;
    const homes = (s: CubeState) => ABOUT[0].filter((p) => isHome(s, p)).length;
    const isOut = (s: CubeState) => lost(start, s, chunk).length > 0;
    const way = search(start, 4, (s) => !isPieceDone(s, chunk) && homes(s) > homes(start) && isOut(s) === (n % 2 === 1));
    if (!way) { cube.disconnect(); continue; }
    for (const [k, move] of colorsOf(way).entries()) {
      byColor([move]);
      const isLast = k === way.length - 1;
      it.guide.catchUp();
      // Until it's home, it's not in the plan and nothing is done.
      if (!isLast) { assert.equal(it.status.plan, plan, `${way}`); if (it.status.back.length) seen.nothing++; continue; }
      assert.notEqual(it.status.plan, plan, `${way}`);
      assert.deepEqual(it.status.back, []);
      const left = it.status.plan.chunks.filter((c) => c.step === 0);
      assert.equal(left.some((c) => groupOf(c) === 'daisy'), n % 2 === 1, 'one that came out is brought up again');
      seen[n % 2 ? 'cameOut' : 'clean']++;
    }
    for (let i = 0; !it.guide.isOver; i++) { assert.ok(i < 400); if (it.isWaiting) it.pass(); else byColor(nextTurns(it.guide, 1)); }
    assert.equal(realState(cube), SOLVED);
    cube.disconnect();
  }
  if (process.env.SHOW) console.log(JSON.stringify(seen));
  assert.ok(seen.clean >= 4 && seen.cameOut >= 4 && seen.nothing >= 4, JSON.stringify(seen));
});

test('a single wrong turn that brings nothing in or closer in its step always says "Go back"', async () => {
  const wrong = Array<number>(7).fill(0);
  const closer = Array<number>(7).fill(0);
  for (let n = 0; n < 32; n++) {
    const { cube, it, byColor } = await someone(n < 24 ? 3 + (n % 4) : undefined);
    let wasCloser = 0;
    for (let i = 0; !it.guide.isOver; i++) {
      assert.ok(i < 700, 'it goes on');
      if (it.isWaiting) { it.pass(); continue; }
      const { plan, at, step } = it.status;
      const now = plan.chunks[at].step;
      // All of them before the first turn, and some in the middle.
      for (const own of wasCloser > 5 ? [] : step ? [pick(OWN), pick(OWN)] : OWN) {
        const [turn, back] = [own, own.endsWith("'") ? own[0] : `${own}'`].map(colorTurn);
        byColor([turn]);
        const { status } = it;
        // It was the right one, and the last of its part.
        if (it.isWaiting || status.plan !== plan || status.at !== at) break;
        if (status.back.length) {
          const isCloser = isAccepted(plan, at, it.guide.position, status.half !== null);
          it.guide.catchUp();
          assert.equal(it.status.plan !== plan, isCloser, `${plan.chunks[at].part} ${own}`);
          (isCloser ? closer : wrong)[now]++;
          if (isCloser) { wasCloser++; break; }
          assert.deepEqual(it.status.back, status.back, 'Go back');
        }
        byColor([back]);
        assert.deepEqual([it.status.at, it.status.back], [at, []]);
      }
      if (it.status.plan === plan && it.status.at === at && !it.isWaiting) byColor(nextTurns(it.guide, 1));
    }
    assert.equal(realState(cube), SOLVED);
    cube.disconnect();
  }
  const what = JSON.stringify({ wrong, closer });
  assert.ok(wrong.every((count) => count > 50), what);
  // One turn can bring a white edge up, and for the last corners one turn of the top can be a part of the step.
  assert.deepEqual([closer[1], closer[2], closer[3], closer[4], closer[6]], [0, 0, 0, 0, 0], what);
  if (process.env.SHOW) console.log(what);
});

test('a finished piece of the step before that is lost at the same time: "Go back" and "Go on from here" stay, and both lead to the end', async () => {
  const seen = [0, 0];
  for (let n = 0; Math.min(...seen) < 3; n++) {
    assert.ok(n < 100);
    const isBack = seen[0] <= seen[1];
    const { cube, it, make, byColor } = await someone();
    // Until two white corners are in, and another one is asked for.
    const now = () => it.status.plan.chunks[it.status.at];
    const isMoment = () => now().step === 1 && now().part !== 'out' && it.status.step === 0 && ABOUT[1].filter((p) => isHome(it.guide.position, p)).length >= 2;
    while (now().step < 2 && !isMoment()) if (it.isWaiting) it.pass(); else byColor(nextTurns(it.guide, 1));
    const { plan, at } = it.status;
    const start = it.guide.position;
    const chunk = now();
    // The corner goes in, and then the cross is open.
    let way: Move[] | null = null;
    if (isMoment()) for (const first of TRICKS) {
      const then = applyMoves(start, first);
      if (!isPieceDone(then, chunk) || lost(start, then, chunk).length) continue;
      const out = QUARTERS.find((q) => { const s = applyMove(then, q); return isPieceDone(s, chunk) && !isDoneUpTo(s, 0); });
      if (out) { way = [...first, out]; break; }
    }
    if (!way) { cube.disconnect(); continue; }
    make(way);
    // The plan's own way led on already.
    if (it.status.at !== at || it.status.plan !== plan) { cube.disconnect(); continue; }
    seen[isBack ? 0 : 1]++;
    assert.ok(it.status.back.length > 0);
    it.guide.catchUp();
    assert.equal(it.status.plan, plan);
    assert.ok(it.status.back.length > 0, 'Go back');
    if (isBack) while (it.status.back.length) make([it.status.back[0]]);
    else it.guide.replan();
    for (const move of solutionOf(it.guide.position)) { byColor([move]); if (it.isWaiting) it.pass(); }
    assert.equal(it.guide.isOver, true);
    assert.equal(realState(cube), SOLVED);
    cube.disconnect();
  }
});
