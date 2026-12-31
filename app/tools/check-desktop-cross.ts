// The Cross page in the real app, starting with data from the step 3 app.
// Usage: node tools/check-desktop-cross.ts <empty folder> <data folder from step 3> [exe]
import assert from 'node:assert/strict';
import { cpSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { EXE, startApp } from './desktop.ts';
import { openCrossTab, solveCross, useCross, useSlowScrambles } from './use-cross.ts';
import { openPage } from './use-own.ts';
import { ready } from './use-timer.ts';

const [root, step3, exe = EXE] = process.argv.slice(2);
const one = join(root, 'one');
cpSync(step3, one, { recursive: true, filter: (f) => !f.endsWith('web') && !f.includes('backups') });
const records = () => {
  const db = new DatabaseSync(join(one, 'cubeforge.db'), { readOnly: true });
  const all = db.prepare('SELECT kind, id, value FROM records').all() as { kind: string; id: string; value: string }[];
  db.close();
  return all;
};
const before = records();
let app = await startApp(one, exe);
app.page.setDefaultTimeout(6000);
const problems: string[] = [];
app.page.on('pageerror', (e) => problems.push(String(e)));
await openPage(app.page, 'Solve');
const solves = await app.page.locator('.session-head span').innerText();
await openPage(app.page, 'OLL');
const start = await app.page.evaluate(async () => {
  const t = performance.now();
  [...document.querySelectorAll<HTMLElement>('.sidebar button')].find((b) => b.textContent === 'Cross')!.click();
  let last = t, longest = 0;
  const until = async (done: () => unknown) => { while (!done()) { await new Promise(requestAnimationFrame); const now = performance.now(); longest = Math.max(longest, now - last); last = now; } return Math.round(performance.now() - t); };
  const tables = await until(() => document.querySelector('.plan p')?.textContent?.startsWith('Get a'));
  [...document.querySelectorAll<HTMLElement>('.plan .button')].at(-1)!.click();
  return { tables, scramble: await until(() => document.querySelector('.panel.scramble')), longest: Math.round(longest) };
});
console.log(`      opening Cross the first time: solver ready after ${start.tables} ms, first scramble after ${start.scramble} ms, longest pause of the window ${start.longest} ms`);
await openPage(app.page, 'OLL'); await openPage(app.page, 'Cross');
console.log((await useCross(app.page)).filter((l) => !l.includes('empty at first')).join('\n'));
console.log((await useSlowScrambles(app.page)).filter((l) => l.includes('Keyboard') || l.includes('normal')).join('\n'));
await openCrossTab(app.page, 'Trainer'); await ready(app.page);
await app.page.locator('.practicing').click();
for (const name of ['XX-Cross', '9', '11+', 'Hard']) await app.page.locator('.cross-options').getByRole('button', { name, exact: true }).click();
await app.page.locator('.practicing').click(); await app.page.getByRole('switch').click(); await ready(app.page); await solveCross(app.page);
await app.close();

const after = records();
const get = (r: { kind: string; id: string }) => after.find((a) => a.kind === r.kind && a.id === r.id)?.value;
const changed = before.filter((r) => get(r) !== r.value);
assert.deepEqual(changed.map((r) => r.kind), [], 'everything from step 3 is unchanged');
console.log(`ok    all ${before.length} records of the step 3 app are still there, unchanged (${solves} on Solve)`);
const crosses = after.filter((r) => r.kind === 'solve').map((r) => JSON.parse(r.value)).filter((v) => v.type);
assert.ok(crosses.every((v) => v.inspection > 0 && Array.isArray(v.pairs) && v.scramble && v.at));
assert.deepEqual([...new Set(crosses.map((v) => `${v.type} ${v.pairs.length}`))].sort(), ['Cross 0', 'X-Cross 1', 'XX-Cross 2']);
console.log(`ok    ${crosses.length} crosses were saved with their type, pairs and inspection`);

app = await startApp(one, exe);
await openCrossTab(app.page, 'Trainer'); await ready(app.page);
assert.equal(await app.page.locator('.practicing span').first().innerText(), 'XX-Cross, up to 8, 9 or 11+, hard');
assert.equal(await app.page.getByRole('switch').getAttribute('aria-checked'), 'true');
assert.equal(await app.page.locator('.session-head span').innerText(), '1 solve');
console.log('ok    options, the switch and the times of each type survive reopening');
console.log('page problems:', problems.length ? problems : 'none');
await app.close();
process.exit(0);
