// Every celebration in the app next to the mockup, with the same random numbers and at the same moments, pixel by pixel: dark and light, at three
// window sizes. The mockup isn't on GitHub. Usage: node tools/check-celebrations.ts <website folder> [folder for one picture of all of them]
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from './chrome.ts'; import type { Page } from 'playwright-core';
import { CELEBRATION_IDS, CELEBRATIONS, type CelebrationId } from '../src/celebrations/names.ts';
import { pretendScript } from './pretend.ts';
import { records as solveRecords } from './scenes-step-3.ts';
import { serveSite } from './serve-site.ts';
import { openPage } from './use-own.ts';
import { ready } from './use-timer.ts';

const [folder, out] = process.argv.slice(2); const site = await serveSite(folder, 4800 + Math.floor(Math.random() * 90)); const browser = await chromium.launch({ channel: 'chrome' });
const NAMES: Record<string, string> = { ...CELEBRATIONS.timer, ...CELEBRATIONS.window };
const MOMENTS = [0.05, 0.3, 0.7, 1.1, 1.6, 2.2, 3.1, 3.75, 4.4];
/** The best moment for a picture. */
const BEST: Record<CelebrationId, number> = { tiles: 0.35, popper: 0.4, pops: 1.1, cannon: 0.6, streamers: 1.9, rockets: 1.5, willow: 1.5, sparks: 1.3, bloom: 1.6, bubbles: 0.95, crackers: 1.3, show: 3.95 };
/** A clock and random numbers that only do what they're told. */
const control = () => {
  const w = window as any; const real = performance.now.bind(performance); w.clock = null; performance.now = () => w.clock ?? real();
  // The numbers begin when the canvas of a celebration is made, because other things draw some just before.
  const make = document.createElement.bind(document);
  w.setNumbers = (n: number) => { document.createElement = ((name: string, ...more: []) => { if (name === 'canvas') { document.createElement = make; let s = n; Math.random = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x80000000; }; } return make(name, ...more); }) as typeof document.createElement; };
};
const frames = (p: Page) => p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(0)))));
const pixels = (p: Page, which: string) => p.evaluate((q) => { const c = document.querySelector<HTMLCanvasElement>(q); return c ? c.toDataURL().split(',')[1] : null; }, which);
let [compared, same, mostPixels] = [0, 0, 0]; const lines: string[] = [];

