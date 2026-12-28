// The real app working by itself for a long time: typed turns, solves given up, pages, exports, backups and restores. Nothing is
// connected to it meanwhile, because a debugger keeps a copy of everything that is sent and so looks like a leak.
// After that the work stops, and the app is left alone to see whether the memory comes back down.
// Usage: node tools/check-memory-alone.ts <empty folder> <minutes> <result file> [exe] [minutes left alone]
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { EXE, startApp } from './desktop.ts';
import { choose, csTimerFile, openData } from './use-data.ts';
import { switchOn } from './use-keyboard.ts';
import { waitFor } from './use-page.ts';

const [folder, minutes, result, exe = EXE, rest = '0'] = process.argv.slice(2);
const app = await startApp(folder, exe); const { page } = app;
await openData(page); await choose(page, 'a.txt', csTimerFile([['Imported', 1500]])); await page.locator('.choose-row').first().waitFor(); await page.locator('.settings-list .primary').first().click(); await waitFor('it', async () => (await page.locator('.settings-list').innerText()).includes('Added'));
await page.locator('.sidebar button', { hasText: 'OLL' }).click(); await switchOn(page);
await page.evaluate((until) => {
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const click = (where: string, text: string) => [...document.querySelectorAll<HTMLButtonElement>(where)].find((b) => b.textContent!.includes(text) && !b.disabled)?.click();
  const key = async (code: string) => { window.dispatchEvent(new KeyboardEvent('keydown', { code, key: code === 'Escape' ? 'Escape' : '', bubbles: true, cancelable: true })); await wait(12); window.dispatchEvent(new KeyboardEvent('keyup', { code, bubbles: true })); };
  const done = async () => { await wait(20); while (document.querySelector('.working')) await wait(20); };
  const codes = ['KeyI', 'KeyK', 'KeyJ', 'KeyF', 'KeyD', 'KeyX', 'KeyY', 'KeyU', 'Backspace'];
  void (async () => {
    for (let round = 0; Date.now() < until; round++) {
      for (const name of ['Solve', 'Cross', 'F2L', 'OLL', 'PLL']) {
        click('.sidebar button', name); await wait(60); if (name !== 'Solve') { click('.tabs button', round % 2 ? 'Trainer' : name === 'Cross' ? 'Planner' : 'Algorithm'); await wait(60); }
        for (let i = 0; i < 30; i++) await key(codes[(i * 5 + round) % codes.length]); await key('Escape'); await key('ArrowRight'); await wait(200);
      }
      click('.sidebar button', 'Settings'); await wait(40); click('.tabs button', 'Keyboard'); await wait(40); click('.tabs button', 'Your data'); await wait(40);
      click('.settings-list button', 'Export solves'); await wait(100); click('.export .primary', 'Export'); await wait(400); click('.settings-list button', 'Save a backup'); while (!document.querySelector('.backups')!.textContent!.includes('Backup saved')) await wait(50); click('.settings-list button', 'Restore a backup'); await done();
      document.querySelector<HTMLElement>('.settings-list section:last-of-type .choose-row')?.click(); await done(); click('.settings-list section:last-of-type .primary', 'Restore'); await done(); click('.settings-list .said button', 'Undo'); await done();
    }
  })();
}, Date.now() + Number(minutes) * 60_000);
await app.browser.close();
/** Private memory in MB of the app and all of its web parts, processor seconds, and then the memory of each part. */
const measure = () => execFileSync('powershell', ['-NoProfile', '-Command',
  `$all = Get-CimInstance Win32_Process; $ids = @(${app.process.pid}); do { $n = $ids.Count; $ids += $all | ? { $ids -contains $_.ParentProcessId -and $ids -notcontains $_.ProcessId } | % ProcessId } while ($ids.Count -gt $n);`
  + ' $p = Get-Process -Id $ids; $parts = $p | % { $id = $_.Id; $line = ($all | ? ProcessId -eq $id).CommandLine; $kind = if ($line -match "--type=([a-z-]+)") { $Matches[1] } elseif ($_.Name -eq "cubeforge") { "app" } else { "browser" }; if ($line -match "sub-type=([a-z_.]+)") { $kind = $Matches[1].Split(".")[0] }; "$kind=$([math]::Round($_.PrivateMemorySize64 / 1MB))" }; "$([math]::Round(($p | measure PrivateMemorySize64 -Sum).Sum / 1MB, 1)) $([math]::Round(($p | measure CPU -Sum).Sum, 2)) $($parts -join ",")"',
], { encoding: 'utf8' }).trim().split(' ');
const lines = ['minute | app MB | exports so far | processor, % of one thread | each part, MB']; const start = Date.now(); let cpu = Number(measure()[1]); let cpuAt = Date.now();
for (let i = 0; i <= Number(minutes) + Number(rest); i++) {
  const [mb, usedText, parts] = measure(); const used = Number(usedText); lines.push(`${((Date.now() - start) / 60000).toFixed(1)} | ${mb} | ${existsSync(join(folder, 'Downloads')) ? readdirSync(join(folder, 'Downloads')).length : 0} | ${((used - cpu) / Math.max(0.1, (Date.now() - cpuAt) / 1000) * 100).toFixed(0)} | ${parts}${i > Number(minutes) ? ' | left alone' : ''}`); writeFileSync(result, lines.join('\n')); [cpu, cpuAt] = [used, Date.now()];
  if (i < Number(minutes) + Number(rest)) await new Promise((r) => setTimeout(r, 60_000));
}
app.process.kill(); process.exit(0);
