import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkAlgorithm } from '../src/algorithms/check.ts';
import { linesOf, overview } from '../src/algorithms/many.ts';
import { allSpots, builtIn } from '../src/cases/cases.ts';
import { toAlgorithmsText } from '../src/data/algorithmsText.ts';
import { leaveOut, readCsTimer } from '../src/data/csTimer.ts';
import { asText, toCsv } from '../src/data/csv.ts';
import { spotKey } from '../src/state/appStore.ts';
import { readHistory } from '../src/state/history.ts';
import { readCsv } from './read-csv.ts';

const file = (sessions: Record<string, unknown>, data: unknown = {}) => JSON.stringify({ ...sessions, properties: { sessionData: JSON.stringify(data) } });
const solve = (penalty: number, time: number, scramble: unknown = "R U R'", note: unknown = '', at: unknown = 1735000000, ...more: unknown[]) => [[penalty, time], scramble, note, at, ...more];

test('csTimer: times, penalties, scrambles, notes, dates, names and order', () => {
  const read = readCsTimer(file({
    session1: [solve(0, 12345), solve(2000, 9870, 'F2 D', 'PLL skip, "wow"\nя 🧊'), solve(-1, 20000), [[0, 15000, 9000, 4000], 'U', '', 1735000100, ['', '333', 50]]],
    session2: [solve(0, 5000)], session3: [], session4: [solve(0, 8000)], session10: [solve(0, 1)],
  }, { 1: { name: 'Main', opt: {}, rank: 3 }, 2: { name: 2, opt: { scrType: '333oh' }, rank: 1 }, 4: { name: '4x4', opt: { scrType: '444wca' }, rank: 2 }, 10: { name: 'LL', scr: 'pll', opt: {}, rank: 9 } }));
  assert.deepEqual(read.map((s) => [s.name, s.solves.length, s.problem]), [['csTimer 2', 1, null], ['4x4', 1, 'Not a 3×3 session'], ['Main', 4, null], ['LL', 1, 'Not whole solves']]);
  assert.deepEqual(read[2].solves, [
    { time: 12345, penalty: '', scramble: "R U R'", note: '', at: 1735000000000 },
    { time: 9870, penalty: '+2', scramble: 'F2 D', note: 'PLL skip, "wow"\nя 🧊', at: 1735000000000 },
    { time: 20000, penalty: 'dnf', scramble: "R U R'", note: '', at: 1735000000000 },
    { time: 15000, penalty: '', scramble: 'U', note: '', at: 1735000100000 },
  ]);
});

test('csTimer: older files, missing dates, other penalties and missing names', () => {
  const read = readCsTimer(JSON.stringify({ session1: JSON.stringify([[[0, 1000], 'R', ''], [[4000, 1000], null, null]]), properties: { sessionData: { 1: 7 } } }));
  assert.deepEqual(read, [{ name: 'csTimer 1', problem: null, solves: [{ time: 1000, penalty: '', scramble: 'R', note: '', at: 0 }, { time: 3000, penalty: '+2', scramble: '', note: '', at: 0 }] }]);
  assert.equal(readCsTimer(JSON.stringify({ session3: [solve(0, 5)] }))[0].name, 'csTimer 3');
  assert.equal(readCsTimer(`\uFEFF${file({ session1: [solve(0, 5)] })}`).length, 1);
});

test('csTimer: damaged files and other files are refused as a whole', () => {
  const good = file({ session1: [solve(0, 5000), solve(0, 6000)] });
  for (let i = 1; i < good.length; i += 7) assert.throws(() => readCsTimer(good.slice(0, -i)));
  for (const bad of ['', 'hello', '[]', '5', 'null', '{}', '{"a":1}', '{"session1":[]}', '{"session1":5}', '{"session1":{"a":1}}', '{"session1":"[["}', file({ session1: [solve(0, 5000), [1, 2]] }), file({ session1: [solve(0, -4)] }), file({ session1: [[['x', 5]]] }),
    JSON.stringify({ session1: [solve(0, 5)], properties: { sessionData: '{"1":' } })]) assert.throws(() => readCsTimer(bad), Error, bad);
});

