// Automatic sharpness in the finished website, in Chrome on this PC. The drawing is made slower on purpose: every picture is drawn many times
// over, so it really costs the graphics card more, and less with fewer pixels. That is not a real weak laptop or phone.
// Usage: node tools/check-sharpness.ts <website folder> [only this part: normal | slow | glow | pulse | limit | hiccups | smart]
import assert from 'node:assert/strict';
import { chromium, type Page } from 'playwright-core';
import { pretend, pretendScript, turn } from './pretend.ts';
import { serveSite } from './serve-site.ts';
import { openPage } from './use-own.ts';
import { connect } from './use-smart.ts';
import { ready, scrambleText } from './use-timer.ts';

const [folder, only] = process.argv.slice(2); const site = await serveSite(folder, 4600 + Math.floor(Math.random() * 90));
type Moment = [at: number, sharp: number, pace: number];

/** Watches from outside: every refresh, and how fine the cube is drawn. `w.times` draws every picture that often, `w.every` skips refreshes. */
const watch = () => {
  const w = window as any; w.times = Number(sessionStorage.getItem('times') ?? 1); w.every = 1; w.log = []; w.draws = 0; const get = HTMLCanvasElement.prototype.getContext as any; const seen = new WeakSet();
  HTMLCanvasElement.prototype.getContext = function (this: any, kind: string, ...a: any[]) {
    const g = get.call(this, kind, ...a);
    if (g && kind === 'webgl2' && !seen.has(g)) { seen.add(g); const d = g.drawElementsInstanced; g.drawElementsInstanced = function (...b: any[]) { w.fine = this.canvas.width / this.canvas.clientWidth; w.draws++; for (let i = 0; i < w.times; i++) { if (i) this.clear(this.DEPTH_BUFFER_BIT); d.apply(this, b); } }; }
    return g;
  } as any;
  // A screen or phone that only shows every second picture, whatever is drawn.
  const real = window.requestAnimationFrame.bind(window); let n = 0; real(function each() { n++; real(each); });
  window.requestAnimationFrame = (f) => real(function wait(t: number) { if (n % w.every) real(wait); else f(t); });
  let last = 0; (function each() { window.requestAnimationFrame((t) => { if (last) w.log.push([t, w.fine, t - last]); last = t; each(); }); })();
};
async function open(isPretend = false): Promise<{ page: Page; close: () => Promise<void> }> {
  const browser = await chromium.launch({ channel: 'chrome' }); const page = await (await browser.newContext({ viewport: { width: 1920, height: 1040 } })).newPage(); page.setDefaultTimeout(8000); page.on('pageerror', (e) => console.log('PAGE', String(e).slice(0, 300)));
  await page.addInitScript(watch); if (isPretend) await page.addInitScript(await pretendScript()); await page.goto(site.url); await page.locator('.case-row').first().waitFor(); return { page, close: () => browser.close() };
}
/** Plays algorithms without a pause for so many seconds, and says what was seen. */
async function play(page: Page, seconds: number): Promise<Moment[]> {
  await page.evaluate(() => { const w = window as any; w.log.length = 0; w.player = setInterval(() => { const b = [...document.querySelectorAll('button')].find((x) => /^\s*Play/.test(x.textContent!)); b?.click(); }, 10); });
  await page.waitForTimeout(seconds * 1000); return page.evaluate(() => { const w = window as any; clearInterval(w.player); return [...w.log]; });
}
const steps = (all: Moment[]) => all.reduce<[number, number][]>((seen, [at, sharp]) => { if (sharp && seen.at(-1)?.[0] !== +sharp.toFixed(2)) seen.push([+sharp.toFixed(2), Math.round(at - all[0][0])]); return seen; }, []);
const told = (all: Moment[]) => steps(all).map(([s, at]) => `${s} from ${(at / 1000).toFixed(1)} s`).join(', ');
const rate = (all: Moment[]) => { const last = all.slice(-Math.min(60, all.length)); return (1000 * last.length) / last.reduce((sum, [, , p]) => sum + p, 0); };
/** Once nothing has been drawn for a while. */
const still = async (page: Page) => { for (let before = -1, now = 0; before !== now;) { before = now; await page.waitForTimeout(700); now = await page.evaluate(() => (window as any).draws); } return page.evaluate(() => (window as any).fine as number); };

