// Broken tables in the real app, on a copy of the program folder.
// Usage: node tools/check-tables.ts <empty folder> <missing|short|changed|read-only|cannot-save> <folder with the program>
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { startApp } from './desktop.ts';
import { openPage } from './use-own.ts';
import { waitFor } from './use-page.ts';
import { ready, solve } from './use-timer.ts';

const [root, kind, from] = process.argv.slice(2);
const program = join(root, 'program'), data = join(root, 'data');
mkdirSync(join(program, 'tables'), { recursive: true }); mkdirSync(data, { recursive: true });
const exe = join(program, 'CubeForge.exe');
cpSync(join(from, existsSync(join(from, 'CubeForge.exe')) ? 'CubeForge.exe' : 'cubeforge.exe'), exe);
const tables = ['cross.tbl', 'xcross.tbl'].map((f) => join(program, 'tables', f));
const good = (f: string) => createHash('sha256').update(readFileSync(f)).digest('hex');
const right = ['cross.tbl', 'xcross.tbl'].map((f) => good(join(from, 'tables', f)));
for (const [i, f] of ['cross.tbl', 'xcross.tbl'].entries()) cpSync(join(from, 'tables', f), tables[i]);
if (kind === 'missing' || kind === 'cannot-save') rmSync(join(program, 'tables'), { recursive: true });
if (kind === 'short') writeFileSync(tables[1], readFileSync(tables[1]).subarray(0, 9_000_000));
if (kind === 'changed' || kind === 'read-only') { const b = readFileSync(tables[1]); b[12_345_678] ^= 1; writeFileSync(tables[1], b); }
// A file where the folder should be, so saving fails.
if (kind === 'cannot-save') writeFileSync(join(data, 'tables'), 'in the way');
const icacls = (...rest: string[]) => execFileSync('icacls', [program, ...rest], { stdio: 'pipe' });
if (kind === 'read-only') {
  icacls('/deny', `${process.env.USERNAME}:(OI)(CI)(WD,AD,WA,WEA,DE,DC)`);
  assert.throws(() => writeFileSync(join(program, 'test.txt'), 'x'), 'the program folder can not be written to');
}
const list = () => (readdirSync(program, { recursive: true }) as string[]).sort().map((f) => { const s = statSync(join(program, f)); return `${f} ${s.isFile() ? `${s.size} ${s.mtimeMs}` : ''}`; }).join('\n');
try {
  const before = list();
  let app = await startApp(data, exe);
  const { page } = app;
  await openPage(page, 'Cross');
  const about = page.locator('.plan p');
  await waitFor('the message', async () => /Building them again: \d+%/.test(await about.innerText()), 10000);
  const said = await about.innerText();
  assert.match(said, kind === 'missing' || kind === 'cannot-save' ? /tables are missing/ : /tables are damaged/);
  const start = Date.now();
  // The rest of the app has to keep working meanwhile.
  await page.evaluate(() => { const w = window as any; w.__longest = 0; w.__pauses = []; const from = performance.now(); let last = performance.now(); const f = () => { const now = performance.now(); if (now - last > 60) w.__pauses.push(`${Math.round(now - last)} at ${Math.round(last - from)}`); w.__longest = Math.max(w.__longest, now - last); last = now; requestAnimationFrame(f); }; requestAnimationFrame(f); });
  await openPage(page, 'Solve'); await ready(page);
  // Another window that opens takes the focus, which rightly cancels a hold. Then try again.
  for (let i = 0; !(await page.locator('button.solve-row').count()); i++) { page.setDefaultTimeout(3000); await solve(page, 500).catch(async (e) => { if (i > 5) throw e; await page.keyboard.up('Space'); await page.keyboard.press('Escape'); }); }
  page.setDefaultTimeout(30000); assert.equal(await page.locator('.session-head span').innerText(), '1 solve');
  await openPage(page, 'Cross'); await page.getByRole('button', { name: 'New scramble' }).click();
  const shown = new Set<string>();
  while (!(await page.locator('.panel.scramble').count())) { shown.add(/\d+%/.exec(await about.innerText().catch(() => ''))?.[0] ?? ''); await page.waitForTimeout(300); assert.ok(Date.now() - start < 120_000, 'it takes too long'); }
  const seconds = ((Date.now() - start) / 1000).toFixed(0);
  const pause = Math.round(await page.evaluate(() => (window as any).__longest));
  if (process.env.PAUSES) console.log('pauses in ms:', (await page.evaluate(() => (window as any).__pauses)).join(', '));
  const note = await page.locator('.tables-problem').innerText({ timeout: 300 }).catch(() => '');
  if (kind === 'cannot-save') assert.match(note, /couldn’t be saved/);
  else {
    assert.equal(note, '');
    for (const [i, f] of ['cross.tbl', 'xcross.tbl'].entries()) if (i || kind === 'missing') await waitFor(`${f} saved`, async () => existsSync(join(data, 'tables', f)) && good(join(data, 'tables', f)) === right[i]);
  }
  await app.close();
  assert.equal(list(), before, 'nothing in the program folder changed');
  let again = '';
  if (kind !== 'cannot-save') {
    app = await startApp(data, exe);
    await openPage(app.page, 'Cross');
    await waitFor('the solver', async () => { const t = await app.page.locator('.plan p').innerText(); again += t.includes('Building') ? 'x' : ''; return t.startsWith('Get a scramble'); }, 4000);
    assert.equal(again, '', 'the next time it uses the new ones');
    await app.close();
  }
  console.log(`ok    ${kind}: "${said}", ready after ${seconds} s with ${shown.size} steps shown, longest pause of the window ${pause} ms${note && `, then "${note}"`}`);
} finally {
  if (kind === 'read-only') icacls('/remove:d', process.env.USERNAME!);
}
process.exit(0);
