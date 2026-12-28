// How smooth the celebrations are in the real app in a large window, and whether the timer starts as quickly while one plays. Nothing else heavy may
// run meanwhile. Usage: node tools/measure-celebrations.ts <empty folder> [CubeForge.exe] [width] [height]
import { CELEBRATIONS } from '../src/celebrations/names.ts';
import { EXE, setWindow, startApp } from './desktop.ts';
import { openPage } from './use-own.ts';
import { ready } from './use-timer.ts';

const [folder, exe = EXE, width = '1920', height = '1040'] = process.argv.slice(2);
setWindow(folder, Number(width), Number(height)); const app = await startApp(folder, exe); const { page } = app;
await openPage(page, 'Settings'); await page.getByRole('tab', { name: 'Appearance' }).click(); await page.locator('.celebrations').first().waitFor();
console.log(`window ${width} x ${height}\ncelebration | seconds | pictures a second | slowest 1% ms | longest ms`);
for (const name of [...Object.values(CELEBRATIONS.timer), ...Object.values(CELEBRATIONS.window)]) {
  await page.getByRole('button', { name, exact: true }).scrollIntoViewIfNeeded(); await page.waitForTimeout(400);
  const [seconds, rate, slow, longest] = await page.evaluate(async (label) => {
    [...document.querySelectorAll<HTMLButtonElement>('.celebrations button')].find((b) => b.textContent === label)!.click(); const gaps: number[] = []; let last = 0; const from = performance.now();
    await new Promise<void>((done) => { const each = (t: number) => { if (last) gaps.push(t - last); last = t; if (document.querySelector('.celebration')) requestAnimationFrame(each); else done(); }; requestAnimationFrame(each); });
    const all = gaps.toSorted((a, b) => a - b); return [(performance.now() - from) / 1000, (1000 * all.length) / all.reduce((s, v) => s + v, 0), all[Math.floor(all.length * 0.99)], all.at(-1)!];
  }, name);
  console.log(`${name} | ${seconds.toFixed(1)} | ${rate.toFixed(0)} | ${slow.toFixed(1)} | ${longest.toFixed(1)}`);
}
// From letting go of Space until the running timer is on screen, without and with the firework show.
await openPage(page, 'Solve'); await ready(page);
const starts = async (): Promise<number[]> => { const all: number[] = []; for (let i = 0; i < 6; i++) { await page.evaluate(() => { addEventListener('keyup', (e) => { const seen = () => { if (document.querySelector('.timer.running')) requestAnimationFrame((t) => { (window as any).took = t - e.timeStamp; }); else requestAnimationFrame(seen); }; requestAnimationFrame(seen); }, { once: true, capture: true }); }); await page.keyboard.down('Space'); await page.waitForTimeout(620); await page.keyboard.up('Space'); await page.waitForTimeout(120); all.push(await page.evaluate(() => (window as any).took)); await page.keyboard.press('Escape'); await page.waitForTimeout(80); } return all.toSorted((a, b) => a - b); };
const usual = await starts();
await page.evaluate(() => { /* A heavy canvas as big as the window, like the show at its busiest. */ const c = document.createElement('canvas'); c.width = innerWidth; c.height = innerHeight; c.style.cssText = 'position: fixed; inset: 0; pointer-events: none'; document.body.append(c); const g = c.getContext('2d')!; (window as any).busy = true; const each = () => { if (!(window as any).busy) return c.remove(); g.clearRect(0, 0, c.width, c.height); g.globalCompositeOperation = 'lighter'; for (let i = 0; i < 1500; i++) { g.strokeStyle = `hsl(${i % 360} 90% 60%)`; g.lineWidth = 3; g.beginPath(); g.moveTo(Math.random() * c.width, Math.random() * c.height); g.lineTo(Math.random() * c.width, Math.random() * c.height); g.stroke(); } requestAnimationFrame(each); }; each(); });
const busy = await starts(); await page.evaluate(() => { (window as any).busy = false; });
console.log(`from letting go of Space to the running timer on screen, ms: ${usual.map((v) => v.toFixed(0)).join(' ')}; with far more drawn than in any celebration: ${busy.map((v) => v.toFixed(0)).join(' ')}`);
await app.close(); process.exit();
