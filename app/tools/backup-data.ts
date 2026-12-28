// A made-up backup with some of everything, and reading back all that is saved, to compare it record by record.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { Page } from 'playwright-core';
import { SOLVED } from '../src/cube/cube.ts';
import { fontId, packBackup } from '../src/data/backupFile.ts';
import { pack } from '../src/smart/recording.ts';
import type { RecordingText, SavedRecord } from '../src/storage/DataStore.ts';
import { seededRandom } from '../test/fake-cube.ts';

export interface Everything { records: Record<string, unknown>; recordings: Record<string, unknown>; settings: Record<string, unknown>; font: string | null }
const START = Date.UTC(2025, 2, 1);

/** Solves on every page, `recorded` of them with a recording, algorithms, known cases, names, options, a font file and settings. */
export async function madeUpBackup(solves: number, recorded: number, seed = 3, path?: string): Promise<{ all: Everything; bytes: Uint8Array }> {
  const random = seededRandom(seed);
  const turn = () => 'URFDLB'[Math.floor(random() * 6)] + ['', '2', "'"][Math.floor(random() * 3)];
  const scramble = () => Array.from({ length: 20 }, turn).join(' ');
  const pages = [['solve', 'cube', 'Main'], ['solve', 'cube', 'Übung 🧊 <b>&'], ['solve', 'keyboard', 'Keyboard 1'], ['cross', 'cube', 'Cross'], ['x-cross', 'cube', 'X-Cross'], ['f2l', 'cube', 'Session 1'], ['oll', 'cube', 'Session 1'], ['pll', 'keyboard', '日本語']] as const;
  const extra = { cross: { type: 'Cross', inspection: 8120, moves: 7 }, 'x-cross': { type: 'X-Cross', pairs: ['BL'], inspection: 9000 }, f2l: { spot: 'f2l:4:BL' }, oll: { spot: 'oll:21' }, pll: { spot: 'pll:3' } } as Record<string, object>;
  const recordings: RecordingText[] = [];
  const records: SavedRecord[] = [
    { kind: 'format', id: 'version', value: 1 },
    ...pages.map(([page, input, name], i) => ({ kind: 'session', id: `s${i}`, value: { page, input, name, at: START + i } })), { kind: 'current-session', id: 'solve', value: 's1' },
    ...Array.from({ length: solves }, (_, i): SavedRecord => {
      const id = `${(START + i * 60_000).toString(36)}-${String(i).padStart(6, '0')}`; const at = i % 3 ? 0 : i % pages.length; const page = i < recorded ? 'solve' : pages[at][0]; const time = 8000 + Math.floor(random() * 1200) * 10;
      if (i < recorded) recordings.push([id, JSON.stringify(pack({ top: 'White', front: 'Green', start: SOLVED, incomplete: i % 9 === 0, moves: Array.from({ length: Math.round(time / 250) }, (__, k) => ({ move: turn().replace('2', ''), time: k * 250, recovered: false })), held: Array.from({ length: Math.round(time / 95) }, (__, k) => ({ time: k * 95, w: 1, x: random() / 9, y: random() / 9, z: 0 })) }))]);
      return { kind: 'solve', id, value: { session: i < recorded ? 's0' : `s${at}`, at: START + i * 60_000 + (i % 7) * 13, time, penalty: i % 40 === 5 ? 'dnf' : i % 25 === 3 ? '+2' : '', scramble: scramble(), note: i % 50 === 7 ? '=1+1, "ü"\n中 🧊' : '', ...(i < recorded ? { recording: i % 9 === 0 ? 'incomplete' : 'complete' } : extra[page]) } };
    }),
    ...[3, 7, 21].map((n) => ({ kind: 'known', id: `oll:${n}`, value: true })), { kind: 'own-algorithms', id: 'oll:21', value: ["R U R' U' F2", "r U R' U'"] }, { kind: 'own-algorithms', id: 'f2l:4:BL', value: ["y2 R U2 R' U' R U R' y2"] }, { kind: 'main-algorithm', id: 'oll:21', value: "R U R' U' F2" },
    { kind: 'group-name', id: 'oll:Dot Cases', value: 'Dots 🧊' }, { kind: 'practice', id: 'oll', value: { cases: [1, 2, 21], filter: 'mine', mine: [1, 2, 21], slots: ['FR', 'BL'] } }, { kind: 'smart-cube', id: '02:00:00:00:00:01', value: SOLVED },
  ];
  // Any font of Windows will do. It only stays in the test folder.
  const bytes = new Uint8Array(readFileSync('C:/Windows/Fonts/georgia.ttf')); const id = await fontId(bytes);
  const settings = { top: 'Yellow', front: 'Red', speed: 333, theme: 'light', accent: 'sky', cubeStyle: 'matte', font: { name: 'My font', id }, fontOnlyTimer: true, keyboard: false, celebration: 'rockets' };
  const pieces: Uint8Array[] = [];
  for await (const piece of packBackup({ records, settings, recordings: (async function* () { for (let at = 0; at < recordings.length; at += 100) yield recordings.slice(at, at + 100); })(), font: { id, bytes } }, START, '1.0.0')) pieces.push(piece);
  const file = new Uint8Array(Buffer.concat(pieces));
  if (path) writeFileSync(path, file);
  return { bytes: file, all: { records: Object.fromEntries(records.map((r) => [`${r.kind} ${r.id}`, r.value])), recordings: Object.fromEntries(recordings.map(([k, v]) => [k, JSON.parse(v)])), settings, font: id } };
}

