import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Color } from '../src/cube/colors.ts';
import { applyMove, applyMoves, type CubeState, SOLVED } from '../src/cube/cube.ts';
import { times, toMatrix, type Rotation } from '../src/cube3d/camera.ts';
import { type Plan, planFor } from '../src/beginner/plan.ts';
import { angleOf, multiply } from '../src/smart/hold.ts';
import { colorTurn, heldAs, heldNow, realRotation, realState, recenterHeld, startWith } from '../src/smart/beginner.ts';
import { turnedBy, type WholeTurn, wholeTurnBetween } from '../src/smart/WholeTurns.ts';
import type { FakeLink } from './fake-cube.ts';
import { connected, follow, nextTurns, OWN, ownName, pick, random, tick } from './follow-guide.ts';
import { about } from './someone.ts';

const TURNS: WholeTurn[] = ['y', "y'", 'y2'];
const other = { y: "y'", "y'": 'y', y2: 'y' } as const;
/** Any way to hold a cube: tilted, upside down or lying on its side. */
const anyHold = (): Rotation => [0, 1, 2].map((axis) => about(axis as 0 | 1 | 2, random() * 360)).reduce(multiply);
/** Tilted by this much, in any direction and also a bit around. */
const tilt = (degrees: number): Rotation => {
  const [x, y, z] = [random() - 0.5, random() - 0.5, (random() - 0.5) / 2];
  const size = Math.hypot(x, y, z);
  const half = (degrees * Math.PI) / 360;
  return { w: Math.cos(half), x: (x / size) * Math.sin(half), y: (y / size) * Math.sin(half), z: (z / size) * Math.sin(half) };
};

/** Two hands with a real cube in them. The sensor speaks after everything they do. */
class Hands {
  private readonly link: FakeLink;
  at = anyHold();
  constructor(link: FakeLink) { this.link = link; this.say(); }
  say(wobble = 0) { this.link.hold(wobble ? multiply(this.at, tilt(wobble)) : this.at); }
  /** Turns the whole cube, in so many parts. `watch` is called after each. */
  whole(turn: WholeTurn, { parts = 6, wobble = 0, to = 1 } = {}, watch: (part: number) => void = () => {}) {
    const from = this.at;
    for (let k = 1; k <= parts; k++) {
      this.at = turnedBy(from, turn, (k / parts) * to);
      this.say(k < parts ? wobble : 0);
      watch((k / parts) * to);
    }
  }
}

/** A plan that begins with this turn of the whole cube, and the scramble to it. */
function planWith(turn: WholeTurn): { plan: Plan; scramble: string[] } {
  for (;;) {
    const scramble = Array.from({ length: 25 }, () => pick(OWN));
    const plan = planFor(applyMoves(SOLVED, scramble.map(colorTurn)));
    if (plan.chunks[0].moves[0] === turn) return { plan, scramble };
  }
}
const HOLDS = [['White', 'Green'], ['Yellow', 'Orange'], ['Red', 'Blue']] as [Color, Color][];
async function waitingFor(turn: WholeTurn) {
  const { link, cube } = await connected(...pick(HOLDS));
  const { scramble } = planWith(turn);
  scramble.forEach((m) => link.turn(m));
  await tick();
  const hands = new Hands(link);
  const it = follow(cube, planFor(realState(cube)!));
  assert.equal(it.guide.wholeTurn, turn);
  hands.say();
  return { link, cube, hands, it };
}

test('y goes the way the live cube on screen shows it, with any colors on top and in front', async () => {
  for (const [top, front] of HOLDS) for (const turn of TURNS) {
    const { link, cube } = await connected(top, front);
    // With yellow on top the sensor's z points down on screen.
    if (top !== 'Yellow') cube.setHold('Yellow', front === 'Blue' ? 'Blue' : 'Green');
    const start = anyHold();
    link.hold(start);
    cube.recenter();
    link.hold(turnedBy(start, turn));
    const inFront = times(toMatrix(cube.rotation(cube.now() + 1000)!), [0, 0, 1]).map(Math.round);
    // Where the center in front goes in the cube the app calculates with.
    const place = [4, 13, 22, 31, 40, 49].findIndex((i) => applyMove(SOLVED, turn)[i] === 'F');
    assert.deepEqual(inFront.map((v) => v + 0), [[0, 1, 0], [1, 0, 0], [0, 0, 1], [0, -1, 0], [-1, 0, 0], [0, 0, -1]][place], `${top} ${front} ${turn}`);
  }
});

