// Takes the pictures for README.md in the real app, at twice the size so they stay sharp. All times are made up.
// Usage: node tools/readme-pictures.ts <empty data folder> <folder for the pictures> [exe]
import { readFileSync, writeFileSync } from 'node:fs'; import { join } from 'node:path'; import { DatabaseSync } from 'node:sqlite'; import type { Page } from 'playwright-core';
import { setWindow } from './desktop.ts'; import { sampleRecording, timeOf } from './sample-solve.ts'; import { safeStart } from './safe-start.ts'; import { records as crossRecords } from './scenes-step-4.ts'; import { records as solveRecords } from './scenes-step-3.ts'; import { openPage } from './use-own.ts'; import { knowLikeMockup } from './use-page.ts'; import { ready } from './use-timer.ts';
const [data, out, exe] = process.argv.slice(2); const [W, H] = [1100, 700]; const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true });
const { EXE } = await import('./desktop.ts'); setWindow(data, W, H); await (await safeStart(data, exe ?? EXE)).close();
const db = new DatabaseSync(join(data, 'cubeforge.db')); for (const [kind, id, value] of [...solveRecords(), ...crossRecords(), ['solve', 'solve-99', { session: 'solve-sample', at: Date.now() - 60_000, time: timeOf('normal'), penalty: '', note: '', scramble: 'R U F', recording: 'complete' }]] as [string, string, unknown][]) db.prepare('INSERT OR REPLACE INTO records (kind, id, value) VALUES (?, ?, ?)').run(kind, id, JSON.stringify(value));
db.prepare('INSERT INTO recordings (id, value) VALUES (?, ?)').run('solve-99', JSON.stringify(await sampleRecording())); db.close();
const file = join(data, 'settings.json'); const shoot = async (settings: object, work: (p: Page, shot: (name: string) => Promise<void>) => Promise<void>) => {
  writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, 'utf8')), ...settings })); const app = await safeStart(data, exe ?? EXE); const { page } = app; page.setDefaultTimeout(8000); const cdp = await page.context().newCDPSession(page); await cdp.send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 2, mobile: false }); await knowLikeMockup(page);
  await work(page, async (name) => { await page.mouse.move(400, 20); await page.evaluate(() => (document.activeElement as HTMLElement)?.blur()); await page.waitForTimeout(700); const { data: png } = await cdp.send('Page.captureScreenshot', { format: 'png' }); writeFileSync(join(out, `${name}.png`), Buffer.from(png, 'base64')); console.log(`ok    ${name}`); }); await app.close();
};
await shoot({ theme: 'dark', accent: 'neon-green', cubeStyle: 'glossy' }, async (p, shot) => {
  await openPage(p, 'Solve'); await ready(p); await shot('solve');
  await button(p, 'Last solve').click(); await p.locator('.step').nth(2).click(); await p.locator('.replay').waitFor(); for (let i = 0; i < 2; i++) { await p.keyboard.press('ArrowRight'); await p.waitForTimeout(700); } await shot('replay'); await button(p, 'Back to solving').click();
  await openPage(p, 'Cross'); await p.getByRole('tab', { name: 'Planner' }).click(); await button(p, 'New scramble').click(); await ready(p); await button(p, 'Show solution').click(); for (let i = 0; i < 3; i++) { await p.keyboard.press('ArrowRight'); await p.waitForTimeout(750); } await shot('cross');
  await openPage(p, 'Settings'); await p.getByRole('tab', { name: 'Appearance' }).click(); await button(p, 'See all 16 styles').click(); await shot('styles');
});
await shoot({ theme: 'light', accent: 'sky', cubeStyle: 'black' }, async (p, shot) => { await openPage(p, 'OLL'); await p.locator('.case-row .open').nth(6).click(); for (let i = 0; i < 4; i++) { await p.keyboard.press('ArrowRight'); await p.waitForTimeout(750); } await shot('algorithms'); });
process.exit();
