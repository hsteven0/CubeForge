import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type Case, spotOf } from '../src/cases/cases.ts';
import { changeSettings, FIRST_SETTINGS, getApp, groupName, mainAlgorithm, readSettings, renameGroup, reportSaveProblem, setKnown, setMainAlgorithm, startApp } from '../src/state/appStore.ts';
import { positionOf } from '../src/playback/speed.ts';
import { DEFAULT_KEYS } from '../src/keys/keys.ts';
import type { Change, DataStore, RecordingText, SavedRecord, SavedSettings } from '../src/storage/DataStore.ts';
import { Saver } from '../src/storage/Saver.ts';
import { NewerDataError, upgrade, versionOf } from '../src/storage/version.ts';

class MemoryStore implements DataStore {
  records = new Map<string, SavedRecord>();
  settings: SavedSettings = {};
  backups = new Map<string, SavedRecord[]>();
  backupSettings = new Map<string, SavedSettings>();
  settingsWrites = 0;
  failing = false;
  log: string[] = [];
  async readAll() { return { records: [...this.records.values()], settings: this.settings }; }
  async writeRecords(changes: Change[]) {
    if (this.failing) throw new Error('disk full');
    this.log.push('write');
    for (const c of changes) {
      if (c.value === null) this.records.delete(c.kind + c.id);
      else this.records.set(c.kind + c.id, c);
    }
  }
  async writeSettings(s: SavedSettings) { this.settingsWrites++; this.settings = s; }
  async readRecording() { return null; }
  async tidyRecordings() {}
  recordings = new Map<string, string>();
  async readRecordings(ids: readonly string[]) { return ids.map((id) => this.recordings.get(id) ?? ''); }
  async addRecordings(list: readonly RecordingText[]) {
    const added = list.filter(([id]) => !this.recordings.has(id));
    added.forEach(([id, json]) => this.recordings.set(id, json));
    return added.map(([id]) => id);
  }
  async removeRecordings(ids: readonly string[]) { ids.forEach((id) => this.recordings.delete(id)); }
  async restoreFile(records: readonly SavedRecord[], settings: SavedSettings, safety: string) {
    await this.backUp(safety);
    if (this.failing) throw new Error('disk full');
    this.records = new Map(records.map((r) => [r.kind + r.id, r]));
    this.settings = settings;
  }
  async lastBackup() { return [...this.backups.keys()].filter((n) => n.length === 10).sort().at(-1) ?? null; }
  async backUp(name: string) { this.log.push(`backup ${name}`); this.backups.set(name, [...this.records.values()]); this.backupSettings.set(name, this.settings); }
  async listBackups() { return [...this.backups].map(([name, records]) => ({ name, at: 0, solves: records.filter((r) => r.kind === 'solve').length })); }
  async readBackup(name: string) {
    if (!this.backups.has(name)) throw new Error('gone');
    return { records: this.backups.get(name)!, settings: this.backupSettings.get(name)! };
  }
  async restore(name: string, safety: string) {
    const { records, settings } = await this.readBackup(name);
    await this.backUp(safety);
    this.records = new Map(records.map((r) => [r.kind + r.id, r]));
    this.settings = settings;
    this.log.push('restore');
    return { missing: 0 };
  }
}
const two: Case & { algorithms: string[] } = { number: 99, name: 'Test', group: 'Dot Cases', algorithms: ["R U R' U'", "F R U R' U' F'"] };
const spot = spotOf('oll', two, 'FR');
const problems: (string | null)[] = [];
async function start(store: MemoryStore, day = () => '2026-12-24') {
  const saver = new Saver(store, (p) => { problems.push(p); reportSaveProblem(p); }, day);
  const { records, settings } = await saver.open();
  startApp(records, settings, saver);
  return saver;
}

test('known cases, main algorithms, group names and settings are there after a restart', async () => {
  const store = new MemoryStore();
  let saver = await start(store);
  setKnown('oll', two, true);
  setMainAlgorithm(spot, two.algorithms[1]);
  renameGroup('oll', 'Dot Cases', '  No edges ');
  changeSettings({ top: 'Yellow', speed: 393, onlyRelevant: true });
  await saver.settled();
  saver = await start(store);
  const app = getApp();
  assert.ok(app.known.has('oll:99'));
  assert.equal(mainAlgorithm(app, spot), two.algorithms[1]);
  assert.equal(groupName(app.groupNames, 'oll', 'Dot Cases'), 'No edges');
  assert.deepEqual(app.settings, { method: 'cfop', lastPages: { beginner: 'help', cfop: 'oll' }, mouse: { beginner: true, cfop: false }, beginner: { speed: 260, grayOnSolve: false, grayInLearn: true }, top: 'Yellow', front: 'Green', speed: 393, onlyRelevant: true, wide: 'r', startOnTurn: true, skipScramble: false, autoNext: false, recenterAfter: false, scrambleBelow: false, keyboard: false, keys: DEFAULT_KEYS, guide: { shown: true, place: null, size: 1 }, theme: 'dark', accent: 'neon-green', cubeStyle: 'glossy', usedStyles: ['glossy', 'matte', 'black', 'metal', 'underglow'], stickers: 'standard', ownColors: null, font: null, fontOnlyTimer: false, celebrate: true, celebration: 'tiles', highlight: true, anyHold: true });
  assert.equal(mainAlgorithm(app, { ...spot, case: { ...two, algorithms: ['U'] } }), 'U', 'a main algorithm that is gone falls back');

  setKnown('oll', two, false);
  renameGroup('oll', 'Dot Cases', 'Dot Cases');
  await saver.settled();
  await start(store);
  assert.equal(getApp().known.size, 0);
  assert.equal(getApp().groupNames.size, 0);
});

