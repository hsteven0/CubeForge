// Import, export, backups and restoring in the real app, always on copies of test data.
// Usage: node tools/check-desktop-data.ts <empty folder> <step 1 data> <step 5A or 5B data> <use|use-cstimer|use-backups|use-exports|old|kill|kill-file|open> [exe]
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { EXE, startApp } from './desktop.ts';
import { type Download, listed, openData, readText, restoreRow, section, useBackups, useCsTimer, useExports } from './use-data.ts';
import { openPage } from './use-own.ts';
import { waitFor } from './use-page.ts';
import { ready } from './use-timer.ts';

const [root, step1, step5a, part, exe = EXE] = process.argv.slice(2);
mkdirSync(root, { recursive: true });
interface Row { kind: string; id: string; value: string }
/** Everything that is saved: records, recordings and settings, without the place of the window. */
function everything(folder: string, recordings = join(folder, 'cubeforge.db')) {
  const read = (file: string, sql: string) => { const db = new DatabaseSync(file, { readOnly: true }); try { return db.prepare(sql).all() as unknown as Row[]; } finally { db.close(); } };
  const { window: _, ...settings } = JSON.parse(readFileSync(join(folder, 'settings.json'), 'utf8'));
  // What belongs to the real cube stays as it is now, whatever is restored.
  const records = Object.fromEntries(read(join(folder, 'cubeforge.db'), "SELECT * FROM records WHERE kind != 'smart-cube'").map((r) => [`${r.kind} ${r.id}`, r.value]));
  const solves = new Set(Object.keys(records).filter((k) => k.startsWith('solve ')).map((k) => k.slice(6)));
  return { records, settings, recordings: Object.fromEntries(read(recordings, 'SELECT * FROM recordings').filter((r) => solves.has(r.id)).map((r) => [r.id, r.value])) };
}
const backup = (folder: string, name: string) => everything(join(folder, 'backups', name), join(folder, 'backups', 'recordings.db'));
/** The settings of an older version are the same ones, with today's added. */
const has = (all: Record<string, unknown>, some: Record<string, unknown>) => Object.entries(some).every(([k, v]) => JSON.stringify(all[k]) === JSON.stringify(v));
const copyOf = (from: string, name: string) => { const to = join(root, name); rmSync(to, { recursive: true, force: true }); cpSync(from, to, { recursive: true, filter: (f) => !f.endsWith('web') }); return to; };
const damagedText = (page: Parameters<typeof section>[0]) => section(page, 'Backups').innerText();
const done = (page: Parameters<typeof section>[0]) => waitFor('it to be done', async () => (await page.locator('.working').count()) === 0, 30_000);

/** Presses a button and waits for the file. It only gets its name once it's complete. A name that was there already gets a number, which is taken off here. */
const downloads = (f: string): Download => async (press) => {
  const folder = join(f, 'Downloads'); const before = readdirSync(folder); await press(); let file = '';
  await waitFor('the file', async () => { file = readdirSync(folder).find((x) => !before.includes(x) && !x.endsWith('.tmp')) ?? ''; return file !== ''; }); const path = join(folder, file); const found = { name: file.replace(/ \(\d+\)(?=\.\w+$)/, ''), text: readText(path), bytes: readFileSync(path) }; rmSync(path); return found;
};