async function theme(isLight: boolean): Promise<void> {
  const reader = await browser.newPage();
  const difference = (a: string, b: string) => reader.evaluate(async (both) => { const [x, y] = await Promise.all(both.map(async (s) => { const i = new Image(); i.src = `data:image/png;base64,${s}`; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d')!; g.drawImage(i, 0, 0); return g.getImageData(0, 0, c.width, c.height).data; })); if (x.length !== y.length) return [1e9, 255]; let [n, most] = [0, 0]; for (let k = 0; k < x.length; k += 4) { const d = Math.max(Math.abs(x[k] - y[k]), Math.abs(x[k + 1] - y[k + 1]), Math.abs(x[k + 2] - y[k + 2]), Math.abs(x[k + 3] - y[k + 3])); if (d) n++; most = Math.max(most, d); } return [n, most]; }, [a, b]);
  const sheet: [string, string, string, string, string][] = [];
  for (const [w, h] of [[1100, 700], [1440, 860], [1920, 1080]] as const) {
    const app = await (await browser.newContext({ viewport: { width: w, height: h } })).newPage(); app.on('pageerror', (e) => console.log('PAGE', String(e).slice(0, 200)));
    // The last solve is a new best, so the text is there too.
    const all = solveRecords(); const last = all.filter(([k, , v]) => k === 'solve' && (v as any).session === 'solve-sample').at(-1)!; (last[2] as any).time = 13430;
    const records = Object.fromEntries(all.map(([k, id, value]) => [`${k} ${id}`, { kind: k, id, value }]));
    await app.addInitScript((d) => { if (!sessionStorage.getItem('pretend-desktop')) sessionStorage.setItem('pretend-desktop', JSON.stringify(d)); }, { records, recordings: {}, settings: { theme: isLight ? 'light' : 'dark' }, backup: '2999-01-01' });
    await app.addInitScript({ content: await pretendScript() }); await app.addInitScript(control); await app.goto(site.url); await app.locator('.case-row').first().waitFor(); await openPage(app, 'Solve'); await ready(app); await app.mouse.move(400, 3); await app.waitForTimeout(400);
    const from = await app.locator('.timer .time').evaluate((e) => { const r = e.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }; }); const behind = (await app.screenshot()).toString('base64');
    await openPage(app, 'Settings'); await app.getByRole('tab', { name: 'Appearance' }).click(); await app.locator('.celebrations').first().waitFor();
    // Every celebration starts from the timer of the Solve page.
    await app.evaluate((r) => { const real = Element.prototype.getBoundingClientRect; Element.prototype.getBoundingClientRect = function (this: Element) { return this.matches('.celebrations button') ? (r as DOMRect) : real.call(this); }; }, from);
    const mock = await (await browser.newContext({ viewport: { width: w + 40, height: h + 40 } })).newPage(); await mock.addInitScript(control); await mock.goto(new URL('../../design/mockup.html', import.meta.url).href); await mock.addStyleTag({ content: '#bar, #note { display: none !important } #stage { padding: 0 !important }' });
    await mock.evaluate(([size, t, r]) => { const { ACT } = (window as any).__m; ACT.size(size); ACT.theme(t); ACT.go('solve'); ACT.cele(); ACT.pbT(); const app_ = document.querySelector('#app')!; const e = document.createElement('div'); e.id = 'from-here'; e.style.cssText = `position: absolute; margin: ${-app_.clientTop}px 0 0 ${-app_.clientLeft}px; left: ${r.left}px; top: ${r.top}px; width: ${r.right - r.left}px; height: ${r.bottom - r.top}px`; (window as any).put = () => document.querySelector('#app')!.append(e); }, [`${w}x${h}`, isLight ? 'Light' : 'Dark', from] as const);
    await mock.waitForTimeout(300);
    for (const id of CELEBRATION_IDS) {
      await app.evaluate(([name]) => { const w_ = window as any; w_.clock = 1000; w_.setNumbers(4711); [...document.querySelectorAll<HTMLButtonElement>('.celebrations button')].find((b) => b.textContent === name)!.click(); }, [NAMES[id]]);
      await mock.evaluate((k) => { const w_ = window as any; w_.put(); w_.__m.S.fx = k; w_.clock = 1000; w_.setNumbers(4711); w_.__m.burst('#from-here'); }, id);
      let [n, most] = [0, 0]; let seen = 0; const each = [0];
      for (const t of [...MOMENTS, BEST[id]]) {
        for (const p of [app, mock]) { await p.evaluate((ms) => { (window as any).clock = ms; }, 1000 + t * 1000); await frames(p); }
        const [a, b] = [await pixels(app, '.celebration'), await pixels(mock, '#fx')]; if (!a !== !b) { lines.push(`FAIL  ${id} at ${t} s: only one of them still plays`); continue; } if (!a || !b) break;
        seen++; const d = await difference(a, b); each.push(d[0]); n += d[0]; most = Math.max(most, d[1]); if (w === 1440 && t === BEST[id] && out) sheet.push([NAMES[id], behind, a, (await mock.locator('#app').screenshot()).toString('base64'), b]);
      }
      if (seen <= MOMENTS.length && w === 1440 && out && !sheet.some(([name]) => name === NAMES[id])) { await app.evaluate(([name]) => { const w_ = window as any; w_.clock = 1000; w_.setNumbers(4711); [...document.querySelectorAll<HTMLButtonElement>('.celebrations button')].find((b) => b.textContent === name)!.click(); }, [NAMES[id]]); await mock.evaluate((k) => { const w_ = window as any; w_.put(); w_.__m.S.fx = k; w_.clock = 1000; w_.setNumbers(4711); w_.__m.burst('#from-here'); }, id); for (const p of [app, mock]) { await p.evaluate((ms) => { (window as any).clock = ms; }, 1000 + BEST[id] * 1000); await frames(p); } sheet.push([NAMES[id], behind, (await pixels(app, '.celebration'))!, (await mock.locator('#app').screenshot()).toString('base64'), (await pixels(mock, '#fx'))!]); }
      compared += seen; same += each.slice(1).filter((x) => !x).length; mostPixels = Math.max(mostPixels, ...each); // Round shapes are smoothed a little differently now and then, also when the mockup is compared with itself. That is never more than a few pixels.
      if (n > 40 * seen) lines.push(`FAIL  ${isLight ? 'light' : 'dark'} ${w} x ${h} ${id}: ${n} pixels differ, by up to ${most}`);
      // Until both are over.
      for (const p of [app, mock]) { await p.evaluate(() => { (window as any).clock = 1e6; }); await frames(p); if (await pixels(p, '.celebration, #fx')) lines.push(`FAIL  ${id} never ends`); }
    }
    await app.context().close(); await mock.context().close();
  }
  if (out) {
    mkdirSync(out, { recursive: true });
    const picture = await reader.evaluate(async ([all, light]) => {
      const load = async (s: string) => { const i = new Image(); i.src = `data:image/png;base64,${s}`; await i.decode(); return i; };
      const [w, h, head] = [480, 287, 26]; const c = document.createElement('canvas'); c.width = 4 * w + 5 * 10 + 10; c.height = 6 * (h + head) + 10; const g = c.getContext('2d')!; g.fillStyle = light ? '#e8e8e8' : '#262626'; g.fillRect(0, 0, c.width, c.height); g.textBaseline = 'middle';
      for (const [i, [name, behind, a, m]] of all.entries()) { const x = 10 + (i % 2) * (2 * w + 25); const y = Math.floor(i / 2) * (h + head) + 4; g.fillStyle = light ? '#000' : '#fff'; g.font = '600 15px Segoe UI'; g.fillText(name, x, y + head / 2); g.font = '13px Segoe UI'; g.fillText('App', x + w - 26, y + head / 2); g.fillText('Mockup', x + 2 * w + 5 - 48, y + head / 2); g.drawImage(await load(behind), x, y + head, w, h); g.drawImage(await load(a), x, y + head, w, h); g.drawImage(await load(m), x + w + 5, y + head, w, h); }
      return c.toDataURL().split(',')[1];
    }, [sheet, isLight] as const);
    writeFileSync(`${out}/celebrations, ${isLight ? 'light' : 'dark'}.png`, Buffer.from(picture, 'base64'));
  }
}
await Promise.all([theme(false), theme(true)]);
console.log(`${lines.length ? '' : 'ok    '}${compared} moments compared, ${same} exactly the same, the others differ in at most ${mostPixels} pixels`); lines.forEach((l) => console.log(l));
await browser.close(); site.close(); process.exit(lines.length ? 1 : 0);
