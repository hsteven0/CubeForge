// Timers in the real app: using them, reopening and force closing.
// Usage: node tools/check-desktop-timer.ts <empty folder> <data folder from step 2> [exe]
import assert from 'node:assert/strict';
import { cpSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { Page } from 'playwright-core';
import { EXE, startApp } from './desktop.ts';
import { openPage } from './use-own.ts';
import { ready, trainer, useTimers } from './use-timer.ts';

const [root, step2, exe = EXE] = process.argv.slice(2);
const say = (text: string) => console.log(text);
const noWeb = (f: string) => !f.endsWith('web') && !f.includes('backups');
const rowsIn = (folder: string, kind: string) => {
  const db = new DatabaseSync(join(folder, 'cubeforge.db'), { readOnly: true });
  const all = db.prepare('SELECT id, value FROM records WHERE kind = ? ORDER BY id').all(kind) as { id: string; value: string }[];
  db.close();
  return all;
};
const count = (page: Page) => page.locator('.session-head span').innerText();
const practicing = (page: Page) => page.locator('.practicing span').first().innerText();

const one = join(root, 'one');
cpSync(step2, one, { recursive: true, filter: noWeb });
const own = rowsIn(one, 'own-algorithms');
assert.ok(own.length > 0);
let app = await startApp(one, exe);
app.page.setDefaultTimeout(6000);
say((await useTimers(app.page)).join('\n'));
assert.deepEqual(rowsIn(one, 'own-algorithms').filter((r) => own.some((o) => o.id === r.id && o.value === r.value)).length, own.length);
say('ok    everything the step 2 app had saved is still there, unchanged');
await openPage(app.page, 'Solve');
await app.page.locator('.session-head .button').click();
await app.page.getByRole('button', { name: 'Rename' }).click();
await app.page.fill('.session-menu .search', 'Main "é"');
await app.page.keyboard.press('Enter');
const times = await app.page.locator('button.solve-row').allInnerTexts();
await app.close();

const leftOver = existsSync(join(one, 'cubeforge.db-wal'));
app = await startApp(one, exe);
await openPage(app.page, 'Solve');
await ready(app.page);
assert.equal(await app.page.locator('.session-head .button').innerText(), 'Main "é" ▾');
assert.deepEqual(await app.page.locator('button.solve-row').allInnerTexts(), times);
assert.equal(await app.page.locator('button.solve-row').nth(2).getAttribute('title'), 'PLL skip  ');
await trainer(app.page, 'OLL');
assert.equal(await practicing(app.page), 'Practicing 2 cases');
await trainer(app.page, 'F2L');
assert.equal(await practicing(app.page), 'Practicing 1 case');
assert.equal(await app.page.locator('.slot-map p').innerText(), 'Front left');
assert.equal(await count(app.page), '3 solves');
say('ok    times, notes, a renamed session, cases and slots survive reopening');
assert.ok(!leftOver, 'after closing, everything is in the one database file');

// Closed by force a moment after stopping the timer, faster than anyone could do it by hand.
for (const [i, wait] of [150, 80, 40].entries()) {
  await app.page.keyboard.down('Space'); await app.page.locator('.timer.ready').waitFor(); await app.page.keyboard.up('Space'); await app.page.waitForTimeout(100);
  await app.page.keyboard.down('Space');
  await new Promise((r) => setTimeout(r, wait));
  app.process.kill();
  await new Promise((r) => setTimeout(r, 1500));
  app = await startApp(one, exe);
  await trainer(app.page, 'F2L');
  assert.equal(await count(app.page), `${4 + i} solves`, `${wait} ms`);
}
say('ok    a solve is there after force closing 150, 80 and 40 ms behind it');
await app.close();

process.exit(0);