test('the live cube of beginner mode is held like the one of the smart cube page, also after Recenter, with any colors chosen in the settings', async () => {
  const near = (a: readonly number[], b: readonly number[]) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 0.01, `${a} ${b}`));
  /** Where the side of this color is drawn, with yellow on top and green in front. */
  const drawn: Partial<Record<Color, [number, number, number]>> = { White: [0, -1, 0], Yellow: [0, 1, 0], Green: [0, 0, 1], Blue: [0, 0, -1], Orange: [1, 0, 0], Red: [-1, 0, 0] };
  for (const [top, front] of [...HOLDS, ['Orange', 'White'], ['Green', 'Yellow']] as [Color, Color][]) for (let n = 0; n < 3; n++) {
    const { link, cube } = await connected(top, front);
    link.hold(anyHold());
    cube.recenter();
    link.hold(anyHold());
    // The cube on screen glides for a moment after the sensor spoke.
    await tick(210);
    const onItsPage = toMatrix(cube.rotation()!);
    const here = () => toMatrix(realRotation(cube)!);
    near(times(here(), drawn[top]!), times(onItsPage, [0, 1, 0]));
    near(times(here(), drawn[front]!), times(onItsPage, [0, 0, 1]));
    // Recenter: it's held as chosen in the settings right now, so those colors are on top and in front on screen.
    cube.recenter();
    near(times(here(), drawn[top]!), [0, 1, 0]);
    near(times(here(), drawn[front]!), [0, 0, 1]);
    assert.deepEqual(heldNow(cube), { top, front });
    // And the steps begin with it held like that.
    const { plan, away } = startWith(cube, realState(cube)!);
    assert.equal(plan.starts[0], heldAs(realState(cube)!, { top, front }));
    assert.ok(angleOf(away!) < 1);
    // Only before the first step yellow has to be on top.
    link.hold(anyHold());
    await tick(210);
    recenterHeld(cube);
    near(times(here(), [0, 1, 0]), [0, 1, 0]);
    near(times(here(), [0, 0, 1]), [0, 0, 1]);
    cube.disconnect();
  }
});

test('what is between two moments: tilted, drifted, wobbling and garbage', () => {
  for (let n = 0; n < 3000; n++) {
    const from = anyHold();
    assert.equal(wholeTurnBetween(from, multiply(from, tilt(random() * 55))), null, 'wobbling without turning');
    const turn = pick(TURNS);
    const to = turnedBy(from, turn);
    assert.equal(wholeTurnBetween(from, to), turn);
    assert.equal(wholeTurnBetween(from, multiply(to, tilt(28))), turn);
    const { w, x, y, z } = to;
    assert.equal(wholeTurnBetween(from, { w: -w, x: -x, y: -y, z: -z }), turn, 'both signs are the same');
    assert.equal(wholeTurnBetween(from, turnedBy(from, pick(['y', "y'"] as const), random() * 0.6)), null);
    assert.equal(wholeTurnBetween(from, turnedBy(from, 'y2', 0.25)), null);
    assert.equal(wholeTurnBetween(from, turnedBy(from, 'y2', 0.75)), null);
    assert.equal(wholeTurnBetween(from, multiply(from, about(pick([0, 1] as const), 90 + random() * 180))), null, 'on its side or upside down');
  }
  const fine = about(2, 0);
  for (const bad of [{ w: 0, x: 0, y: 0, z: 0 }, { w: NaN, x: NaN, y: NaN, z: NaN }]) for (const [a, b] of [[bad, fine], [fine, bad], [bad, bad]]) assert.equal(wholeTurnBetween(a, b), null);
});

