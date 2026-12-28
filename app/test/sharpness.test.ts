import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Sharpness } from '../src/cube3d/sharpness.ts';

/** Plays `seconds` of movement. `cost` says how long a picture takes at that sharpness, in ms. Returns every sharpness there was, with how long. */
function play(s: Sharpness, seconds: number, cost: (sharp: number, at: number, n: number) => number, from = { at: 0 }): [number, number][] {
  const seen: [number, number][] = [];
  const end = from.at + seconds * 1000;
  for (let n = 0; from.at < end; n++) {
    s.refreshed(from.at);
    const time = Math.max(16.7, cost(s.now, from.at, n));
    if (seen.at(-1)?.[0] === s.now) seen.at(-1)![1] += time;
    else seen.push([s.now, time]);
    from.at += time;
  }
  return seen;
}
/** A graphics card whose work is all about pixels. */
const card = (ms: number) => (sharp: number) => ms * sharp ** 2;

test('a computer that keeps up is never touched', () => {
  assert.deepEqual(play(new Sharpness(), 600, () => 5).map(([v]) => v), [1]);
  assert.deepEqual(play(new Sharpness(), 600, () => 20).map(([v]) => v), [1], 'a screen with 50 pictures a second');
});

test('a slow one gets less sharp in small steps, until it is smooth', () => {
  const s = new Sharpness();
  const seen = play(s, 20, card(40));
  assert.deepEqual(seen.slice(0, 3).map(([v]) => v), [1, 0.76, 0.6]);
  assert.ok(seen[0][1] > 900, 'it doesn’t start right away');
  assert.ok(card(40)(s.now) < 21);
});

test('held at 30 pictures a second it stays sharp', () => {
  const seen = play(new Sharpness(), 600, () => 33.4);
  assert.deepEqual(seen.map(([v]) => v), [1, 0.76, 1], 'one try, and never again');
  assert.ok(seen[1][1] < 1000, `less sharp for ${seen[1][1]} ms`);
  // Low power mode that starts while it was slow anyway: then being sharp costs nothing.
  const s = new Sharpness(); const from = { at: 0 };
  play(s, 20, card(40), from); assert.ok(s.now < 1);
  play(s, 200, () => 33.4, from); assert.equal(s.now, 1);
});

test('hiccups change nothing', () => {
  assert.deepEqual(play(new Sharpness(), 300, (_, __, n) => (n % 60 === 30 ? 250 : 8)).map(([v]) => v), [1], 'one every second');
  assert.deepEqual(play(new Sharpness(), 300, (_, at) => (at % 30_000 < 400 ? 40 : 8)).map(([v]) => v), [1], 'slow for 0.4 seconds');
});

test('uneven pictures: a quick one and then a very slow one is slow', () => {
  const s = new Sharpness();
  play(s, 10, (sharp, _, n) => (n % 3 ? 8 : 90 * sharp ** 2));
  assert.ok(s.now < 1);
  // At a limit nothing is perfectly even either.
  let seed = 7; const about = (ms: number) => { seed = (seed * 16807) % 2147483647; return ms * (0.8 + 0.4 * (seed / 2147483647)); };
  const seen = play(new Sharpness(), 600, (_, __, n) => (n % 40 ? about(33.4) : 90));
  assert.ok(seen.length <= 3, `${seen.length} changes`); assert.equal(seen.at(-1)![0], 1);
});

test('it doesn’t go up and down, and gets sharp again when there is room', () => {
  const s = new Sharpness(); const from = { at: 0 };
  const seen = play(s, 1800, card(30), from);
  const changes = seen.length - 1;
  assert.ok(changes < 24, `${changes} changes in half an hour`);
  const slow = seen.filter(([v]) => card(30)(v) > 21).reduce((sum, [, ms]) => sum + ms, 0);
  assert.ok(slow < 20_000, `${slow} ms of half an hour were too slow`);
  play(s, 400, () => 5, from);
  assert.equal(s.now, 1);
});

test('pauses don’t count, and another style starts from the beginning', () => {
  const s = new Sharpness();
  for (let i = 0; i < 400; i++) { s.refreshed(i * 700); s.refreshed(i * 700 + 16); s.rest(); }
  assert.equal(s.now, 1);
  for (let i = 0; i < 40; i++) s.refreshed(1e6 + i * 1500);
  assert.equal(s.now, 1, 'a hidden tab');
  play(s, 10, card(60), { at: 2e6 }); assert.ok(s.now < 1);
  s.startOver(); assert.equal(s.now, 1);
});

test('while something else keeps the graphics card busy, nothing counts', () => {
  const s = new Sharpness(); const from = { at: 0 };
  s.pause(true); play(s, 30, () => 60, from); assert.equal(s.now, 1);
  s.pause(false); play(s, 30, () => 8, from); assert.equal(s.now, 1);
  // Also in the middle of a try.
  play(s, 2.5, card(40), from); assert.ok(s.now < 1); const before = s.now; s.pause(true); play(s, 5, () => 90, from); assert.equal(s.now, before);
});
