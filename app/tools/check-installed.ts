// Uses the installed app with test data, step by step between the steps of the install test.
// Usage: node tools/check-installed.ts <test folder> <exe> <look|open|same> [version it should be]
import assert from 'node:assert/strict'; import { spawn } from 'node:child_process'; import { existsSync, readFileSync, writeFileSync } from 'node:fs'; import { join } from 'node:path'; import { DatabaseSync } from 'node:sqlite';
import { safeStart } from './safe-start.ts'; import { openCrossTab } from './use-cross.ts'; import { openPage } from './use-own.ts'; import { ready, solve } from './use-timer.ts';
const [folder, exe, part, version] = process.argv.slice(2); const ok = (t: string) => console.log(`ok    ${t}`);
const all = () => { const db = new DatabaseSync(join(folder, 'cubeforge.db'), { readOnly: true }); const rows = db.prepare('SELECT kind, id, value FROM records ORDER BY kind, id').all(); db.close(); const { window: _, ...settings } = (existsSync(join(folder, 'settings.json')) ? JSON.parse(readFileSync(join(folder, 'settings.json'), 'utf8')) : {}); return JSON.stringify({ rows, settings }); };
const saved = join(folder, 'as-it-was.json');
if (part === 'same') { assert.equal(all(), readFileSync(saved, 'utf8')); ok(`the test data is exactly as before (${JSON.parse(all()).rows.length} records)`); process.exit(0); }
const from = Date.now(); const { page, ...app } = await safeStart(folder, exe); page.setDefaultTimeout(8000); ok(`it uses the test folder, and nobody touches the real one. Open after ${Date.now() - from} ms`);
await openPage(page, 'Settings'); const about = await page.locator('section', { has: page.locator('h2:text-is("About")') }).innerText(); assert.ok(about.split('\n').includes(`CubeForge ${version}`), about); ok(`About says exactly "CubeForge ${version}"`);
await openCrossTab(page, 'Planner'); const t = Date.now(); await page.getByRole('button', { name: 'New scramble' }).click(); await ready(page); await page.getByRole('button', { name: 'Show solution' }).click(); await page.waitForTimeout(300); assert.doesNotMatch(await page.locator('body').innerText(), /tables are (missing|damaged)/); ok(`Cross finds its tables: scramble after ${Date.now() - t} ms`);
await openPage(page, 'Connect'); await page.waitForTimeout(1500); ok(`the Smart cube page says "${await page.locator('.smart h2').innerText()}"`);
await openPage(page, 'Solve'); await ready(page); await solve(page); await openPage(page, 'OLL'); await page.locator('.speed input').fill('4'); await page.locator('.case-row .known').nth(3).click(); await page.waitForTimeout(400);
await openPage(page, 'Settings'); await page.getByRole('tab', { name: 'Your data' }).click(); await page.getByRole('button', { name: 'Save a backup' }).click(); await page.waitForTimeout(700); ok('a solve, a known case and a backup');
const second = await new Promise<number | null>((r) => spawn(exe, [], { env: { ...process.env, CUBEFORGE_DATA: folder } }).once('exit', r)); assert.equal(second, 0); ok('opened a second time: only one window stays');
await page.waitForTimeout(500); writeFileSync(saved, all());
if (part === 'open') { console.log(`      it stays open now, process ${app.process.pid}`); await app.browser.close(); app.process.unref(); process.exit(0); }
await page.getByRole('button', { name: 'Close', exact: true }).click().catch(() => {}); await new Promise((r) => (app.process.exitCode === null ? app.process.once('exit', r) : r(0))); ok('closed'); process.exit(0);
