import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Rotation } from '../src/cube3d/camera.ts';
import { CASES, SLOTS } from '../src/cases/cases.ts';
import { applyMove, type CubeState, SOLVED, startOf } from '../src/cube/cube.ts';
import { parseAlgorithm } from '../src/cube/notation.ts';
import { crossGlow, pairUntilIn, startText } from '../src/smart/glow.ts';
import { nearestPosition, ORIGINAL, positionOf, REPLAY_SPEEDS, replayLabel, replayTurn, speedFrom, speedLabel, SPEEDS, stepOf, turnTime } from '../src/playback/speed.ts';
import { breakDown } from '../src/smart/breakdown/breakdown.ts';
import { Replay, type ReplayStatus } from '../src/smart/replay/Replay.ts';
import { seededRandom } from './fake-cube.ts';
import { madeUpSolve, type Options } from './made-up-solves.ts';

// A clock and pictures that only go on when the test says so.
let clock = 0;
let frames: (() => void)[] = [];
const real = { now: performance.now, raf: globalThis.requestAnimationFrame, stop: globalThis.cancelAnimationFrame };
before(() => {
  performance.now = () => clock;
  let id = 0;
  const waiting = new Map<number, () => void>();
  globalThis.requestAnimationFrame = (work) => { waiting.set(++id, () => work(clock)); const mine = id; frames.push(() => { const w = waiting.get(mine); waiting.delete(mine); w?.(); }); return id; };
  globalThis.cancelAnimationFrame = (which) => void waiting.delete(which);
});
after(() => Object.assign(globalThis, { requestAnimationFrame: real.raf, cancelAnimationFrame: real.stop }) && (performance.now = real.now));
const pass = (ms: number, step = 8) => { for (let t = 0; t < ms; t += step) { clock += step; const now = frames; frames = []; now.forEach((f) => f()); } };

/** Remembers every turn and when it came. */
class Screen {
  state: CubeState = '';
  turns: { move: string; at: number; duration: number }[] = [];
  rotation: Rotation | null = null;
  private running: { end: number; done: () => void } | null = null;
  setState(state: CubeState) { this.running = null; this.state = state; }
  turn(move: string, duration: number, done: () => void) { this.finish(); this.turns.push({ move, at: clock, duration }); this.state = applyMove(this.state, move); this.running = { end: clock + duration, done }; }
  finish() { const now = this.running; this.running = null; now?.done(); }
  setRotation(rotation: Rotation | null) { this.rotation = rotation; if (this.running && clock >= this.running.end) this.finish(); }
}

function setup(seed: number, speed = 1, options: Options = {}) {
  const random = seededRandom(seed);
  let solve = madeUpSolve(random, options);
  while (!solve) solve = madeUpSolve(random, options);
  const { recording, total } = solve;
  const breakdown = breakDown(recording, total, null);
  const cube = new Screen();
  const seen: ReplayStatus[] = [];
  const times: number[] = [];
  const settings = { speed };
  const replay = new Replay(recording, breakdown, total, { cube, pace: () => settings.speed, turnTime: (moves) => replayTurn(total, breakdown.moves, settings.speed, moves), changed: (s) => seen.push(s), showTime: (t) => times.push(t) });
  replay.show();
  const doneBy = breakdown.cards.reduce<number[]>((all, c) => [...all, (all.at(-1) ?? 0) + c.moves], []);
  return { replay, cube, seen, times, recording, breakdown, total, settings, doneBy, now: () => seen.at(-1)! };
}

test('every turn comes at its recorded time, at every speed', () => {
  for (const pace of [0.1, 0.3, 0.5, 0.9, 1]) {
    const { replay, cube, recording, total, now, times } = setup(pace * 100, pace);
    const start = clock;
    replay.togglePlay();
    pass((total + 400) / pace);
    assert.deepEqual(cube.turns.map((t) => t.move), recording.moves.map((m) => m.move));
    cube.turns.forEach((t, i) => {
      const wanted = recording.moves[i].time! / pace;
      assert.ok(t.at - start >= wanted - 0.01 && t.at - start <= wanted + 8.01, `turn ${i} at ${pace}: ${t.at - start} instead of ${wanted}`);
      assert.ok(t.duration >= 20 && t.duration <= Math.max(20, 160 / pace));
    });
    assert.deepEqual([now().playing, now().step, now().card, cube.state], [false, now().length, null, SOLVED]);
    assert.equal(times.at(-1), total);
    assert.ok(times.every((t, i) => t >= (times[i - 1] ?? 0)), 'time never goes back');
  }
});

