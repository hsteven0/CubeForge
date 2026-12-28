import assert from 'node:assert/strict';
import { mock, test } from 'node:test';
import { averageAt, formatResult, formatTime, type Penalty, summarize } from '../src/timer/averages.ts';
import { inspectionColor, inspectionPenalty } from '../src/timer/inspection.ts';
import { newBest } from '../src/timer/newBest.ts';
import { cutOff, SolveTimer } from '../src/timer/SolveTimer.ts';

const s = (seconds: number, penalty: Penalty = '') => ({ time: Math.round(seconds * 1000), penalty });
const DNF = s(10, 'dnf');

test('averages worked out by hand', () => {
  // 9.50 is the best and 15.00 the worst, so (10 + 11 + 12) / 3.
  assert.equal(formatTime(summarize([s(10), s(15), s(12), s(9.5), s(11)]).ao5.at(-1)), '11.00');
  // With +2 the 10.00 becomes 12.00: (11 + 12 + 12) / 3 = 11.666...
  assert.equal(formatTime(summarize([s(10, '+2'), s(15), s(12), s(9.5), s(11)]).ao5.at(-1)), '11.67');
  // One DNF is the worst: (10 + 11 + 12) / 3.
  assert.equal(formatTime(summarize([s(10), DNF, s(12), s(9.5), s(11)]).ao5.at(-1)), '11.00');
  assert.equal(formatTime(summarize([s(10), DNF, s(12), DNF, s(11)]).ao5.at(-1)), 'DNF');
  assert.equal(formatTime(summarize([s(10), s(11), s(12.5)]).mo3.at(-1)), '11.17'); // 33.5 / 3 = 11.1666...
  assert.equal(formatTime(summarize([s(10), DNF, s(12.5)]).mo3.at(-1)), 'DNF');
  // 1 to 12: without 1 and 12, the sum is 65, and 65 / 10 = 6.50.
  const twelve = Array.from({ length: 12 }, (_, i) => s(i + 1));
  assert.equal(formatTime(summarize(twelve).ao12.at(-1)), '6.50');
  // The 12 is a DNF now: still without 1 and the worst.
  assert.equal(formatTime(summarize([...twelve.slice(0, 11), DNF]).ao12.at(-1)), '6.50');
  // The 11 as well: DNF.
  assert.equal(formatTime(summarize([...twelve.slice(0, 10), DNF, DNF]).ao12.at(-1)), 'DNF');
});

test('too few solves, bests and the mean', () => {
  const four = summarize([s(10), s(11), s(12), s(13)]);
  assert.deepEqual([four.ao5.at(-1), four.ao12.at(-1), four.mo3[1], four.mo3[2]], [null, null, null, 11000]);
  assert.equal(formatTime(four.ao5.at(-1)), '–');
  const none = summarize([]);
  assert.deepEqual([none.best.single, none.mean], [null, null]);
  const six = summarize([s(20), s(10), s(11), s(12), s(13), DNF]);
  // First 5: 11, 12, 13 count = 12.00. Last 5: 10, 11, 12, 13, DNF, so 11, 12, 13 count = 12.00.
  assert.deepEqual(six.ao5, [null, null, null, null, 12000, 12000]);
  assert.equal(six.best.single, 10000);
  assert.equal(six.best.mo3, 11000);
  assert.equal(six.mean, 13200, 'a DNF is left out of the mean');
  assert.equal(summarize([DNF, DNF, DNF, DNF, DNF]).best.ao5, null);
  assert.equal(averageAt([5000, 5000, 5000, 5000, 5000], 4, 5), 5000, 'equal times');
});

test('how times are written', () => {
  assert.deepEqual([0, 9870, 59990, 60000, 65200, 600010, 3725040, Infinity, null].map(formatTime), ['0.00', '9.87', '59.99', '1:00.00', '1:05.20', '10:00.01', '62:05.04', 'DNF', '–']);
  assert.equal(formatResult(s(17.71, '+2')), '19.71+');
  assert.equal(formatResult(s(17.71, 'dnf')), 'DNF');
});

function timer() {
  mock.timers.reset();
  mock.timers.enable({ apis: ['setTimeout'] });
  const log: (string | number)[] = [];
  const t = new SolveTimer({ changed: (p) => log.push(p), finished: (ms) => log.push(ms), released: () => log.push('next') });
  // The real clock stands still in these tests, so later key presses count as being in the future.
  const start = performance.now();
  return { t, log, at: (ms: number) => start + ms, wait: (ms: number) => mock.timers.tick(ms), done: () => mock.timers.reset() };
}

test('hold, let go, press, let go', () => {
  const { t, log, at, wait, done } = timer();
  t.press(at(0)); wait(501); t.release(at(700)); t.press(at(700 + 12345.6)); t.release(at(13200));
  assert.deepEqual(log, ['holding', 'ready', 'running', 'stopped', 12340, 'idle', 'next'], 'hundredths are cut off, not rounded');
  done();
});

test('a time that is exactly on a hundredth never loses one', () => {
  for (let i = 0; i < 20_000; i++) {
    const [start, hundredths] = [i * 7.1 + 0.1 * (i % 10), 1 + ((i * 37) % 3000)];
    assert.equal(cutOff(start + hundredths * 10 - start), hundredths * 10);
  }
  assert.equal(cutOff(1999.9), 1990);
});

test('letting go too early cancels', () => {
  const { t, log, at, wait, done } = timer();
  t.press(at(0)); wait(300); t.release(at(300)); wait(1000);
  assert.deepEqual(log, ['holding', 'idle']);
  done();
});

