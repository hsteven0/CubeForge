// A pretend smart cube in the real app for a long time: solving over and over while someone holds it.
// Usage: node tools/check-smart-long.ts <empty folder> <minutes> <result file> [exe]
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { inverse } from '../src/cube/notation.ts';
import { EXE, startApp } from './desktop.ts';
import { injectPretend, pretend, turn } from './pretend.ts';
import { openPage } from './use-own.ts';
import { waitFor } from './use-page.ts';
import { connect, said } from './use-smart.ts';
import { ready, scrambleText } from './use-timer.ts';

const [folder, minutes, result, exe = EXE] = process.argv.slice(2);
const app = await startApp(folder, exe);
const { page } = app;
const cdp = await page.context().newCDPSession(page);
/** Private memory in MB and processor seconds, of the app and all of its web parts. */
const measure = () => execFileSync('powershell', ['-NoProfile', '-Command',
  `$all = Get-CimInstance Win32_Process; $ids = @(${app.process.pid}); do { $n = $ids.Count; $ids += $all | ? { $ids -contains $_.ParentProcessId -and $ids -notcontains $_.ProcessId } | % ProcessId } while ($ids.Count -gt $n);`
  + ' $p = Get-Process -Id $ids; "$([math]::Round(($p | measure PrivateMemorySize64 -Sum).Sum / 1MB, 1)) $([math]::Round(($p | measure CPU -Sum).Sum, 2))"',
], { encoding: 'utf8' }).trim().split(' ').map(Number);
const lines = ['minute | app MB | page MB | page parts | solves | processor, % of one thread | frames per second | longest frame ms'];
const write = () => writeFileSync(result, lines.join('\n'));
/** Processor use while nothing but this happens. */
async function quiet(name: string, seconds = 10): Promise<void> {
  const [, before] = measure(); const start = Date.now(); await page.waitForTimeout(seconds * 1000); const [, after] = measure();
  lines.push(`${name}: ${((after - before) / ((Date.now() - start) / 1000) * 100).toFixed(1)}% of one thread`); write();
}
await openPage(page, 'Solve'); await ready(page); await page.waitForTimeout(3000);
await quiet('without a cube');
await injectPretend(page); await connect(page); await openPage(page, 'Solve'); await ready(page);
await pretend(page, (p) => { p.still = setInterval(() => p.link.hold({ w: 1, x: 0.0003 * Math.random(), y: 0, z: 0 }), 95); });
await quiet('cube connected, lying still');
await pretend(page, (p) => { clearInterval(p.still); p.stop = p.tumble(); });
await quiet('cube in someone’s hands');
await page.evaluate(() => {
  const w = window as any; w.__frames = { n: 0, longest: 0, last: performance.now(), since: performance.now() };
  const f = () => { const now = performance.now(), s = w.__frames; s.n++; s.longest = Math.max(s.longest, now - s.last); s.last = now; requestAnimationFrame(f); }; requestAnimationFrame(f);
});
const start = Date.now(); let solves = 0; let [, cpu] = measure(); let cpuAt = Date.now();
async function sample(): Promise<void> {
  const frames = await page.evaluate(() => { const w = window as any, s = w.__frames, r = { rate: s.n / ((performance.now() - s.since) / 1000), longest: s.longest }; return r; });
  await cdp.send('HeapProfiler.collectGarbage');
  const { usedSize } = await cdp.send('Runtime.getHeapUsage'); const { nodes } = await cdp.send('Memory.getDOMCounters');
  const [mb, used] = measure();
  lines.push(`${((Date.now() - start) / 60000).toFixed(1)} | ${mb} | ${(usedSize / 1e6).toFixed(2)} | ${nodes} | ${solves} | ${((used - cpu) / ((Date.now() - cpuAt) / 1000) * 100).toFixed(1)} | ${frames.rate.toFixed(0)} | ${frames.longest.toFixed(0)}`); write();
  [cpu, cpuAt] = [measure()[1], Date.now()];
  await page.evaluate(() => { const s = (window as any).__frames; s.n = 0; s.longest = 0; s.last = s.since = performance.now(); });
}
let next = start + 60_000;
while (Date.now() < start + Number(minutes) * 60_000) {
  // Sometimes another page, and sometimes a lost connection.
  if (solves % 8 === 7) {
    for (const name of ['OLL', 'Cross', 'GAN i4', 'Solve']) { await openPage(page, name); await page.waitForTimeout(400); }
    await pretend(page, (p) => { p.link.drop(); }); await waitFor('it again', async () => { await pretend(page, (p) => p.link.advertise()); return (await page.locator('.tag').innerText()) === 'Live cube'; });
  }
  await waitFor('a scramble', async () => (await page.locator('.scramble .tile.next, .scramble .tile.ok').count()) > 0);
  const moves = (await scrambleText(page)).split(' ');
  const quarters = (all: string[]) => all.flatMap((m) => (m.endsWith('2') ? [m[0], m[0]] : [m]));
  for (const m of quarters(moves)) { await turn(page, m); await page.waitForTimeout(110); }
  await waitFor('scrambled', async () => /^Scrambled/.test(await said(page)));
  for (const m of quarters(inverse(moves))) { await turn(page, m); await page.waitForTimeout(110); }
  await waitFor('Solved', async () => (await said(page)) === 'Solved'); await waitFor('the next', async () => (await said(page)) !== 'Solved');
  solves++;
  if (Date.now() > next) { await sample(); next += 60_000; }
}
await sample();
await app.close();
process.exit(0);