test('a turn of the whole cube counts when it is made: held in any way, slowly, fast and with a wobble', async () => {
  for (let n = 0; n < 60; n++) {
    const turn = TURNS[n % 3];
    const { link, cube, hands, it } = await waitingFor(turn);
    const wobble = [0, 12, 22][Math.floor(n / 3) % 3];
    let seen = 0;
    hands.whole(turn, { parts: [1, 6, 200][Math.floor(n / 9) % 3], wobble }, (part) => {
      if (turn === 'y2' && part <= 0.6) assert.equal(it.status.step, 0, 'not on the way');
      if (!wobble && part < 0.6) assert.equal(it.status.step, 0);
      if (it.status.step) seen ||= part;
    });
    assert.ok(seen > 0, 'before a side was turned');
    assert.equal(it.status.step, 1);
    assert.deepEqual(it.status.fill, { tile: 1, from: 0, to: 100 }, 'the tile fills up');
    assert.equal(it.status.turning?.move, turn, 'the cube on screen turns');
    it.settle();
    // It never counts twice, however long someone waits, moves the hands, or whatever the app thinks about the hold.
    for (let k = 0; k < 20; k++) { hands.say(20); if (k === 9) cube.recenter(); }
    assert.equal(it.status.step, 1);
    const [next] = nextTurns(it.guide, 1);
    link.turn(ownName(next));
    it.settle();
    assert.deepEqual(it.status.back, []);
    assert.ok(it.status.step > 1 || it.status.at > 0 || it.status.half);
    cube.disconnect();
  }
});

test('wobbling, a recenter, the wrong way, and there and back never count, and the next side still decides', async () => {
  const cases: Record<string, (hands: Hands, turn: WholeTurn, cube: Awaited<ReturnType<typeof waitingFor>>['cube']) => void> = {
    'nothing': () => {},
    'wobbling': (hands) => { for (let k = 0; k < 40; k++) hands.say(random() * 45); hands.say(); },
    'recenter': (hands, _, cube) => { hands.whole('y', { to: 0.3 }); cube.recenter(); hands.say(); cube.recenter(about(1, 90)); hands.say(); },
    'other hold in the settings': (hands, _, cube) => { cube.setHold('Blue', 'Yellow'); hands.say(); cube.setHold('White', 'Red'); hands.say(); },
    'wrong way': (hands, turn) => hands.whole(other[turn]),
    'not far enough, and back': (hands, turn) => { hands.whole(turn, { to: 0.5 }); hands.whole(turn, { to: -0.5 }); },
    'upside down': (hands) => { hands.at = multiply(hands.at, about(0, 180)); hands.say(); },
  };
  for (const [what, act] of Object.entries(cases)) for (const turn of TURNS) {
    const { link, cube, hands, it } = await waitingFor(turn);
    act(hands, turn, cube);
    assert.equal(it.status.step, 0, `${what} ${turn}`);
    assert.equal(it.status.turning, null);
    link.turn(ownName(nextTurns(it.guide, 1)[0]));
    it.settle();
    assert.deepEqual(it.status.back, [], `${what} ${turn}`);
    assert.ok(it.status.step > 1 || it.status.at > 0 || it.status.half, `${what} ${turn}: it goes on`);
    cube.disconnect();
  }
  // Turned as asked, and then back: it did count, and the next side still fits by its color.
  for (const turn of TURNS) {
    const { link, cube, hands, it } = await waitingFor(turn);
    hands.whole(turn);
    hands.whole(turn, { to: -1 });
    it.settle();
    assert.equal(it.status.step, 1);
    link.turn(ownName(nextTurns(it.guide, 1)[0]));
    it.settle();
    assert.deepEqual(it.status.back, []);
    cube.disconnect();
  }
});