/** The whole folder of the Windows app, without the place of the window. */
export async function inApp(folder: string): Promise<Everything> {
  const db = new DatabaseSync(join(folder, 'cubeforge.db'), { readOnly: true });
  const rows = (sql: string) => db.prepare(sql).all() as { kind: string; id: string; value: string }[];
  const records = Object.fromEntries(rows('SELECT * FROM records').map((r) => [`${r.kind} ${r.id}`, JSON.parse(r.value)])); const recordings = Object.fromEntries(rows('SELECT id, value FROM recordings').map((r) => [r.id, JSON.parse(r.value)])); db.close();
  const { window: _, ...settings } = existsSync(join(folder, 'settings.json')) ? JSON.parse(readFileSync(join(folder, 'settings.json'), 'utf8')) : {}; const fonts = join(folder, 'fonts'); const wanted = settings.font?.id as string | undefined;
  return { records, recordings, settings, font: wanted && existsSync(fonts) && readdirSync(fonts).includes(wanted) ? await fontId(readFileSync(join(fonts, wanted))) : null };
}

/** Everything the website keeps in the browser. */
export const inBrowser = (page: Page): Promise<Everything> => page.evaluate(async () => {
  const name = 'io.github.hsteven0.cubeforge'; const db = await new Promise<IDBDatabase>((r) => { const q = indexedDB.open(name); q.onsuccess = () => r(q.result); }); const t = db.transaction(['records', 'recordings', 'settings']);
  const get = <T>(q: IDBRequest<T>) => new Promise<T>((r) => { q.onsuccess = () => r(q.result); });
  const [records, keys, values, settings] = await Promise.all([get(t.objectStore('records').getAll()), get(t.objectStore('recordings').getAllKeys()), get(t.objectStore('recordings').getAll()), get(t.objectStore('settings').get('all'))]); db.close();
  const file = settings?.font?.id && (await (await caches.open(`${name}.fonts`)).match(`./saved-font/${settings.font.id}`)); const id = file ? [...new Uint8Array(await crypto.subtle.digest('SHA-256', await file.arrayBuffer()))].slice(0, 16).map((b) => b.toString(16).padStart(2, '0')).join('') : null;
  return { records: Object.fromEntries(records.map((r: any) => [`${r.kind} ${r.id}`, r.value])), recordings: Object.fromEntries(keys.map((k, i) => [String(k), values[i]])), settings: settings ?? {}, font: id };
});

/** The first difference, or null. */
export function differs(a: Everything, b: Everything): string | null {
  const text = (value: unknown): string => JSON.stringify(value, (_, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([x], [y]) => (x < y ? -1 : 1))) : v)) ?? 'nothing';
  for (const part of ['records', 'recordings', 'settings'] as const) for (const key of new Set([...Object.keys(a[part]), ...Object.keys(b[part])])) if (text(a[part][key]) !== text(b[part][key])) return `${part} ${key}: ${text(a[part][key]).slice(0, 150)} / ${text(b[part][key]).slice(0, 150)}`;
  return a.font === b.font ? null : `font ${a.font} / ${b.font}`;
}
