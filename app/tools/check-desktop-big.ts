// The real app with 20,000 solves, and how exact the timer is. It measures, so run nothing else next to it.
// Usage: node tools/check-desktop-big.ts <empty folder> <data folder with a few solves> [exe]
// With RECORDINGS=1 every solve also has a recording of a smart cube.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, readdirSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { Page } from 'playwright-core';
import { EXE, startApp } from './desktop.ts';
import { openPage } from './use-own.ts';
import { ready } from './use-timer.ts';
import { waitFor } from './use-page.ts';

const [root, few, exe = EXE] = process.argv.slice(2);
const say = (text: string) => console.log(text);
const noWeb = (f: string) => !f.endsWith('web') && !f.includes('backups');
/** One connection that stays open, because opening one for every look would disturb what is being measured. */
const counter = (folder: string) => {
  const db = new DatabaseSync(join(folder, 'cubeforge.db'), { readOnly: true });
  const ask = db.prepare("SELECT count(*) AS n FROM records WHERE kind = 'solve'");
  return { solves: () => Number(ask.get()!.n), close: () => db.close() };
};
const count = (page: Page) => page.locator('.session-head span').innerText();

// ---- 20,000 solves
const one = join(root, 'one');
cpSync(few, one, { recursive: true, filter: noWeb });
let app = await startApp(one, exe); // The first start ever also sets up the browser part.
await app.close();
const big = join(root, 'big');
cpSync(one, big, { recursive: true, filter: noWeb });
execFileSync('node', ['tools/add-solves.ts', big, '20000', ...(process.env.RECORDINGS ? ['recordings'] : [])]);
rmSync(join(big, 'backups'), { recursive: true, force: true });
const memory = (pid: number) => Number(execFileSync('powershell', ['-NoProfile', '-Command', `$all = Get-CimInstance Win32_Process; $ids = @(${pid}); do { $n = $ids.Count; $ids += $all | ? { $ids -contains $_.ParentProcessId -and $ids -notcontains $_.ProcessId } | % ProcessId } while ($ids.Count -gt $n); [math]::Round((Get-Process -Id $ids | measure PrivateMemorySize64 -Sum).Sum / 1MB)`], { encoding: 'utf8' }));
async function opening(folder: string): Promise<number> {
  const before = Date.now();
  app = await startApp(folder, exe);
  const painted = () => performance.getEntriesByName('first-contentful-paint')[0]?.startTime;
  await app.page.waitForFunction(painted);
  return (await app.page.evaluate(() => performance.timeOrigin + performance.getEntriesByName('first-contentful-paint')[0].startTime)) - before;
}
const small = await opening(one);
await app.close();
await opening(big);
await app.close();
const full = await opening(big);
say(`      opening: ${small.toFixed(0)} ms with few solves, ${full.toFixed(0)} ms with 20,000. The data file is ${(statSync(join(big, 'cubeforge.db')).size / 1e6).toFixed(1)} MB`);
const { page } = app;
page.setDefaultTimeout(8000);
const click = Date.now();
await openPage(page, 'Solve');
await page.locator('button.solve-row').first().waitFor();
say(`      going to Solve: ${Date.now() - click} ms`);
assert.equal(await count(page), '20,000 solves');
await ready(page);

const disk = counter(big);

/** How long after the key press the new time is on screen, and how long until it is on disk. */
async function measureSolve(): Promise<{ shown: number; saved: number }> {
  const before = disk.solves();
  await page.keyboard.down('Space'); await page.locator('.timer.ready').waitFor(); await page.keyboard.up('Space'); await page.waitForTimeout(80);
  await page.evaluate(() => {
    const amount = () => document.querySelector('.session-head span')!.textContent;
    const old = amount(); // Before the key, because the app is done with the key before anyone else hears of it.
    (window as any).shown = new Promise((done) => window.addEventListener('keydown', (e) => {
      const look = () => (amount() === old ? requestAnimationFrame(look) : requestAnimationFrame(() => done(performance.now() - e.timeStamp)));
      look();
    }, { once: true }));
  });
  const pressed = Date.now();
  await page.keyboard.press('Space');
  while (disk.solves() === before) await new Promise((r) => setTimeout(r, 2));
  const saved = Date.now() - pressed;
  return { shown: await page.evaluate(() => (window as any).shown), saved };
}
const first = await measureSolve();
const days = readdirSync(join(big, 'backups')).filter((f) => f !== 'recordings.db');
assert.equal(days.length, 1);
assert.ok(existsSync(join(big, 'backups', days[0], 'cubeforge.db')));
const later = [];
for (let i = 0; i < 5; i++) later.push(await measureSolve());
const worst = (list: number[]) => Math.max(...list).toFixed(0);
say(`      first solve of the day, with the backup: on screen after ${first.shown.toFixed(0)} ms, on disk after ${first.saved} ms`);
say(`      next solves, slowest of 5: on screen after ${worst(later.map((l) => l.shown))} ms, on disk after ${worst(later.map((l) => l.saved))} ms`);