test('someone new is asked for a method until they choose, and whoever has data from 2.0.0 never is', async () => {
  const store = new MemoryStore();
  const open = async () => {
    const saver = new Saver(store, () => {});
    const { records, settings } = await saver.open(undefined, FIRST_SETTINGS);
    startApp(records, settings, saver);
    return saver;
  };
  await open();
  assert.equal(getApp().settings.method, null);
  const saver = await open();
  assert.equal(getApp().settings.method, null, 'also after closing without an answer');
  changeSettings({ method: 'beginner' });
  await saver.settled();
  await open();
  assert.equal(getApp().settings.method, 'beginner');
  // All that 2.0.0 leaves behind when nobody ever did anything with it.
  const old = new MemoryStore();
  await new Saver(old, () => {}).open();
  const later = new Saver(old, () => {});
  const { records, settings } = await later.open(undefined, FIRST_SETTINGS);
  startApp(records, settings, later);
  assert.deepEqual([getApp().settings.method, old.settingsWrites], ['cfop', 0]);
});

test('the front color changes only when it no longer fits', async () => {
  await start(new MemoryStore());
  changeSettings({ front: 'Red' });
  changeSettings({ top: 'Blue' });
  assert.equal(getApp().settings.front, 'Red');
  changeSettings({ top: 'Orange' });
  assert.equal(getApp().settings.front, 'Green');
});

const NEW = { beginner: { speed: 260, grayOnSolve: false, grayInLearn: true }, method: 'cfop', lastPages: { beginner: 'help', cfop: 'oll' }, mouse: { beginner: true, cfop: false }, scrambleBelow: false, keyboard: false, keys: DEFAULT_KEYS, guide: { shown: true, place: null, size: 1 }, theme: 'dark', accent: 'neon-green', cubeStyle: 'glossy', usedStyles: ['glossy', 'matte', 'black', 'metal', 'underglow'], stickers: 'standard', ownColors: null, font: null, fontOnlyTimer: false, celebrate: true, celebration: 'tiles', highlight: true, anyHold: true };
test('damaged settings fall back one by one', () => {
  assert.deepEqual(readSettings({}), { top: 'White', front: 'Green', onlyRelevant: false, speed: 260, wide: 'r', startOnTurn: true, skipScramble: false, autoNext: false, recenterAfter: false, ...NEW });
  assert.deepEqual(readSettings({ top: 'Pink', front: 'White', speed: 'fast', wide: 'Rw', onlyRelevant: 1 }), { top: 'White', front: 'Green', onlyRelevant: false, speed: 260, wide: 'Rw', startOnTurn: true, skipScramble: false, autoNext: false, recenterAfter: false, ...NEW });
  assert.deepEqual(readSettings({ guide: { shown: 0, place: { left: 'x', top: 5 }, size: 99 }, keyboard: 'yes' }).guide, { shown: true, place: null, size: 2.2 });
  assert.deepEqual(readSettings({ guide: [], keys: 'none' }).guide, NEW.guide);
  assert.equal(readSettings({ speed: 1e9 }).speed, 640);
});

test('opening another page or switching the method is saved, but makes no daily backup', async () => {
  const store = new MemoryStore();
  let day = '2026-12-24';
  const saver = await start(store, () => day);
  store.log = [];
  changeSettings({ lastPages: { beginner: 'help', cfop: 'pll' } }, true);
  changeSettings({ method: 'beginner' }, true);
  await saver.settled();
  assert.deepEqual([store.settings.method, store.log], ['beginner', []]);
  // Any other change still does, also when it comes while a page is being saved.
  changeSettings({ lastPages: { beginner: 'help', cfop: 'oll' } }, true);
  setKnown('oll', two, true);
  await saver.settled();
  assert.deepEqual(store.log, ['backup 2026-12-24', 'write']);
  day = '2026-12-25';
  changeSettings({ method: 'cfop' }, true);
  await saver.settled();
  assert.equal(store.log.length, 2);
  changeSettings({ top: 'Yellow' });
  await saver.settled();
  assert.equal(store.log.at(-1), 'backup 2026-12-25');
});

test('one backup a day, made before the first change of that day', async () => {
  const store = new MemoryStore();
  let day = '2026-12-24';
  const saver = await start(store, () => day);
  setKnown('oll', two, true);
  setKnown('oll', two, false);
  await saver.settled();
  day = '2026-12-25';
  setKnown('oll', two, true);
  await saver.settled();
  assert.deepEqual(store.log, ['write', 'backup 2026-12-24', 'write', 'backup 2026-12-25', 'write']);
  assert.ok(!store.backups.get('2026-12-25')!.some((r) => r.kind === 'known'));
});

