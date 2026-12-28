import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkAlgorithm, type CheckResult } from '../src/algorithms/check.ts';
import { addedMessage, checkLines, linesOf, overview, SAMPLE } from '../src/algorithms/many.ts';
import { verdictFor } from '../src/algorithms/words.ts';
import { allSpots, builtIn, CASES, type CaseSetId, type Slot, type Spot, spotOf } from '../src/cases/cases.ts';
import { join, parseAlgorithm, writeAlgorithm } from '../src/cube/notation.ts';
import { addAlgorithms, algorithmsAt, deleteAlgorithm, editAlgorithm, getApp, mainAlgorithm, setMainAlgorithm, startApp, undoDelete } from '../src/state/appStore.ts';
import type { Change, DataStore, SavedRecord } from '../src/storage/DataStore.ts';
import { Saver } from '../src/storage/Saver.ts';

const at = (set: CaseSetId, name: string, slot: Slot = 'FR') => spotOf(set, CASES[set].find((c) => c.name === name)!, slot);
const t = at('pll', 'T Perm');
const f4 = at('f2l', 'F2L 4', 'BL');

/** Saves like the real thing, through text, so nothing survives that couldn't be written to disk. */
function disk() {
  const records = new Map<string, SavedRecord>();
  const store: DataStore = {
    readAll: async () => ({ records: JSON.parse(JSON.stringify([...records.values()])), settings: {} }),
    writeRecords: async (changes: Change[]) => {
      for (const c of changes) c.value === null ? records.delete(c.kind + c.id) : records.set(c.kind + c.id, c);
    },
    listBackups: async () => [], readBackup: async () => ({ records: [], settings: {} }), restore: async () => ({ missing: 0 }),
    writeSettings: async () => {}, readRecording: async () => null, tidyRecordings: async () => {}, lastBackup: async () => '2999-01-01', backUp: async () => {},
    readRecordings: async () => [], addRecordings: async () => [], removeRecordings: async () => {}, restoreFile: async () => {},
  };
  let saver: Saver;
  const open = async () => {
    await saver?.settled();
    saver = new Saver(store, (p) => assert.equal(p, null));
    const { records: r, settings } = await saver.open();
    startApp(r, settings, saver);
  };
  return { open, records };
}
const own = (spot: Spot) => algorithmsAt(getApp(), spot).slice(builtIn(spot).length);
const main = (spot: Spot) => mainAlgorithm(getApp(), spot);
const A = "R2 U R2 U' R2 U' D R2 U' R2 U R2 D'";
const B = "x U R' U' L U2 R U' R' U2 R L' x'";

test('adding, starring, editing, deleting and Undo all survive a restart', async () => {
  const { open } = disk();
  await open();
  addAlgorithms([{ spot: t, algorithm: A }], []);
  assert.equal(main(t), builtIn(t)[0], 'adding never moves the star');
  addAlgorithms([{ spot: f4, algorithm: "U2 L U' L' U' L U L'" }], [{ spot: f4, algorithm: "U2 L U' L' U' L U L'" }]);
  await open();
  assert.deepEqual(own(t), [A]);
  assert.equal(main(f4), "U2 L U' L' U' L U L'");
  assert.deepEqual(own(at('f2l', 'F2L 4', 'FR')), [], 'other slots are separate');

  addAlgorithms([{ spot: t, algorithm: B }], []);
  setMainAlgorithm(t, A);
  editAlgorithm({ spot: t, algorithm: A }, { spot: t, algorithm: `${A} x x'` }, true);
  await open();
  assert.deepEqual(own(t), [`${A} x x'`, B], 'an edited one keeps its place');
  assert.equal(main(t), `${A} x x'`);

  deleteAlgorithm({ spot: t, algorithm: `${A} x x'` });
  assert.equal(main(t), builtIn(t)[0]);
  await open();
  assert.deepEqual(own(t), [B]);
  assert.equal(getApp().deleted?.algorithm, `${A} x x'`, 'Undo is still offered after reopening');
  undoDelete();
  await open();
  assert.deepEqual(own(t), [`${A} x x'`, B], 'back in its place');
  assert.equal(main(t), `${A} x x'`, 'and main again');
  assert.equal(getApp().deleted, null);
});

test('built-in algorithms cannot be deleted', async () => {
  const { open } = disk();
  await open();
  deleteAlgorithm({ spot: t, algorithm: builtIn(t)[0] });
  assert.deepEqual(algorithmsAt(getApp(), t), builtIn(t));
  assert.equal(getApp().deleted, null);
});

