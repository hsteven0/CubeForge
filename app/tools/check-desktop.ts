// Uses the real app, closes it, opens it again and checks that everything is still there.
// Usage: node tools/check-desktop.ts <empty folder> [exe]
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { Page } from 'playwright-core';
import { EXE, setWindow, startApp } from './desktop.ts';
import { openPage } from './use-own.ts';
import { useOllPage } from './use-page.ts';

const [root, exe = EXE] = process.argv.slice(2);
if (existsSync(root) && readdirSync(root).length) throw new Error(`${root} is not empty.`);
const say = (text: string) => console.log(text);
const settingsOf = (folder: string) => JSON.parse(readFileSync(join(folder, 'settings.json'), 'utf8'));
const rows = (folder: string) => {
  const db = new DatabaseSync(join(folder, 'cubeforge.db'), { readOnly: true });
  const all = db.prepare('SELECT kind, id, value FROM records ORDER BY kind, id').all().map((r) => `${r.kind} ${r.id} ${r.value}`);
  db.close();
  return all;
};
const size = (p: Page) => p.evaluate(() => [innerWidth, innerHeight, screenX, screenY]);

const one = join(root, 'one');
mkdirSync(one, { recursive: true });
let app = await startApp(one, exe);
assert.deepEqual((await size(app.page)).slice(0, 2), [1100, 700]);
say('ok    a first start opens at 1100 x 700');
const problems: string[] = [];
app.page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); });
app.page.on('pageerror', (e) => problems.push(String(e)));
say((await useOllPage(app.page)).join('\n'));
assert.deepEqual(problems, []);

const p = app.page;
await p.locator('.case-row .known').nth(2).click();
await p.locator('.case-row .known').nth(4).click();
await p.locator('.group-head .rename').first().click({ force: true });
await p.fill('.new-name', 'Punkte "é" & co');
await p.keyboard.press('Enter');
await p.getByRole('button', { name: /^Algorithm 1 of 1/ }).click();
await p.locator('.popup .star').click();
await p.keyboard.press('Escape');
await p.locator('.speed input').fill('5');
await p.getByRole('button', { name: 'View' }).click();
await p.getByRole('group', { name: 'Top color' }).getByRole('button', { name: 'Yellow' }).click();
await p.getByRole('group', { name: 'Front color' }).getByRole('button', { name: 'Orange' }).click();
await p.getByRole('switch').click();
await p.waitForTimeout(300);
say(`      saved: ${rows(one).join(' | ')}`);
await app.close();

setWindow(one, 1300, 750);
writeFileSync(join(one, 'settings.json'), JSON.stringify({ ...settingsOf(one), window: { x: 120, y: 60, width: 1300, height: 750, maximized: false } }));
app = await startApp(one, exe);
const check = async (page: Page) => {
  assert.equal(await page.locator('.case-row .known[aria-pressed=true]').count(), 2);
  assert.equal(await page.locator('.group-head .name').first().innerText(), 'Punkte "é" & co');
  assert.equal(await page.locator('.speed input').inputValue(), '5');
  await page.getByRole('button', { name: 'View' }).click();
  assert.deepEqual(await page.locator('.swatches [aria-pressed=true]').evaluateAll((all) => all.map((b) => b.getAttribute('aria-label'))), ['Yellow', 'Orange']);
  assert.equal(await page.getByRole('switch').getAttribute('aria-checked'), 'true');
  await page.keyboard.press('Escape');
};
await check(app.page);
say('ok    known cases, group name, main algorithm and settings survive closing');
// Windows adds an invisible border for resizing, so the page itself starts a few pixels further in.
const placed = await size(app.page);
assert.deepEqual(placed.slice(0, 2), [1300, 750]);
assert.ok(Math.abs(placed[2] - 120) <= 10 && Math.abs(placed[3] - 60) <= 10, String(placed));
say('ok    the window opens at its last size and position');
await app.page.getByRole('button', { name: 'Maximize' }).click();
await app.page.getByRole('button', { name: 'Restore' }).waitFor();
await app.close();
assert.deepEqual(settingsOf(one).window, { x: 120, y: 60, width: 1300, height: 750, maximized: true });
app = await startApp(one, exe);
await app.page.getByRole('button', { name: 'Restore' }).click();
await app.page.getByRole('button', { name: 'Maximize' }).waitFor();
await app.page.waitForTimeout(300);
assert.deepEqual(await size(app.page), placed);
await app.close();
assert.deepEqual(settingsOf(one).window, { x: 120, y: 60, width: 1300, height: 750, maximized: false });
say('ok    maximized is remembered, and so is the size underneath');

