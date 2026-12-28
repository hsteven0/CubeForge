// Themes and accents in the real app: right from the first moment, switching by itself without disturbing anything, saved, and data that
// an older version can still open. Usage: node tools/check-desktop-look.ts <empty folder> [<CubeForge.exe of an older version, or -> [first: only the first moment]]
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { DatabaseSync } from 'node:sqlite';
import type { Page } from 'playwright-core';
import { EXE, setWindow, startApp } from './desktop.ts';
import { records as crossRecords } from './scenes-step-4.ts';
import { records as solveRecords } from './scenes-step-3.ts';
import { openPage, SAMPLE_OWN } from './use-own.ts';
import { STYLE_IDS } from '../src/cube3d/styles.ts';
import { cubeChanges, waitFor } from './use-page.ts';
import { ready, scrambleText } from './use-timer.ts';

const [folder, older, only] = process.argv.slice(2);
const done = (what: string) => console.log(`ok  ${what}`);
const settingsOf = (data: string) => JSON.parse(readFileSync(join(data, 'settings.json'), 'utf8'));
const seed = (data: string, look: object) => { setWindow(data, 1100, 700); writeFileSync(join(data, 'settings.json'), JSON.stringify({ ...settingsOf(data), ...look })); };
const lookOf = (page: Page) => page.evaluate(() => [document.documentElement.dataset.theme, document.documentElement.dataset.accent, getComputedStyle(document.body).backgroundColor]);
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const appearance = async (page: Page) => { await openPage(page, 'Settings'); await page.getByRole('tab', { name: 'Appearance' }).click(); };

// 1. The first moment, and getting bigger quickly
const isWindowsLight = /0x1/.test(execFileSync('reg', ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize', '/v', 'AppsUseLightTheme'], { encoding: 'utf8' }));
for (const [theme, isLight] of [['dark', false], ['light', true], ['system', isWindowsLight]] as const) {
  const data = join(folder, `first-${theme}`); mkdirSync(data, { recursive: true }); seed(data, { theme, accent: 'sky' });
  for (const start of ['first', 'second']) {
    const out = join(data, 'moments.json');
    spawnSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', join(import.meta.dirname, 'first-moment.ps1'), '-Exe', EXE, '-Out', out], { stdio: 'ignore', timeout: 40000, env: { ...process.env, CUBEFORGE_DATA: data } });
    type Spot = [number, number, number];
    const seen = JSON.parse(readFileSync(out, 'utf8')) as { pid: number; opening: [number, ...Spot[]][]; sizing: number[][][] };
    process.kill(seen.pid);
    // The sheet shines through while the window fades in. Without it, someone's own window is in front, and nothing here says anything.
    if (!seen.opening.some(([, ...spots]) => spots.some(([r, g, b]) => r - g > 60 && b - g > 60))) { console.log(`--  ${theme}, ${start} start: another window was in front, so there was nothing to see`); continue; }
    // Every spot is an empty place of the window. While Windows fades it in, it's a mix of the sheet behind it and the final color.
    const last = seen.opening.at(-1)!.slice(1) as Spot[]; const SHEET = [255, 0, 255];
    /** What WebView2 shows on dark for about 0.1 s, before there is a page. The same in version 1.0.0. */
    const EARLY: Spot = [18, 18, 18];
    const isMix = ([red, green, blue]: Spot, end: Spot) => {
      const part = end[1] > 100 ? green / end[1] : (255 - red) / (255 - end[0]);
      return [red, green, blue].every((v, i) => Math.abs(v - (SHEET[i] + (end[i] - SHEET[i]) * part)) <= 9);
    };
    const wrongOpening = seen.opening.filter(([, ...spots]) => spots.some((s, i) => !isMix(s as Spot, last[i]) && (isLight || !isMix(s as Spot, EARLY))));
    // Each strip: how much of it is dark, light, white and the sheet, in percent.
    // A bit of new window is sometimes black for one refresh, before Windows has drawn it. That is seldom, and below the app.
    const wrongPart = (i: number) => seen.sizing.filter((strips) => strips.some((strip) => strip[i] > 25)).length / seen.sizing.length;
    const [other, white] = [wrongPart(isLight ? 0 : 1), wrongPart(2)];
    const wrong = [...wrongOpening, ...(other > 0.02 || white > 0 ? [[other, white]] : []), ...(isLight === last[0][0] > 160 ? [] : [last])];
    console.log(`${wrong.length ? 'WRONG' : 'ok '} ${theme}, ${start} start: opens as ${JSON.stringify(last[0])}, with ${seen.opening.length} steps of fading in. While resizing, an edge was ${isLight ? 'dark' : 'light'} in ${(other * 100).toFixed(1)}% and white in ${(white * 100).toFixed(1)}% of the refreshes (${seen.sizing.length})${wrong.length ? `, wrong: ${JSON.stringify(wrong.slice(0, 5))}` : ''}`);
    if (wrong.length) process.exitCode = 1;
    await new Promise((r) => setTimeout(r, 700));
  }
}

if (only === 'first') process.exit();
// 2. Switching by itself, without disturbing anything
const data = join(folder, 'use'); mkdirSync(data, { recursive: true });
await (await startApp(data)).close();
{
  const db = new DatabaseSync(join(data, 'cubeforge.db'));
  for (const [kind, id, value] of [...solveRecords(), ...crossRecords()]) db.prepare('INSERT OR REPLACE INTO records (kind, id, value) VALUES (?, ?, ?)').run(kind, id, JSON.stringify(value));
  db.close();
}
seed(data, {});
let app = await startApp(data); let page = app.page;
assert.deepEqual((await lookOf(page)).slice(0, 2), ['dark', 'neon-green']); done('without a choice it is dark with neon green');
await appearance(page); await button(page, 'Same as Windows').click(); await button(page, 'Purple').click();
assert.equal(await page.locator('.accent-name').innerText(), 'Purple');
const cdp = await page.context().newCDPSession(page);
const windowsIs = async (theme: 'light' | 'dark') => { await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: theme }] }); await waitFor(`${theme} by itself`, async () => (await lookOf(page))[0] === theme, 2000); };
await windowsIs('dark'); await windowsIs('light'); await windowsIs('dark'); done('“Same as Windows” follows a change right away');