/** Every step down doubles how long it waits before it tries to be sharper again, so here it only has to be on its way up. On F2L the pair glows. */
async function tooSlow(where: 'OLL' | 'F2L'): Promise<string> {
    const { page, close } = await open(); await openPage(page, where); const full = await still(page);
    // Until it is clearly too slow at full sharpness. Every try begins with a fresh page.
    const again = async (n: number) => { await page.evaluate((t) => sessionStorage.setItem('times', String(t)), n); await page.reload(); await page.locator('.case-row').first().waitFor(); await openPage(page, where); await still(page); };
    let times = 16; let before: Moment[] = []; for (; times < 4000; times *= 1.25) { await again(times); before = await play(page, 0.9); if (rate(before) < 34) break; await still(page); }
    await again(times); const all = await play(page, 14); const less = all.filter(([, s]) => s < full); const later = less.filter(([at]) => at - less[0][0] > 1500); const from = less[0][0]; const sharpAgain = all.filter(([at, s]) => at > from && s >= full).reduce((sum, [, , p]) => sum + p, 0); const pace = (1000 * later.length) / later.reduce((sum, [, , p]) => sum + p, 0); assert.ok(pace > 45, `${Math.round(times)} times: ${rate(before).toFixed(0)}, then only ${pace.toFixed(0)}: ${told(all)}`); assert.ok(sharpAgain < 3500, `${sharpAgain} ms slow again: ${told(all)}`); const resting = await still(page); assert.equal(resting, full, 'standing still it is fully sharp');
    await page.evaluate(() => { (window as any).times = 1; }); const back = await play(page, 45); const up = steps(back).slice(1).map(([s]) => s); assert.ok(up.length > 1 && up.every((s, i) => !i || s > up[i - 1]), told(back)); await close();
    return `${where}: every picture drawn ${Math.round(times)} times: ${rate(before).toFixed(0)} pictures a second, then ${told(all)}, and with less sharpness ${pace.toFixed(0)} a second. Standing still: ${resting}. With room again: ${told(back)}`;
  }
const parts: Record<string, () => Promise<string>> = {
  async normal() {
    const { page, close } = await open(); const all = await play(page, 25); assert.equal(steps(all).length, 1); await close(); return `this PC, large window: always fully sharp (${told(all)}), ${rate(all).toFixed(0)} pictures a second`;
  },
  slow: () => tooSlow('OLL'),
  glow: () => tooSlow('F2L'),
  /** The centers that show how a smart cube is held pulse. Nobody turns, only now and then so it doesn't rest. */
  async pulse() {
    const { page, close } = await open(true); await connect(page); await openPage(page, 'Solve'); await page.locator('.tile.now').waitFor(); const full = await still(page);
    const moves = (await scrambleText(page)).split(' '); while (!/ on top, /.test(await page.locator('.known-hold').innerText())) { await turn(page, moves.shift()!); await page.waitForTimeout(150); }
    const watch = async (seconds: number) => { await page.evaluate(() => { (window as any).log.length = 0; }); await page.waitForTimeout(seconds * 1000); return page.evaluate(() => [...(window as any).log]) as Promise<Moment[]>; };
    const usual = await watch(6); assert.equal(steps(usual).length, 1, told(usual));
    let times = 16; for (; times < 4000; times *= 1.5) { await page.evaluate((t) => { (window as any).times = t; }, times); if (rate(await watch(1)) < 34) break; }
    const slow = await watch(8); assert.ok(steps(slow).at(-1)![0] < full, told(slow));
    await page.evaluate(() => { (window as any).times = 1; }); const back = await watch(50 / 2); const up = steps(back).map(([s]) => s); assert.ok(up.at(-1)! > up[0], told(back)); await close();
    return `the pulse alone: ${told(usual)}. Every picture drawn ${Math.round(times)} times: ${told(slow)}. With room again: ${told(back)}`;
  },
  async limit() {
    const { page, close } = await open(); await page.waitForTimeout(1500); const usual = rate(await page.evaluate(() => [...(window as any).log]) as Moment[]); await page.evaluate((n) => { (window as any).every = n; }, Math.round(usual / 30)); await page.waitForTimeout(400); const all = await play(page, 40); const seen = steps(all); assert.ok(seen.length <= 3, told(all)); assert.equal(seen.at(-1)![0], seen[0][0]); const blurry = seen.length === 3 ? seen[2][1] - seen[1][1] : 0; assert.ok(blurry < 1200, `${blurry} ms`); assert.ok(rate(all) < 34, `${rate(all)}`); await close();
    return `held at ${rate(all).toFixed(0)} pictures a second for 40 s: ${told(all)}`;
  },
  async hiccups() {
    const { page, close } = await open(); await page.evaluate(() => { setInterval(() => { const until = performance.now() + 60 + Math.random() * 240; while (performance.now() < until); }, 1700); }); const all = await play(page, 25); assert.equal(steps(all).length, 1, told(all)); assert.ok(all.some(([, , p]) => p > 150)); await close();
    return `a hiccup of up to 0.3 s every 1.7 s: always fully sharp`;
  },
  async smart() {
    const { page, close } = await open(true); await pretend(page, (x) => { x.link.nearby = true; }); await connect(page); await openPage(page, 'Solve'); await ready(page); await page.evaluate(() => { const w = window as any; w.log.length = 0; w.__pretend.tumble(); }); await page.waitForTimeout(20_000); const all = await page.evaluate(() => [...(window as any).log]) as Moment[]; assert.equal(steps(all).length, 1, told(all)); await close();
    return `a simulated smart cube that reports about 10 times a second for 20 s: always fully sharp, ${rate(all).toFixed(0)} pictures a second`;
  },
};
// The slow one needs the graphics card for itself.
const run = async (name: string) => console.log(await parts[name]().then((t) => `ok    ${name}: ${t}`, (e: Error) => `FAIL  ${name}: ${e.message.slice(0, 500)}`));
if (only) await run(only); else { await run('slow'); await run('glow'); await run('pulse'); await Promise.all(['normal', 'limit', 'hiccups', 'smart'].map(run)); }
site.close(); process.exit();