disk.close();
await page.locator('.show-all').click();
const scrolling = await page.locator('.session').evaluate(async (box) => {
  let longest = 0, frames = 0, last = performance.now(), empty = 0;
  const steps = 240;
  for (let i = 0; i <= steps; i++) {
    box.scrollTop = ((box.scrollHeight - box.clientHeight) * i) / steps;
    await new Promise(requestAnimationFrame);
    const now = performance.now();
    longest = Math.max(longest, now - last); last = now; frames++;
    const b = box.getBoundingClientRect(), at = document.elementFromPoint(b.left + 60, b.top + b.height / 2);
    if (i > 5 && !at?.closest('.solve-row')) empty++;
  }
  return { longest, frames, empty, rows: document.querySelectorAll('button.solve-row').length, last: document.querySelector('button.solve-row:last-child span')!.textContent };
});
say(`      scrolling through all of them: longest frame ${scrolling.longest.toFixed(0)} ms, ${scrolling.rows} rows on the page, ${scrolling.empty} of ${scrolling.frames} frames without rows`);
assert.ok(scrolling.empty < 5, 'rows are there while scrolling');
assert.equal(await page.locator('button.solve-row').last().locator('span').first().innerText(), '1');
await page.locator('button.solve-row').last().click();
await page.locator('.solve-details').waitFor();
await page.keyboard.press('Escape');
say(`      memory: ${memory(app.process.pid!)} MB`);
const switching = Date.now();
await page.locator('.session').evaluate((b) => { b.scrollTop = 0; });
await page.locator('.session-head .button').click();
await page.locator('.session-list button').last().click();
await waitFor('the other session', async () => (await count(page)) !== '20,006 solves');
say(`      switching sessions: ${Date.now() - switching} ms`);
await page.locator('.session-head .button').click();
await page.locator('.session-list button', { hasText: 'Everything' }).click();
await page.locator('.session-head .button').click();
await page.locator('.session-menu > button', { hasText: 'Delete' }).click();
const deleting = Date.now();
await page.getByRole('button', { name: 'Delete session' }).click();
await waitFor('the session to be gone', async () => !(await count(page)).startsWith('20,0'));
const after = counter(big);
const gone = Date.now() - deleting;
await waitFor('it to be gone from the disk', async () => after.solves() < 1000);
say(`      deleting a session with 20,006 solves: ${gone} ms on screen, ${Date.now() - deleting} ms on disk`);
after.close();
await app.close();

// ---- How exact the timer is
app = await startApp(one, exe);
await openPage(app.page, 'Solve');
await ready(app.page);
const cdp = await app.page.context().newCDPSession(app.page);
const key = (type: 'keyDown' | 'keyUp', at: number) => cdp.send('Input.dispatchKeyEvent', {
  type, key: ' ', code: 'Space', windowsVirtualKeyCode: 32, text: type === 'keyDown' ? ' ' : undefined, timestamp: at / 1000,
});
for (const busy of [false, true]) {
  const off: number[] = [];
  for (const wanted of [517, 1003, 1234, 2718, 777, 1999]) {
    if (busy) {
      // Blocks the window for 70 of every 80 ms.
      await app.page.evaluate(() => { const w = window as any; w.busy = setInterval(() => { const end = performance.now() + 70; while (performance.now() < end); }, 80); });
    }
    const down = Date.now();
    await key('keyDown', down); await new Promise((r) => setTimeout(r, 620));
    const start = Date.now();
    await key('keyUp', start);
    await new Promise((r) => setTimeout(r, wanted));
    const stop = Date.now();
    await key('keyDown', stop); await key('keyUp', stop + 40);
    await app.page.evaluate(() => clearInterval((window as any).busy));
    await app.page.locator('.timer.idle').waitFor();
    off.push(Number(await app.page.locator('.timer .time').innerText()) * 1000 - (stop - start));
  }
  say(`      timer against the simulated keys, ${busy ? 'window busy' : 'window free'}: off by ${off.map((o) => o.toFixed(0)).join(', ')} ms`);
  assert.ok(off.every((o) => o <= 1 && o > -12), 'never more than the hundredth that is cut off');
}
say('ok    the timer goes by the keys, also when the window is busy');
await app.close();
process.exit(0);