await openPage(page, 'Solve'); await ready(page);
const scramble = await scrambleText(page); const cube = await page.locator('.stage .cube').boundingBox();
await page.mouse.move(cube!.x + 200, cube!.y + 150); await page.mouse.down(); await page.mouse.move(cube!.x + 290, cube!.y + 130, { steps: 4 }); await page.mouse.up(); await page.waitForTimeout(300);
const changed = await cubeChanges(page, async () => { await windowsIs('light'); await windowsIs('dark'); });
assert.equal(await scrambleText(page), scramble); assert.equal(changed, 0); done('the scramble and the turned cube stay the same');

await page.evaluate(() => {
  const all = ((window as any).__times = [] as [number, string][]);
  (window as any).__watch = true;
  const each = () => { all.push([performance.now(), document.querySelector('.timer .time')!.textContent!]); if ((window as any).__watch) requestAnimationFrame(each); };
  requestAnimationFrame(each);
});
await page.keyboard.down('Space'); await page.waitForTimeout(700); await page.keyboard.up('Space'); await page.waitForTimeout(400);
for (const theme of ['light', 'dark', 'light'] as const) { await windowsIs(theme); await page.waitForTimeout(300); }
const times = await page.evaluate(() => { (window as any).__watch = false; return (window as any).__times as [number, string][]; });
const running = times.map(([at, text]) => [at, Number(text)] as const).slice(-60);
for (let i = 1; i < running.length; i++) assert.ok(running[i][1] >= running[i - 1][1], 'the timer went back');
const longest = Math.max(...running.slice(1).map(([at], i) => at - running[i][0]));
assert.ok(Math.abs((running.at(-1)![1] - running[0][1]) * 1000 - (running.at(-1)![0] - running[0][0])) < 60, 'the timer lost time');
await page.keyboard.press('Space'); await waitFor('the solve', async () => (await page.locator('.session-head span').innerText()) === '15 solves'); done(`a running solve goes on and is saved (longest time between two pictures: ${longest.toFixed(0)} ms)`);

await openPage(page, 'OLL'); await page.getByRole('tab', { name: 'Algorithm' }).click(); await page.locator('.speed input').fill('3');
await button(page, 'Play').click(); await windowsIs('dark'); await page.waitForTimeout(400); await windowsIs('light');
await waitFor('the last move', async () => /^Move 11 of 11/.test(await page.locator('.position').innerText()), 15000); done('an algorithm that is playing goes on');
await button(page, 'Add your own algorithms').click(); await page.locator('.popup .text-box').fill(SAMPLE_OWN); await page.locator('.popup .text-box').evaluate((e: HTMLTextAreaElement) => e.setSelectionRange(3, 8));
await windowsIs('dark'); await windowsIs('light');
assert.deepEqual(await page.locator('.popup .text-box').evaluate((e: HTMLTextAreaElement) => [e.value, e.selectionStart, e.selectionEnd, document.activeElement === e]), [SAMPLE_OWN, 3, 8, true]); done('a text being typed stays, with the cursor in it');
await page.locator('.popup .primary').click(); await page.keyboard.press('Escape').catch(() => {}); await page.waitForTimeout(300);

