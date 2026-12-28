// Import, export and backups, like a person would. Works in Chrome and in the real app.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { Page } from 'playwright-core';
import { seededRandom } from '../test/fake-cube.ts';
import { readCsv } from '../test/read-csv.ts';
import { steps } from './use-cross.ts';
import { openPage } from './use-own.ts';
import { waitFor } from './use-page.ts';
import { ready, solve, trainer } from './use-timer.ts';

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' });
export const section = (page: Page, title: string) => page.locator('.settings-list section', { has: page.locator(`h2:text-is("${title}")`) });
export const openData = async (page: Page) => { await openPage(page, 'Settings'); await page.getByRole('tab', { name: 'Your data' }).click(); };
const count = (page: Page) => page.locator('.session-head span').innerText();
export const choose = async (page: Page, name: string, text: string | Buffer) => { await page.locator('.settings-list input[accept*=json]').setInputFiles({ name, mimeType: 'text/plain', buffer: Buffer.from(text) }); };
export const chooseBackup = async (page: Page, name: string, bytes: Uint8Array | string) => { await page.locator('.backups input[type=file]').setInputFiles({ name, mimeType: 'application/octet-stream', buffer: Buffer.from(bytes) }); await settled(page); };
/** A file that was saved, and what is in it. */
export interface Downloaded { name: string; text: string; bytes: Uint8Array }
export type Download = (press: () => Promise<void>) => Promise<Downloaded>;

const MOVES = "R L U D F B".split(' ');
/** A file like csTimer makes: sessions of `sizes` solves, newest last. */
export function csTimerFile(sizes: [name: string, count: number, type?: string][], seed = 1): string {
  const random = seededRandom(seed);
  const all: Record<string, unknown> = {}, data: Record<number, unknown> = {};
  let at = 1_600_000_000;
  sizes.forEach(([name, n, type], i) => {
    all[`session${i + 1}`] = Array.from({ length: n }, (_, k) => {
      const p = random();
      return [[p < 0.02 ? -1 : p < 0.05 ? 2000 : 0, 8000 + Math.floor(random() * 9000)], Array.from({ length: 20 }, () => MOVES[Math.floor(random() * 6)] + ['', "'", '2'][Math.floor(random() * 3)]).join(' '), k % 50 === 7 ? `=note, ${k} "ü" 中` : '', at += 30 + Math.floor(random() * 60)];
    });
    // csTimer calls one without a name by its number.
    data[i + 1] = { name: name || i + 1, opt: type ? { scrType: type } : {}, rank: i + 1 };
  });
  return JSON.stringify({ ...all, properties: { sessionData: JSON.stringify(data) } });
}

/** Watches how long the window stands still. */
export const watchFrames = (page: Page) => page.evaluate(() => { const w = window as any; w.longest = 0; w.watching = true; let last = performance.now(); const f = () => { const now = performance.now(); w.longest = Math.max(w.longest, now - last); last = now; if (w.watching) requestAnimationFrame(f); }; requestAnimationFrame(f); });
export const longestFrame = (page: Page) => page.evaluate(() => { (window as any).watching = false; return Math.round((window as any).longest) as number; });

