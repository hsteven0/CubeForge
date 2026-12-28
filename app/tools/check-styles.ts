// Cube styles and sticker colors in the finished website, in Chrome: the row, the page with all styles, colors in every picture, nothing that
// resets, and a graphics card that is missing, stops or comes back. Usage: node tools/check-styles.ts <website folder>
import assert from 'node:assert/strict';
import { chromium, type Page } from 'playwright-core';
import { STYLE_IDS, STYLE_NAMES, type StyleId } from '../src/cube3d/styles.ts';
import { pretendScript, pretend } from './pretend.ts';
import { serveSite } from './serve-site.ts';
import { steps } from './use-cross.ts';
import { openPage } from './use-own.ts';
import { position, waitFor } from './use-page.ts';
import { connect } from './use-smart.ts';
import { ready, scrambleText } from './use-timer.ts';

const site = await serveSite(process.argv[2], 4500 + Math.floor(Math.random() * 90)); const browser = await chromium.launch({ channel: 'chrome' });
const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true });
/** Counts drawings and drawing surfaces from outside. */
const count = () => {
  const w = window as any; w.draws = 0; w.contexts = 0; const get = HTMLCanvasElement.prototype.getContext as any; const seen = new WeakSet();
  HTMLCanvasElement.prototype.getContext = function (this: any, kind: string, ...a: any[]) { const g = get.call(this, kind, ...a); if (g && kind === 'webgl2' && !seen.has(g)) { seen.add(g); w.contexts++; w.gl = g; const d = g.drawElementsInstanced; g.drawElementsInstanced = function (...b: any[]) { w.draws++; return d.apply(this, b); }; } return g; } as any;
};
async function open(before?: () => void, isPretend = false): Promise<Page> {
  const c = await browser.newContext({ viewport: { width: 1100, height: 700 } }); const p = await c.newPage(); p.setDefaultTimeout(6000); p.on('pageerror', (e) => console.log('PAGE', String(e).slice(0, 300)));
  await p.addInitScript(count); if (before) await p.addInitScript(before); if (isPretend) await p.addInitScript(await pretendScript()); await p.goto(site.url); await p.locator('.case-row').first().waitFor(); return p;
}
const appearance = async (p: Page) => { await openPage(p, 'Settings'); await p.getByRole('tab', { name: 'Appearance' }).click(); await p.locator('.style-row').waitFor(); };
const row = (p: Page) => p.locator('.style-row .style-card').allInnerTexts().then((all) => all.map((t) => t.trim()));
const card = (p: Page, id: StyleId) => p.locator('.style-card', { hasText: new RegExp(`^${STYLE_NAMES[id]}$`) }).click();
const choose = async (p: Page, id: StyleId) => { await appearance(p); await button(p, 'See all 16 styles').click(); await card(p, id); await button(p, 'Done').click(); };
const isLive = (p: Page) => p.locator('.stage .cube canvas').evaluate((c: HTMLCanvasElement) => c.getContext('2d') === null);
/** What the cube on the page looks like. Read back in the page, so nothing around it counts. */
const picture = async (p: Page) => { await p.waitForTimeout(260); return (await p.locator('.stage .cube').screenshot()).toString('base64'); };
/** Whether two pictures look the same. The graphics card rounds a few pixels differently now and then, by 1 of 255, so 2 is allowed. */
const same = (p: Page, one: string, other: string) => p.evaluate(async (both) => {
  const [a, b] = await Promise.all(both.map(async (s) => { const i = new Image(); i.src = `data:image/png;base64,${s}`; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d')!; g.drawImage(i, 0, 0); return g.getImageData(0, 0, c.width, c.height).data; }));
  return a.length === b.length && a.every((v, k) => Math.abs(v - b[k]) <= 2);
}, [one, other]);
const isSame = async (p: Page, other: string, what = 'the picture changed') => assert.ok(await same(p, await picture(p), other), what);
const isOther = async (p: Page, other: string, what = 'the picture is still the same') => assert.ok(!(await same(p, await picture(p), other)), what);
const rowIs = async (p: Page, ids: StyleId[]) => assert.deepEqual(await row(p), ids.map((i) => STYLE_NAMES[i]));

async function styles(): Promise<string[]> {
  const p = await open(); const { did, step } = steps(p); const asked: string[] = []; p.on('request', (r) => { if (r.url().includes('cube-styles')) asked.push(r.url()); });
  await step('the pictures are only loaded in Settings', async () => { for (const name of ['Solve', 'Cross', 'F2L']) await openPage(p, name); assert.equal(asked.length, 0); await appearance(p); await waitFor('them', async () => asked.length === 5); });
  await step('the row: clicking through styles changes no order, staying with one does, from the next time on', async () => {
    await rowIs(p, ['glossy', 'matte', 'black', 'metal', 'underglow']); for (const id of ['metal', 'black', 'matte'] as const) await card(p, id); await rowIs(p, ['glossy', 'matte', 'black', 'metal', 'underglow']); assert.equal(await p.locator('.style-card[aria-pressed=true]').innerText(), 'Matte');
    await p.getByRole('tab', { name: 'General' }).click(); await p.getByRole('tab', { name: 'Appearance' }).click(); await rowIs(p, ['matte', 'glossy', 'black', 'metal', 'underglow']);
  });
  await step('the page with all styles: Done and Escape, back at the same button, and the last one chosen there comes first', async () => {
    await button(p, 'See all 16 styles').click(); assert.equal(await p.locator('.style-card').count(), 16); assert.deepEqual(await p.locator('.style-columns h2').allInnerTexts(), ['Smooth', 'Black or white cube', 'Special']); assert.equal(await p.locator('.sidebar').count(), 0);
    for (const id of STYLE_IDS) await card(p, id); await card(p, 'wood'); await p.keyboard.press('Escape'); await rowIs(p, ['wood', 'matte', 'glossy', 'black', 'metal']); assert.equal(await p.evaluate(() => document.activeElement?.textContent), 'See all 16 styles');
    await p.keyboard.press('Enter'); await card(p, 'gold'); await button(p, 'Done').click(); await rowIs(p, ['gold', 'wood', 'matte', 'glossy', 'black']);
  });
  await step('the name above the cube, with a line for Glossy and Classic', async () => {
    await card(p, 'glossy'); assert.equal((await p.locator('.style-name').innerText()).replace(/\s+/g, ' '), 'Glossy The cube from the CubeForge icon'); await button(p, 'See all 16 styles').click(); await card(p, 'classic'); assert.equal((await p.locator('.style-name').innerText()).replace(/\s+/g, ' '), 'Classic Flat and simple. Easiest on your computer.'); await card(p, 'pearl'); assert.equal(await p.locator('.style-name').innerText(), 'Pearl'); await button(p, 'Done').click();
  });
  await step('it is saved, and every page has it', async () => { await p.reload(); await p.locator('.case-row').first().waitFor(); assert.equal(await p.evaluate(() => document.documentElement.dataset.cubeStyle), 'pearl'); const pearl = await picture(p); await choose(p, 'glossy'); await openPage(p, 'OLL'); await isOther(p, pearl); await choose(p, 'pearl'); await openPage(p, 'OLL'); await isSame(p, pearl); });
  await step('Underglow changes with the accent color right away', async () => { await choose(p, 'underglow'); const green = await picture(p); const before = await p.locator('.style-card', { hasText: 'Underglow' }).locator('img').getAttribute('src'); await button(p, 'Pink').click(); await isOther(p, green); assert.match((await p.locator('.style-card', { hasText: 'Underglow' }).locator('img').getAttribute('src'))!, /underglow-pink/); assert.match(before!, /underglow-neon-green/); await button(p, 'Neon green').click(); await isSame(p, green); });
  return did;
}

async function nothingResets(): Promise<string[]> {
  const p = await open(undefined, true); const { did, step } = steps(p);
  await step('a scramble, a case, a step and the solves stay when the style and colors change', async () => {
    await p.locator('.case-row').nth(6).click(); await button(p, 'Next move').click(); await button(p, 'Next move').click(); await waitFor('it', async () => /^Move 2/.test(await position(p))); const at = await position(p); const which = await p.locator('.case-row.shown').innerText();
    await openPage(p, 'Solve'); await ready(p); const scramble = await scrambleText(p); for (const id of ['tiles', 'classic', 'glow'] as const) { await choose(p, id); await p.getByRole('button', { name: /^More contrast/ }).click(); } await openPage(p, 'Solve'); assert.equal(await scrambleText(p), scramble); await openPage(p, 'OLL'); assert.equal(await position(p), at); assert.equal(await p.locator('.case-row.shown').innerText(), which);
  });
  await step('Glossy to Classic and back 120 times while the cube turns: the turns go on and end right', async () => {
    await appearance(p); await p.getByRole('button', { name: /^Standard/ }).click(); await button(p, 'See all 16 styles').click(); await card(p, 'glossy'); const box = (await p.locator('.stage .cube').boundingBox())!; await p.mouse.move(box.x + 100, box.y + 200); await p.mouse.down(); await p.mouse.move(box.x + 170, box.y + 180, { steps: 3 }); await p.mouse.up(); await p.mouse.move(2, 2);
    const before = await picture(p); await button(p, 'Do a few turns').click();
    await p.evaluate(async () => { const all = [...document.querySelectorAll<HTMLButtonElement>('.style-card')]; const by = (n: string) => all.find((b) => b.textContent!.trim() === n)!; for (let i = 0; i < 120; i++) { by(i % 2 ? 'Glossy' : 'Classic').click(); await new Promise((r) => setTimeout(r, i % 3 ? 12 : 40)); } });
    await p.waitForTimeout(300); const middle = await picture(p); assert.notEqual(middle, before, 'it was still turning'); await p.waitForTimeout(5200); await isSame(p, before, 'the same position, seen from the same side'); assert.equal(await p.evaluate(() => (window as any).contexts), 1);
  });
  await step('the same with a graphics card that stops and comes back in between', async () => {
    const before = await picture(p); await button(p, 'Do a few turns').click(); const by = (n: string) => p.evaluate((name) => [...document.querySelectorAll<HTMLButtonElement>('.style-card')].find((b) => b.textContent!.trim() === name)!.click(), n);
    await p.evaluate(() => { const w = window as any; w.stopper = w.gl.getExtension('WEBGL_lose_context'); w.stopper.loseContext(); }); await p.waitForTimeout(100); for (const n of ['Carbon', 'Classic', 'Metal', 'Glossy']) await by(n); await waitFor('Classic', async () => !(await isLive(p)));
    assert.match(await p.locator('.style-name').innerText(), /^Classic/); await p.evaluate(() => (window as any).stopper.restoreContext()); await waitFor('it to come back', () => isLive(p)); assert.match(await p.locator('.style-name').innerText(), /^Glossy/); await by('Classic'); await by('Glossy'); await p.waitForTimeout(6600); await isSame(p, before);
  });
  await step('the live smart cube has the style too', async () => {
    await card(p, 'tiles'); await button(p, 'Done').click(); await pretend(p, (x) => { x.link.nearby = true; }); await connect(p); assert.ok(await isLive(p)); const tiles = await picture(p); await p.evaluate(() => (window as any).__pretend.turn("R U")); await isOther(p, tiles); await p.evaluate(() => (window as any).__pretend.turn("U' R'")); await isSame(p, tiles);
  });
  return did;
}

async function stickers(): Promise<string[]> {
  const p = await open(); const { did, step } = steps(p); const small = (page: string) => (async () => { await openPage(p, page); return p.locator('.case-row canvas').first().evaluate((c: HTMLCanvasElement) => { const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data; const n = new Map<string, number>(); for (let i = 0; i < d.length; i += 4) if (d[i + 3] === 255) { const k = `${d[i]},${d[i + 1]},${d[i + 2]}`; n.set(k, (n.get(k) ?? 0) + 1); } return [...n].sort((a, b) => b[1] - a[1]).slice(0, 14).map((x) => x[0]); }); })();
  const kinds = async () => { const all: Record<string, string> = {}; await openPage(p, 'PLL'); all.pll = (await p.locator('.case-row .top-picture').first().locator('rect').evaluateAll((l) => [...new Set(l.map((r) => getComputedStyle(r).fill))].sort())).join(' '); all.f2l = (await small('F2L')).join(' '); await button(p, 'View').click(); all.swatches = (await p.locator('.swatches button').evaluateAll((l) => l.map((b) => getComputedStyle(b).backgroundColor))).join(' '); await p.keyboard.press('Escape'); await openPage(p, 'Settings'); await p.getByRole('tab', { name: 'Keyboard' }).click(); all.keys = (await p.locator('.key-map i').evaluateAll((l) => [...new Set(l.map((b) => getComputedStyle(b).backgroundColor))].sort())).join(' '); await openPage(p, 'OLL'); all.cube = await picture(p); return all; };
  const standard = await kinds();
  await step('More contrast is everywhere: the big cube, all pictures, the color choices and the keys', async () => { await appearance(p); await p.getByRole('button', { name: /^More contrast/ }).click(); const now = await kinds(); for (const k in standard) assert.notEqual(now[k], standard[k], k); assert.match(now.swatches, /^rgb\(255, 255, 255\) rgb\(235, 218, 38\) rgb\(215, 6, 39\) rgb\(255, 133, 5\) rgb\(20, 63, 225\) rgb\(0, 168, 140\)/); });
  await step('Your own begins with the colors from before, changes everywhere at once, and warns', async () => {
    await appearance(p); await p.getByRole('button', { name: /^Your own/ }).click(); const inputs = p.locator('.own-colors input'); assert.deepEqual(await inputs.evaluateAll((l) => l.map((i) => (i as HTMLInputElement).value)), ['#ffffff', '#ebda26', '#d70627', '#ff8505', '#143fe1', '#00a88c']);
    const before = await picture(p); await inputs.nth(5).fill('#7a2be2'); await isOther(p, before); assert.equal(await p.locator('.too-alike').innerText(), ''); await inputs.nth(4).fill('#7a30e0'); assert.equal(await p.locator('.too-alike').innerText(), 'Blue and green look almost the same.'); const now = await kinds(); assert.match(now.swatches, /rgb\(122, 48, 224\) rgb\(122, 43, 226\)/); assert.match(now.pll, /122, 43, 226/);
  });
  await step('names stay, also after a restart', async () => { await p.reload(); await p.locator('.case-row').first().waitFor(); await button(p, 'View').click(); assert.deepEqual(await p.locator('.swatches').first().locator('button').evaluateAll((l) => l.map((b) => b.getAttribute('aria-label'))), ['White', 'Yellow', 'Red', 'Orange', 'Blue', 'Green']); assert.match((await p.locator('.swatches button').evaluateAll((l) => l.map((b) => getComputedStyle(b).backgroundColor))).join(' '), /122, 48, 224/); await p.keyboard.press('Escape'); });
  await step('Start over, and Standard is exactly as before', async () => { await appearance(p); await button(p, 'Start over').click(); assert.deepEqual(await p.locator('.own-colors input').evaluateAll((l) => l.map((i) => (i as HTMLInputElement).value)), ['#f4f4f4', '#ffd60a', '#e21e24', '#ff7a00', '#145cf0', '#0ea450']); await p.getByRole('button', { name: /^Standard/ }).click(); const { cube, ...rest } = await kinds(); const { cube: before, ...others } = standard; assert.deepEqual(rest, others); assert.ok(await same(p, cube, before), 'the big cube'); });
  return did;
}

async function without(): Promise<string[]> {
  const p = await open(() => { const g = HTMLCanvasElement.prototype.getContext as any; HTMLCanvasElement.prototype.getContext = function (this: any, k: string, ...a: any[]) { return k === 'webgl2' ? null : g.call(this, k, ...a); } as any; }); const { did, step } = steps(p);
  await step('without a graphics card: Classic, one plain sentence, and the choice stays saved', async () => { await appearance(p); assert.match(await p.locator('.settings-list').innerText(), /The graphics card can’t draw this style right now, so the cube is Classic\./); await button(p, 'See all 16 styles').click(); await card(p, 'jelly'); assert.match(await p.locator('.style-name').innerText(), /^Classic/); await button(p, 'Done').click(); assert.equal(await p.locator('.style-card[aria-pressed=true]').innerText(), 'Jelly'); await p.reload(); await p.locator('.case-row').first().waitFor(); assert.equal(await isLive(p), false); assert.equal(await p.evaluate(() => document.documentElement.dataset.cubeStyle), 'jelly'); });
  await step('with Classic chosen there is nothing to say', async () => { await appearance(p); await button(p, 'See all 16 styles').click(); await card(p, 'classic'); await button(p, 'Done').click(); assert.doesNotMatch(await p.locator('.settings-list').innerText(), /graphics card/); });
  return did;
}

async function memory(): Promise<string[]> {
  const p = await open(); const { did, step } = steps(p); const cdp = await p.context().newCDPSession(p);
  const measure = async () => { await cdp.send('HeapProfiler.collectGarbage'); const { usedSize } = await cdp.send('Runtime.getHeapUsage'); const { nodes } = await cdp.send('Memory.getDOMCounters'); return { mb: usedSize / 1e6, nodes, ...(await p.evaluate(() => { const w = window as any; return { contexts: w.contexts, programs: w.made.programs, buffers: w.made.buffers }; })) }; };
  await p.evaluate(() => { const w = window as any; w.made = { programs: 0, buffers: 0 }; for (const [name, key] of [['createProgram', 'programs'], ['createBuffer', 'buffers']]) { const real = w.gl[name]; w.gl[name] = function (...a: any[]) { w.made[key]++; return real.apply(this, a); }; } });
  await step('all 16 styles, 40 times over', async () => {
    await appearance(p); await button(p, 'See all 16 styles').click(); const round = (n: number) => p.evaluate(async (times) => { const all = [...document.querySelectorAll<HTMLButtonElement>('.style-card')]; for (let i = 0; i < times; i++) for (const b of all) { b.click(); await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 4))); } }, n);
    await round(4); const a = await measure(); await round(18); const c = await measure(); await round(18); const d = await measure(); did.push(`      after 4, 22 and 40 rounds: ${[a, c, d].map((m) => `${m.contexts} surface, ${m.programs} more program, ${m.buffers} buffers, ${m.mb.toFixed(1)} MB, ${m.nodes} parts`).join(' | ')}`);
    assert.equal(d.contexts, 1); assert.equal(d.programs, 1); assert.equal(d.buffers, a.buffers); assert.ok(d.mb < a.mb + 1 && d.nodes <= a.nodes + 40, `${d.mb} MB, ${d.nodes} parts`);
  });
  await step('standing still costs nothing, in every style', async () => { for (const id of STYLE_IDS) { await card(p, id); await p.mouse.move(2, 2); await p.waitForTimeout(250); const n = await p.evaluate(() => (window as any).draws); await p.waitForTimeout(600); assert.equal(await p.evaluate(() => (window as any).draws), n, id); } });
  await step('the first click on another style is quick', async () => { const q = await open(); await appearance(q); const ms = await q.evaluate(async () => { const b = [...document.querySelectorAll<HTMLButtonElement>('.style-card')].find((x) => /Metal/.test(x.textContent!))!; const from = performance.now(); b.click(); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); (window as any).gl.finish(); return performance.now() - from; }); did.push(`      ${ms.toFixed(0)} ms until it is there, with making the program`); await q.context().close(); assert.ok(ms < 700); });
  return did;
}

for (const [name, lines] of await Promise.all(([['styles', styles], ['nothing resets', nothingResets], ['sticker colors', stickers], ['no graphics card', without], ['memory', memory]] as const).map(async ([n, f]) => [n, await f().catch((e: Error) => [`FAIL  ${n} stopped: ${e.message.slice(0, 500)}`])] as const))) console.log(`[${name}]\n${lines.join('\n')}`);
await browser.close(); site.close(); process.exit();