await openPage(page, 'OLL'); await page.locator('.case-row').nth(3).click(); const name = await page.locator('.case-row.shown').innerText();
await appearance(page); for (const accent of ['Lime', 'Rose']) await button(page, accent).click(); await button(page, 'Light').click();
await openPage(page, 'OLL'); assert.equal(await page.locator('.case-row.shown').innerText(), name);
await openPage(page, 'Solve'); await ready(page); done('choosing another look in Settings leaves the pages as they were');
await app.close();
assert.deepEqual([settingsOf(data).theme, settingsOf(data).accent], ['light', 'rose']);
app = await startApp(data); page = app.page; assert.deepEqual((await lookOf(page)).slice(0, 2), ['light', 'rose']); await app.close(); done('it is still there after a restart');
app = await startApp(data); page = app.page; await appearance(page); await button(page, 'See all 16 styles').click();
/** Of the app and all its web parts, in MB. */
const memory = async () => { await page.waitForTimeout(1500); return Number(execFileSync('powershell', ['-NoProfile', '-Command', `$all = Get-CimInstance Win32_Process; $ids = @(${app.process.pid}); do { $n = $ids.Count; $ids += $all | ? { $ids -contains $_.ParentProcessId -and $ids -notcontains $_.ProcessId } | % ProcessId } while ($ids.Count -gt $n); [math]::Round((Get-Process -Id $ids -ea 0 | measure PrivateMemorySize64 -Sum).Sum / 1MB)`], { encoding: 'utf8' })); };
const rounds = (n: number) => page.evaluate(async (times) => { const all = [...document.querySelectorAll<HTMLButtonElement>('.style-card')]; for (let i = 0; i < times; i++) for (const b of all) { b.click(); await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 6))); } }, n);
await rounds(6); const megabytes = [await memory()]; for (let i = 0; i < 3; i++) { await rounds(25); megabytes.push(await memory()); }
assert.ok(megabytes[3] < megabytes[1] + 25, `${megabytes} MB`); done(`all ${STYLE_IDS.length} styles 81 times over: ${megabytes.join(', ')} MB`);
await page.locator('.style-card', { hasText: 'Silver trim' }).click(); await button(page, 'Done').click(); await page.getByRole('button', { name: /^Your own/ }).click(); await page.locator('.own-colors input').nth(5).fill('#7a2be2'); await app.close();
app = await startApp(data); page = app.page; assert.deepEqual(await page.evaluate(() => [document.documentElement.dataset.cubeStyle, document.documentElement.dataset.stickers, getComputedStyle(document.documentElement).getPropertyValue('--cube-green')]), ['silver', 'own', '#7a2be2']); await app.close(); done('the cube style and your own colors are still there after a restart');
// Fonts: all of this PC without being asked, and one from a file that is deleted afterwards.
app = await startApp(data); page = app.page; await appearance(page); await button(page, 'Choose a font').click(); await page.locator('.font-list .choose-row').first().waitFor(); const names = await page.locator('.font-list .choose-row span').allTextContents();
assert.ok(names.length > 60 && ['Arial', 'Arial Black', 'Comic Sans MS', 'Verdana'].every((n) => names.includes(n)) && !names.some((n) => /dings|MDL2|Marlett|Emoji/i.test(n)), names.join()); done(`${names.length} fonts of this PC in the list, without a question`);
const original = join(folder, 'Family font.ttf'); copyFileSync('C:\\Windows\\Fonts\\georgia.ttf', original); await page.locator('.settings-list input[accept*=ttf]').setInputFiles(original); await waitFor('it', async () => (await page.locator('.font-name').innerText()) === 'Family font'); rmSync(original); await app.close();
app = await startApp(data); page = app.page; assert.match(await page.locator('h1').evaluate((e) => getComputedStyle(e).fontFamily), /^file-[0-9a-f]{32}|^"file-/); assert.equal(await page.evaluate(() => [...document.fonts].some((f) => f.family.includes('file-') && f.status === 'loaded')), true); await page.addInitScript(() => { const w = window as any; w.seen = new Set(); const look = () => { const e = document.querySelector('.header h1'); if (e) { const f = getComputedStyle(e).fontFamily.split(',')[0].replaceAll('"', ''); w.seen.add(`${f.startsWith('file-') ? 'the chosen font' : f}, ${[...document.fonts].some((x) => x.family.includes('file-') && x.status === 'loaded') ? 'loaded' : 'not loaded'}`); } requestAnimationFrame(look); }; requestAnimationFrame(look); });
await page.reload(); await page.locator('.case-row').first().waitFor(); await page.waitForTimeout(400); assert.deepEqual(await page.evaluate(() => [...(window as any).seen]), ['the chosen font, loaded']); done('no jump from one font to another: the first picture has the chosen one');
await appearance(page); assert.equal(await page.locator('.font-problem').count(), 0); await app.close(); done('a font from a file still works after its original was deleted and the app restarted');
rmSync(join(data, 'fonts'), { recursive: true }); app = await startApp(data); page = app.page; await appearance(page); assert.match(await page.locator('.font-problem').innerText(), /can’t find the file of Family font any more/); await app.close(); assert.equal(settingsOf(data).font.name, 'Family font'); done('when its copy is gone too, Archivo is there, the section says so, and the choice stays');
seed(data, { font: { name: 5 }, fontOnlyTimer: 'yes', celebrate: 'no', celebration: 'bang', theme: 'purple"><b>', accent: 7, cubeStyle: 'plush', usedStyles: 'all', stickers: 'own', ownColors: { White: '#fff' } }); app = await startApp(data); page = app.page;
assert.deepEqual((await lookOf(page)).slice(0, 2), ['dark', 'neon-green']); assert.deepEqual(await page.evaluate(() => [document.documentElement.dataset.cubeStyle, document.documentElement.dataset.stickers ?? 'standard']), ['glossy', 'standard']); assert.equal(await page.evaluate(() => document.documentElement.dataset.font ?? 'Archivo'), 'Archivo'); await appearance(page); assert.equal(await page.locator('.celebrations [aria-pressed=true]').innerText(), 'Cube tiles'); await app.close(); done('damaged values fall back to Dark, Neon green, Glossy, Standard, Archivo and Cube tiles');

// 3. Back to an older version and forward again
if (older && older !== '-') {
  const everything = () => { const db = new DatabaseSync(join(data, 'cubeforge.db'), { readOnly: true }); const all = (table: string) => db.prepare(`SELECT * FROM ${table}`).all().map((r) => JSON.stringify(r)).sort(); const found = { records: all('records'), recordings: all('recordings') }; db.close(); return found; };
  seed(data, { theme: 'light', accent: 'pink', cubeStyle: 'gold', usedStyles: ['gold', 'glossy'], stickers: 'own', ownColors: { White: '#f4f4f4', Yellow: '#ffd60a', Red: '#e21e24', Orange: '#ff7a00', Blue: '#145cf0', Green: '#7a2be2' }, font: { name: 'Verdana' }, fontOnlyTimer: true, celebrate: true, celebration: 'show' });
  const [before, settings] = [everything(), settingsOf(data)]; assert.ok(before.records.length > 20);
  let old = await startApp(data, older); await openPage(old.page, 'Solve'); await ready(old.page); assert.equal(await old.page.locator('.session-head span').innerText(), '15 solves');
  assert.equal(await old.page.getByRole('tab', { name: 'Appearance' }).count(), 0); await old.close();
  assert.deepEqual(everything(), before); done(`the older version opens the same data, with nothing changed (${before.records.length} records)`);
  const { window: _, ...rest } = settings; const { window: __, ...after } = settingsOf(data); console.log(`    its settings afterwards: ${isDeepStrictEqual(rest, after) ? 'the same, with everything about the look' : `changed: ${JSON.stringify(Object.keys(rest).filter((k) => !isDeepStrictEqual(rest[k], after[k])))}`}`);
  old = await startApp(data, older); await openPage(old.page, 'Settings'); await button(old.page, 'Below the cube').click(); await old.page.waitForTimeout(400); await old.close();
  console.log(`    after changing a setting there: ${['theme', 'accent', 'cubeStyle', 'stickers', 'ownColors', 'font', 'celebration'].map((k) => `${k} ${settingsOf(data)[k] ? 'there' : 'gone'}`).join(', ')}`);
  app = await startApp(data); await openPage(app.page, 'Solve'); await ready(app.page); assert.equal(await app.page.locator('.session-head span').innerText(), '15 solves'); assert.equal(settingsOf(data).scrambleBelow, true);
  await app.close(); assert.deepEqual(everything(), before); done('and the new version opens it again, with every record the same');
}
process.exit();
