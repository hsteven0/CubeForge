import assert from 'node:assert/strict';
import { test } from 'node:test';
import { arrowsAround, directionsOf, gripAt, isEnough, layerFor, moveOf, partOf, timeOf, wayFor } from '../src/cube3d/pulling.ts';
import { camera, DEFAULT_ANGLE } from '../src/cube3d/camera.ts';
import { eased } from '../src/cube3d/painter.ts';
import type { Vec } from '../src/cube/geometry.ts';
import { ABOUT_METHODS } from '../src/pages/methods.ts';
import { methodFor, METHODS, PAGES, PAGES_OF } from '../src/pages/pages.ts';
import { FIRST_SETTINGS, mouseSwitch, readSettings } from '../src/state/appStore.ts';

test('data of 2.0.0 stays in CFOP and starts where 2.0.0 did, and only someone new is asked', () => {
  const old = readSettings({ top: 'White', keyboard: true });
  assert.deepEqual([old.method, old.lastPages, old.mouse], ['cfop', { beginner: 'help', cfop: 'oll' }, { beginner: true, cfop: false }]);
  const first = readSettings(FIRST_SETTINGS);
  assert.deepEqual([first.method, first.lastPages], [null, { beginner: 'help', cfop: 'solve' }]);
  const damaged = readSettings({ method: 'zb', lastPages: { beginner: 'pll', cfop: 7 }, mouse: null });
  assert.deepEqual([damaged.method, damaged.lastPages, damaged.mouse], [old.method, old.lastPages, old.mouse]);
  const chosen = { method: 'beginner', lastPages: { beginner: 'step5', cfop: 'f2l' }, mouse: { beginner: false, cfop: true } } as const;
  const { method, lastPages, mouse } = readSettings(chosen);
  assert.deepEqual({ method, lastPages, mouse }, chosen);
});

test('a page of the other method switches to it, and the shared ones never do', () => {
  assert.equal(methodFor('cross', 'beginner'), 'cfop');
  assert.equal(methodFor('step3', 'cfop'), 'beginner');
  for (const page of ['solve', 'smart', 'settings'] as const) for (const method of METHODS) assert.equal(methodFor(page, method), method);
  assert.equal(new Set(METHODS.flatMap((m) => PAGES_OF[m])).size + 2, Object.keys(PAGES).length);
  for (const { top, sides } of Object.values(ABOUT_METHODS)) assert.deepEqual([top.length, sides.length], [9, 9]);
});

test('the Timer of beginner mode has the mouse switch of CFOP', () => {
  const lastPages = { beginner: 'step1', cfop: 'oll' } as const;
  assert.equal(mouseSwitch({ method: 'beginner', lastPages }), 'beginner');
  assert.equal(mouseSwitch({ method: 'beginner', lastPages: { ...lastPages, beginner: 'solve' } }), 'cfop');
  assert.equal(mouseSwitch({ method: 'cfop', lastPages }), 'cfop');
  assert.equal(mouseSwitch({ method: null, lastPages }), 'cfop');
});

const screen = { angle: DEFAULT_ANGLE, width: 700, height: 500 };
const on = (at: Vec) => camera(screen.angle, screen.width, screen.height).project(at);
/** What pulling a sticker this way turns. */
const pull = (at: Vec, dx: number, dy: number, allowed: 'everything' | 'beginner' = 'everything') => {
  const grip = gripAt(screen, on(at))!;
  const way = wayFor(screen, grip, dx, dy)!;
  const layer = layerFor(grip, way.direction, allowed);
  return layer && moveOf(layer, layer.quarters);
};

test('pressing decides: on the cube a sticker, next to it nothing', () => {
  assert.deepEqual(gripAt(screen, on([0.9, 0.9, 1.37]))!.cubie, [1, 1, 1]);
  assert.deepEqual(gripAt(screen, on([0, 1.37, 0]))!.side, [0, 1, 0]);
  assert.equal(gripAt(screen, [5, 5]), null);
});

test('a pull turns the layer that follows the mouse', () => {
  // On screen, the front is on the left and the right side on the right, both seen from above.
  assert.equal(pull([0.9, 0.9, 1.37], -40, -10), 'U');
  assert.equal(pull([0.9, 0.9, 1.37], 40, 25), "U'");
  assert.equal(pull([0.9, 0.9, 1.37], 0, -50), 'R');
  assert.equal(pull([-0.9, 0, 1.37], 0, 50), 'L');
  assert.equal(pull([0.9, -0.9, 1.37], 40, 20), 'D');
  assert.equal(pull([1.37, 0.9, 0.9], 0, 50), 'F');
  assert.equal(pull([1.37, 0, -0.9], 0, -50), 'B');
  // A center takes the whole cube along.
  assert.equal(pull([0, 0, 1.37], -40, -20), 'y');
  assert.equal(pull([0, 0, 1.37], 0, -50), 'x');
  assert.equal(pull([1.37, 0, 0], 0, 50), 'z');
  // Edges can also move a slice.
  assert.equal(pull([0, 0.9, 1.37], 0, 50), 'M');
  assert.equal(pull([-0.9, 0, 1.37], 40, 25), 'E');
});

test('in beginner mode no slice turns, and the top stays on top', () => {
  assert.equal(pull([0, 0.9, 1.37], 0, 50, 'beginner'), null);
  assert.equal(pull([0, 0, 1.37], 0, -50, 'beginner'), null);
  assert.equal(pull([0, 0, 1.37], -40, -20, 'beginner'), 'y');
  assert.equal(pull([0.9, 0.9, 1.37], 0, -50, 'beginner'), 'R');
  assert.deepEqual([[0, 0.9, 1.37], [0, 0, 1.37], [0.9, 0.9, 1.37]].map((at) => arrowsAround(screen, gripAt(screen, on(at as unknown as Vec))!, 'beginner').length), [2, 2, 4]);
  assert.equal(arrowsAround(screen, gripAt(screen, on([0, 0, 1.37]))!, 'everything').length, 4);
});

test('how far a pull has come, and when it is enough', () => {
  const grip = gripAt(screen, on([0.9, 0.9, 1.37]))!;
  for (const direction of directionsOf(grip)) assert.ok(layerFor(grip, direction, 'everything'));
  const way = wayFor(screen, grip, 0, -50)!;
  const quarter = way.pixels * 1.35 * (Math.PI / 2);
  assert.ok(Math.abs(partOf(way, way.x * quarter * 0.4, way.y * quarter * 0.4) - 0.4) < 1e-9);
  assert.ok(Math.abs(partOf(way, -way.x * quarter * 9, -way.y * quarter * 9) + 1) < 1e-9, 'back over the start, and never more than a quarter');
  assert.ok(isEnough(0.43, 0) && !isEnough(0.41, 0.002) && isEnough(0.09, 0.003) && !isEnough(0.07, 1));
  // A turn that is let go goes on from exactly there.
  for (const part of [0, 0.1, 0.42, 0.9, 1]) assert.ok(Math.abs(eased(timeOf(part)) - part) < 1e-9);
});
