// Measures one app: opening, standing still, playing at the fastest speed, and with the pretend smart cube held in someone's hands.
// Nothing else heavy may run meanwhile. Usage: node tools/measure-look.ts <empty folder> <exe> <name> <result file> [width] [height]
import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { setWindow, startApp } from './desktop.ts';
import { injectPretend, pretend } from './pretend.ts';
import { openPage } from './use-own.ts';
import { connect } from './use-smart.ts';
import { ready } from './use-timer.ts';

const [folder, exe, name, result, width = '1920', height = '1040'] = process.argv.slice(2);
const say = (line: string) => { console.log(line); appendFileSync(result, `${line}\n`); };
const opened = async () => {
  setWindow(folder, Number(width), Number(height)); const from = Date.now(); const app = await startApp(folder, exe); await app.page.waitForTimeout(1200);
  const at = await app.page.evaluate(() => performance.timeOrigin + performance.getEntriesByName('first-contentful-paint')[0].startTime); return { app, ms: at - from };
};
const times: number[] = []; const first = (await opened()); await first.app.close();
for (let i = 0; i < 4; i++) { const o = await opened(); times.push(o.ms); await o.app.close(); }
times.sort((a, b) => a - b); say(`${name} ${width} | opening, ms | first time ${first.ms.toFixed(0)}, after that ${times.map((t) => t.toFixed(0)).join(' ')}`);

const { app } = await opened(); const { page } = app;
const powershell = (text: string) => execFileSync('powershell', ['-NoProfile', '-Command', text], { encoding: 'utf8' }).trim();
const ids = powershell(`$all = Get-CimInstance Win32_Process; $ids = @(${app.process.pid}); do { $n = $ids.Count; $ids += $all | ? { $ids -contains $_.ParentProcessId -and $ids -notcontains $_.ProcessId } | % ProcessId } while ($ids.Count -gt $n); $ids -join ','`);
/** Average graphics card use over 8 seconds, processor use in the same time, and memory, of this app only. */
const load = () => powershell(`$ids = ${ids}; $re = ($ids | % { "pid_$($_)_" }) -join '|'; $t = [Diagnostics.Stopwatch]::StartNew(); $a = (Get-Process -Id $ids -ea 0 | measure CPU -Sum).Sum; $c = Get-Counter '\\GPU Engine(*)\\Utilization Percentage' -SampleInterval 1 -MaxSamples 8 -ea 0; $b = (Get-Process -Id $ids -ea 0 | measure CPU -Sum).Sum; $s = $t.Elapsed.TotalSeconds; $g = ($c | % { ($_.CounterSamples | ? { $_.InstanceName -match $re -and $_.InstanceName -match 'engtype_3d' } | measure CookedValue -Sum).Sum } | measure -Average).Average; $m = (Get-Process -Id $ids -ea 0 | measure PrivateMemorySize64 -Sum).Sum / 1MB; $v = ((Get-Counter '\\GPU Process Memory(*)\\Dedicated Usage' -ea 0).CounterSamples | ? { $_.InstanceName -match $re } | measure CookedValue -Sum).Sum / 1MB; '{0:N1} | {1:N1} | {2:N0} | {3:N0}' -f (($b - $a) / $s * 100), $g, $m, $v`);
const count = () => page.evaluate(() => { const w = window as any; w.n = 0; w.longest = 0; w.from = w.last = performance.now(); w.on = true; const f = () => { if (!w.on) return; const now = performance.now(); w.n++; w.longest = Math.max(w.longest, now - w.last); w.last = now; requestAnimationFrame(f); }; requestAnimationFrame(f); });
const counted = () => page.evaluate(() => { const w = window as any; w.on = false; return `${(w.n / (performance.now() - w.from) * 1000).toFixed(0)} | ${w.longest.toFixed(0)}`; });
say(`${name} ${width} | what | processor % of one thread | graphics card % | memory MB | graphics memory MB | frames per second | longest frame ms`);
await page.waitForTimeout(3000); say(`${name} ${width} | standing still | ${load()} | - | -`);
// Step 11 is Instant, which doesn't turn anything.
await page.locator('.speed input').evaluate((i: HTMLInputElement) => { const max = 10; const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!; set.call(i, String(max)); i.dispatchEvent(new Event('input', { bubbles: true })); }); console.log('speed:', await page.locator('.speed').innerText());
await page.evaluate(() => { const w = window as any; w.play = setInterval(() => { const b = document.querySelector<HTMLButtonElement>('.icon-button.play, .play'); if (b && /Play/.test(b.textContent!)) b.click(); }, 15); }); await page.waitForTimeout(500);
await count(); const playing = load(); say(`${name} ${width} | playing at the fastest speed | ${playing} | ${await counted()}`); await page.evaluate(() => clearInterval((window as any).play));
await openPage(page, 'Solve'); await ready(page); await injectPretend(page); await connect(page); await openPage(page, 'Solve'); await ready(page); await pretend(page, (p) => { p.stop = p.tumble(); const w = window as any; w.k = 0; w.turning = setInterval(() => p.turn(["R", "U", "R'", "U'"][w.k++ % 4]), 120); }); await page.waitForTimeout(500);
await count(); const held = load(); say(`${name} ${width} | smart cube, held and turned | ${held} | ${await counted()}`);
await app.close(); process.exit(0);
