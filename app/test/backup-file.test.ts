import assert from 'node:assert/strict';
import { test } from 'node:test';
import { gzipSync } from 'node:zlib';
import { BackupFileError, fontId, packBackup, readBackupFile, type Trouble } from '../src/data/backupFile.ts';
import { freeName, leaveOut, nameAll, readCsTimer } from '../src/data/csTimer.ts';
import { toCsv } from '../src/data/csv.ts';
import { fileName } from '../src/data/fileName.ts';
import { toCsTimer } from '../src/data/toCsTimer.ts';
import type { Session, Solve } from '../src/state/history.ts';
import type { RecordingText, SavedRecord } from '../src/storage/DataStore.ts';
import { readCsv } from './read-csv.ts';

const solve = (at: number, more: object = {}) => ({ session: 's', at, time: 12340, penalty: '', scramble: "R U R' U'", note: '', ...more });
const records: SavedRecord[] = [
  { kind: 'format', id: 'version', value: 1 },
  { kind: 'session', id: 's', value: { page: 'solve', input: 'cube', name: 'Main 🧊 & <b>', at: 5 } },
  { kind: 'solve', id: 'a', value: solve(1766000000123, { recording: 'complete', note: 'a\n"b"\tö' }) },
  { kind: 'solve', id: 'b', value: solve(1766000001000, { penalty: '+2', recording: 'incomplete' }) },
  { kind: 'solve', id: 'c', value: solve(0, { spot: 'f2l:4:BL', type: undefined }) },
  { kind: 'known', id: 'oll:21', value: true },
  { kind: 'own-algorithms', id: 'oll:21', value: ["R U R' U'", 'F2'] },
  { kind: 'something-new', id: 'x', value: [1] },
].map((r) => JSON.parse(JSON.stringify(r)) as SavedRecord);
const recordings: RecordingText[] = [['a', '{"moves":"R 0","held":"ü"}'], ['b', '{"x":1.50}']];
const font = async () => {
  const bytes = crypto.getRandomValues(new Uint8Array(60000));
  return { id: await fontId(bytes), bytes };
};
async function* once<T>(value: T) { yield value; }
async function make(change: Partial<Parameters<typeof packBackup>[0]> = {}): Promise<Blob> {
  const pieces: BlobPart[] = [];
  for await (const piece of packBackup({ records, settings: { top: 'Red', window: { x: 1 } }, recordings: once(recordings), font: null, ...change }, 77, '1.0.0')) pieces.push(piece);
  return new Blob(pieces);
}
const trouble = async (file: Blob): Promise<Trouble | 'fine'> => {
  try {
    await readBackupFile(file);
    return 'fine';
  } catch (error) {
    assert.ok(error instanceof BackupFileError, String(error));
    return error.trouble;
  }
};
/** A file as someone else could make it. */
const madeUp = (lines: unknown[], start = 'CubeForge backup 1\n') => new Blob([start, new Uint8Array(gzipSync(lines.map((l) => `${typeof l === 'string' ? l : JSON.stringify(l)}\n`).join('')))]);

test('a backup file gives back exactly what went in', async () => {
  const chosen = await font();
  const found: RecordingText[] = [];
  const file = await make({ font: chosen, settings: { font: { name: 'Mine', id: chosen.id }, speed: 5, window: { x: 1 } } });
  assert.match(await file.slice(0, 19).text(), /^CubeForge backup 1\n$/);
  const opened = await readBackupFile(file, async (list) => { found.push(...list); });
  assert.deepEqual(opened.records, records);
  assert.deepEqual(found, recordings, 'letter by letter');
  assert.deepEqual(opened.settings, { font: { name: 'Mine', id: chosen.id }, speed: 5 }, 'without the place of the window');
  assert.deepEqual(opened.font!.bytes, chosen.bytes);
  assert.deepEqual([opened.made, opened.solves, opened.algorithms, opened.recordings], [77, 3, 2, 2]);
  assert.equal(await trouble(await make({ records: records.slice(0, 1), recordings: once([]) })), 'fine', 'nothing saved yet');
});