test('the steps of both sliders, and what is saved for CubeForge 1.0.0', () => {
  assert.deepEqual(SPEEDS.map((_, i) => speedLabel(i)), ['0.25×', '0.5×', '0.75×', '1×', '1.25×', '1.5×', '2×', '2.5×', '3×', '4×', '6×', 'Instant']);
  assert.deepEqual(REPLAY_SPEEDS.map((_, i) => replayLabel(i)), ['0.1×', '0.2×', '0.3×', '0.4×', '0.5×', '0.6×', '0.7×', '0.8×', '0.9×', 'Original']);
  assert.equal(turnTime(260), 600, 'what 1.0.0 called 1× still is');
  assert.deepEqual([turnTime(positionOf(0)), turnTime(positionOf(10)), turnTime(positionOf(11))], [2400, 100, 0]);
  SPEEDS.forEach((_, i) => assert.equal(stepOf(positionOf(i)), i));
  // Every place on the old slider gets the step with the closest label.
  for (let old = 60; old <= 640; old++) {
    const speed = speedFrom(old);
    if (old >= 620) { assert.equal(speed, 0); continue; }
    const label = 400 / (660 - old);
    assert.ok(SPEEDS.filter(Boolean).every((s) => Math.abs(speed - label) <= Math.abs(s - label)), `${old}: ${speed} for ${label}`);
    assert.equal(nearestPosition(nearestPosition(old)), nearestPosition(old));
  }
  // 1.0.0 only takes 60 to 640, and what it doesn't know becomes its slowest.
  const in100 = (position: number) => Math.max(60, Math.min(640, Math.round(position)));
  assert.deepEqual(SPEEDS.map((_, i) => speedFrom(in100(positionOf(i)))), [0.75, 0.75, ...SPEEDS.slice(2)]);
});

test('single turns in a replay take as long as in this solve, at the speed of its slider', () => {
  assert.equal(replayTurn(12_000, 60, 1, 1), 200);
  assert.equal(replayTurn(12_000, 60, 0.5, 1), 400);
  assert.equal(replayTurn(12_000, 60, 0.1, 1), 600, 'never slower than this');
  assert.equal(replayTurn(12_000, 60, 1, 20), 50, 'a far jump is there within a second');
  assert.equal(replayTurn(12_000, 60, 1, 500), 30);
  assert.equal(ORIGINAL, 9);
});

test('the speed can change while it plays', () => {
  const { replay, cube, recording, settings } = setup(4);
  const start = clock;
  replay.togglePlay(); pass(2000); settings.speed = 0.4; pass(1000);
  const expected = recording.moves.filter((m) => m.time! <= 2000 + 1000 * 0.4).length;
  assert.ok(Math.abs(cube.turns.length - expected) <= 1, `${cube.turns.length} instead of ${expected} after ${clock - start} ms`);
});

test('jumping to a card: it stops at its start, also while playing', () => {
  const { replay, cube, breakdown, doneBy, now, times, recording } = setup(5);
  for (const card of [3, 1, 0, 5]) {
    replay.jumpTo(card);
    const step = card ? doneBy[card - 1] : 0;
    assert.deepEqual([now().step, now().card, now().playing], [step, card, false]);
    assert.equal(times.at(-1), breakdown.cards[card].start);
    const quarters = breakdown.quarters.filter((q) => q.number <= step).length;
    assert.equal(cube.state, recording.moves.slice(0, quarters).reduce((s, m) => applyMove(s, m.move), recording.start));
  }
  replay.togglePlay(); pass(300);
  replay.jumpTo(2); assert.deepEqual([now().playing, now().card], [false, 2]);
  pass(500); assert.equal(now().playing, false); replay.togglePlay();
  cube.turns.length = 0; const start = clock; pass(4000);
  const first = breakdown.quarters.find((q) => q.number > doneBy[1])!;
  assert.ok(Math.abs(cube.turns[0].at - start - (first.time - breakdown.cards[2].start)) <= 8.01, 'after the same look as in the solve');
});

test('while playing, looking before a step already belongs to it', () => {
  const { replay, breakdown, now } = setup(6);
  replay.togglePlay();
  // Its last turn takes a moment on screen, and until then the step before is still lit.
  pass(breakdown.cards[0].end + 24); assert.equal(now().card, 0);
  pass(150); assert.equal(now().card, 1);
  pass(breakdown.cards[1].end - breakdown.cards[0].end - 210); assert.equal(now().card, 1);
  pass(250); assert.equal(now().card, 2);
});

