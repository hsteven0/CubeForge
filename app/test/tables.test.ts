import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadTables, type TablesStatus } from '../src/cross/loadTables.ts';
import type { TableName } from '../src/cross/tableInfo.ts';
import type { TableFiles } from '../src/platform/platform.ts';

const good = (name: TableName) => new TextEncoder().encode(`good ${name}`).buffer as ArrayBuffer;
const bad = (): ArrayBuffer => new TextEncoder().encode('bad').buffer as ArrayBuffer;
const text = (b: ArrayBuffer) => new TextDecoder().decode(b);

type Place = TableFiles['places'][number];
async function run(places: Place[], canSave = true, canBuild = true) {
  const log: string[] = [];
  const seen: TablesStatus[] = [];
  const using = new Set<TableName>();
  await loadTables({ places, async save(_, table) {
    if (!canSave) throw new Error('Access is denied');
    log.push(`save ${text(table)}`);
  } }, {
    async use(name, table) {
      const right = text(table) === `good ${name}`;
      if (right) using.add(name);
      return right;
    },
    async build(name, progress) {
      if (!canBuild) throw new Error('Out of memory');
      progress(0.5);
      log.push(`build ${name}`);
      using.add(name);
      return good(name);
    },
  }, (s) => seen.push(s));
  return { log, seen, last: seen.at(-1)!, using: [...using] };
}
const from = (work: (name: TableName) => ArrayBuffer | null, keep = false): Place => ({ read: async (name) => work(name), keep });

test('good tables are used as they are', async () => {
  const { log, last, using } = await run([from(good)]);
  assert.deepEqual([log, last.phase, last.problem, using], [[], 'ready', null, ['cross', 'xcross']]);
});

test('a damaged one is looked for elsewhere, before building it', async () => {
  const { log, last } = await run([from((n) => (n === 'xcross' ? bad() : good(n))), from(good)]);
  assert.deepEqual([log, last.phase], [[], 'ready']);
});

test('missing and damaged tables are built, saved and explained', async () => {
  const { log, seen, last, using } = await run([from((n) => (n === 'cross' ? null : bad())), { read: async () => { throw new Error('no such file'); } }]);
  assert.deepEqual(log, ['build cross', 'save good cross', 'build xcross', 'save good xcross']);
  const building = seen.filter((s) => s.phase === 'building');
  assert.deepEqual(building.map((s) => [s.part, s.damaged]), [[0, false], [0.5, false], [0, true], [0.5, true]]);
  assert.deepEqual([last.phase, last.problem, using.length], ['ready', null, 2]);
});

test('when they can not be saved they still work, and it says why', async () => {
  const { last, using } = await run([from(() => null)], false);
  assert.deepEqual([last.phase, last.problem, using.length], ['ready', 'Access is denied', 2]);
});

test('a downloaded table is kept for next time', async () => {
  const { log, seen } = await run([from(() => null), from(good, true)]);
  assert.deepEqual(log, ['save good cross', 'save good xcross']);
  assert.ok(seen.some((s) => s.phase === 'downloading') && !seen.some((s) => s.phase === 'building'));
});

test('a download that fails is not built instead, but can be tried again', async () => {
  let works = false;
  const online: Place = { keep: true, read: async (name, progress) => { progress(0.5); if (!works) throw new Error('no internet'); return good(name); } };
  const { log, seen, last } = await run([from(() => null), online]);
  assert.deepEqual([log, last.phase, last.problem, last.noDownload], [[], 'failed', 'The download failed.', true]);
  assert.ok(seen.some((s) => s.phase === 'downloading' && s.part === 0.5));
  works = true;
  assert.equal((await run([from(() => null), online])).last.phase, 'ready');
});

test('when nothing works it says so', async () => {
  const { last } = await run([from(bad)], true, false);
  assert.deepEqual([last.phase, last.problem], ['failed', 'Out of memory']);
});