test('damaged, cut off, newer, made up and other files are refused', async () => {
  const file = await make();
  const bytes = new Uint8Array(await file.arrayBuffer());
  for (const length of [1, 10, 17, 19, 25, bytes.length >> 1, bytes.length - 9, bytes.length - 1]) assert.equal(await trouble(new Blob([bytes.slice(0, length)])), 'damaged', `only ${length} bytes`);
  for (let at = 40; at < bytes.length; at += 23) {
    const other = bytes.slice();
    other[at] ^= 0x10;
    assert.equal(await trouble(new Blob([other])), 'damaged', `byte ${at}`);
  }
  assert.equal(await trouble(new Blob([bytes, 'more'])), 'damaged');
  for (const other of ['', 'PK\u0003\u0004 something', '{"session1":[]}', `${'x'.repeat(9999)}`, 'cubeforge backup 1\n']) assert.equal(await trouble(new Blob([other])), 'other', other.slice(0, 20));
  assert.equal(await trouble(madeUp([], 'CubeForge backup 2\n')), 'newer');
  assert.equal(await trouble(await make({ records: [{ kind: 'format', id: 'version', value: 9 }], recordings: once([]) })), 'newer');
});

test('nothing that makes no sense gets in', async () => {
  const [head, settings] = [{ made: 1, app: '' }, ['settings', {}]];
  const end = (n: number, m = 0) => ['end', { records: n, recordings: m }];
  const record = (kind: string, id: string, value: unknown) => ['record', kind, id, value];
  assert.equal(await trouble(madeUp([head, settings, end(0)])), 'fine');
  const good = record('solve', 'a', solve(1));
  assert.equal(await trouble(madeUp([head, settings, good, end(1)])), 'fine');
  const files: Record<string, unknown[]> = {
    'no end': [head, settings], 'no settings': [head, end(0)], 'no start': [settings, end(0)], 'after the end': [head, settings, end(0), settings], 'wrong number': [head, settings, good, end(2)],
    twice: [head, settings, good, good, end(2)], 'no JSON': [head, settings, '["record', end(0)], 'a recording of nothing': [head, settings, ['recording', 'zz', {}], end(0, 1)],
    'a recording as a record': [head, settings, record('recording', 'a', {}), end(1)], 'a font nobody chose': [head, settings, ['font', btoa('abc')], end(0)], 'no value': [head, settings, record('known', 'a', null), end(1)],
    ...Object.fromEntries([{ at: 'x' }, { at: 1e300 }, { at: -1 }, { time: null }, { time: -5 }, { penalty: 'x' }, { scramble: 5 }, { note: {} }, { spot: 'oll:999' }, { spot: '__proto__:1' }, { spot: 'f2l:4:XX' }, { type: 'Y' }, { pairs: ['QQ'] }, { session: 1 }]
      .map((bad) => [`solve ${JSON.stringify(bad)}`, [head, settings, record('solve', 'a', solve(1, bad)), end(1)]])),
    session: [head, settings, record('session', 's', { page: 'nowhere', name: 'x', at: 1 }), end(1)], algorithms: [head, settings, record('own-algorithms', 'oll:1', ['Q9 Z']), end(1)],
    'a deleted algorithm': [head, settings, record('deleted-algorithm', 'last', { spot: 'oll:1' }), end(1)], 'a smart cube': [head, settings, record('smart-cube', 'c', 'UUU'), end(1)],
  };
  for (const [name, lines] of Object.entries(files)) assert.equal(await trouble(madeUp(lines)), 'damaged', name);
  // 20 MB of nothing in a file of 20 kB
  assert.equal(await trouble(madeUp([head, `"${'x'.repeat(20_000_000)}"`])), 'too-big');
});

test('what goes wrong while saving is not called damaged', async () => {
  await assert.rejects(readBackupFile(await make(), async () => { throw new Error('disk full'); }), /^Error: disk full$/);
  await assert.rejects(async () => { for await (const _ of packBackup({ records, settings: {}, font: null, recordings: (async function* () { throw new Error('gone'); })() }, 1, '')); }, /gone/);
});

const NAMES = ['Main', 'A & B <i>x</i>', 'Übung "1"', '日本語 🧊', 'x'.repeat(300), "&lt;script&gt; \\ / : * ? \u202e'", '=1+1', '7'];
const NOTES = ['', 'plain', 'a, "b"\r\nc\td', '=HYPERLINK("x")', "'quoted", '</script><img src=x>', '🧊 &amp; я', '\\u0000 \u2028'];
const exported = NAMES.map((name, n) => ({
  session: { id: `s${n}`, page: 'solve', input: 'cube', name, at: n } as Session,
  solves: NOTES.map((note, i): Solve => ({ id: `${n}-${i}`, session: `s${n}`, at: i === 5 ? 0 : 1766000000000 + n * 1e6 + i * 1000 + i * 7, time: 9870 + i * 10, penalty: (['', '+2', 'dnf'] as const)[i % 3], scramble: i === 2 ? '' : "R2 F' U2", note })),
}));

