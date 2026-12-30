// The drawing by the graphics card in the whole app, in Chrome against `npm run preview`: when there is none, when it stops, page changes,
// standing still, and sharpness. Usage: node tools/check-graphics.ts [picture folder]
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { chromium } from './chrome.ts'; import type { Browser, BrowserContextOptions, Page } from 'playwright-core';
import { steps } from './use-cross.ts';
import { openPage } from './use-own.ts';
import { cubePicture, position, waitFor } from './use-page.ts';
import { ready } from './use-timer.ts';

const out = process.argv[2]; const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true });
const isNew = (p: Page) => p.locator('.stage .cube canvas').evaluate((c: HTMLCanvasElement) => c.getContext('2d') === null);
/** Counts drawings and contexts from outside. */
const count = () => { const w = window as any; w.draws = 0; w.contexts = 0; const get = HTMLCanvasElement.prototype.getContext as any; const seen = new WeakSet(); HTMLCanvasElement.prototype.getContext = function (this: any, kind: string, ...a: any[]) { const g = get.call(this, kind, ...a); if (g && kind === 'webgl2' && !seen.has(g)) { seen.add(g); w.contexts++; w.gl = g; const d = g.drawElementsInstanced; g.drawElementsInstanced = function (...b: any[]) { w.draws++; return d.apply(this, b); }; } return g; } as any; };
async function open(b: Browser, options: BrowserContextOptions = {}, before?: () => void): Promise<Page> { const c = await b.newContext({ viewport: { width: 1100, height: 700 }, ...options }); const p = await c.newPage(); p.setDefaultTimeout(6000); p.on('pageerror', (e) => console.log('PAGE', String(e).slice(0, 300))); await p.addInitScript(count); if (before) await p.addInitScript(before); await p.goto('http://localhost:4173/'); await p.locator('.case-row').first().waitFor(); return p; }
const lose = (p: Page) => p.evaluate(() => { const w = window as any; w.stopper ??= w.gl.getExtension('WEBGL_lose_context'); w.stopper.loseContext(); }); const restore = (p: Page) => p.evaluate(() => (window as any).stopper.restoreContext());