const backups = join(one, 'backups');
const daysIn = () => readdirSync(backups).filter((f) => f !== 'recordings.db').sort();
assert.equal(daysIn().length, 1);
rmSync(join(backups, daysIn()[0]), { recursive: true });
for (let d = 1; d <= 12; d++) cpSync(join(one, 'cubeforge.db'), join(backups, `2026-11-${String(d).padStart(2, '0')}`, 'cubeforge.db'));
app = await startApp(one, exe);
await app.page.locator('.case-row .known').nth(7).click();
await app.page.waitForTimeout(500);
await app.close();
const days = daysIn();
assert.equal(days.length, 10);
assert.equal(days[0], '2026-11-04');
const copy = new DatabaseSync(join(backups, days[9], 'cubeforge.db'), { readOnly: true });
assert.equal(copy.prepare("SELECT count(*) AS n FROM records WHERE kind = 'known'").get()!.n, 2);
copy.close();
assert.ok(existsSync(join(backups, days[9], 'settings.json')));
say('ok    one backup a day, from before the change, and only the newest 10 are kept');

const killed = join(root, 'killed');
app = await startApp(killed, exe);
await app.page.locator('.case-row .known').first().click();
await app.page.waitForTimeout(300);
app.process.kill();
await new Promise((r) => setTimeout(r, 1500));
app = await startApp(killed, exe);
assert.equal(await app.page.locator('.case-row .known[aria-pressed=true]').count(), 1);
await app.close();
say('ok    a change is safe even when the app is killed right after it');

const bad = join(root, 'bad-settings');
mkdirSync(bad);
writeFileSync(join(bad, 'settings.json'), '{ "top": "Yel');
app = await startApp(bad, exe);
// Without any data either, it's like the first time.
if (await app.page.locator('.methods').count()) { await app.page.locator('.methods button', { hasText: 'CFOP' }).click(); await openPage(app.page, 'OLL'); }
assert.equal(await app.page.locator('.case-row').count(), 57);
assert.ok(existsSync(join(bad, 'settings.damaged.json')));
await app.close();
say('ok    a damaged settings file is set aside and the app still opens');

const newer = join(root, 'newer');
cpSync(one, newer, { recursive: true, filter: (f) => !f.endsWith('web') });
const db = new DatabaseSync(join(newer, 'cubeforge.db'));
db.exec("UPDATE records SET value = '99' WHERE kind = 'format'");
db.close();
const before = rows(newer);
app = await startApp(newer, exe);
assert.match(await app.page.locator('.cannot-open').innerText(), /newer version of CubeForge/);
app.process.kill();
assert.deepEqual(rows(newer), before);
say('ok    data from a newer version is refused and left alone');

const off = join(root, 'off-screen');
mkdirSync(off);
writeFileSync(join(off, 'settings.json'), JSON.stringify({ window: { x: -9000, y: 5000, width: 300, height: 200, maximized: false } }));
await new Promise((r) => setTimeout(r, 1000));
app = await startApp(off, exe);
const [w, h, x, y] = await size(app.page);
assert.ok(w === 1100 && h === 700 && x >= 0 && y >= 0, `${w} x ${h} at ${x}, ${y}`);
await app.close();
say('ok    a place outside the screen, or too small a size, is corrected');
process.exit(0);