test('a star left by a deleted algorithm does not jump to a new one', async () => {
  const { open } = disk();
  await open();
  addAlgorithms([{ spot: t, algorithm: A }], [{ spot: t, algorithm: A }]);
  deleteAlgorithm({ spot: t, algorithm: A });
  addAlgorithms([{ spot: t, algorithm: A }], []);
  assert.equal(main(t), builtIn(t)[0]);
});

test('editing into another case moves the algorithm there', async () => {
  const { open } = disk();
  await open();
  const sune = at('oll', 'OLL 27');
  addAlgorithms([{ spot: t, algorithm: A }], [{ spot: t, algorithm: A }]);
  editAlgorithm({ spot: t, algorithm: A }, { spot: sune, algorithm: "y R U R' U R U2 R' y'" }, false);
  await open();
  assert.deepEqual([own(t), own(sune), main(t), main(sune)], [[], ["y R U R' U R U2 R' y'"], builtIn(t)[0], builtIn(sune)[0]]);
});

test('Undo is offered for a day', async () => {
  const { open, records } = disk();
  await open();
  addAlgorithms([{ spot: t, algorithm: A }], []);
  deleteAlgorithm({ spot: t, algorithm: A });
  await open();
  const saved = records.get('deleted-algorithmlast')!;
  records.set('deleted-algorithmlast', { ...saved, value: { ...(saved.value as object), at: Date.now() - 25 * 3600_000 } });
  await open();
  assert.equal(getApp().deleted, null);
});

test('what the add window says', async () => {
  const { open } = disk();
  await open();
  const verdict = (text: string, spot: Spot, editing?: string) => {
    const v = verdictFor(checkAlgorithm(text), spot, getApp(), 'r', editing);
    return [v.tone, v.title, v.detail, v.add?.label ?? '-'];
  };
  assert.deepEqual(verdict('', t), ['plain', 'Type or paste your moves', 'Brackets, Rw and missing spaces are all fine.', '-']);
  assert.deepEqual(verdict("U R U' X", t), ['bad', 'Can\'t read “X”', "Everything up to there is fine. Check what comes after U'.", '-']);
  assert.deepEqual(verdict("R U R' L' U L", t), ['bad', "This one doesn't solve a case", 'It breaks the front left pair and the front right pair. A move may be missing or turned the wrong way.', '-']);
  assert.deepEqual(verdict("U R U2 R' U' R U R' U'", t), ['other', 'This solves F2L 17, front right', "Not T Perm, but it's a good algorithm if you start with U'.", 'Add to F2L 17']);
  assert.deepEqual(verdict("R U R'", f4), ['plain', 'You already have this one', "It's in F2L 4, front right.", '-']);
  assert.deepEqual(verdict(A, t), ['good', 'Solves T Perm', 'The whole cube ends up solved.', 'Add algorithm']);
  assert.deepEqual(verdict("y2 R U R' U' R' F R2 U' R' U' R U R' F' y2", t), ['good', 'Works from a different angle', 'It solves T Perm if you start with U2 and finish with U2.', 'Add with that turn']);
  assert.deepEqual(verdict("y R U R' U R U2 R' y'", at('oll', 'OLL 27')), ['good', 'Works from a different angle', "It solves OLL 27 if you start with U'.", 'Add with that turn']);
  assert.deepEqual(verdict("R U R' U R U' U' R' M M'", at('oll', 'OLL 27')), ['good', 'Solves OLL 27', 'The top ends up all one color, and nothing else is disturbed.', 'Add algorithm']);
  assert.deepEqual(verdict("y2 R U R' U' U", f4), ['good', 'Solves F2L 4', 'The pair goes in, and nothing else is disturbed.', 'Add algorithm']);
  assert.deepEqual(verdict("U R U R' U' R' F R2 U' R' U' R U R' F' U'", t), ['plain', 'You already have this one', "It's in T Perm.", '-']);
  assert.deepEqual(verdict("y R U R' U' R' F R2 U' R' U' R U R' F'", t), ['good', 'Works from a different angle', "It solves T Perm if you start with U' and finish with U.", 'Add with that turn']);
  assert.deepEqual(verdict("U R U R' U R U2 R'", at('oll', 'OLL 21')), ['plain', 'You already have this one', "It's in OLL 27.", '-']);
  assert.deepEqual(verdict('R L '.repeat(26), t).slice(0, 2), ['bad', 'More than 50 moves']);
  assert.deepEqual(verdict("R R'", t).slice(0, 2), ['bad', 'Leaves the cube as it was']);
  addAlgorithms([{ spot: f4, algorithm: "y2 R U2 U' R'" }], []);
  assert.deepEqual(verdict("y2 R U2 U' R'", f4, "y2 R U2 U' R'")[1], 'No changes yet');
  assert.deepEqual(verdict("y2 R U2 U' R' y2", f4, "y2 R U2 U' R'")[3], 'Save changes');
  assert.deepEqual(verdict("y2 R U2' U' R'", f4, "y2 R U2 U' R'")[3], 'Save changes', 'turning a half turn the other way counts as a change');
});
const view = async (text: string, stars = new Map<string, string>()) => {
  const lines = linesOf(text);
  const checked = new Map<string, CheckResult>();
  await checkLines(lines, checked, () => false);
  return overview(lines, checked, getApp(), stars);
};