test('csTimer: the same solve is only skipped as often as it is here', () => {
  const [session] = readCsTimer(file({ session1: [solve(0, 5000), solve(0, 5000), solve(0, 6000)] }));
  const once = leaveOut([session], [{ at: 1735000000000, time: 5000 }]);
  assert.deepEqual([once[0].solves.length, once[0].known, once[0].problem], [2, 1, null]);
  const all = leaveOut([session], session.solves);
  assert.deepEqual([all[0].solves.length, all[0].known, all[0].problem], [0, 3, 'Already imported']);
  assert.equal(leaveOut([session], [{ at: 1735000001000, time: 5000 }])[0].known, 0);
});

const NOTES = ['plain', 'a, b; c', 'say "hi"', 'two\nlines\r\nmore', 'Ünï 中文 עברית 🧊', '=1+1', '+2 next time', '-', '@me', '\t=x', ' =cmd|x', "'=1", "'quoted'", '＝1', '"', ' spaces ', '', '=HYPERLINK("http://x","y")', '\u200b=1'];
test('CSV: every note comes back as it was, and none of them can run as a formula', () => {
  const records = [
    { kind: 'session', id: 's', value: { page: 'solve', input: 'cube', name: '=evil, "x"', at: 1 } }, { kind: 'session', id: 'k', value: { page: 'x-cross', input: 'keyboard', name: 'X-Cross', at: 1 } },
    ...NOTES.map((note, i) => ({ kind: 'solve', id: `n${String(i).padStart(3, '0')}`, value: { session: 's', at: 1735000000000 + i * 1000, time: 61230 + i, penalty: (['', '+2', 'dnf'] as const)[i % 3], scramble: "R U R'", note } })),
    { kind: 'solve', id: 'x', value: { session: 'k', at: 0, time: 3210, penalty: '', scramble: 'F', note: '', type: 'X-Cross', inspection: 4560, moves: 9 } },
    { kind: 'solve', id: 'f', value: { session: 's', at: 1736000000000, time: 5, penalty: '', scramble: 'F', note: '', spot: 'f2l:4:BL' } },
  ];
  const text = toCsv(readHistory(records));
  assert.ok(text.startsWith('\uFEFFPage,Session,'));
  const [head, ...rows] = readCsv(text);
  const table = rows.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i]])));
  assert.equal(table.length, NOTES.length + 2);
  const plain = (cell: string) => (/^'/.test(cell) ? cell.slice(1) : cell);
  NOTES.forEach((note, i) => {
    const row = table[i];
    assert.equal(plain(row.Note), note);
    assert.equal(row.Result, i % 3 === 2 ? 'DNF' : String((61230 + i + (i % 3 ? 2000 : 0)) / 1000));
    assert.equal(row.Time, String((61230 + i) / 1000));
    assert.match(row.Date, /^2024-12-2\d \d\d:\d\d:\d\d$/);
  });
  for (const row of rows) for (const cell of row) assert.doesNotMatch(cell, /^[\s\p{Cf}]*[=+\-@]/u);
  assert.equal(plain(table[0].Session), '=evil, "x"');
  assert.equal(table[NOTES.length].Case, 'F2L 4, back left');
  const x = table.at(-1)!;
  assert.deepEqual([x.Page, x.With, x.Date, x.Inspection, x.Moves], ['X-Cross', 'Keyboard', '', '4.56', '9']);
  for (const note of NOTES) assert.equal(plain(asText(note)), note);
});

test('algorithms: the .txt can be added again and gives exactly the same ones', () => {
  // Every built-in algorithm of the next case's own set, as if someone had added it, also with wide moves, rotations and half turns the other way.
  const own = new Map(allSpots().map((spot) => [spotKey(spot), builtIn(spot).map((a) => a.replace(/2(?!')/, "2'"))] as const));
  const text = toAlgorithmsText({ ownAlgorithms: own });
  const lines = linesOf(text);
  const checked = new Map(lines.map((l) => [l, checkAlgorithm(l)]));
  const nothing = { ownAlgorithms: new Map<string, readonly string[]>(), mainAlgorithms: new Map<string, string>() };
  let wrong = 0;
  let i = 0;
  for (const [key, list] of own) for (const algorithm of list) {
    const result = checked.get(lines[i++])!;
    assert.equal(result.kind, 'solves');
    if (result.kind !== 'solves') continue;
    if (spotKey(result.matches[0].spot) !== key || result.matches[0].moves.join(' ') !== algorithm) wrong++;
  }
  assert.equal(i, lines.length);
  assert.equal(wrong, 0);
  assert.equal(overview(lines, checked, nothing, new Map()).bad, 0);
});