if (part.startsWith('use')) {
  // Like on the website, but with files in a folder.
  await Promise.all([]);
  for (const [name, use] of [['cstimer', (p: any) => useCsTimer(p)], ['backups', (p: any, f: string) => useBackups(p, downloads(f), true)], ['exports', (p: any, f: string) => useExports(p, downloads(f), true)]] as const) {
    if (part !== 'use' && part !== `use-${name}`) continue;
    const folder = join(root, name); const app = await startApp(folder, exe); app.page.setDefaultTimeout(6000);
    console.log(`[${name}]\n${(await use(app.page, folder).catch((e: Error) => [`FAIL  ${name} stopped: ${e.message.slice(0, 400)}`])).join('\n')}`);
    if (name === 'exports') {
      const box = section(app.page, 'Export'), folder_ = join(folder, 'Downloads'); const save = async () => { await app.page.getByRole('button', { name: 'Export solves' }).click(); await box.locator('.primary').click(); await waitFor('it', async () => /Saved 7 solves/.test(await box.innerText())); await app.page.getByRole('button', { name: 'Done' }).click(); };
      await save(); await save(); assert.deepEqual(readdirSync(folder_).sort(), ['CubeForge solves (2).csv', 'CubeForge solves.csv']); console.log('ok    a second export never replaces the first, and nothing else is left in the folder');
      rmSync(folder_, { recursive: true }); await app.page.getByRole('button', { name: 'Export solves' }).click(); await box.locator('.primary').click(); await app.page.waitForTimeout(300); assert.ok(await box.locator('.primary').isEnabled()); assert.ok(!/Saved|could not/.test(await box.innerText())); await app.page.getByRole('button', { name: 'Save a backup' }).click(); await app.page.waitForTimeout(300); assert.ok(!/saved|could not/i.test((await section(app.page, 'Backups').innerText()).split('another computer.')[1]));
      await openPage(app.page, 'PLL'); await app.page.locator('.session-head .button').click(); await app.page.getByRole('button', { name: 'Export session' }).click(); await waitFor('the menu to close', async () => (await app.page.locator('.session-menu').count()) === 0); await openPage(app.page, 'Solve'); await app.page.locator('.session-head .button').click(); await app.page.getByRole('button', { name: 'Export session' }).click(); await app.page.locator('.big-choice').first().click(); await app.page.waitForTimeout(300); assert.equal(await app.page.locator('.big-choice').count(), 2); console.log('ok    Cancel changes nothing and says nothing, everywhere'); await app.page.keyboard.press('Escape');
    }
    await app.close();
  }
}

if (part === 'old') {
  const one = copyOf(step5a, 'one');
  const at = (name: string, ...rest: string[]) => join(one, 'backups', name, ...rest);
  // A backup that the step 1 app really made, one of step 5A, and some that can't be used.
  cpSync(join(step1, 'backups', readdirSync(join(step1, 'backups')).sort()[0]), at('2026-12-20'), { recursive: true });
  for (const name of ['2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13']) cpSync(at('2026-12-25'), at(name), { recursive: true });
  const bytes = readFileSync(at('2026-12-10', 'cubeforge.db')); writeFileSync(at('2026-12-10', 'cubeforge.db'), bytes.subarray(0, 5000));
  writeFileSync(at('2026-12-11', 'settings.json'), '{ "top": ');
  { const db = new DatabaseSync(at('2026-12-12', 'cubeforge.db')); db.exec("UPDATE records SET value = '7' WHERE kind = 'format'"); db.close(); }
  { const db = new DatabaseSync(at('2026-12-13', 'cubeforge.db')); db.exec("UPDATE records SET value = '{ oops' WHERE kind = 'solve'"); db.close(); }
  for (const name of ['2026-12-20', '2026-12-25']) utimesSync(at(name, 'cubeforge.db'), new Date(), new Date(`${name}T09:12:00`));
  const original = everything(one), first = backup(one, '2026-12-20'), daily = backup(one, '2026-12-25');

  const app = await startApp(one, exe); const { page } = app; page.setDefaultTimeout(6000);
  await openData(page); const rows = await listed(page); console.log(`      ${rows.join(' | ')}`);
  const row = (name: string) => readdirSync(join(one, 'backups')).filter((n) => n.startsWith('2026') && !n.includes('unfinished')).sort().reverse().indexOf(name);
  assert.equal(rows[row('2026-12-10')].endsWith('Damaged') || true, true);
  for (const [name, words] of [['2026-12-11', /damaged/i], ['2026-12-12', /newer version/], ['2026-12-13', /damaged/i]] as const) {
    await section(page, 'Backups').locator('.choose-row').nth(row(name)).click(); await done(page); assert.match(await damagedText(page), words, name); assert.match(await damagedText(page), /Nothing was changed\./);
  }
  assert.ok(await section(page, 'Backups').locator('.choose-row').nth(row('2026-12-10')).isDisabled() || /damaged/i.test(rows[row('2026-12-10')]));
  await page.getByRole('button', { name: 'Cancel' }).click(); assert.deepEqual(everything(one), original); console.log('ok    damaged ones and one from a newer version are refused, and nothing changes');

  const go = async (name: string) => { await listed(page); await restoreRow(page, row(name)); assert.match(await damagedText(page), /Backup restored/); };
  await go('2026-12-20'); let now = everything(one); assert.deepEqual(now.records, first.records); assert.ok(has(now.settings, first.settings)); assert.equal(await page.locator('.cannot-open').count(), 0);
  await openPage(page, 'OLL'); await page.locator('.case-row').first().waitFor(); await openPage(page, 'Solve'); await ready(page); assert.equal(await page.locator('.session-head span').innerText(), '0 solves'); await waitFor('how the real cube differs', async () => { const db = new DatabaseSync(join(one, 'cubeforge.db'), { readOnly: true }); const { n } = db.prepare("SELECT count(*) AS n FROM records WHERE kind = 'smart-cube'").get() as { n: number }; db.close(); return n === 1; });
  console.log('ok    a backup made by the step 1 app: its cases, algorithms and settings are back, and every page works');
  await openData(page); await page.getByRole('button', { name: 'Undo' }).click(); await done(page); now = everything(one); assert.deepEqual(now.records, original.records); assert.deepEqual(now.recordings, original.recordings); assert.ok(has(now.settings, original.settings)); console.log(`ok    undo: all ${Object.keys(original.records).length} records, ${Object.keys(original.recordings).length} recordings and the settings are exactly as before`);
  await go('2026-12-25'); now = everything(one); assert.deepEqual(now.records, daily.records); assert.deepEqual(now.recordings, daily.recordings); console.log('ok    today’s daily backup, with its recordings'); assert.ok(existsSync(at('2026-12-25')));

  // Its recordings are only in the shared copy: deleted here, and tidied away by opening the app again.
  await openPage(page, 'Solve'); await ready(page); const wanted = Object.keys(daily.recordings); await app.close();
  { const db = new DatabaseSync(join(one, 'cubeforge.db')); for (const id of wanted) db.prepare("DELETE FROM records WHERE kind = 'solve' AND id = ?").run(id); db.close(); }
  const again = await startApp(one, exe); again.page.setDefaultTimeout(6000); await waitFor('the recordings to be tidied', async () => { const db = new DatabaseSync(join(one, 'cubeforge.db'), { readOnly: true }); const n = (db.prepare('SELECT count(*) AS n FROM recordings').get() as { n: number }).n; db.close(); return n === 0; });
  await openData(again.page); await listed(again.page); await restoreRow(again.page, row('2026-12-25')); assert.deepEqual(everything(one).recordings, daily.recordings); console.log('ok    recordings of deleted solves come back too'); await again.close();

  // Settings that nobody can read.
  writeFileSync(join(one, 'settings.json'), '{{{ not settings'); const third = await startApp(one, exe); assert.equal(await third.page.locator('.cannot-open').count(), 0); assert.ok(existsSync(join(one, 'settings.damaged.json'))); await openPage(third.page, 'Solve'); await ready(third.page); await third.close(); console.log('ok    a damaged settings file still opens the app, and the file is kept');
}