test('pausing anywhere, also in the middle of a half turn, stops exactly after a move', () => {
  const { replay, cube, breakdown, recording, now, times } = setup(7);
  for (let i = 0; i < 60; i++) {
    replay.togglePlay(); pass(90 + (i * 37) % 200); replay.togglePlay();
    const { step, playing } = now();
    assert.equal(playing, false);
    const quarters = breakdown.quarters.filter((q) => q.number <= step).length;
    assert.equal(cube.state, recording.moves.slice(0, quarters).reduce((s, m) => applyMove(s, m.move), recording.start));
    assert.equal(times.at(-1), replay.timeAt(step));
    if (step === now().length) break;
  }
});

test('steps, clicking a move, and back again: half turns count as one', () => {
  const { replay, cube, now, recording } = setup(8);
  replay.stepBy(-1); assert.equal(now().step, 0);
  const states = [cube.state];
  for (let n = 1; n <= now().length; n++) { replay.stepBy(1); pass(420); assert.deepEqual([now().step, now().playing], [n, false]); states.push(cube.state); }
  assert.equal(cube.state, SOLVED); assert.equal(now().card, null);
  replay.clickMove(12); assert.equal(now().goal, 12); pass(2600); assert.deepEqual([now().step, now().goal, cube.state], [12, null, states[12]]);
  replay.clickMove(12); pass(420); assert.deepEqual([now().step, cube.state], [11, states[11]]);
  replay.clickMove(30); pass(300); replay.stepBy(1); pass(420); assert.equal(cube.state, states[now().step], 'another click on the way');
  replay.togglePlay(); pass(500); replay.rewind(); assert.deepEqual([now().step, now().playing, now().card, cube.state], [0, false, 0, recording.start]);
});

test('the cube turns the way it was held, straight where it was held as asked', () => {
  const { replay, cube, recording, breakdown } = setup(9);
  const angle = (r: Rotation) => 2 * Math.acos(Math.min(1, Math.abs(r.w))) * 180 / Math.PI;
  recording.held.forEach((h) => assert.ok(replay.heldAt(h.time)));
  recording.held.splice(0, recording.held.length, { ...recording.asAsked!, time: 0 }, { ...recording.asAsked!, time: 900 });
  assert.ok(angle(replay.heldAt(500)!) < 0.5);
  delete recording.asAsked;
  replay.togglePlay(); pass(200); assert.ok(cube.rotation && breakdown.cards.length > 3);
});

test('turns without a time are played between the ones around them', () => {
  const { recording, total } = setup(10);
  for (const i of [4, 5, 20]) recording.moves[i] = { ...recording.moves[i], time: null, recovered: true };
  const cube = new Screen();
  const replay = new Replay(recording, breakDown(recording, total, null), total, { cube, pace: () => 1, turnTime: () => 100, changed: () => {}, showTime: () => {} });
  replay.show(); const start = clock; replay.togglePlay(); pass(total + 400);
  assert.equal(cube.state, SOLVED);
  assert.ok(cube.turns[4].at > cube.turns[3].at && cube.turns[5].at > cube.turns[4].at && cube.turns[6].at - start >= recording.moves[6].time! - 1);
});

test('the glow: what goes in next, until its last turn is done on screen, the same as the lit card', () => {
  for (const seed of [11, 12, 13]) {
    const { replay, breakdown, now, seen, total } = setup(seed, 1);
    const { groups, end, bottom } = breakdown.glow!;
    const quartersBy = breakdown.cards.reduce<number[]>((all, c) => [...all, (all.at(-1) ?? 0) + breakdown.quarters.filter((q) => c.items.some((x) => x.kind === 'move' && x.number === q.number)).length], []);
    // Standing still after every move
    for (let step = 0; step <= breakdown.moves; step++) {
      if (step) { replay.stepBy(1); pass(700); }
      const done = breakdown.quarters.filter((q) => q.number <= step).length;
      const { card, glow } = now();
      const isEnd = card !== null && done === quartersBy[card] && card >= 0;
      if (card === null || done > end || (isEnd ? quartersBy[card - 1] ?? 0 : done) >= end) { assert.deepEqual(glow, [], `${seed} after ${step}`); continue; }
      const wanted = isEnd ? groups.findLast((g) => g.at && g.at <= done) : groups.find((g) => g.at > done);
      const centers = glow.filter((p) => p.length === 1);
      assert.deepEqual(glow.filter((p) => p.length > 1), wanted?.pieces ?? [], `${seed} after ${step}`);
      assert.ok(!centers.includes(bottom));
      assert.equal(centers.length > 0, card === 0 && !!wanted?.pieces.length, 'centers only in the cross');
    }
    // While it plays: only what belongs to the card, in order, and never before the turn is done
    replay.rewind(); seen.length = 0; replay.togglePlay(); pass(total + 500);
    const shown = seen.map((s) => s.glow.filter((p) => p.length > 1).join()).filter((g, i, all) => g !== all[i - 1]);
    assert.deepEqual(shown.filter(Boolean), groups.filter((g) => g.at).map((g) => g.pieces.join()).filter((g, i, all) => g !== all[i - 1]));
    assert.deepEqual(seen.at(-1)!.glow, []);
  }
});