test('the key times count, not when the window gets to them', () => {
  const { t, log, at, done } = timer();
  // The window was stuck, so "ready" never showed. The key was still held for 600 ms.
  t.press(at(0)); t.release(at(600)); t.press(at(5600)); t.release(at(5700));
  assert.deepEqual(log, ['holding', 'running', 'stopped', 5000, 'idle', 'next']);
  // The other way round: "ready" can't be cheated by a late clock.
  log.length = 0;
  t.press(at(6000)); t.release(at(6499));
  assert.deepEqual(log, ['holding', 'idle']);
  done();
});

test('giving up saves nothing, whenever it happens', () => {
  const { t, log, at, wait, done } = timer();
  t.press(at(0)); wait(600); t.cancel(); t.release(at(800));
  assert.deepEqual(log, ['holding', 'ready', 'idle'], 'Escape while holding, then letting go');
  t.press(at(1000)); wait(1600); t.release(at(1700)); t.cancel(); t.cancel();
  assert.deepEqual(log.slice(3), ['holding', 'ready', 'running', 'idle']);
  done();
});

test('switching to another window: a hold is dropped, a solve goes on', () => {
  const { t, log, at, wait, done } = timer();
  t.press(at(0)); wait(600); t.looseKeys(); wait(1000);
  assert.deepEqual(log, ['holding', 'ready', 'idle']);
  t.press(at(2000)); wait(2600); t.release(at(2700)); t.looseKeys(); t.press(at(4700)); t.looseKeys();
  assert.deepEqual(log.slice(3), ['holding', 'ready', 'running', 'stopped', 2000, 'idle', 'next']);
  done();
});

/** Inspects for `ms` with key presses at exactly these times, then solves for 5 seconds. */
function inspectFor(ms: number, competition: boolean) {
  let result: [time: number, inspection: number | null] | null = null;
  const timer = new SolveTimer({ changed: () => {}, finished: (...all) => { result = all; }, released: () => {} }, true);
  timer.press(1000);
  timer.release(1600);
  assert.equal(timer.phase, 'inspecting');
  timer.press(1600 + ms);
  assert.equal(timer.phase, 'running');
  timer.release(1650 + ms);
  assert.equal(timer.phase, 'running', 'letting go of that press changes nothing');
  timer.press(6600 + ms);
  timer.release(6700 + ms);
  assert.equal(timer.phase, 'idle');
  const [time, inspection] = result!;
  assert.equal(time, 5000);
  return { inspection, penalty: inspectionPenalty(inspection!, competition) };
}

test('inspection at, just before and just after 15 and 17 seconds', () => {
  const cases: [ms: number, shown: number, penalty: Penalty][] = [
    [14_990, 14_990, ''], [14_999, 14_990, ''], [15_000, 15_000, '+2'], [15_010, 15_010, '+2'],
    [16_990, 16_990, '+2'], [16_999, 16_990, '+2'], [17_000, 17_000, 'dnf'], [17_010, 17_010, 'dnf'], [60_000, 60_000, 'dnf'], [0, 0, ''],
  ];
  for (const [ms, shown, penalty] of cases) {
    assert.deepEqual(inspectFor(ms, true), { inspection: shown, penalty }, `${ms} ms`);
    assert.deepEqual(inspectFor(ms, false), { inspection: shown, penalty: '' }, `${ms} ms, no limit`);
  }
});

test('the color of the inspection time', () => {
  const colors = (competition: boolean) => [8_000, 8_010, 12_000, 12_010, 14_990, 15_000].map((ms) => inspectionColor(ms, competition));
  assert.deepEqual(colors(true), ['calm', 'soon', 'soon', 'late', 'late', 'late']);
  assert.deepEqual(colors(false), ['calm', 'calm', 'calm', 'calm', 'calm', 'late']);
});

test('giving up during an inspection saves nothing, and leaving the window does not stop it', () => {
  let saved = 0;
  const timer = new SolveTimer({ changed: () => {}, finished: () => { saved++; }, released: () => {} }, true);
  timer.press(0);
  timer.release(600);
  timer.looseKeys();
  assert.equal(timer.phase, 'inspecting');
  timer.cancel();
  assert.deepEqual([timer.phase, saved], ['idle', 0]);
});

test('a new best: from the sixth solve on, with penalties, and right again after every change', () => {
  const list = (...times: (number | [number, Penalty])[]) => times.map((t) => (Array.isArray(t) ? { time: t[0], penalty: t[1] } : { time: t, penalty: '' as const }));
  assert.equal(newBest([]), null);
  assert.equal(newBest(list(12000, 11000, 10000, 9000, 8000)), null, 'only four before it');
  assert.equal(newBest(list(12000, 11000, 10000, 9000, 9500, 8570)), 430);
  assert.equal(newBest(list(12000, 11000, 10000, 9000, 9500, 9000)), null, 'the same time is no new best');
  assert.equal(newBest(list(12000, 11000, 10000, 9004, 9500, 9001)), null, 'and neither is one that looks the same');
  assert.equal(newBest(list(12000, 11000, 10000, 9000, 9500, [6500, '+2'])), 500, 'a +2 counts with its 2 seconds');
  assert.equal(newBest(list(12000, 11000, 10000, 9000, 9500, [8000, '+2'])), null);
  assert.equal(newBest(list(12000, 11000, 10000, 9000, 9500, [5000, 'dnf'])), null);
  assert.equal(newBest(list([1000, 'dnf'], 11000, 10000, [8000, '+2'], 9500, 9000)), 500, 'against the best that counts');
  assert.equal(newBest(list(...Array.from({ length: 5 }, (): [number, Penalty] => [9000, 'dnf']), 8000)), null, 'nothing to beat');
  assert.equal(newBest(list(12000, 11000, 10000, 9000, 9500, 8570, 9100)), null, 'only the last solve');
});
