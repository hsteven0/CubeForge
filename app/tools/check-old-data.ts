// Lets the finished app of every earlier step make its own data, and opens it with the newest one. Usage: node tools/check-old-data.ts <empty folder> <name=exe>...
import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs'; import { join } from 'node:path'; import { DatabaseSync } from 'node:sqlite'; import type { Page } from 'playwright-core';
import { EXE, setWindow } from './desktop.ts'; import { safeStart } from './safe-start.ts';
const [root, ...steps] = process.argv.slice(2);
const rows = (folder: string) => { const db = new DatabaseSync(join(folder, 'cubeforge.db'), { readOnly: true }); const all = db.prepare('SELECT kind, id, value FROM records ORDER BY kind, id').all() as { kind: string; id: string; value: string }[]; db.close(); return all; };
const settings = (folder: string) => JSON.parse(readFileSync(join(folder, 'settings.json'), 'utf8')); const go = (p: Page, name: string) => p.locator('.sidebar button', { hasText: name }).first().click();
for (const step of steps) {
  const [name, exe] = step.split('='); const folder = join(root, name); setWindow(folder, 1100, 700);
  try {
    let app = await safeStart(folder, exe); let { page } = app; page.setDefaultTimeout(8000); await go(page, 'OLL'); await page.locator('.case-row .known').nth(2).click(); await page.locator('.case-row .known').nth(5).click(); let solves = 0;
    await go(page, 'Solve'); await page.waitForTimeout(400); if (await page.locator('.timer').count()) { for (let i = 0; i < 2; i++) { await page.locator('.scramble .tile').first().waitFor(); await page.keyboard.down('Space'); await page.waitForTimeout(700); await page.keyboard.up('Space'); await page.waitForTimeout(500); await page.keyboard.press('Space'); await page.waitForTimeout(500); } solves = 2; }
    await page.waitForTimeout(400); await app.close(); const [before, set] = [rows(folder), settings(folder)]; assert.ok(before.length >= 2 + solves, `${before.length} records`);
    app = await safeStart(folder, EXE); page = app.page; page.setDefaultTimeout(8000); await go(page, 'OLL'); await page.locator('.case-row').first().waitFor(); assert.equal(await page.locator('.case-row .known[aria-pressed=true]').count(), 2); await go(page, 'Solve'); await page.locator('.scramble .tile').first().waitFor(); assert.match(await page.locator('.session-head').innerText(), solves ? /2 solves/ : /0 solves|No solves|Session 1/); assert.equal(await page.locator('.notice, .cannot-open').count(), 0); await app.close();
    const after = new Map(rows(folder).map((r) => [`${r.kind} ${r.id}`, r.value])); for (const r of before) assert.equal(after.get(`${r.kind} ${r.id}`), r.value, `${r.kind} ${r.id}`); const now = settings(folder); for (const k of Object.keys(set)) if (k !== 'window') assert.deepEqual(now[k], set[k], k);
    console.log(`ok    ${name}: ${before.length} records and ${Object.keys(set).length} settings, all there in the newest version`);
  } catch (e) { console.log(`FAIL  ${name}: ${String(e).slice(0, 400)}`); }
}
process.exit();