test('csTimer: reading an exported file gives back exactly the same solves', () => {
  const text = toCsTimer(exported);
  const read = readCsTimer(text);
  assert.deepEqual(read.map((s) => s.name), NAMES);
  read.forEach((s, n) => {
    assert.equal(s.problem, null);
    assert.deepEqual(s.solves, exported[n].solves.map(({ time, penalty, scramble, note, at }) => ({ time, penalty, scramble, note, at })));
  });
  assert.ok(leaveOut(read, exported.flatMap((s) => s.solves)).every((s) => s.problem === 'Already imported'), 'the same file changes nothing here');
  const { properties, ...lists } = JSON.parse(text);
  assert.deepEqual([properties.session, properties.sessionN, Object.keys(lists).length], [1, 8, 8]);
  const data = JSON.parse(properties.sessionData);
  assert.equal(data[2].name, 'A &amp; B &lt;i&gt;x&lt;/i&gt;', 'csTimer puts names into its page as they are');
  // 8 solves, 2 of them DNF, and the mean of the rest with their penalties.
  const finished = exported[0].solves.filter((v) => v.penalty !== 'dnf').map((v) => v.time + (v.penalty ? 2000 : 0));
  assert.deepEqual(data[1].stat, [8, 2, Math.round(finished.reduce((a, b) => a + b, 0) / 6)]);
  assert.deepEqual(lists.session1[1], [[2000, 9880], "R2 F' U2", 'plain', 1766000001.007]);
});

test('names of imported sessions', () => {
  const name = (names: string[], here: string[]) => nameAll(names.map((n) => ({ name: n })), here).map((s) => s.name);
  assert.deepEqual(name(['csTimer 1', 'csTimer 4', 'Main', 'Main'], ['Main', 'csTimer 1']), ['csTimer 2', 'csTimer 4', 'Main (csTimer)', 'Main (csTimer 2)']);
  assert.deepEqual(name(['OH', 'csTimer 2'], []), ['OH', 'csTimer 2']);
  assert.equal(freeName('csTimer 4', new Set(['csTimer 4', 'csTimer 1'])), 'csTimer 2');
  assert.deepEqual(nameAll([{ name: 'Main', problem: 'Already imported' }, { name: 'Main', problem: null }], []).map((s) => s.name), ['Main', 'Main']);
  // What csTimer itself writes for one without a name is its number.
  const file = JSON.stringify({ session1: [[[0, 5000], '', '', 1]], session3: [[[0, 5000], '', '', 1]], properties: { sessionData: '{"1":{"name":1},"3":{"name":"3x3 &amp; more"}}' } });
  assert.deepEqual(readCsTimer(file).map((s) => s.name), ['csTimer 1', '3x3 & more']);
});

test('file names', () => {
  for (const [name, wanted] of [['CubeForge a/b:c*?"<>|\\d', 'CubeForge abcd'], ['CubeForge  x \n y. .', 'CubeForge x y'], ['CubeForge \u202egnp.exe', 'CubeForge gnp.exe'], ['CubeForge 日本語 العربية 🧊', 'CubeForge 日本語 العربية 🧊'], ['CubeForge ???', 'CubeForge']]) assert.equal(fileName(name), wanted);
  const long = fileName(`CubeForge ${'👨‍👩‍👧'.repeat(50)}`);
  assert.ok(long.length <= 100 && long.endsWith('👨‍👩‍👧') && long.isWellFormed());
});

test('the spreadsheet only has the chosen sessions, with the same columns', () => {
  const history = { sessions: new Map(exported.map((e) => [e.session.id, e.session])), solves: new Map(exported.map((e) => [e.session.id, e.solves])) };
  const all = readCsv(toCsv(history));
  const some = readCsv(toCsv(history, new Set(['s1', 's6'])));
  assert.equal(all.length, 1 + 64);
  assert.deepEqual(some, [all[0], ...all.filter((r) => r[1] === 'A & B <i>x</i>' || r[1] === "'=1+1")]);
  assert.equal(some.length, 17);
});