test('the sample gives what the mockup shows', async () => {
  const { open } = disk();
  await open();
  const o = await view(SAMPLE);
  assert.deepEqual([o.ready, o.bad, o.have, o.repeats], [2, 2, 4, 0]);
  assert.deepEqual(o.rows.map((r) => [writeAlgorithm(r.match?.moves ?? [], 'r') || r.line, r.note, r.isMain]), [
    ["R U R' U' R' F R2 U' R'", 'Breaks the cross, the front left pair and the front right pair', undefined],
    ["R U R' U' X F R F'", 'Can\'t read “X”', undefined],
    ["U2 R U R' U R U2 R' U R U' R'", 'F2L 14, front right, turn added', false],
    ["U2 f R U R' U' f'", 'OLL 44, turn added', false],
    ["R U R' U' R' F R2 U' R' U' R U R' F'", 'Already in T Perm', true],
    ["R U R' U R U2 R'", 'Already in OLL 27', true],
    ["R U R' F' R U R' U' R' F R2 U' R'", 'Already in Jb Perm', true],
    ["r U R' U' r' F R F'", 'Already in OLL 24', true],
  ]);
  assert.deepEqual(addedMessage(o), { title: 'Added 1 F2L and 1 OLL algorithms', detail: 'The ones that need a look are still in the box, so you can fix them.' });
});

test('same case together, repeats under the first one, and one star per case', async () => {
  const { open } = disk();
  await open();
  const text = ["R U R' U R U2 R'", A, 'nonsense', "y R U R' U R U2 R' y'", "PLL:", `T: ${A.replaceAll(' ', '')}`, "R U R' U R U2' R'", '# note'].join('\n');
  let o = await view(text);
  assert.deepEqual(o.rows.map((r) => [r.kind, !!r.sameCase]), [['bad', false], ['have', false], ['repeat', false], ['ready', true], ['ready', false], ['repeat', false]]);
  assert.deepEqual([o.ready, o.bad, o.have, o.repeats], [2, 1, 1, 2]);
  assert.equal(o.newMains.length, 0, 'nothing becomes main by itself');
  const second = o.rows.find((r) => r.sameCase)!;
  const key = 'oll:27';
  o = await view(text, new Map([[key, second.algorithm!]]));
  assert.deepEqual(o.rows.filter((r) => r.match?.spot.case.name === 'OLL 27' && r.algorithm).map((r) => r.isMain), [false, true]);
  assert.deepEqual(o.newMains.map((m) => m.algorithm), [second.algorithm]);
  addAlgorithms(o.toAdd, o.newMains);
  assert.equal(main(at('oll', 'OLL 27')), second.algorithm);
  const again = await view(text);
  assert.deepEqual([again.ready, again.have, again.repeats], [0, 3, 2], 'adding the same list again adds nothing');
  assert.deepEqual(addedMessage({ ...again, bad: 0, newMains: o.newMains }).title, 'Changed 1 main algorithm');
});

test('500 lines are checked in small steps', async () => {
  const { open } = disk();
  await open();
  const spots = allSpots();
  const text = Array.from({ length: 500 }, (_, i) => {
    const spot = spots[(i * 7) % spots.length];
    return writeAlgorithm(join([['U'], ['U2'], ["U'"]][i % 3], parseAlgorithm(builtIn(spot)[i % builtIn(spot).length])), i % 2 ? 'r' : 'Rw');
  }).join('\n');
  let last = performance.now();
  let longest = 0;
  const beat = setInterval(() => { longest = Math.max(longest, performance.now() - last); last = performance.now(); }, 1);
  const o = await view(text);
  await new Promise((r) => setTimeout(r, 5));
  clearInterval(beat);
  assert.equal(o.rows.length, 500);
  assert.equal(o.bad, 0);
  // GitHub's computers are shared, so nothing there can be exact.
  assert.ok(longest < (process.env.CI ? 1500 : 100), `the longest step took ${longest.toFixed(0)} ms`);
});
