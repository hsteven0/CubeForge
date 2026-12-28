// Fills a data folder with made-up solves, for testing. Usage: node tools/add-solves.ts <data folder> <how many> [recordings]
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { SOLVED } from '../src/cube/cube.ts';
import { pack } from '../src/smart/recording.ts';

const [folder, count, recordings] = process.argv.slice(2);
if (/roaming/i.test(folder)) throw new Error('This is for test data only.');
const db = new DatabaseSync(join(folder, 'cubeforge.db'));
const put = db.prepare('INSERT OR REPLACE INTO records (kind, id, value) VALUES (?, ?, ?)');
const record = recordings ? db.prepare('INSERT OR REPLACE INTO recordings (id, value) VALUES (?, ?)') : null;
let seed = 7;
const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const start = Date.UTC(2024, 0, 1);
const turn = () => 'URFDLB'[Math.floor(random() * 6)] + ['', '2', "'"][Math.floor(random() * 3)];
db.exec('BEGIN');
put.run('session', 'big', JSON.stringify({ page: 'solve', input: 'cube', name: 'Everything', at: start }));
put.run('current-session', 'solve', '"big"');
for (let i = 0; i < Number(count); i++) {
  const at = start + i * 60_000;
  const time = Math.floor((25 - 10 * (i / Number(count)) + random() * 8) * 100) * 10;
  const penalty = random() < 0.02 ? 'dnf' : random() < 0.03 ? '+2' : '';
  const id = `${at.toString(36)}-${i.toString(16).padStart(8, '0')}`;
  // As long as a real one: about 4 turns a second, and 10 samples.
  record?.run(id, JSON.stringify(pack({
    top: 'White', front: 'Green', start: SOLVED, incomplete: false,
    moves: Array.from({ length: Math.round(time / 250) }, (_, k) => ({ move: turn().replace('2', ''), time: k * 250, recovered: false })),
    held: Array.from({ length: Math.round(time / 95) }, (_, k) => ({ time: k * 95, w: random(), x: random(), y: random(), z: random() })),
  })));
  put.run('solve', id, JSON.stringify({
    ...(record && { recording: 'complete' }), session: 'big', at, time, penalty, scramble: Array.from({ length: 20 }, turn).join(' '), note: i % 50 ? '' : `Note ${i}`,
  }));
}
db.exec('COMMIT');
db.close();
