// The old cube next to the new one, on the same page in the same moment: take a picture, stop the graphics card, take another one.
// In Chrome against `npm run preview`. Usage: node tools/old-and-new.ts <output folder>
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from './chrome.ts'; import type { Page } from 'playwright-core';
import { addPretend, pretend, turn } from './pretend.ts';
import { inspect, openCrossTab } from './use-cross.ts';
import { openPage } from './use-own.ts';
import { seed } from './use-replay.ts';
import { connect } from './use-smart.ts';
import { ready } from './use-timer.ts';

const out = process.argv[2]; mkdirSync(out, { recursive: true }); const b = await chromium.launch({ channel: 'chrome' }); const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true });
const onlyMatters = async (p: Page) => { await p.locator('#root').getByRole('button', { name: 'View' }).click(); await p.getByRole('switch').click(); await p.keyboard.press('Escape'); };
const scenes: [string, (p: Page) => Promise<unknown>][] = [
  ['Solve', async (p) => { await openPage(p, 'Solve'); await ready(p); }],
  ['OLL', async (p) => { await openPage(p, 'OLL'); }],
  ['F2L, only the stickers that matter', async (p) => { await openPage(p, 'F2L'); await onlyMatters(p); }],
  ['Cross Trainer', async (p) => { await openCrossTab(p, 'Trainer'); await ready(p); }],
  ['Cross Trainer, inspecting', async (p) => { await openCrossTab(p, 'Trainer'); await ready(p); await inspect(p, 0); await p.waitForTimeout(500); }],
  ['Smart cube, hold it like this', async (p) => { await openPage(p, 'Connect'); await p.locator('.found').click().catch(() => {}); await button(p, 'Connect').click({ timeout: 1500 }).catch(() => {}); await button(p, 'Mine looks like this').waitFor(); }],
  ['Smart cube, connected', async (p) => { await connect(p); await turn(p, 'R'); await turn(p, 'U'); await pretend(p, (x) => x.hands({ w: 0.96, x: 0.2, y: -0.15, z: 0.1 })); }],
  ['Replay', async (p) => { await openPage(p, 'Solve'); await ready(p); await button(p, 'Last solve').click(); await p.locator('.step').nth(4).click(); await p.locator('.replay').waitFor(); }],
];
const join = await b.newPage();
await Promise.all([0, 1, 2].map(async (lane) => { for (const [name, go] of scenes.filter((_, i) => i % 3 === lane)) {
  const c = await b.newContext({ viewport: { width: 1100, height: 700 } }); const p = await c.newPage(); p.setDefaultTimeout(6000); p.on('pageerror', (e) => console.log(String(e).slice(0, 300)));
  await p.addInitScript(() => { const get = HTMLCanvasElement.prototype.getContext as any; HTMLCanvasElement.prototype.getContext = function (this: any, kind: string, ...a: any[]) { const g = get.call(this, kind, ...a); if (kind === 'webgl2' && g) (window as any).gl = g; return g; } as any; });
  await p.addInitScript((data) => sessionStorage.setItem('pretend-desktop', JSON.stringify({ ...data, settings: {}, backup: '2999-01-01' })), seed()); await addPretend(p); await p.goto('http://localhost:4173/'); await p.locator('.case-row').first().waitFor();
  try {
    await go(p); await p.mouse.move(300, 20); await p.waitForTimeout(700); const now = await p.screenshot(); await p.evaluate(() => (window as any).gl.getExtension('WEBGL_lose_context').loseContext()); await p.waitForTimeout(250); const old = await p.screenshot();
    const url = await join.evaluate(async (all) => { const c = document.createElement('canvas'); c.width = 2220; c.height = 700; const x = c.getContext('2d')!; x.fillStyle = 'gray'; x.fillRect(0, 0, 2220, 700); for (const [i, s] of all.entries()) { const im = new Image(); im.src = `data:image/png;base64,${s}`; await im.decode(); x.drawImage(im, i * 1120, 0); } return c.toDataURL(); }, [old.toString('base64'), now.toString('base64')]);
    writeFileSync(`${out}/${name} (old left, new right).png`, Buffer.from(url.split(',')[1], 'base64')); console.log(`ok    ${name}`);
  } catch (e) { console.log(`FAIL  ${name}: ${String(e).slice(0, 400)}`); await p.screenshot({ path: `${out}/_FAIL ${name}.png` }); }
  await c.close();
} }));
await b.close();
