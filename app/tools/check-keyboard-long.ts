// Typed solves, settings, exports, imports and restores in the real app for a long time.
// Usage: node tools/check-keyboard-long.ts <empty folder> <minutes> <result file> [exe]
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { GOALS } from '../src/smart/goals.ts';
import { seededRandom } from '../test/fake-cube.ts';
import { EXE, startApp } from './desktop.ts';
import { choose, csTimerFile, openData, section } from './use-data.ts';
import { said, solveTyped, switchOn } from './use-keyboard.ts';
import { openPage } from './use-own.ts';
import { waitFor } from './use-page.ts';
import { ready, trainer } from './use-timer.ts';

const [folder, minutes, result, exe = EXE] = process.argv.slice(2);
const app = await startApp(folder, exe); const { page } = app; page.setDefaultTimeout(8000);
const cdp = await page.context().newCDPSession(page);
const measure = () => execFileSync('powershell', ['-NoProfile', '-Command',
  `$all = Get-CimInstance Win32_Process; $ids = @(${app.process.pid}); do { $n = $ids.Count; $ids += $all | ? { $ids -contains $_.ParentProcessId -and $ids -notcontains $_.ProcessId } | % ProcessId } while ($ids.Count -gt $n);`
  + ' $p = Get-Process -Id $ids; "$([math]::Round(($p | measure PrivateMemorySize64 -Sum).Sum / 1MB, 1)) $([math]::Round(($p | measure CPU -Sum).Sum, 2))"',
], { encoding: 'utf8' }).trim().split(' ').map(Number);
const lines = ['minute | app MB | page MB | page parts | typed solves | restores']; const write = () => writeFileSync(result, lines.join('\n'));
const start = Date.now(); let solves = 0, restores = 0, round = 0; const random = seededRandom(8);
async function sample(): Promise<void> {
  await cdp.send('HeapProfiler.collectGarbage'); const { usedSize } = await cdp.send('Runtime.getHeapUsage'); const { nodes } = await cdp.send('Memory.getDOMCounters');
  lines.push(`${((Date.now() - start) / 60000).toFixed(1)} | ${measure()[0]} | ${(usedSize / 1e6).toFixed(2)} | ${nodes} | ${solves} | ${restores}`); write();
}
const button = (name: string) => page.getByRole('button', { name, exact: true }); const done = () => waitFor('it to be done', async () => (await page.locator('.working').count()) === 0, 30_000);
page.on('pageerror', (e) => { lines.push(`PAGE ERROR ${e}`); write(); });
try {
  await openPage(page, 'OLL'); await switchOn(page); await sample(); let next = start + 60_000;
  while (Date.now() < start + Number(minutes) * 60_000) {
    for (const [name, goal] of [['Solve', GOALS.solve], ['F2L', GOALS.f2l], ['OLL', GOALS.oll], ['PLL', GOALS.pll]] as const) {
      if (name === 'Solve') { await openPage(page, name); await ready(page); } else await trainer(page, name);
      for (let i = 0; i < 2; i++) { await waitFor('a scramble', async () => (await page.locator('.scramble .tile').count()) > 0 && (await said(page)) !== 'Solved'); await solveTyped(page, goal, random); await waitFor('the next', async () => (await said(page)) !== 'Solved'); solves++; }
      if (name !== 'Solve') { await page.getByRole('tab', { name: 'Algorithm' }).click(); for (const k of ['KeyI', 'KeyJ', 'KeyX', 'Backspace', 'Enter']) await page.keyboard.press(k); }
    }
    const b = (await page.locator('.key-guide').boundingBox())!; await page.mouse.move(b.x + 40, b.y + 18); await page.mouse.down(); for (let i = 0; i < 20; i++) await page.mouse.move(b.x + 40 - i * 12 * (round % 2 ? -1 : 1), b.y + 18 - i * 6); await page.mouse.up(); await page.locator('.key-guide').getByRole('button', { name: 'Reset' }).click();
    await openPage(page, 'Settings'); await page.getByRole('tab', { name: 'Keyboard' }).click(); await page.getByRole('button', { name: /^Key for U, now/ }).click(); await page.keyboard.press('Digit1'); await button('Reset all keys').click();
    await openData(page); if (round % 4 === 0) { await choose(page, 'a.txt', csTimerFile([['Imported', 500]], round + 1)); await page.locator('.choose-row').first().waitFor(); await page.locator('.settings-list .primary').first().click(); await waitFor('it', async () => (await page.locator('.settings-list').innerText()).includes('Added 500')); }
    await button('Export solves').click(); await section(page, 'Export').locator('.primary').click(); await waitFor('the file', async () => (await section(page, 'Export').innerText()).includes('Saved')); await button('Save a backup').click(); await waitFor('the backup', async () => (await section(page, 'Backups').innerText()).includes('Backup saved')); await button('Restore a backup').click(); await done(); await section(page, 'Backups').locator('.choose-row').first().click(); await done(); await section(page, 'Backups').locator('.primary').click(); await done(); await button('Undo').click(); await done(); restores += 2;
    round++; if (Date.now() > next) { await sample(); next += 60_000; }
  }
  await sample(); await openPage(page, 'Solve'); await page.waitForTimeout(2000); const [, before] = measure(); await page.waitForTimeout(10_000); lines.push(`processor in 10 idle seconds: ${(measure()[1] - before).toFixed(2)} s`); write();
} catch (e) { lines.push(`STOPPED: ${String(e).slice(0, 400)}`); write(); await page.screenshot({ path: `${result}.png` }); }
await app.close().catch(() => {}); process.exit(0);
