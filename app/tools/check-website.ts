// The website side: saving in the browser, backups, dragging and zooming, and pictures of turns.
// Needs `npm run preview` on port 4173. Usage: node tools/check-website.ts <picture folder>
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { useOllPage } from './use-page.ts';

const out = process.argv[2];
mkdirSync(out, { recursive: true });
const URL_ = 'http://localhost:4173/';
const chrome = await chromium.launch({ channel: 'chrome' });
const context = await chrome.newContext({ viewport: { width: 1100, height: 700 } });
let page = await context.newPage();
const problems: string[] = [];
const watch = () => { page.on('pageerror', (e) => problems.push(String(e))); page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); }); };
watch();
await page.goto(URL_);
await page.locator('.case-row').first().waitFor();
console.log((await useOllPage(page)).filter((l) => l.startsWith('FAIL')).join('\n') || 'ok    the whole page works in Chrome');

await page.locator('.case-row .known').nth(2).click();
await page.locator('.group-head .rename').first().click({ force: true });
await page.fill('.new-name', 'No edges');
await page.keyboard.press('Enter');
await page.locator('.speed input').fill('7');
await page.waitForTimeout(300);
await page.close();
page = await context.newPage();
watch();
await page.goto(URL_);
await page.locator('.case-row').first().waitFor();
assert.equal(await page.locator('.known[aria-pressed=true]').count(), 1);
assert.equal(await page.locator('.group-head .name').first().innerText(), 'No edges');
assert.equal(await page.locator('.speed input').inputValue(), '7');
console.log('ok    the website keeps everything after closing the page');

const database = <T>(work: string) => page.evaluate(`new Promise((done, no) => { const r = indexedDB.open('io.github.hsteven0.cubeforge'); r.onerror = () => no(r.error); r.onsuccess = () => { const db = r.result; (${work})(db, (v) => { db.close(); done(v); }); }; })`) as Promise<T>;
assert.equal((await database<string[]>("(db, done) => { const q = db.transaction('backups').objectStore('backups').getAllKeys(); q.onsuccess = () => done(q.result); }")).length, 1);
await database("(db, done) => { const t = db.transaction('backups', 'readwrite'); const s = t.objectStore('backups'); s.clear(); for (let i = 1; i <= 12; i++) s.put({ day: '2026-11-' + String(i).padStart(2, '0'), records: [], settings: {} }); t.oncomplete = () => done(1); }");
await page.reload();
await page.locator('.case-row .known').nth(5).click();
await page.waitForTimeout(400);
const days = await database<string[]>("(db, done) => { const q = db.transaction('backups').objectStore('backups').getAllKeys(); q.onsuccess = () => done(q.result); }");
assert.equal(days.length, 10);
assert.equal(days[0], '2026-11-04');
console.log('ok    the website backs up once a day too, and keeps the newest 10');

const canvas = page.locator('.stage canvas');
const shot = async (name?: string) => { const b = await canvas.screenshot(); if (name) writeFileSync(`${out}/${name}.png`, b); return b.toString('base64'); };
const home = await shot();
await page.mouse.move(420, 300); await page.mouse.down(); await page.mouse.move(560, 210, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(60);
const dragged = await shot('dragged');
assert.ok(dragged !== home);
for (let i = 0; i < 4; i++) await page.mouse.wheel(0, 100);
await page.waitForTimeout(60);
assert.ok((await shot('zoomed-out')) !== dragged);
await page.getByRole('button', { name: 'View' }).click();
await page.getByRole('button', { name: 'Reset angle' }).click();
await page.keyboard.press('Escape');
await page.waitForTimeout(60);
await page.mouse.move(5, 5);
await page.locator('h1').click(); // lets go of the View button, which Escape put the focus on
assert.ok((await shot()) === home, 'Reset angle gives the first picture again');
console.log('ok    drag turns the view, scroll zooms, and Reset angle goes back exactly');

// The slowest speed, caught halfway through turns of every kind.
await page.locator('.speed input').fill('2');
for (const [number, move] of [[3, 0], [3, 8], [11, 0], [29, 1], [34, 0], [5, 0]] as const) {
  await page.locator('.case-row', { has: page.locator(`b:text-is("OLL ${number}")`) }).locator('.open').click();
  if (move) { await page.locator('.tile').nth(move - 1).click(); await page.waitForTimeout(2300); }
  await page.locator('.speed input').fill('2');
  const name = await page.locator('.tile').nth(move).innerText();
  await page.getByRole('button', { name: 'Next move' }).click();
  await page.waitForTimeout(210);
  await shot(`turn OLL ${number} ${name.replace("'", ' back')}`);
  await page.waitForTimeout(500);
}

await page.close();
const phone = await context.newPage();
await phone.setViewportSize({ width: 390, height: 800 });
await phone.goto(URL_);
await phone.locator('.case-row').first().waitFor();
console.log('ok    it loads on a phone-sized screen');
console.log('page problems:', problems.length ? problems : 'none');
await chrome.close();