test('a failed backup is reported but the change is still saved', async () => {
  const store = new MemoryStore();
  const saver = await start(store);
  store.backUp = async () => { throw new Error('no room'); };
  setKnown('oll', two, true);
  await saver.settled();
  assert.match(getApp().saveProblem!, /backup failed. no room/);
  assert.ok(store.records.has('knownoll:99'));
});

test('a slider makes many changes but only few saves, and the last one wins', async () => {
  const store = new MemoryStore();
  const saver = await start(store);
  for (let step = 0; step <= 600; step++) changeSettings({ speed: positionOf(step % 12) });
  changeSettings({ speed: 640 });
  await saver.settled();
  assert.equal(store.settings.speed, 640);
  assert.ok(store.settingsWrites <= 2);
});

test('a failed save is reported, and the next good one clears it', async () => {
  const store = new MemoryStore();
  const saver = await start(store);
  store.failing = true;
  setKnown('oll', two, true);
  await saver.settled();
  assert.equal(getApp().saveProblem, 'disk full');
  store.failing = false;
  renameGroup('oll', 'Dot Cases', 'New');
  await saver.settled();
  assert.equal(getApp().saveProblem, null);
  assert.ok(store.records.has('knownoll:99'), 'the change that failed is saved too');
  assert.ok(store.records.has('group-nameoll:Dot Cases'));
});

test('old data is upgraded step by step, after a backup, and newer data is refused', async () => {
  const old: SavedRecord[] = [{ kind: 'format', id: 'version', value: 1 }, { kind: 'a', id: '1', value: 1 }];
  const steps = [
    (r: readonly SavedRecord[]) => r.filter((x) => x.kind === 'a').flatMap((x) => [{ ...x, value: null }, { ...x, kind: 'b' }]),
    (r: readonly SavedRecord[]) => r.filter((x) => x.kind === 'b').map((x) => ({ ...x, value: (x.value as number) + 1 })),
  ];
  const { records } = upgrade(old, steps);
  assert.equal(versionOf(records), 3);
  assert.deepEqual(records.filter((r) => r.kind !== 'format'), [{ kind: 'b', id: '1', value: 2 }]);
  assert.throws(() => upgrade([{ kind: 'format', id: 'version', value: 9 }], steps), NewerDataError);

  const store = new MemoryStore();
  for (const r of old) store.records.set(r.kind + r.id, r);
  await new Saver(store, () => {}, () => '2026-12-24').open(steps);
  // Under a name of its own, so it never takes the place of the backup of that day.
  const [name] = store.backups.keys();
  assert.match(name, / before-update$/);
  assert.deepEqual(store.log, [`backup ${name}`, 'write']);
  assert.deepEqual(store.backups.get(name), old);
});

test('restoring: a copy first, changes from before are saved, and the ones in between belong to the old data', async () => {
  const store = new MemoryStore();
  const saver = await start(store);
  setKnown('oll', two, true);
  await saver.settled();
  // CubeForge 1.0.0 had a button for these.
  const byHand = '2026-12-24 10-00-00-000 by-hand';
  await store.backUp(byHand);
  setKnown('oll', two, false);
  changeSettings({ top: 'Yellow' });
  const working = saver.restore(byHand);
  setTimeout(() => renameGroup('oll', 'Dot Cases', 'Too late'));
  const { records, settings, safety } = await working;
  startApp(records, settings, saver);
  assert.ok(getApp().known.has('oll:99'));
  assert.equal(getApp().settings.top, 'White');
  assert.equal(store.backupSettings.get(safety)!.top, 'Yellow', 'the change right before is in the safety copy');
  await saver.settled();
  await assert.rejects(saver.restore('2000-01-01'), /gone/);
  startApp(...await saver.restore(safety).then((r) => [r.records, r.settings, saver] as const));
  assert.ok(!getApp().known.has('oll:99'));
  assert.equal(getApp().settings.top, 'Yellow');
});

test('a backup from a newer version is refused before anything happens', async () => {
  const store = new MemoryStore();
  const saver = await start(store);
  setKnown('oll', two, true);
  await saver.settled();
  store.backups.set('2026-12-20', [{ kind: 'format', id: 'version', value: 99 }]);
  store.backupSettings.set('2026-12-20', {});
  await assert.rejects(saver.restore('2026-12-20'), NewerDataError);
  assert.ok(!store.log.includes('restore'));
});

test('saving all or nothing fails right away, and nothing is tried again later', async () => {
  const store = new MemoryStore();
  const saver = await start(store);
  setKnown('oll', two, true);
  await saver.settled();
  store.failing = true;
  await assert.rejects(saver.saveNow([{ kind: 'known', id: 'x', value: true }]), /disk full/);
  store.failing = false;
  setKnown('oll', two, false);
  await saver.settled();
  assert.ok(!store.records.has('knownx'));
});
