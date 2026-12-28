// Opens the real app again and again and lets it stand still: how much processor it uses, and how often anything is drawn.
// Usage: node tools/check-still.ts <empty folder> <times> [exe]
import { execFileSync } from 'node:child_process';
import { EXE, setWindow, startApp } from './desktop.ts';
const [folder, times, exe = EXE] = process.argv.slice(2); let bad = 0;
for (let i = 0; i < Number(times); i++) {
  setWindow(folder, 1920, 1040); const app = await startApp(folder, exe); const { page } = app;
  await page.evaluate(() => { const w = window as any; w.draws = 0; w.frames = 0; for (const [p, k] of [[WebGL2RenderingContext.prototype, 'drawElementsInstanced'], [CanvasRenderingContext2D.prototype, 'clearRect']] as [any, string][]) { const f = p[k]; p[k] = function (...a: any[]) { w.draws++; return f.apply(this, a); }; } const r = requestAnimationFrame; w.requestAnimationFrame = (f: FrameRequestCallback) => { w.frames++; return r(f); }; });
  await page.waitForTimeout(3000); await page.evaluate(() => { const w = window as any; w.draws = w.frames = 0; });
  const cpu = () => execFileSync('powershell', ['-NoProfile', '-Command', `$all = Get-CimInstance Win32_Process; $ids = @(${app.process.pid}); do { $n = $ids.Count; $ids += $all | ? { $ids -contains $_.ParentProcessId -and $ids -notcontains $_.ProcessId } | % ProcessId } while ($ids.Count -gt $n); (Get-Process -Id $ids | % { $id = $_.Id; $l = ($all | ? ProcessId -eq $id).CommandLine; $k = if ($l -match '--type=([a-z-]+)') { $Matches[1] } else { $_.Name }; "$k=$($_.CPU)" }) -join ' '`], { encoding: 'utf8' }).trim();
  const read = (s: string) => s.split(' ').map((x) => x.split('=')).map(([k, v]) => [k, Number(v)] as const);
  const [a, from] = [read(cpu()), Date.now()]; await page.waitForTimeout(3000); const [b, seconds] = [read(cpu()), (Date.now() - from) / 1000];
  const parts = b.map(([k, v], n) => [k, ((v - (a[n]?.[1] ?? v)) / seconds) * 100] as const); const all = parts.reduce((s, [, v]) => s + v, 0); const seen = await page.evaluate(() => { const w = window as any; return { draws: w.draws, frames: w.frames, animations: document.getAnimations().map((x) => (x as any).animationName ?? (x as any).transitionProperty) }; });
  const isBad = all > 5 || seen.draws > 0; if (isBad) bad++; console.log(`${isBad ? 'FAIL ' : 'ok   '} ${i + 1}: ${all.toFixed(1)}% of one thread, ${JSON.stringify(seen)}${isBad ? ` ${parts.map(([k, v]) => `${k} ${v.toFixed(0)}`).join(', ')}` : ''}`); await app.close();
}
console.log(bad ? `${bad} times something was busy` : 'ok    standing still is free every time'); process.exit(0);