export async function useCsTimer(page: Page): Promise<string[]> {
  const { did, step } = steps(page);
  const cs = section(page, 'Import from csTimer');
  const rows = () => cs.locator('.choose-row').evaluateAll((all) => all.map((r) => `${r.querySelector('span')!.textContent}: ${r.querySelector('small')!.textContent}${(r as HTMLButtonElement).disabled ? ' (off)' : r.getAttribute('aria-pressed') === 'true' ? '' : ' (not chosen)'}`));
  const file = csTimerFile([['Main', 1204], ['One-handed', 312, '333oh'], ['4x4', 86, '444wca'], ['Last layer', 40, 'll'], ['Spare', 0], ['', 3]]);
  await step('the links in the session menu and the empty session lead there', async () => {
    await openPage(page, 'Solve'); await ready(page); await button(page, 'Bring them over').click(); await cs.waitFor(); await openPage(page, 'Solve'); await page.locator('.session-head .button').click(); await button(page, 'Import from csTimer').click(); await cs.waitFor(); assert.match(await cs.innerText(), /Open csTimer where you normally use it/);
  });
  await step('something else than a csTimer file: a message, and nothing changes', async () => {
    for (const [name, text] of [['holiday.txt', 'Dear diary'], ['photo.json', Buffer.from([0xff, 0xd8, 0, 1, 2])], ['other.json', '{"a":[1]}'], ['half.txt', file.slice(0, 5000)], ['empty.txt', ''], ['bad-solve.txt', file.replace('"R', '5,"R').replace(/\[\[(-?\d+),(\d+)\]/, '[["x",$2]')]] as const) {
      await choose(page, name, text); await waitFor('the message', async () => (await cs.innerText()).includes(`CubeForge can't read ${name}`)); assert.match(await cs.innerText(), /Nothing was changed/); await button(page, 'Cancel').click();
    }
  });
  await step('a normal file: sessions to choose, and other puzzles are off', async () => {
    await choose(page, 'cstimer_1.txt', file); await cs.locator('.choose-row').first().waitFor();
    assert.deepEqual(await rows(), ['Main: 1,204 solves', 'One-handed: 312 solves', '4x4: Not a 3×3 session (off)', 'Last layer: Not whole solves (off)', 'csTimer 6: 3 solves']);
    await cs.locator('.choose-row').nth(1).click(); assert.equal(await cs.locator('.primary').innerText(), 'Import 1,207 solves'); await cs.locator('.primary').click(); await waitFor('it', async () => (await cs.innerText()).includes('Added 1,207 solves')); assert.match(await cs.innerText(), /2 new sessions on the Solve page/);
    await button(page, 'See them').click(); assert.equal(await page.locator('.session-head .button').innerText(), 'Main ▾'); assert.equal(await count(page), '1,204 solves');
  });
  await step('every time, penalty, scramble, note and date is right', async () => {
    const solves = JSON.parse(file).session1 as [[number, number], string, string, number][];
    for (const i of [1203, 1200, 1157]) {
      await page.locator('.session').evaluate((b, k) => { b.scrollTop = 420 + (1203 - k) * 32.6 - 200; }, i); await page.waitForTimeout(60); await page.locator('button.solve-row', { has: page.locator(`span:text-is("${i + 1}")`) }).click();
      const [[penalty, ms], scramble, note, at] = solves[i]; const popup = page.locator('.solve-details');
      assert.equal(await popup.locator('.result span').first().innerText(), penalty < 0 ? 'DNF' : `${(Math.floor((ms + penalty) / 10) / 100).toFixed(2)}${penalty ? '+' : ''}`); assert.equal((await popup.locator('.tile').allInnerTexts()).join(' '), scramble); assert.equal(await popup.locator('input').inputValue(), note);
      assert.ok((await popup.locator('.when').first().innerText()).includes(new Date(at * 1000).toLocaleString('en-CA', { month: 'short', day: 'numeric' }))); await button(page, 'Done').click();
    }
  });
  await step('the same file again: only what is new, and names stay apart', async () => {
    await openData(page); await choose(page, 'cstimer_1.txt', file); await cs.locator('.choose-row').first().waitFor(); assert.deepEqual((await rows()).filter((r) => !/4x4|Last/.test(r)), ['Main: Already imported (off)', 'One-handed: 312 solves', 'csTimer 6: Already imported (off)']);
    await button(page, 'Cancel').click(); const more = JSON.parse(file); more.session1.push([[0, 7777], 'R', '', 1_700_000_000]); await choose(page, 'more.txt', JSON.stringify(more)); await cs.locator('.choose-row').first().waitFor(); assert.equal((await rows())[0], 'Main (csTimer): 1 solve, 1,204 already here');
    await cs.locator('.choose-row').nth(1).click(); await cs.locator('.primary').click(); await waitFor('it', async () => (await cs.innerText()).includes('Added 1 solve')); await button(page, 'See them').click(); assert.equal(await page.locator('.session-head .button').innerText(), 'Main (csTimer) ▾'); assert.equal(await count(page), '1 solve');
  });
  await step('the imported session is there, whatever was on before, with and without "See them"', async () => {
    const small = (name: string, at: number) => JSON.stringify({ session1: [[[0, 9000 + at], 'R U', '', 1_500_000_000 + at], [[0, 9500 + at], 'R U', '', 1_500_000_100 + at]], properties: { sessionData: JSON.stringify({ 1: { name } }) } });
    const shown = async () => `${await page.locator('.session-head .button').innerText()} ${await count(page)}`; let n = 0;
    for (const see of [true, false]) for (const [before, name] of [[() => page.keyboard.press('Backquote'), 'keyboard'], [() => button(page, 'Last solve').click(), 'last solve'], [async () => { await page.locator('.session-head .button').click(); await button(page, 'New session').click(); }, 'another session']] as const) {
      await openPage(page, 'Solve'); await ready(page); await before(); await page.waitForTimeout(60); await openData(page); const file = `From ${name} ${see}`; await choose(page, 'cstimer.txt', small(file, ++n * 1000)); await cs.locator('.choose-row').first().waitFor(); await cs.locator('.primary').click(); await button(page, 'See them').waitFor();
      if (see) await button(page, 'See them').click(); else await openPage(page, 'Solve'); await page.locator('.session-head .button').waitFor(); assert.equal(await shown(), `${file} ▾ 2 solves`);
    }
    // Looking at another session first
    await page.locator('.session-head .button').click(); await page.locator('.session-list button').first().click(); await openData(page); await choose(page, 'cstimer.txt', small('Late', 99_000)); await cs.locator('.primary').click(); await button(page, 'See them').waitFor(); await button(page, 'See them').click(); assert.equal(await shown(), 'Late ▾ 2 solves');
    await openPage(page, 'Solve'); await page.reload(); await page.locator('.case-row').first().waitFor(); await openPage(page, 'Solve'); assert.equal(await shown(), 'Late ▾ 2 solves', 'also after opening the app again');
  });
  await step('20,000 solves: the window never freezes', async () => {
    await openData(page); await page.evaluate((text) => { (window as any).big = new File([text], 'big.txt'); }, csTimerFile([['Big', 20000]], 5)); await watchFrames(page);
    await page.evaluate(() => { const input = document.querySelector<HTMLInputElement>('.settings-list input[accept*=json]')!, all = new DataTransfer(); all.items.add((window as any).big); input.files = all.files; input.dispatchEvent(new Event('change', { bubbles: true })); }); await cs.locator('.choose-row').first().waitFor(); const reading = await longestFrame(page);
    await watchFrames(page); await cs.locator('.primary').click(); await waitFor('it', async () => (await cs.innerText()).includes('Added 20,000 solves'), 20_000); const saving = await longestFrame(page);
    did.push(`      longest pause of the window: ${reading} ms while reading, ${saving} ms while saving`); assert.ok(reading < 150 && saving < 150, `${reading} and ${saving} ms`);
    await button(page, 'See them').click(); assert.equal(await count(page), '20,000 solves');
  });
  return did;
}

/** What stands below a button after saving: with the folder in the Windows app, and only the name on the website. */
const savedAs = (name: string, isDesktop: boolean) => (isDesktop ? `${name} is in your Downloads folder.` : name);
/** The link to the folder counts as a line of its own. */
const flat = (text: string) => text.replace(/\s+/g, ' ');
/** `download` presses a button and returns the file it saves. */
export async function useExports(page: Page, download: Download, isDesktop: boolean): Promise<string[]> {
  const { did, step } = steps(page);
  const box = section(page, 'Export');
  const sessionButton = () => page.locator('.session-head .button').click();
  const menu = page.locator('.session-menu');
  await step('nothing to export at first', async () => { await openData(page); assert.ok(await button(page, 'Export solves').isDisabled()); assert.equal(await button(page, 'Export as .txt').count(), 0); assert.match(await section(page, 'Your solves').innerText(), /No solves yet/); await openPage(page, 'Solve'); await ready(page); await sessionButton(); assert.ok(await button(page, 'Export session').isDisabled()); await page.keyboard.press('Escape'); });
  const notes = ['a, "b"; c', '=1+1', 'Ünï 中文 🧊', '+2 maybe', ''];
  await step('session menu on Solve: a spreadsheet, with difficult notes and a difficult name', async () => {
    for (const note of notes) { await solve(page); await page.locator('button.solve-row').first().click(); await page.locator('.solve-details input').fill(note); await page.locator('.solve-details').getByRole('button', { name: note ? '+2' : 'OK', exact: true }).click(); await button(page, 'Done').click(); }
    await sessionButton(); await button(page, 'Rename').click(); await page.locator('.session-menu input').fill('A/B: "日本語" <1>?'); await button(page, 'Save').click();
    await sessionButton(); await button(page, 'Export session').click(); assert.match(await menu.innerText(), /Export A\/B: "日本語" <1>\?\s+5 solves\. Save for:/);
    const { name, text } = await download(() => menu.locator('.big-choice').first().click()); assert.equal(name, 'CubeForge AB 日本語 1.csv'); await waitFor('the message', async () => flat(await menu.innerText()).includes(savedAs(name, isDesktop))); assert.match(await menu.innerText(), /^Saved 5 solves/);
    const [head, ...rows] = readCsv(text); assert.deepEqual(rows.map((r) => r[head.indexOf('Note')]), ['a, "b"; c', "'=1+1", 'Ünï 中文 🧊', "'+2 maybe", '']); assert.ok(text.startsWith('\uFEFF')); assert.equal(rows[0][head.indexOf('Penalty')], '2 seconds'); assert.equal(rows.length, 5); await button(page, 'Done').click(); assert.equal(await menu.count(), 0);
  });
  let csFile = '';
  await step('session menu on Solve: csTimer, after the warning', async () => {
    await sessionButton(); await button(page, 'Export session').click(); await menu.locator('.big-choice').nth(1).click(); assert.match(await menu.innerText(), /csTimer deletes its own times and settings when you import this/); await button(page, 'Back').click(); await menu.locator('.big-choice').nth(1).click();
    const { name, text } = await download(() => button(page, 'Export for csTimer').click()); csFile = text; assert.equal(name, 'CubeForge AB 日本語 1 for csTimer.txt'); await waitFor('the message', async () => (await menu.innerText()).includes('In csTimer, click Export, then Import from file.')); const read = JSON.parse(text); assert.deepEqual(read.session1.map((s: unknown[]) => s[2]), notes); await button(page, 'Done').click();
  });
  await step('PLL and Cross go straight to the spreadsheet', async () => {
    for (const [where, start] of [['PLL', 'CubeForge PLL Session 1.csv'], ['Cross', 'CubeForge X-Cross.csv']]) {
      await trainer(page, where); await solve(page).catch(() => {}); if (where === 'Cross') { await page.keyboard.press('Space'); await page.waitForTimeout(80); await page.keyboard.press('Space'); } await page.locator('button.solve-row').first().waitFor(); await sessionButton(); assert.equal(await button(page, 'Import from csTimer').count(), 0);
      const { name, text } = await download(() => button(page, 'Export session').click()); assert.equal(name, start); await waitFor('the message', async () => /^Saved 1 solve\s/.test(await menu.innerText())); const rows = readCsv(text); assert.deepEqual([rows.length, rows[1][0]], [2, where === 'Cross' ? 'X-Cross' : where]); await button(page, 'Done').click();
    }
  });
  await step('Settings: sessions by page, all ticked, none, and only what csTimer can take', async () => {
    await openData(page); assert.match(await section(page, 'Your solves').innerText(), /7 solves in 3 sessions\./); await button(page, 'Export solves').click();
    assert.deepEqual(await box.locator('.page-sessions > b').allInnerTexts(), ['Solve', 'Cross', 'PLL']); assert.equal(await box.locator('.choose-row[aria-pressed=true]').count(), 3); assert.equal(await box.locator('.primary').innerText(), 'Export 7 solves');
    await button(page, 'Select none').click(); assert.equal(await box.locator('.primary').innerText(), 'Nothing to export'); assert.ok(await box.locator('.primary').isDisabled()); await button(page, 'Select all').click(); await box.locator('.choose-row').nth(1).click(); assert.equal(await box.locator('.primary').innerText(), 'Export 6 solves');
    const { name, text } = await download(() => box.locator('.primary').click()); assert.equal(name, 'CubeForge solves.csv'); await waitFor('the message', async () => flat(await box.innerText()).includes(savedAs(name, isDesktop))); assert.match(await box.innerText(), /Saved 6 solves/); assert.deepEqual(readCsv(text).slice(1).map((r) => r[0]), ['Solve', 'Solve', 'Solve', 'Solve', 'Solve', 'PLL']); await button(page, 'Done').click();
    await button(page, 'Export solves').click(); await box.locator('.segments button').nth(1).click(); assert.deepEqual(await box.locator('.page-sessions > b').allInnerTexts(), ['Solve']); assert.match(await box.innerText(), /csTimer deletes its own times/); const cs = await download(() => box.locator('.primary').click()); assert.equal(cs.name, 'CubeForge for csTimer.txt'); assert.equal(cs.text, csFile, 'the same as from the session menu'); await button(page, 'Done').click();
  });
  await step('the csTimer file is known here already, so nothing comes twice', async () => { await choose(page, 'CubeForge for csTimer.txt', csFile); const row = section(page, 'Import from csTimer').locator('.choose-row'); await row.first().waitFor(); assert.match(await row.innerText(), /A\/B: "日本語" <1>\?\s*Already imported/); await section(page, 'Import from csTimer').getByRole('button', { name: 'Cancel' }).click(); });
  await step('algorithms as .txt, deleted, and added again from that file: exactly the same', async () => {
    const mine = ["y2 L U L' U L U2 L'", "R U R' U' R' F R R U' R' U' R U R' F'", "U R U' R R R", "f R U R' U' f f f", "r U2 R R R U' R U' r'"];
    await button(page, 'Add algorithms').click(); await page.locator('.text-box').fill(mine.join('\n')); await waitFor('them', async () => /^Add \d+ alg/.test(await page.locator('.popup .primary').innerText())); await page.locator('.popup .primary').click(); const added = Number(/\d+/.exec(await section(page, 'Your algorithms').innerText())?.[0]); assert.equal(added, 5); await button(page, 'Done').click();
    const { name, text } = await download(() => button(page, 'Export as .txt').click()); assert.equal(name, 'CubeForge algorithms.txt'); const lines = text.split('\r\n').filter((l) => l && !l.startsWith('#')); assert.equal(lines.length, added); await waitFor('the message', async () => flat(await section(page, 'Your algorithms').innerText()).includes(`Saved 5 algorithms. ${savedAs(name, isDesktop)}`));
    await button(page, 'Add algorithms').click(); await page.locator('.popup input[type=file]').setInputFiles({ name, mimeType: 'text/plain', buffer: Buffer.from(text) }); await waitFor('all known', async () => (await page.locator('.popup').innerText()).includes(`${added} you already have`)); assert.ok(!/\d+ ready|a look/.test(await page.locator('.popup').innerText())); await button(page, 'Cancel').click();
  });
  return did;
}

const backups = (page: Page) => section(page, 'Backups');
export const settled = (page: Page, most = 30_000) => waitFor('it to be done', async () => (await page.locator('.working').count()) === 0, most);
export const listed = async (page: Page) => { await button(page, 'Restore a backup').click(); await settled(page); return backups(page).locator('.choose-row').evaluateAll((all) => all.map((r) => `${r.querySelector('span')!.textContent}: ${r.querySelector('small')!.textContent}`)); };
export async function restoreRow(page: Page, index: number): Promise<void> { await backups(page).locator('.choose-row').nth(index).click(); await settled(page); await backups(page).locator('.primary').click(); await settled(page); }
/** Presses "Save a backup" and waits until it says it's saved. */
export async function saveBackup(page: Page, download: Download, isDesktop: boolean): Promise<Downloaded> {
  const file = await download(() => button(page, 'Save a backup').click()); await waitFor('the message', async () => flat(await backups(page).innerText()).includes(`Backup saved. ${savedAs(file.name, isDesktop)}`)); return file;
}

export async function useBackups(page: Page, download: Download, isDesktop: boolean): Promise<string[]> {
  const { did, step } = steps(page);
  const top = async () => { await page.getByRole('tab', { name: 'General' }).click(); const t = await page.locator('.swatches [aria-pressed=true]').first().getAttribute('title'); await page.getByRole('tab', { name: 'Your data' }).click(); return t; };
  const solves = async () => (await section(page, 'Your solves').locator('p.only').innerText()).split('. ')[0];
  let file!: Downloaded;
  await step('two buttons, and what the website says about its data', async () => { await openData(page); assert.deepEqual(await backups(page).getByRole('button').allInnerTexts(), ['Save a backup', 'Restore a backup']); const text = await section(page, 'Your solves').innerText(); assert.match(text, isDesktop ? /on this computer/ : /in this browser/); assert.equal(/Save a backup now and then/.test(text), !isDesktop); assert.ok(!/can.t read that file/.test(text)); });
  await step('a backup file, next to the daily one', async () => {
    await openPage(page, 'Solve'); await ready(page); await solve(page); await solve(page); await openData(page); file = await saveBackup(page, download, isDesktop); const d = new Date(); const two = (n: number) => String(n).padStart(2, '0'); assert.equal(file.name, `CubeForge backup ${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}.cubeforge`);
    const all = await listed(page); assert.equal(all.length, 1, all.join('\n')); assert.match(all[0], /^Today, \d+:\d\d [AP]M: 0 solves$/); assert.match(await backups(page).innerText(), /Pick a day, or a backup file you saved\./); await button(page, 'Cancel').click();
  });
  await step('restore a file: the question, everything back, and undo', async () => {
    await openPage(page, 'Solve'); await solve(page); await page.locator('.quick').getByRole('button', { name: 'DNF' }).click(); await openPage(page, 'Settings'); await page.getByRole('tab', { name: 'General' }).click(); await page.locator('.settings-list').getByRole('button', { name: 'Blue' }).first().click(); await openData(page);
    await listed(page); await chooseBackup(page, file.name, file.bytes); assert.match(await backups(page).innerText(), new RegExp(`Restore ${file.name.replaceAll('.', '\\.')}\\?\\s+It has 2 solves\\. It replaces everything here, including your settings\\. We'll back up what you have now first, so you can undo this\\.`));
    await button(page, 'Cancel').click(); assert.equal(await solves(), '3 solves in 1 session'); await listed(page); await chooseBackup(page, file.name, file.bytes); await button(page, 'Restore').click(); await settled(page);
    assert.match(await backups(page).innerText(), /Backup restored/); assert.equal(await solves(), '2 solves in 1 session'); assert.equal(await top(), 'White'); await openPage(page, 'Solve'); await ready(page); assert.equal(await count(page), '2 solves'); await openData(page);
    await button(page, 'Undo').click(); await settled(page); assert.match(await backups(page).innerText(), /Everything is back to how it was/); assert.equal(await button(page, 'Undo').count(), 0); assert.equal(await solves(), '3 solves in 1 session'); assert.equal(await top(), 'Blue');
  });
  await step('restore the daily one, and go on from there', async () => {
    const all = await listed(page); const at = all.findIndex((r) => /^Today, \d+:\d\d [AP]M: 0 solves$/.test(r)); assert.ok(at >= 0, all.join('\n')); await backups(page).locator('.choose-row').nth(at).click(); await settled(page); assert.match(await backups(page).innerText(), /Go back to Today, \d+:\d\d [AP]M\?\s+It has 0 solves\. It replaces everything here/); await button(page, 'Restore').click(); await settled(page); assert.match(await solves(), /No solves yet/);
    await openPage(page, 'Solve'); await ready(page); await solve(page); await openData(page); const safe = (await listed(page)).findIndex((r) => / before restoring: 3 solves$/.test(r)); assert.ok(safe >= 0); await restoreRow(page, safe); assert.equal(await top(), 'Blue'); assert.equal(await solves(), '3 solves in 1 session');
  });
  await step('files that are no backup, damaged, cut off or from a newer version: a message, and nothing changes', async () => {
    const damaged = file.bytes.slice(); damaged[damaged.length >> 1] ^= 8;
    for (const [name, bytes, why] of [['holiday.txt', 'Dear diary', 'Backup files end in .cubeforge.'], ['photo.cubeforge', 'PK\u0003\u0004', 'It isn’t a CubeForge backup.'], ['half.cubeforge', file.bytes.slice(0, file.bytes.length / 2), 'It is damaged, or a part of it is missing.'], ['bad.cubeforge', damaged, 'It is damaged, or a part of it is missing.'], ['new.cubeforge', 'CubeForge backup 2\nsomething else', 'It was made by a newer version of CubeForge. Update CubeForge to open it.'], ['empty.cubeforge', '', 'It isn’t a CubeForge backup.']] as const) {
      await listed(page); await chooseBackup(page, name, bytes); assert.equal((await backups(page).innerText()).split(/\n+/).slice(1, 3).join('|'), `CubeForge can't open ${name}|${why} Nothing was changed.`); await button(page, 'Cancel').click();
    }
    assert.equal(await solves(), '3 solves in 1 session');
  });
  await step('and it is still so after opening the app again', async () => { await page.reload(); await page.locator('.case-row').first().waitFor(); await openData(page); assert.equal(await solves(), '3 solves in 1 session'); assert.equal(await top(), 'Blue'); });
  return did;
}
export const readText = (path: string) => readFileSync(path, 'utf8');
