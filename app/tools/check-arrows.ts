// Picture by picture in Chrome: no arrow of glass flashes when a turn ends, and the next one begins small. Usage: node tools/check-arrows.ts [only this, like film]
import assert from 'node:assert/strict'; import type { Page } from 'playwright-core';
import { chromium } from './chrome.ts'; import { pretendScript } from './pretend.ts'; import { serveSite } from './serve-site.ts'; import { button, card, connectCube, drag, FILMS_SEEN, holdsIt, realCube, side, solution, turnReal, watchAgain, film } from './use-beginner.ts';
const only = process.argv[2]; const site = await serveSite(process.env.SITE ?? 'dist', 4189); const browser = await chromium.launch({ channel: 'chrome' }); let failed = 0;
/** Every picture of the marks: how strong the arrow is, and how big the part of the sheet it's on. */
const WATCH = `{ const all = window.__pictures = []; const P = CanvasRenderingContext2D.prototype; const { clearRect, drawImage } = P; const isMarks = (g) => g.canvas.classList && g.canvas.classList.contains('marks');
  P.clearRect = function (...a) { if (isMarks(this)) all.push({ at: performance.now(), alpha: 0, size: 0 }); return clearRect.apply(this, a); }; P.drawImage = function (...a) { if (isMarks(this) && all.length) { const p = all[all.length - 1]; p.alpha = Math.max(p.alpha, this.globalAlpha); p.size = Math.max(p.size, a[3] * a[4]); } return drawImage.apply(this, a); }; }`;
async function open(settings: object): Promise<Page> {
  const p = await (await browser.newContext({ viewport: { width: 1100, height: 700 } })).newPage(); p.setDefaultTimeout(8000); const records = Object.fromEntries(FILMS_SEEN.map(([k, id, value]) => [`${k} ${id}`, { kind: k, id, value }]));
  await p.addInitScript((d) => { if (!sessionStorage.getItem('pretend-desktop')) sessionStorage.setItem('pretend-desktop', JSON.stringify(d)); }, { records, recordings: {}, settings: { method: 'beginner', ...settings }, backup: '2999-01-01' }); await p.addInitScript({ content: WATCH }); await p.addInitScript({ content: await pretendScript() }); await p.goto(site.url); await p.locator('.sidebar').waitFor(); return p;
}
interface Picture { at: number; alpha: number; size: number }
async function watch(name: string, p: Page, work: () => Promise<void>, beginsSmall = true): Promise<void> {
  if (only && !name.startsWith(only)) return;
  try {
    await p.evaluate(() => { (window as any).__pictures.length = 0; }); await work(); const all: Picture[] = await p.evaluate(() => (window as any).__pictures); const most = Math.max(...all.map((x) => x.size)); let shown = 0, begins = 0; assert.ok(most > 0, 'there is an arrow');
    for (const [i, x] of all.entries()) {
      if (x.alpha > 0.02) { if (!shown) { begins++; if (beginsSmall && i) assert.ok(x.size < most * 0.62, `picture ${i}: it begins with ${(x.size / most).toFixed(2)} of its size`); } shown++; } else { assert.ok(!shown || shown > 3 || i - shown === 0, `picture ${i}: only ${shown} pictures long`); shown = 0; }
    }
    assert.ok(begins > 1, `${begins} arrows`); console.log(`ok    ${name}: ${all.length} pictures, ${begins} arrows`);
  } catch (e) { failed++; console.log(`FAIL  ${name}: ${e instanceof Error ? e.message.split('\n')[0] : e}`); }
}
const wait = (p: Page, ms: number) => p.waitForTimeout(ms);
await Promise.all([
  (async () => { const p = await open({}); await side(p, 'The turns'); await watch('film of the turns', p, async () => { await watchAgain(p); await film(p, 3, 0); await wait(p, 27_000); }, false); await p.context().close(); })(),
  (async () => { const p = await open({}); await side(p, 'Solve'); await card(p, /example/); await wait(p, 900); await watch('Solve, Next turn', p, async () => { for (let i = 0; i < 9; i++) { await p.locator('.buttons .primary').click(); await wait(p, 1500); } }); await watch('Solve, Play', p, async () => { for (let i = 0; i < 3; i++) { await button(p, 'Play').click({ timeout: 900 }).catch(() => {}); await wait(p, 4200); await p.locator('.buttons .primary').click({ timeout: 900 }).catch(() => {}); } }); await p.context().close(); })(),
  (async () => { const p = await open({ mouse: { beginner: true, cfop: false } }); await side(p, 'Solve'); await card(p, /example/); await wait(p, 900);
    await watch('Solve, mouse', p, async () => { for (let i = 0; i < 9; i++) { const move = await p.evaluate(() => document.querySelector('.guide-tiles .tile.next')?.firstChild?.textContent ?? null); if (move && 'URFLy'.includes(move[0])) await drag(p, move.replace('2', '')); else await p.locator('.buttons .primary').click(); await wait(p, 1500); } });
    await side(p, 'Yellow cross'); await p.getByRole('button', { name: /^Look at the \d cases/ }).click(); await p.locator('.beginner-case').nth(1).click(); await wait(p, 900); await watch('cases, Next turn', p, async () => { for (let i = 0; i < 8; i++) { await p.locator('.buttons .primary').click(); await wait(p, 1500); } }); await p.context().close(); })(),
  (async () => { const p = await open({}); await connectCube(p); await turnReal(p, ['R', 'U', "F'", 'L', 'D', 'B', 'R', 'U']); await side(p, 'Solve'); await card(p, /My GAN/); await holdsIt(p); await wait(p, 900); await watch('Solve, smart cube', p, async () => { for (const m of solution(await realCube(p)).slice(0, 14)) { await turnReal(p, [m]); await wait(p, 1300); } }); await p.context().close(); })(),
  (async () => { const p = await open({}); await side(p, 'The turns'); await wait(p, 600); await watch('The turns', p, async () => { for (const m of ['R', 'U2', 'y', "y'", 'F2', "L'"]) { await p.locator('.all-turns .tile').getByText(m, { exact: true }).click(); await wait(p, 4300); } }); await p.context().close(); })(),
]);
await browser.close(); process.exit(failed ? 1 : 0);
