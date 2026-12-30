import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isHold, letterOf } from '../src/beginner/plan.ts';
import type { Color } from '../src/cube/colors.ts';
import { applyMove, applyMoves, SOLVED } from '../src/cube/cube.ts';
import type { Rotation } from '../src/cube3d/camera.ts';
import { awayFrom, heldAs, heldNow, realState, startWith } from '../src/smart/beginner.ts';
import { angleOf, between, holdFor, multiply, opposite } from '../src/smart/hold.ts';
import { type Held, HOLDS } from '../src/smart/HoldFinder.ts';
import type { FakeLink } from './fake-cube.ts';
import { connected, follow, nextTurns, OWN, ownName, pick, random, solutionOf, tick } from './follow-guide.ts';
import { about } from './someone.ts';

/** How the cube on screen is held: the colors of its letters on top and in front. */
const COLOR = Object.fromEntries((['White', 'Yellow', 'Red', 'Orange', 'Blue', 'Green'] as Color[]).map((c) => [letterOf(c), c]));
const shownAs = (state: string): string => `${COLOR[state[4]]} ${COLOR[state[22]]}`;
const nameOf = ({ top, front }: Held) => `${top} ${front}`;
const YELLOW_UP = HOLDS.filter((h) => h.top === 'Yellow');

/** Two hands with a real cube in them, which was recentered as chosen in the settings. */
class Hands {
  private readonly link: FakeLink;
  private readonly chosen: Held;
  private readonly center = [0, 1, 2].map((axis) => about(axis as 0 | 1 | 2, random() * 360)).reduce(multiply);
  at: Rotation = this.center;
  constructor(link: FakeLink, chosen: Held) { this.link = link; this.chosen = chosen; this.say(); }
  say(tilt: Rotation = about(0, 0)) { this.link.hold(multiply(this.at, tilt)); }
  /** What the sensor says when it's held like this. */
  sensorFor({ top, front }: Held): Rotation { return multiply(this.center, multiply(opposite(holdFor(this.chosen.top, this.chosen.front).axes), holdFor(top, front).axes)); }
  /** There in some parts, so also everything in between. */
  move(to: Held, watch: (part: number) => void = () => {}, parts = 9) {
    const [from, goal] = [this.at, this.sensorFor(to)];
    for (let k = 1; k <= parts; k++) { this.at = between(from, goal, k / parts); this.say(); watch(k / parts); }
  }
}
const tilt = () => multiply(about(0, random() * 24 - 12), about(1, random() * 24 - 12));

async function start(held: Held | null) {
  const chosen = pick([['White', 'Green'], ['Yellow', 'Orange'], ['Red', 'Blue']] as [Color, Color][]);
  const { link, cube } = await connected(...chosen);
  for (let i = 0; i < 25; i++) link.turn(pick(OWN));
  await tick();
  let hands: Hands | null = null;
  if (held) {
    hands = new Hands(link, { top: chosen[0], front: chosen[1] });
    cube.recenter();
    hands.at = hands.sensorFor(held);
    hands.say(tilt());
    // The cube on screen glides for a moment after the sensor spoke.
    await tick(45);
  }
  const { plan, away } = startWith(cube, realState(cube)!);
  const it = follow(cube, plan);
  return { link, cube, hands, it, plan, away };
}
type Started = Awaited<ReturnType<typeof start>>;
/** Goes on until it's solved. */
function solve({ link, cube, it }: Started) {
  for (let i = 0; !it.guide.isOver; i++) {
    assert.ok(i < 400, 'it goes on');
    if (it.isWaiting) { it.pass(); continue; }
    link.turn(ownName(nextTurns(it.guide, 1)[0]));
    it.settle();
    assert.deepEqual(it.status.back, []);
  }
  assert.equal(realState(cube), SOLVED);
}
/** The steps have begun, with the cube on screen held like this. */
function hasBegun({ cube, it }: Started, held: Held, what: string) {
  it.settle();
  assert.equal(it.guide.isHolding, false, what);
  assert.equal(shownAs(it.guide.position), nameOf(held), what);
  assert.equal(it.guide.position, heldAs(realState(cube)!, held), what);
  assert.equal(it.screen.state, it.guide.position, what);
  assert.equal(it.status.plan.starts[0], it.guide.position, what);
  assert.ok(it.status.plan.chunks.every((c) => !isHold(c)), what);
}
const LOOK: Record<string, string> = { F: 'x', B: "x'", L: 'z', R: "z'", D: 'z2' };