test('nothing counts after a wrong turn, while it plays, or right after connecting again', async () => {
  const { link, cube, hands, it } = await waitingFor('y');
  // Wrong for this plan however the cube is turned.
  let wrong = '';
  for (const own of OWN) { link.turn(own); it.settle(); if (it.status.back.length) { wrong = own; break; } link.turn(own.endsWith("'") ? own[0] : `${own}'`); it.settle(); }
  assert.ok(wrong);
  hands.say();
  hands.whole('y');
  assert.equal(it.status.back.length > 0, true);
  link.turn(wrong.endsWith("'") ? wrong[0] : `${wrong}'`);
  it.settle();
  assert.deepEqual(it.status.back, []);
  // The sensor counts from somewhere else after connecting again. That's no turn.
  const { step, at } = it.status;
  link.drop();
  await tick();
  hands.at = turnedBy(hands.at, 'y');
  for (let k = 0; !cube.position; k++) { assert.ok(k < 200); link.advertise(); await tick(2); }
  hands.say();
  hands.say(10);
  assert.deepEqual([it.status.step, it.status.at], [step, at]);
  assert.equal(it.guide.wholeTurn, 'y');
  hands.whole('y');
  assert.equal(it.status.step, step + 1);
  // Taken back with the button: the real cube didn't do that, so it doesn't count again by itself.
  it.settle();
  it.guide.stepBack();
  hands.say();
  it.settle();
  hands.say();
  hands.say();
  assert.equal(it.guide.wholeTurn, 'y');
  // While it plays, the app turns the cube on screen itself.
  it.guide.togglePlay();
  assert.equal(it.guide.wholeTurn, null);
  hands.whole('y');
  assert.equal(it.status.step, step + 1);
  cube.disconnect();
});

/** Goes on when the end of a part was shown long enough. */
const rest = (it: ReturnType<typeof follow>) => { if (it.isWaiting) it.pass(); };

test('whole solves with a sensor: every turn of the whole cube counts by itself, also with a wobble at every side and slow drift', async () => {
  const seen = { counted: 0, sides: 0, fast: 0, not: 0 };
  for (let n = 0; n < 24; n++) {
    const { link, cube } = await connected(...pick(HOLDS));
    for (let i = 0; i < 25; i++) link.turn(pick(OWN));
    await tick();
    const hands = new Hands(link);
    // For Learn and the cases the cube on screen is another one.
    const isOther = n % 4 === 3;
    const start: CubeState = isOther ? applyMoves(SOLVED, Array.from({ length: 25 }, () => colorTurn(pick(OWN)))) : realState(cube)!;
    const it = follow(cube, planFor(start));
    const settle = () => { if (isOther) for (let k = 0; k < 5; k++) it.screen.finish(); else it.settle(); };
    for (let i = 0; !it.guide.isOver; i++) {
      assert.ok(i < 900, 'it goes on');
      if (it.isWaiting) {
        // Someone who looks ahead may turn the cube while the end of a part is still shown.
        const { plan, at } = it.status;
        const ahead = plan.chunks[at + 1]?.moves[0];
        if (ahead?.[0] === 'y' && n % 2) {
          hands.whole(ahead as WholeTurn, { wobble: 8 });
          rest(it);
          hands.say();
          assert.equal(it.status.step, 1, 'it counts once it is asked for');
          seen.counted++;
          settle();
        } else rest(it);
        continue;
      }
      const { wholeTurn } = it.guide;
      if (wholeTurn) {
        const { step } = it.status;
        if (random() < 0.15) seen.not++;
        else {
          hands.whole(wholeTurn, { wobble: 10, parts: 5 });
          assert.equal(it.status.step, step + 1);
          seen.counted++;
          // Fast: the side comes while the turn is still on its way on screen.
          if (random() < 0.3) seen.fast++; else settle();
        }
      }
      const { at, step } = it.status;
      hands.at = turnedBy(hands.at, 'y', 0.02);
      hands.say(random() * 20);
      assert.deepEqual([it.status.at, it.status.step], [at, step], 'a side being turned is no turn of the whole cube');
      link.turn(ownName(nextTurns(it.guide, 1)[0]));
      hands.say(random() * 20);
      hands.say();
      settle();
      assert.deepEqual(it.status.back, []);
      seen.sides++;
    }
    cube.disconnect();
  }
  assert.ok(seen.counted > 150 && seen.fast > 20 && seen.not > 10, JSON.stringify(seen));
});

test('Practice only counts it while the moves are shown', async () => {
  const { link, cube } = await connected('White', 'Green');
  planWith('y').scramble.forEach((m) => link.turn(m));
  await tick();
  const hands = new Hands(link);
  const it = follow(cube, planFor(realState(cube)!), 'practice');
  hands.say();
  hands.whole('y');
  assert.equal(it.status.step, 0);
  hands.whole("y'");
  it.guide.showHelp(2);
  hands.whole('y');
  assert.equal(it.status.step, 1);
  cube.disconnect();
});
