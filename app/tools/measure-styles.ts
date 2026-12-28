// How heavy each cube style is in the real app: playing at the fastest speed and standing still. Nothing else heavy may run meanwhile.
// Usage: node tools/measure-styles.ts <empty folder> [CubeForge.exe] [width] [height] [seconds for each]
import { execFileSync } from 'node:child_process';
import { STYLE_IDS, STYLE_NAMES } from '../src/cube3d/styles.ts';
import { EXE, setWindow, startApp } from './desktop.ts';
import { openPage } from './use-own.ts';

const [folder, exe = EXE, width = '1920', height = '1040', seconds = '4'] = process.argv.slice(2);
setWindow(folder, Number(width), Number(height)); const app = await startApp(folder, exe); const { page } = app;
const powershell = (text: string) => execFileSync('powershell', ['-NoProfile', '-Command', text], { encoding: 'utf8' }).trim();
const ids = powershell(`$all = Get-CimInstance Win32_Process; $ids = @(${app.process.pid}); do { $n = $ids.Count; $ids += $all | ? { $ids -contains $_.ParentProcessId -and $ids -notcontains $_.ProcessId } | % ProcessId } while ($ids.Count -gt $n); $ids -join ','`);
/** Processor in percent of one thread, graphics card in percent and memory in MB, of this app only. */
const load = () => powershell(`$ids = ${ids}; $re = ($ids | % { "pid_$($_)_" }) -join '|'; $t = [Diagnostics.Stopwatch]::StartNew(); $a = (Get-Process -Id $ids -ea 0 | measure CPU -Sum).Sum; $c = Get-Counter '\\GPU Engine(*)\\Utilization Percentage' -SampleInterval 1 -MaxSamples ${seconds} -ea 0; $b = (Get-Process -Id $ids -ea 0 | measure CPU -Sum).Sum; $s = $t.Elapsed.TotalSeconds; $g = ($c | % { ($_.CounterSamples | ? { $_.InstanceName -match $re -and $_.InstanceName -match 'engtype_3d' } | measure CookedValue -Sum).Sum } | measure -Average).Average; $m = (Get-Process -Id $ids -ea 0 | measure PrivateMemorySize64 -Sum).Sum / 1MB; '{0:N1},{1:N1},{2:N0}' -f (($b - $a) / $s * 100), $g, $m`).split(',').map(Number);
await page.evaluate(() => { const w = window as any; const real = window.requestAnimationFrame.bind(window); w.watch = () => { w.gaps = []; w.on = true; let last = 0; const each = (t: number) => { if (!w.on) return; if (last) w.gaps.push(t - last); last = t; real(each); }; real(each); }; });
console.log(`window ${width} x ${height}\nstyle | pictures a second | slowest 1% ms | playing: processor %, graphics card % | still: processor %, graphics card % | memory MB | sharpness`);
for (const id of STYLE_IDS) {
  await openPage(page, 'Settings'); await page.getByRole('tab', { name: 'Appearance' }).click(); await page.getByRole('button', { name: 'See all 16 styles' }).click(); await page.locator('.style-card', { hasText: new RegExp(`^${STYLE_NAMES[id]}$`) }).click(); await page.getByRole('button', { name: 'Done' }).click(); await openPage(page, 'OLL'); await page.mouse.move(400, 20);
  // Step 11 is Instant, which doesn't turn anything.
  await page.locator('.speed input').evaluate((i: HTMLInputElement) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(i, '10'); i.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.waitForTimeout(700); const still = load();
  await page.evaluate(() => { const w = window as any; w.play = setInterval(() => { const b = document.querySelector<HTMLButtonElement>('.play'); if (b && /Play/.test(b.textContent!)) b.click(); }, 15); w.watch(); });
  const playing = load();
  const [rate, slowest, fine] = await page.evaluate(() => { const w = window as any; w.on = false; clearInterval(w.play); const all = (w.gaps as number[]).toSorted((a, b) => a - b); const c = document.querySelector<HTMLCanvasElement>('.stage .cube canvas')!; return [(1000 * all.length) / all.reduce((s, v) => s + v, 0), all[Math.floor(all.length * 0.99)], c.width / c.clientWidth]; });
  console.log(`${STYLE_NAMES[id]} | ${rate.toFixed(0)} | ${slowest.toFixed(1)} | ${playing[0]}, ${playing[1]} | ${still[0]}, ${still[1]} | ${playing[2]} | ${fine.toFixed(2)}`); await page.waitForTimeout(300);
}
await app.close(); process.exit();
