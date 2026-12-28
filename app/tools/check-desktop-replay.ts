// Breakdown and replay in the real app, starting with data from the step 5A app, and with 20,000 recorded solves.
// Usage: node tools/check-desktop-replay.ts <empty folder> <data folder from step 5A> [exe]
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { pack, readRecording } from '../src/smart/recording.ts';
import { EXE, startApp } from './desktop.ts';
import { injectPretend, pretend } from './pretend.ts';
import { openPage } from './use-own.ts';
import { waitFor } from './use-page.ts';
import { made, perform } from './use-replay.ts';
import { connect } from './use-smart.ts';
import { ready } from './use-timer.ts';

const [root, step5a, exe = EXE] = process.argv.slice(2);
const one = join(root, 'one');
cpSync(step5a, one, { recursive: true, filter: (f) => !f.endsWith('web') && !f.includes('backups') });
const read = <T>(folder: string, sql: string) => { const db = new DatabaseSync(join(folder, 'cubeforge.db'), { readOnly: true }); const all = db.prepare(sql).all() as T[]; db.close(); return all; };
interface Row { kind: string; id: string; value: string }
// Resetting the cube below changes only its own entry.
const [before, recordings] = [read<Row>(one, "SELECT * FROM records WHERE kind != 'smart-cube'"), read<Row>(one, 'SELECT * FROM recordings')];

// The step 5A test left this off, and then turns alone don't start the timer.
const settings = join(one, 'settings.json');
writeFileSync(settings, JSON.stringify({ ...JSON.parse(readFileSync(settings, 'utf8')), startOnTurn: true }));
let app = await startApp(one, exe);
app.page.setDefaultTimeout(6000);
const side = () => app.page.locator('.panel.side').innerText();
await openPage(app.page, 'Solve'); await ready(app.page); await app.page.getByRole('button', { name: 'Last solve' }).click();
await app.page.locator('.breakdown .totals').waitFor(); await app.page.getByRole('button', { name: 'Replay solve' }).click(); await app.page.locator('.replay').waitFor(); await app.page.waitForTimeout(600);
assert.ok(Number(await app.page.locator('.replay-time').innerText()) > 0.3);
console.log('ok    a recording of the step 5A app has a breakdown and a replay');
await app.page.getByRole('button', { name: 'Back to solving' }).click();

await injectPretend(app.page); await connect(app.page);
// This cube was reset to solved in step 5A, and that is remembered. It is solved now, so it has to be reset again.
await app.page.locator('.sidebar button', { hasText: 'battery' }).click(); await app.page.getByRole('button', { name: 'Reset to solved' }).click(); await app.page.getByRole('button', { name: 'Yes, reset' }).click();
await openPage(app.page, 'Solve'); await ready(app.page);
const solve = made(41, { hands: { drift: 0, tilt: 0, wobble: 4, peeks: false } });
await perform(app.page, solve, 2);
await waitFor('7 steps', async () => (await app.page.locator('.step').count()) === 7);
await waitFor('it on the disk', async () => read(one, 'SELECT id FROM recordings').length === recordings.length + 1);
const saved = readRecording(JSON.parse(read<Row>(one, 'SELECT * FROM recordings ORDER BY rowid DESC LIMIT 1')[0].value));
assert.ok(saved?.asAsked && saved.held.length > 20);
console.log('ok    a whole solve in the real app is split into its 7 steps, and saved with how the cube was held as asked');
await pretend(app.page, (p) => p.link.drop()); await app.close();
app = await startApp(one, exe); app.page.setDefaultTimeout(6000);
await openPage(app.page, 'Solve'); await app.page.getByRole('button', { name: 'Last solve' }).click(); await waitFor('it again', async () => (await app.page.locator('.step').count()) === 7);
console.log('ok    after opening the app again it is still there, without a cube');
await app.close();
const after = [...read<Row>(one, 'SELECT * FROM records')], later = read<Row>(one, 'SELECT * FROM recordings');
assert.deepEqual(before.filter((r) => after.find((a) => a.kind === r.kind && a.id === r.id)?.value !== r.value).map((r) => r.kind), []);
assert.ok(recordings.every((r) => later.find((a) => a.id === r.id)?.value === r.value));
console.log(`ok    all ${before.length} records and ${recordings.length} recordings of the step 5A app are unchanged`);

// ---- one old solve among 20,000 recorded ones
const big = join(root, 'big');
cpSync(one, big, { recursive: true, filter: (f) => !f.endsWith('web') && !f.includes('backups') });
execFileSync('node', ['tools/add-solves.ts', big, '20000', 'recordings']); rmSync(join(big, 'backups'), { recursive: true, force: true });
{ const db = new DatabaseSync(join(big, 'cubeforge.db')); const [{ id }] = db.prepare("SELECT id FROM recordings ORDER BY id LIMIT 1 OFFSET 9999").all() as { id: string }[]; db.prepare('UPDATE recordings SET value = ? WHERE id = ?').run(JSON.stringify(pack(made(60).recording)), id); const { value } = db.prepare("SELECT value FROM records WHERE kind = 'solve' AND id = ?").get(id) as { value: string }; db.prepare("UPDATE records SET value = ? WHERE kind = 'solve' AND id = ?").run(JSON.stringify({ ...JSON.parse(value), time: made(60).total }), id); db.close(); }
app = await startApp(big, exe); app.page.setDefaultTimeout(8000);
await openPage(app.page, 'Solve'); await app.page.locator('button.solve-row').first().waitFor(); await app.page.locator('.show-all').click();
await app.page.locator('.session').evaluate((b) => { b.scrollTop = b.scrollHeight / 2 - 300; }); await app.page.waitForTimeout(200);
const row = app.page.locator('button.solve-row', { has: app.page.locator('span:text-is("10,000"), span:text-is("10000")') });
await row.click();
const took = await app.page.evaluate(async () => {
  const start = performance.now(); let last = start, longest = 0;
  [...document.querySelectorAll<HTMLElement>('.solve-details .button')].find((b) => b.textContent === 'Breakdown and replay')!.click();
  while (!document.querySelector('.replay .step, .step') || !document.querySelector('.replay')) { await new Promise(requestAnimationFrame); const now = performance.now(); longest = Math.max(longest, now - last); last = now; }
  return { ms: Math.round(performance.now() - start), longest: Math.round(longest) };
});
assert.equal(await app.page.locator('.step').count(), 7);
console.log(`ok    solve 10,000 of 20,000 recorded ones: breakdown and replay on screen after ${took.ms} ms, longest pause ${took.longest} ms`);
await app.page.getByRole('button', { name: 'Back to solving' }).click(); assert.ok(await row.isVisible());
console.log(`ok    and back at the same place in the list (${(await side()).match(/[\d,]+ solves/)?.[0]})`);
await app.close();
process.exit(0);