test('the steps begin from all 24 ways to hold the cube, turned as asked', async () => {
  for (const [n, held] of HOLDS.entries()) {
    const all = await start(held);
    const { link, cube, hands, it, plan, away } = all;
    const what = nameOf(held);
    assert.equal(shownAs(plan.starts[0]), what, 'the nearest way');
    assert.ok(angleOf(away!) < 18, 'it only glides a little');
    if (held.top === 'Yellow') { hasBegun(all, held, what); assert.equal(it.status.step, 0); if (n % 2) solve(all); cube.disconnect(); continue; }
    assert.ok(it.guide.isHolding);
    const [move] = plan.chunks[0].moves;
    assert.equal(move, LOOK['URFDLB'[[...'URFDLB'].findIndex((_, i) => plan.starts[0][i * 9 + 4] === 'U')]], what);
    // Sides that are turned before are in the next plan, and this turn stays.
    if (n % 2) {
      for (let k = 0; k < 3; k++) {
        const own = pick(OWN);
        link.turn(own);
        if (k) it.settle();
        assert.ok(it.guide.isHolding);
        assert.deepEqual(it.status.plan.chunks[0].moves, [move]);
        assert.deepEqual(it.status.back, []);
      }
      it.settle();
      assert.equal(it.guide.position, heldAs(realState(cube)!, held));
      it.guide.catchUp();
      assert.ok(it.guide.isHolding);
    }
    hands!.say(tilt());
    assert.ok(it.guide.isHolding, 'not yet');
    const after = applyMove(it.guide.position, move);
    const [top, front] = shownAs(after).split(' ') as [Color, Color];
    assert.equal(top, 'Yellow');
    let from = 0;
    hands!.move({ top, front }, (part) => { if (!from && it.status.turning) { from = part; assert.equal(it.status.turning.move, move); assert.deepEqual(it.status.fill, { tile: 1, from: 0, to: 100 }); } });
    assert.ok(from > 0.4 && from < 1, `${what}: it counts shortly before the end, ${from}`);
    hasBegun(all, { top, front }, what);
    if (n % 4 === 1) solve(all);
    cube.disconnect();
  }
});

test('brought to yellow on top in another way, the color that is really in front is in front', async () => {
  let other = 0;
  for (const held of HOLDS.filter((h) => h.top !== 'Yellow')) {
    const all = await start(held);
    const { cube, hands, it, plan } = all;
    const planned = shownAs(applyMoves(plan.starts[0], plan.chunks[0].moves));
    const to = pick(YELLOW_UP.filter((h) => nameOf(h) !== planned));
    hands!.at = hands!.sensorFor(to);
    hands!.say(tilt());
    assert.ok(it.status.turning, 'it turns there and does not jump');
    hasBegun(all, to, nameOf(held));
    // Still held like that, nothing else counts.
    const { step } = it.status;
    for (let k = 0; k < 5; k++) hands!.say(tilt());
    assert.equal(it.status.step, step);
    if (++other % 5 === 0) solve(all);
    cube.disconnect();
  }
});

test('without a sensor, or when it is not clear, the button goes on, and a side turned before counts', async () => {
  for (let n = 0; n < 24; n++) {
    const isUnclear = n % 3 === 0;
    const all = await start(isUnclear ? HOLDS[n] : null);
    const { link, cube, it } = all;
    if (isUnclear) {
      // Lying on an edge, so two sides are on top.
      all.hands!.at = multiply(all.hands!.sensorFor(HOLDS[n]), multiply(opposite(holdFor(HOLDS[n].top, HOLDS[n].front).axes), multiply(about(0, 45), holdFor(HOLDS[n].top, HOLDS[n].front).axes)));
      all.hands!.say();
      assert.equal(heldNow(cube), null);
      const { plan } = startWith(cube, realState(cube)!);
      assert.deepEqual([isHold(plan.chunks[0]), plan.chunks[0].moves], [true, []]);
      cube.disconnect();
      continue;
    }
    assert.equal(heldNow(cube), null);
    assert.equal(awayFrom(cube, HOLDS[0]), null);
    assert.ok(it.guide.isHolding);
    assert.equal(shownAs(it.guide.position), 'Yellow Green');
    if (n % 2) { link.turn(pick(OWN)); link.turn(pick(OWN)); it.settle(); assert.ok(it.guide.isHolding); assert.equal(it.guide.position, realState(cube)); }
    it.guide.begin();
    hasBegun(all, { top: 'Yellow', front: 'Green' }, `${n}`);
    if (n % 4 === 1) solve(all);
    cube.disconnect();
  }
  // The sensor is wrong, so what it asks for never comes. The button does it on screen.
  for (const held of HOLDS.filter((h) => h.top !== 'Yellow').slice(0, 8)) {
    const all = await start(held);
    const { it, plan } = all;
    const [top, front] = shownAs(applyMoves(plan.starts[0], plan.chunks[0].moves)).split(' ') as [Color, Color];
    it.guide.begin();
    hasBegun(all, { top, front }, nameOf(held));
    solve(all);
    all.cube.disconnect();
  }
});

test('a lost connection keeps the cube on screen as it is, and a cube that gets solved before the first step is the end', async () => {
  const all = await start({ top: 'Red', front: 'Blue' });
  const { link, cube, it } = all;
  const before = it.guide.position;
  link.drop();
  await tick();
  for (const k of [0, 2]) link.cube.turn(k, 0);
  for (let k = 0; !cube.position; k++) { assert.ok(k < 200); link.advertise(); await tick(2); }
  assert.equal(shownAs(it.guide.position), shownAs(before));
  assert.ok(it.guide.isHolding);
  assert.equal(it.guide.position, heldAs(realState(cube)!, { top: 'Red', front: 'Blue' }));
  for (const m of solutionOf(realState(cube)!)) link.turn(ownName(m));
  it.settle();
  it.guide.catchUp();
  assert.equal(realState(cube), SOLVED);
  assert.equal(it.guide.isOver, true);
  cube.disconnect();
});