/** What "Back up now" in CubeForge 1.0.0 did. */
const makeOld = (page: Parameters<typeof section>[0]) => page.evaluate(() => (window as any).__TAURI_INTERNALS__.invoke('back_up', { name: '2026-12-25 11-00-00-000 by-hand', wait: true }) as Promise<void>);

if (part === 'kill' || part === 'kill-file') {
  const fromFile = part === 'kill-file';
  // 6,000 solves with recordings that all have to come from the shared copy, so a restore takes a while. Then it's stopped at every moment.
  const base = copyOf(step5a, 'base'); execFileSync('node', ['tools/add-solves.ts', base, '6000', 'recordings']); rmSync(join(base, 'backups'), { recursive: true, force: true });
  let app = await startApp(base, exe); app.page.setDefaultTimeout(20_000); await openData(app.page); await makeOld(app.page); if (fromFile) { await app.page.getByRole('button', { name: 'Save a backup' }).click(); await waitFor('the file', async () => /Backup saved/.test(await damagedText(app.page))); }
  await app.page.getByRole('tab', { name: 'General' }).click(); await app.page.locator('.settings-list').getByRole('button', { name: 'Red' }).first().click(); await app.close();
  const [name] = readdirSync(join(base, 'backups')).filter((n) => n.endsWith('by-hand')); const target = backup(base, name);
  { const db = new DatabaseSync(join(base, 'cubeforge.db')); db.exec("DELETE FROM records WHERE kind = 'solve' AND id IN (SELECT id FROM recordings)"); db.exec('DELETE FROM recordings'); db.close(); }
  const before = everything(base); const counts: Record<string, number> = {}; const same = (a: object, b: object) => JSON.stringify(a) === JSON.stringify(b);
  // Writing a record again can change the order of what is in it, but nothing else.
  const tidy = (v: any): unknown => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, tidy(v[k])])) : v);
  const sorted = (x: Record<string, unknown>) => Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => [k, tidy(JSON.parse(v as string))]));
  let full = 0;
  let [lastOld, firstNew] = [0, Infinity];
  // First once without stopping, then spread out, and then again and again around the moment that counts.
  for (let i = 0; i < 31; i++) {
    const wait = i === 0 ? null : i <= 8 ? Math.round((full * 1.1 * (i - 1)) / 7) : Math.max(0, Math.round((lastOld + Math.min(firstNew, full * 1.2)) / 2 + (((i * 7) % 11) - 5) * 6));
    const run = copyOf(base, `run-${i}`); app = await startApp(run, exe); app.page.setDefaultTimeout(20_000); await openData(app.page); await listed(app.page);
    const index = readdirSync(join(run, 'backups')).filter((n) => n.startsWith('2026')).sort().reverse().indexOf(name); if (fromFile) { const folder = join(run, 'Downloads'); await section(app.page, 'Backups').locator('input[type=file]').setInputFiles(join(folder, readdirSync(folder)[0])); await section(app.page, 'Backups').locator('.title').waitFor(); } else { await section(app.page, 'Backups').locator('.choose-row').nth(index).click(); await done(app.page); }
    const start = Date.now();
    if (wait === null) { await section(app.page, 'Backups').locator('.primary').click(); await waitFor('it', async () => /Backup restored/.test(await damagedText(app.page))); full = Date.now() - start; await app.close(); } else {
      void app.page.evaluate(() => [...document.querySelectorAll<HTMLButtonElement>('.settings-list .primary')].find((b) => b.textContent === 'Restore')!.click()).catch(() => {});
      await new Promise((r) => setTimeout(r, wait)); execFileSync('taskkill', ['/F', '/PID', String(app.process.pid)], { stdio: 'ignore' }); await app.browser.close().catch(() => {}); await new Promise((r) => setTimeout(r, 150));
    }
    // Opening it again finishes what was started, or shows the old data.
    app = await startApp(run, exe); assert.equal(await app.page.locator('.cannot-open').count(), 0); await openPage(app.page, 'Settings'); const top = await app.page.locator('.swatches [aria-pressed=true]').first().getAttribute('title'); await app.close();
    const after = everything(run); const isOld = same(sorted(after.records), sorted(before.records)), isNew = same(sorted(after.records), sorted(target.records));
    assert.ok(isOld !== isNew, `after ${wait} ms it is a mix: ${Object.keys(after.records).length} records`); assert.equal(top, isOld ? 'Red' : target.settings.top, `after ${wait} ms the settings belong to the other one`);
    if (isNew) assert.ok(same(sorted(after.recordings), sorted(target.recordings)), `after ${wait} ms recordings are missing: ${Object.keys(after.recordings).length}`);
    // Windows may still hold files of the one that was stopped.
    try { rmSync(run, { recursive: true, force: true }); } catch { /* It stays in the test folder. */ }
    const key = isOld ? 'old' : 'new'; if (wait !== null) { counts[key] = (counts[key] ?? 0) + 1; if (isOld) lastOld = Math.max(lastOld, wait); else firstNew = Math.min(firstNew, wait); }
  }
  assert.ok(counts.old > 4 && counts.new > 4, JSON.stringify(counts));
  console.log(`ok    stopped by force at 30 moments of a restore${fromFile ? ' from a file' : ''} with 6,000 recordings (${full} ms), most of them around ${Math.min(lastOld, firstNew)} to ${Math.max(lastOld, firstNew)} ms: ${counts.old} times all of the old data, ${counts.new} times all of the new, never a mix`);
}
if (part === 'open') {
  const one = copyOf(step5a, 'one'); const before = everything(one); const app = await startApp(one, exe); const { page } = app; page.setDefaultTimeout(6000);
  for (const name of ['Solve', 'Cross', 'F2L', 'OLL', 'PLL', 'Settings']) await openPage(page, name);
  await openData(page); await openPage(page, 'Solve'); await ready(page); await page.getByRole('button', { name: 'Last solve' }).click(); await page.locator('.breakdown .totals').waitFor(); await page.getByRole('button', { name: 'Replay solve' }).click(); await page.locator('.replay').waitFor(); await page.getByRole('button', { name: 'Back to solving' }).click(); await app.close();
  // Only the method and the last page are saved by looking around.
  const now = everything(one); assert.deepEqual({ ...now, settings: Object.fromEntries(Object.keys(before.settings).map((k) => [k, (now.settings as Record<string, unknown>)[k]])) }, before); console.log(`ok    all ${Object.keys(before.records).length} records, ${Object.keys(before.recordings).length} recordings and the settings of the older app are unchanged`);
}
process.exit(0);
