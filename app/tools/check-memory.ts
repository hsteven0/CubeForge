// Plays algorithms for a while in the real app and watches its memory.
// Usage: node tools/check-memory.ts <data folder> <minutes> <result file> [exe]
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { EXE, startApp } from './desktop.ts';

const [folder, minutes, result, exe = EXE] = process.argv.slice(2);
const app = await startApp(folder, exe);
const { page } = app;
const cdp = await page.context().newCDPSession(page);
/** Private memory of the app and all of its web parts, in MB, and how much CPU time they used. */
const measure = () => execFileSync('powershell', ['-NoProfile', '-Command',
  `$all = Get-CimInstance Win32_Process; $ids = @(${app.process.pid}); do { $n = $ids.Count; $ids += $all | ? { $ids -contains $_.ParentProcessId -and $ids -notcontains $_.ProcessId } | % ProcessId } while ($ids.Count -gt $n);`
  + ' $p = Get-Process -Id $ids; "$([math]::Round(($p | measure PrivateMemorySize64 -Sum).Sum / 1MB, 1)) $([math]::Round(($p | measure CPU -Sum).Sum, 2))"',
], { encoding: 'utf8' }).trim().split(' ').map(Number);

const lines = ['minute | app MB | page MB | page parts | algorithms played'];
const start = Date.now();
let played = 0;
async function sample() {
  await cdp.send('HeapProfiler.collectGarbage');
  const { usedSize } = await cdp.send('Runtime.getHeapUsage');
  const { nodes } = await cdp.send('Memory.getDOMCounters');
  lines.push(`${((Date.now() - start) / 60000).toFixed(1)} | ${measure()[0]} | ${(usedSize / 1e6).toFixed(2)} | ${nodes} | ${played}`);
  writeFileSync(result, lines.join('\n'));
}
await page.locator('.speed input').fill('9'); // 4x, so many algorithms fit
let crosses = 0;
/** Plans a few crosses, looks at their solutions, and times two. */
async function useCross() {
  await page.locator('.sidebar button', { hasText: 'Cross' }).click();
  await page.getByRole('tab', { name: 'Planner' }).click();
  const type = ['Cross', 'X-Cross', 'XX-Cross'][crosses % 3];
  await page.locator('.cross-options').getByRole('button', { name: type, exact: true }).click();
  for (let i = 0; i < 5; i++) {
    await page.locator('.plan .button.primary:enabled', { hasText: 'New scramble' }).click();
    await page.getByRole('button', { name: 'Show solution' }).click();
    await page.getByRole('button', { name: 'Next move' }).click();
    crosses++;
  }
  await page.getByRole('tab', { name: 'Trainer' }).click();
  for (let i = 0; i < 2; i++) {
    await page.locator('.scramble .tile').first().waitFor();
    await page.keyboard.down('Space');
    await page.locator('.timer.ready').waitFor();
    await page.keyboard.up('Space');
    for (const wait of [300, 300]) { await page.waitForTimeout(wait); await page.keyboard.press('Space'); }
    await page.locator('.timer.idle').waitFor();
    await page.keyboard.press('Space');
    await page.waitForTimeout(300);
    crosses++;
  }
}
/** Visits another page, and sometimes adds, deletes and lists algorithms, as in normal use. */
async function lookAround() {
  await useCross();
  await page.locator('.sidebar button', { hasText: ['OLL', 'F2L', 'PLL'][played % 3] }).click();
  if (played % 3 === 2) {
    await page.locator('.sidebar button', { hasText: 'Solve' }).click();
    await page.locator('.scramble .tile').first().waitFor();
    for (let i = 0; i < 4; i++) {
      await page.keyboard.down('Space');
      await page.locator('.timer.ready').waitFor();
      await page.keyboard.up('Space');
      await page.waitForTimeout(200);
      await page.keyboard.press('Space');
      await page.locator('.timer.idle').waitFor();
    }
    await page.locator('.sidebar button', { hasText: 'PLL' }).click();
  }
  if (played % 3 === 1) {
    await page.locator('.slots button').nth(played % 4).click();
    await page.getByRole('button', { name: 'Add your own algorithms' }).click();
    await page.fill('.text-box', "R U R' U R U2 R'\n".repeat(60) + "f R U R' U' f'");
    await page.locator('.line').nth(60).waitFor();
    await page.keyboard.press('Escape');
  }
}
await page.waitForTimeout(8000);
const without = measure()[0];
await page.locator('.sidebar button', { hasText: 'Cross' }).click();
await page.locator('.plan p', { hasText: 'Get a scramble' }).waitFor();
await page.waitForTimeout(8000);
lines.push(`before opening Cross ${without} MB, after ${measure()[0]} MB`);
await page.locator('.sidebar button', { hasText: 'OLL' }).click();
await sample();
let next = start + 60_000;
const end = start + Number(minutes) * 60_000;
while (Date.now() < end) {
  if (played % 9 === 8) await lookAround();
  await page.locator('.case-row .open').nth(played % (await page.locator('.case-row').count())).click();
  await page.locator('.icon-button.play').click();
  await page.locator('.icon-button.play', { hasText: 'Play again' }).waitFor({ timeout: 20_000 });
  played++;
  if (played % 5 === 0) {
    await page.getByRole('button', { name: 'View' }).click();
    await page.keyboard.press('Escape');
  }
  if (Date.now() > next) { await sample(); next += 60_000; }
}
await sample();
const [, before] = measure();
await page.waitForTimeout(10_000);
lines.push(`${crosses} crosses`, `CPU used in 10 idle seconds: ${(measure()[1] - before).toFixed(2)} s`);
writeFileSync(result, lines.join('\n'));
await app.close();
