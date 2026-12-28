// A pretend smart cube in the real app, put in between from outside, starting with data from the step 4 app.
// Usage: node tools/check-desktop-smart.ts <empty folder> <data folder from step 4> [exe]
import assert from 'node:assert/strict';
import { cpSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { applyMoves, SOLVED } from '../src/cube/cube.ts';
import { inverse, parseAlgorithm } from '../src/cube/notation.ts';
import { unpack } from '../src/smart/recording.ts';
import { EXE, startApp } from './desktop.ts';
import { injectPretend, pretend, turn } from './pretend.ts';
import { openPage } from './use-own.ts';
import { waitFor } from './use-page.ts';
import { connect, followScramble, said } from './use-smart.ts';
import { ready, scrambleText } from './use-timer.ts';

const [root, step4, exe = EXE] = process.argv.slice(2);
const one = join(root, 'one');
cpSync(step4, one, { recursive: true, filter: (f) => !f.endsWith('web') && !f.includes('backups') });
const read = <T>(sql: string) => { const db = new DatabaseSync(join(one, 'cubeforge.db'), { readOnly: true }); const all = db.prepare(sql).all() as T[]; db.close(); return all; };
interface Row { kind: string; id: string; value: string }
const before = read<Row>('SELECT * FROM records');
const code = readFileSync(exe);
assert.ok(!code.includes('GANi4_EE01') && !code.includes('__pretend'));
console.log('ok    the pretend cube is not in the app');

let app = await startApp(one, exe);
app.page.setDefaultTimeout(6000);
await openPage(app.page, 'Connect');
await app.page.waitForTimeout(3000);
console.log(`      this PC really says: "${await app.page.locator('.smart h2').innerText()}"`);
await openPage(app.page, 'OLL');
await injectPretend(app.page);
await connect(app.page);
await openPage(app.page, 'Solve'); await ready(app.page);
const text = await scrambleText(app.page);
const solves = Number((await app.page.locator('.session-head span').innerText()).split(' ')[0]);
await pretend(app.page, (p) => { p.stop = p.tumble(); });
await followScramble(app.page);
const answer = inverse(text.split(' '));
await turn(app.page, answer[0]); await app.page.waitForTimeout(1500); await turn(app.page, answer.slice(1).join(' '));
await waitFor('Solved', async () => (await said(app.page)) === 'Solved');
await waitFor('saved', async () => read('SELECT id FROM recordings').length === 1);
const [saved] = read<{ id: string; value: string }>('SELECT * FROM recordings');
const recording = unpack(JSON.parse(saved.value));
assert.equal(recording.start, applyMoves(SOLVED, parseAlgorithm(text)));
assert.equal(applyMoves(recording.start, recording.moves.map((m) => m.move)), SOLVED);
assert.ok(recording.held.length > 10 && !recording.incomplete);
assert.equal(JSON.parse(read<Row>(`SELECT * FROM records WHERE id = '${saved.id}'`)[0].value).recording, 'complete');
assert.ok(!read<Row>('SELECT * FROM records').some((r) => r.kind === 'recording'));
console.log(`ok    a solve and its recording are saved, apart from each other (${recording.moves.length} turns, ${recording.held.length} samples of how it was held)`);

// Closed by force right after a solve.
await waitFor('the next', async () => (await scrambleText(app.page)) !== text && (await said(app.page)) !== 'Solved');
const next = await scrambleText(app.page); await followScramble(app.page); await turn(app.page, inverse(next.split(' ')).join(' '));
await waitFor('Solved', async () => (await said(app.page)) === 'Solved');
await new Promise((r) => setTimeout(r, 40)); app.process.kill(); await new Promise((r) => setTimeout(r, 1500));
assert.equal(read('SELECT id FROM recordings').length, 2);
console.log('ok    after closing by force 40 ms later, both are there');

app = await startApp(one, exe); app.page.setDefaultTimeout(6000);
await openPage(app.page, 'Solve'); await ready(app.page); assert.equal(await app.page.locator('.session-head span').innerText(), `${solves + 2} solves`);
await injectPretend(app.page); await pretend(app.page, (p) => p.link.turn("R U2 F'")); await connect(app.page);
await app.page.getByRole('button', { name: 'Reset to solved' }).click(); await app.page.getByRole('button', { name: 'Yes, reset' }).click(); await app.page.getByRole('button', { name: 'With Space' }).click();
await openPage(app.page, 'Solve'); await app.page.locator('.quick').getByRole('button', { name: 'Delete' }).click(); await app.page.waitForTimeout(300);
assert.equal(read('SELECT id FROM recordings').length, 2, 'Undo can still bring it back');
await app.close();

app = await startApp(one, exe); app.page.setDefaultTimeout(6000);
await waitFor('tidied up', async () => read('SELECT id FROM recordings').length === 1);
await openPage(app.page, 'Solve'); await ready(app.page); await injectPretend(app.page); await pretend(app.page, (p) => p.link.turn("R U2 F'")); await connect(app.page);
assert.equal(await app.page.locator('.choice').first().locator('[aria-pressed=true]').innerText(), 'With Space');
await openPage(app.page, 'Solve'); await ready(app.page); await waitFor('from solved', async () => (await said(app.page)) === 'Turn the highlighted move on your cube');
console.log('ok    the choices and a reset cube are remembered, and recordings of deleted solves are removed at the next start');
await app.close();
const after = read<Row>('SELECT * FROM records');
assert.deepEqual(before.filter((r) => after.find((a) => a.kind === r.kind && a.id === r.id)?.value !== r.value).map((r) => r.kind), []);
console.log(`ok    all ${before.length} records of the step 4 app are unchanged`);
process.exit(0);