const b = await chromium.launch({ channel: 'chrome' });
async function stops(): Promise<string[]> {
  const p = await open(b); const { did, step } = steps(p);
  await step('the new cube is there, and stands for free: nothing is drawn in 3 seconds', async () => { assert.ok(await isNew(p)); await p.waitForTimeout(400); const before = await p.evaluate(() => (window as any).draws); await p.waitForTimeout(3000); assert.equal(await p.evaluate(() => (window as any).draws), before); });
  let half = '';
  await step('the graphics card stops while a layer turns: the backup finishes that turn, and nothing is lost', async () => {
    await p.locator('.speed input').fill('2'); await button(p, 'Next move').click(); await p.waitForTimeout(250); await lose(p); await waitFor('the backup', async () => !(await isNew(p))); half = await position(p); assert.equal(half, 'Move 1 of 11');
    const middle = await cubePicture(p); await p.waitForTimeout(700); const end = await cubePicture(p); assert.notEqual(middle, end, 'it was still turning'); await p.locator('.speed input').fill('10');
    // The same position as when the backup draws it from the start.
    await button(p, 'Undo one move').click(); await p.waitForTimeout(200); await button(p, 'Next move').click(); await p.waitForTimeout(200); assert.equal(await cubePicture(p), end); await button(p, 'Play').click(); await waitFor('the end', async () => (await position(p)) === 'Move 11 of 11');
  });
  await step('it comes back: the new cube takes over again, in the same position', async () => { const p2 = await open(b); for (let i = 0; i < 11; i++) { await button(p2, 'Next move').click(); await waitFor('it', async () => (await position(p2)) === `Move ${i + 1} of 11`); } await p2.waitForTimeout(900); const wanted = await cubePicture(p2); await p2.context().close(); await restore(p); await waitFor('the new cube', () => isNew(p)); await p.waitForTimeout(200); assert.equal(await cubePicture(p), wanted); });
  await step('it stops on a page without a cube, during a solve, and a third time: then the backup stays', async () => {
    await openPage(p, 'Settings'); await lose(p); await p.waitForTimeout(150); await openPage(p, 'Solve'); await ready(p); assert.equal(await isNew(p), false); await restore(p); await waitFor('the new cube', () => isNew(p));
    await p.keyboard.press('Backquote'); await p.keyboard.press('KeyI'); await p.locator('.timer.running').waitFor(); await lose(p); await waitFor('the backup', async () => !(await isNew(p))); assert.equal(await p.locator('.timer.running').count(), 1, 'the solve goes on'); await p.keyboard.press('KeyK'); await p.keyboard.press('Escape');
    await restore(p); await p.waitForTimeout(300); assert.equal(await isNew(p), false); await openPage(p, 'OLL'); assert.equal(await isNew(p), false);
  });
  return did;
}
async function none(): Promise<string[]> {
  const did: string[] = [];
  for (const [what, args, before] of [['WebGL 2 is missing', [], () => { const g = HTMLCanvasElement.prototype.getContext as any; HTMLCanvasElement.prototype.getContext = function (this: any, k: string, ...a: any[]) { return k === 'webgl2' ? null : g.call(this, k, ...a); } as any; }], ['a computer without a graphics card', ['--disable-gpu'], undefined]] as [string, string[], (() => void) | undefined][]) {
    const own = await chromium.launch({ channel: 'chrome', args }); const p = await open(own, {}, before); const s = steps(p);
    await s.step(`${what}: the old cube is there on every page and plays`, async () => { for (const name of ['OLL', 'Solve', 'F2L']) { await openPage(p, name); await p.locator('.stage .cube canvas').waitFor(); assert.equal(await isNew(p), false, name); } await openPage(p, 'OLL'); const before_ = await cubePicture(p); await button(p, 'Next move').click(); await p.waitForTimeout(600); assert.notEqual(await cubePicture(p), before_); });
    did.push(...s.did); await own.close();
  }
  return did;
}
async function pages(): Promise<string[]> {
  const p = await open(b); const { did, step } = steps(p); const cdp = await p.context().newCDPSession(p);
  const measure = async () => { await cdp.send('HeapProfiler.collectGarbage'); const { usedSize } = await cdp.send('Runtime.getHeapUsage'); const { nodes } = await cdp.send('Memory.getDOMCounters'); return { mb: usedSize / 1e6, nodes, contexts: await p.evaluate(() => (window as any).contexts) as number }; };
  await step('200 page changes', async () => {
    const all = ['Solve', 'Cross', 'F2L', 'Connect', 'PLL', 'Settings', 'OLL']; const round = async (n: number) => { for (let i = 0; i < n; i++) { await p.locator('.sidebar button', { hasText: all[i % all.length] }).click(); await p.waitForTimeout(25); } };
    await round(28); const a = await measure(); await round(105); const c = await measure(); await round(98); const d = await measure(); did.push(`      after 28, 133 and 231 changes: ${[a, c, d].map((m) => `${m.contexts} context, ${m.mb.toFixed(1)} MB, ${m.nodes} parts`).join(' | ')}`);
    assert.equal(d.contexts, 1); assert.ok(d.nodes <= a.nodes + 5 && d.mb < c.mb + 0.6); await openPage(p, 'OLL'); assert.ok(await isNew(p));
  });
  return did;
}
async function sharp(): Promise<string[]> {
  const did: string[] = [];
  for (const scale of [1, 1.25, 1.5, 2]) for (const [width, height] of [[1100, 700], [1440, 860], [1920, 1080]]) {
    const p = await open(b, { viewport: { width, height }, deviceScaleFactor: scale }); const s = steps(p);
    await s.step(`${scale * 100}% scaling, ${width} x ${height}`, async () => {
      const [w, cw] = await p.locator('.stage .cube canvas').evaluate((c: HTMLCanvasElement) => [c.width, c.clientWidth]); assert.ok(w / cw >= Math.min(3, scale) - 0.01, `${w} for ${cw}`); await p.waitForTimeout(150); const shot = await p.locator('.stage .cube').screenshot(); if (out) writeFileSync(`${out}/sharp-${scale}-${width}.png`, shot);
      // How many pixels of the screen it takes to get from the cube to the background. Blurry would be 3 or more.
      const edge = await p.evaluate(async (data) => { const i = new Image(); i.src = `data:image/png;base64,${data}`; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const x = c.getContext('2d')!; x.drawImage(i, 0, 0); const y = Math.round(i.height * 0.5), d = x.getImageData(0, y, i.width, 1).data; const l = Array.from({ length: i.width }, (_, k) => Math.abs(d[k * 4] - 21) + Math.abs(d[k * 4 + 1] - 21) + Math.abs(d[k * 4 + 2] - 21)); // The first few pixels can be the border of the panel, which falls between two pixels at 125%.
        const first = l.findIndex((v, k2) => k2 > 5 && v > 12); let k = first; while (l[k] < 90 && k < first + 20) k++; return k - first + 1; }, shot.toString('base64'));
      assert.ok(edge <= 3, `the edge is ${edge} pixels wide`); s.did.push(`      drawn at ${(w / cw).toFixed(2)} times the page, edge ${edge} px`);
    }); did.push(...s.did); await p.context().close();
  }
  return did;
}
for (const [name, lines] of await Promise.all(([['stops', stops], ['none', none], ['pages', pages], ['sharp', sharp]] as const).map(async ([n, f]) => [n, await f().catch((e: Error) => [`FAIL  ${n} stopped: ${e.message.slice(0, 400)}`])] as const))) console.log(`[${name}]\n${lines.join('\n')}`);
await b.close();
