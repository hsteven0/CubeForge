// Replays in the real app for a long time: playing, jumping, stepping, opening other solves, changing pages.
// Usage: node tools/check-replay-long.ts <empty folder> <minutes> <result file> [exe]
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { EXE, startApp } from './desktop.ts';
import { openPage } from './use-own.ts';
import { waitFor } from './use-page.ts';
import { seed } from './use-replay.ts';

const [folder, minutes, result, exe = EXE] = process.argv.slice(2);
await (await startApp(folder, exe)).close();
{ const db = new DatabaseSync(join(folder, 'cubeforge.db')); const all = seed();
  for (const { kind, id, value } of Object.values(all.records)) db.prepare('INSERT INTO records (kind, id, value) VALUES (?, ?, ?)').run(kind, id, JSON.stringify(value));
  for (const [id, value] of Object.entries(all.recordings)) db.prepare('INSERT INTO recordings (id, value) VALUES (?, ?)').run(id, JSON.stringify(value));
  db.close(); }
const app = await startApp(folder, exe);
const { page } = app; page.setDefaultTimeout(8000);
const cdp = await page.context().newCDPSession(page);
const measure = () => execFileSync('powershell', ['-NoProfile', '-Command',
  `$all = Get-CimInstance Win32_Process; $ids = @(${app.process.pid}); do { $n = $ids.Count; $ids += $all | ? { $ids -contains $_.ParentProcessId -and $ids -notcontains $_.ProcessId } | % ProcessId } while ($ids.Count -gt $n);`
  + ' $p = Get-Process -Id $ids; "$([math]::Round(($p | measure PrivateMemorySize64 -Sum).Sum / 1MB, 1)) $([math]::Round(($p | measure CPU -Sum).Sum, 2))"',
], { encoding: 'utf8' }).trim().split(' ').map(Number);
const lines = ['minute | app MB | page MB | page parts | replays | processor, % of one thread'];
const start = Date.now(); let replays = 0; let [, cpu] = measure(); let cpuAt = Date.now();
async function sample(): Promise<void> {
  await cdp.send('HeapProfiler.collectGarbage');
  const { usedSize } = await cdp.send('Runtime.getHeapUsage'); const { nodes } = await cdp.send('Memory.getDOMCounters'); const [mb, used] = measure();
  lines.push(`${((Date.now() - start) / 60000).toFixed(1)} | ${mb} | ${(usedSize / 1e6).toFixed(2)} | ${nodes} | ${replays} | ${((used - cpu) / ((Date.now() - cpuAt) / 1000) * 100).toFixed(1)}`); writeFileSync(result, lines.join('\n')); [cpu, cpuAt] = [used, Date.now()];
}
const button = (name: string) => page.getByRole('button', { name, exact: true });
const numbers = [306, 302, 305, 42];
let next = start + 60_000;
await openPage(page, 'Solve'); await page.locator('button.solve-row').first().waitFor(); await page.getByRole('button', { name: /^Show all/ }).click(); await sample();
page.on('pageerror', (e) => lines.push(`PAGE ERROR ${e}`));
try {
while (Date.now() < start + Number(minutes) * 60_000) {
  // Only the rows in sight are on the page.
  await page.locator('.session').evaluate((b, old) => { b.scrollTop = old ? b.scrollHeight - 1700 : 0; }, numbers[replays % 4] === 42); await page.waitForTimeout(150);
  await page.locator('button.solve-row', { has: page.locator(`span:text-is("${numbers[replays % 4]}")`) }).first().click(); await button('Breakdown and replay').click(); await page.locator('.replay').waitFor();
  await page.locator('.speed input').fill(String([9, 6, 3][replays % 3])); await button('Play').click(); await page.waitForTimeout(3000);
  await page.locator('.step:enabled').nth(replays % 3).click(); await page.waitForTimeout(1000); await page.keyboard.press('ArrowRight'); await page.waitForTimeout(600);
  await page.locator('.speed input').fill('9'); await page.locator('.step:enabled').last().click(); if (await button('Play').count()) await button('Play').click(); await waitFor('the end', async () => (await button('Play again').count()) === 1, 40_000);
  await button('Back to solving').click(); replays++;
  if (replays % 6 === 0) { for (const name of ['OLL', 'Cross', 'Solve']) { await openPage(page, name); await page.waitForTimeout(300); } await page.getByRole('button', { name: /^Show all/ }).click(); }
  if (Date.now() > next) { await sample(); next += 60_000; }
}
} catch (e) { lines.push(`STOPPED after ${replays}: ${String(e).slice(0, 300)}`, (await page.locator('body').innerText()).slice(0, 600)); writeFileSync(result, lines.join('\n')); await page.screenshot({ path: `${result}.png` }); await app.close(); process.exit(1); }
await sample(); const [, before] = measure(); await page.waitForTimeout(10_000); lines.push(`processor in 10 idle seconds: ${(measure()[1] - before).toFixed(2)} s`); writeFileSync(result, lines.join('\n'));
await app.close(); process.exit(0);