test('the glow of a solution in the Planner, and the hint about where to start', () => {
  const solution = parseAlgorithm("R' F D' R D' R'");
  const way = crossGlow(startOf(solution), solution, [])!;
  const next = way.next();
  const states = solution.reduce((all, m) => [...all, applyMove(all.at(-1)!, m)], [startOf(solution)]);
  const seen = states.map((s) => next(s).filter((p) => p.length === 2));
  assert.deepEqual(seen.at(-1), []);
  assert.deepEqual([...new Set(seen.flat())].sort(), ['BD', 'DF', 'DL', 'DR'].filter((p) => way.first.includes(p) || seen.flat().includes(p)));
  assert.ok(way.start.length > way.first.length && !way.start.includes('D'), 'with the centers they belong to, but not the one of the cross');
  assert.deepEqual(next(applyMove(states[0], 'B')), next(states[6]) && [], 'away from the solution nothing changes');
  assert.equal(startText(['DR'], 'White', 'Green'), "Start with the yellow and red edge, it's glowing");
  assert.equal(startText(['DR', 'DF'], 'White', 'Green'), 'Start with the glowing pieces');
});

test('for F2L the pair glows until it is in, however the cube is held', () => {
  for (const c of CASES.f2l) for (const slot of SLOTS) {
    const moves = parseAlgorithm((c.algorithms as Record<string, string[]>)[slot][0]);
    const glow = pairUntilIn(slot);
    const states = moves.reduce((all, m) => [...all, applyMove(all.at(-1)!, m)], [startOf(moves)]);
    assert.equal(glow(states[0]).length, 2, `${c.name} ${slot}`);
    assert.deepEqual(glow(states.at(-1)!), []);
  }
});

test('turns of two opposite sides mixed together: every move is there, wherever it stops', () => {
  const quarters = ['R', 'F', 'B', 'B', 'F', 'U'];
  const recording = { ...setup(1).recording, start: startOf(quarters), held: [], moves: quarters.map((move, i) => ({ move, time: i * 300, recovered: false })) };
  const breakdown = breakDown(recording, 1500, null);
  assert.deepEqual(breakdown.quarters.map((q) => q.number), [1, 2, 3, 3, 2, 4]);
  const cube = new Screen();
  const seen: ReplayStatus[] = [];
  const replay = new Replay(recording, breakdown, 1500, { cube, pace: () => 1, turnTime: () => 100, changed: (s) => seen.push(s), showTime: () => {} });
  replay.show();
  const after = [[], ['R'], ['R', 'F2'], ['R', 'F2', 'B2'], ['R', 'F2', 'B2', 'U']].map((moves) => moves.reduce(applyMove, recording.start));
  for (let n = 1; n <= 4; n++) { replay.stepBy(1); pass(200); assert.deepEqual([seen.at(-1)!.step, cube.state], [n, after[n]]); }
  assert.equal(cube.state, SOLVED);
  for (const from of [0, 1, 2, 3]) {
    replay.rewind(); if (from) { replay.clickMove(from); pass(700); }
    assert.equal(cube.state, after[from]);
    replay.togglePlay(); pass(2500);
    assert.deepEqual([seen.at(-1)!.step, seen.at(-1)!.playing, cube.state], [4, false, SOLVED], `from ${from}`);
  }
  replay.rewind(); replay.togglePlay(); pass(700); replay.togglePlay();
  assert.equal(cube.state, after[seen.at(-1)!.step]);
});
