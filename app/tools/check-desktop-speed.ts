// The new settings of step 8E in the real app: a speed from before, 1.0.0 on the same data in between, and back.
// Usage: node tools/check-desktop-speed.ts <empty folder> <older CubeForge.exe>
import assert from 'node:assert/strict'; import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'; import { join } from 'node:path'; import type { Page } from 'playwright-core';
import { setWindow, startApp } from './desktop.ts'; import { openPage } from './use-own.ts'; 
const [data, older] = process.argv.slice(2); mkdirSync(data, { recursive: true }); const file = join(data, 'settings.json'); const settings = () => JSON.parse(readFileSync(file, 'utf8')); const label = (p: Page) => p.locator('.speed b').innerText();
const done = (what: string) => console.log(`ok    ${what}`);
// What 1.0.0 saved, and the step with the closest label.
for (const [before, now] of [[60, '0.75×'], [260, '1×'], [333, '1.25×'], [460, '2×'], [560, '4×'], [612, '6×'], [640, 'Instant']] as const) { setWindow(data, 1100, 700); writeFileSync(file, JSON.stringify({ ...settings(), speed: before })); const app = await startApp(data); await openPage(app.page, 'OLL'); assert.equal(await label(app.page), now, String(before)); await app.close(); assert.equal(settings().speed, before, 'nothing is changed by opening it'); }
done('a speed from before gets the step with the closest label, and Instant stays Instant');
for (const [step, mine, theirs, after] of [[0, '0.25×', /^0\.7×$/, '0.75×'], [1, '0.5×', /^0\.7×$/, '0.75×'], [5, '1.5×', /^1\.5×$/, '1.5×'], [11, 'Instant', /^Instant$/, 'Instant']] as const) {
  let app = await startApp(data); await openPage(app.page, 'OLL'); await app.page.locator('.speed input').fill(String(step)); assert.equal(await label(app.page), mine); await openPage(app.page, 'F2L'); await app.page.getByRole('button', { name: 'View', exact: true }).click(); const toggle = app.page.getByRole('switch', { name: 'Highlight pieces' }); if ((await toggle.getAttribute('aria-checked')) === 'true') await toggle.click(); await app.page.waitForTimeout(400); await app.close(); const kept = settings(); assert.equal(kept.highlight, false);
  app = await startApp(data, older); await openPage(app.page, 'OLL'); assert.match(await label(app.page), theirs); await app.close(); assert.deepEqual({ ...settings(), window: 0 }, { ...kept, window: 0 });
  app = await startApp(data); await openPage(app.page, 'OLL'); assert.equal(await label(app.page), mine, 'after 1.0.0 only opened it'); await app.close();
  app = await startApp(data, older); await openPage(app.page, 'Settings'); const below = app.page.getByRole('button', { name: 'Below the cube', exact: true }), above = app.page.getByRole('button', { name: 'Above the cube', exact: true }); await ((await below.getAttribute('aria-pressed')) === 'true' ? above : below).click(); await app.page.waitForTimeout(400); await app.close();
  app = await startApp(data); await openPage(app.page, 'OLL'); assert.equal(await label(app.page), after, 'after changing a setting in 1.0.0'); await app.close();
  done(`${mine}: 1.0.0 opens it as ${theirs.source.replace(/[\\^$]/g, '')} and changes nothing. Back here it's ${mine}, and after changing a setting there ${after}`);
}
process.exit();
