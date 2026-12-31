// Holding the smart cube any way, as it shows on the Solve page: the line under "Live cube", the centers that pulse, and never a wrong turn that isn't one.
// Usage: node tools/check-hold.ts [website folder] [part]
import assert from 'node:assert/strict'; import { chromium } from './chrome.ts'; import type { Page } from 'playwright-core'; import { HOLDS } from '../src/smart/HoldFinder.ts';
import { pretendScript, turn } from './pretend.ts'; import { records as solveRecords } from './scenes-step-3.ts'; import { serveSite } from './serve-site.ts'; import { steps } from './use-cross.ts'; import { openPage } from './use-own.ts'; import { waitFor } from './use-page.ts'; import { connect, said } from './use-smart.ts'; import { ready, scrambleText } from './use-timer.ts';
const [folder = 'dist', part] = process.argv.slice(2); const site = await serveSite(folder, 4840); const b = await chromium.launch({ channel: 'chrome' });
const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true });
/** Counts what is drawn, writes down how bright the pulse is, and can let time pass. */
const watch = () => {
  const w = window as any; w.draws = 0; w.pulses = []; w.skipped = 0; w.bad = 0; const real = performance.now.bind(performance); performance.now = () => real() + w.skipped;
  const gl = WebGL2RenderingContext.prototype; const names = new WeakMap(); const where = gl.getUniformLocation; gl.getUniformLocation = function (p, n) { const l = where.call(this, p, n); if (l) names.set(l, n); return l; };
  const set = gl.uniform1f; gl.uniform1f = function (l, v) { if (l && names.get(l) === 'pulse') w.pulses.push([performance.now(), v]); return set.call(this, l, v); };
  const color = gl.uniform3fv; gl.uniform3fv = function (this: any, l: any, ...v: any[]) { if (l && names.get(l) === 'glow') w.color = [...v[0]]; return (color as any).call(this, l, ...v); } as any;
  const draw = gl.drawElementsInstanced; gl.drawElementsInstanced = function (...a) { w.draws++; return draw.apply(this, a); };
  new MutationObserver(() => { if (document.querySelector('.tile.bad, .tile.bad-later') || /Wrong turn/.test(document.querySelector('.timer .say')?.textContent ?? '')) w.bad++; }).observe(document, { subtree: true, childList: true, characterData: true, attributes: true });
};
async function open(settings: object = {}, reduced = false): Promise<Page> {
  const p = await (await b.newContext({ viewport: { width: 1100, height: 700 }, ...(reduced && { reducedMotion: 'reduce' as const }) })).newPage(); p.setDefaultTimeout(8000); p.on('pageerror', (e) => console.log(`FAIL  page: ${e}`)); p.on('console', (m) => { if (m.type() === 'warning' || m.type() === 'error') console.log(`FAIL  ${m.text().slice(0, 300)}`); });
  await p.addInitScript((d) => { if (!sessionStorage.getItem('pretend-desktop')) sessionStorage.setItem('pretend-desktop', JSON.stringify(d)); }, { records: Object.fromEntries((solveRecords() as [string, string, unknown][]).map(([k, id, value]) => [`${k} ${id}`, { kind: k, id, value }])), recordings: {}, settings, backup: '2999-01-01' }); await p.addInitScript(watch); await p.addInitScript({ content: await pretendScript() });
  await p.goto(site.url); await p.locator('.case-row').first().waitFor(); await connect(p); await openPage(p, 'Solve'); await ready(p); await p.locator('.tile.next').waitFor(); return p;
}
const hold = (p: Page, top: string, front: string) => p.evaluate(([t, f]) => (window as any).__pretend.hold(t, f), [top, front]);
const line = async (p: Page) => ((await p.locator('.known-hold').count()) ? p.locator('.known-hold').innerText() : null);
const count = (p: Page, what: 'draws' | 'bad') => p.evaluate((k) => (window as any)[k] as number, what);
/** How bright the pulse was in the time from now on. */
const pulses = async (p: Page, ms: number): Promise<[number, number][]> => { await p.evaluate(() => { (window as any).pulses.length = 0; }); await p.waitForTimeout(ms); return p.evaluate(() => (window as any).pulses); };
const drawn = async (p: Page, ms: number) => { const n = await count(p, 'draws'); await p.waitForTimeout(ms); return (await count(p, 'draws')) - n; };
const NEW = 'Hold your cube any way you like', FINDING = 'Finding out how you hold it…';
/** Turns the scramble until the line says the colors. Returns the moves that are left. */
async function untilFound(p: Page, text: string): Promise<string[]> { const moves = text.split(' '); while (!/ on top, /.test((await line(p)) ?? '')) { await turn(p, moves.shift()!); await p.waitForTimeout(30); assert.ok(moves.length > 5); } return moves; }
const back = (text: string) => text.split(' ').reverse().map((m) => (m.endsWith('2') ? m : m.endsWith("'") ? m[0] : `${m}'`)).join(' ');

const parts: Record<string, () => Promise<string[]>> = {
  async line() {
    const p = await open(); const { did, step } = steps(p); await hold(p, 'Blue', 'Red'); const text = await scrambleText(p); let left: string[] = [];
    await step('before the first turn, while finding out, and then the colors, all with the cube held in another way than before', async () => { assert.equal(await line(p), NEW); assert.equal((await pulses(p, 300)).length, 0); assert.equal(await drawn(p, 500), 0, 'nothing is drawn yet'); await turn(p, text.split(' ')[0]); await p.waitForTimeout(150); assert.equal(await line(p), FINDING); assert.equal((await pulses(p, 300)).length, 0, 'nothing glows before it is certain'); left = await untilFound(p, text.split(' ').slice(1).join(' ')); assert.equal(await line(p), 'Blue on top, red in front'); assert.equal(await count(p, 'bad'), 0); });
    await step('the centers pulse: 0.7 s bright, 1.5 s down and up again, and a turn in between doesn’t start it over', async () => {
      const sleep = p.evaluate(() => { (window as any).pulses.length = 0; }); await sleep; await p.waitForTimeout(1500); await turn(p, left.shift()!); await p.waitForTimeout(1700); await turn(p, left.shift()!); await p.waitForTimeout(6000); const all = await p.evaluate(() => (window as any).pulses as [number, number][]);
      const lows = all.filter(([, v], i) => i > 0 && i < all.length - 1 && v < 0.2 && v <= all[i - 1][1] && v < all[i + 1][1]).map(([t]) => t); assert.ok(lows.length >= 3, `${lows}`); lows.slice(1).forEach((t, i) => assert.ok(Math.abs(t - lows[i] - 2200) < 60, `${t - lows[i]} ms from one to the next`));
      const dip = all.filter(([t]) => t > lows[1] - 900 && t < lows[1] + 900); const from = dip.find(([, v]) => v < 0.995)![0], to = dip.findLast(([, v]) => v < 0.995)![0]; assert.ok(Math.abs(to - from - 1430) < 90, `${to - from} ms below full`); assert.ok(Math.min(...dip.map(([, v]) => v)) < 0.01); });
    await step('a wrong turn is red and shows the way back, and the colors stay and pulse', async () => { const next = left[0]; const wrong = ['U', 'R', 'F'].find((f) => 'URFDLB'.indexOf(f) % 3 !== 'URFDLB'.indexOf(next[0]) % 3 && 'URFDLB'.indexOf(f) % 3 !== 'URFDLB'.indexOf(text.split(' ')[text.split(' ').length - left.length - 1][0]) % 3)!; await turn(p, wrong); assert.equal(await said(p), 'Wrong turn. Do the red moves to get back'); assert.deepEqual(await p.locator('.scramble .tile').allInnerTexts(), [`${wrong}'`]); assert.equal(await line(p), 'Blue on top, red in front'); assert.ok((await pulses(p, 1800)).length > 10); await turn(p, `${wrong}'`); assert.equal(await scrambleText(p), text); });
    await step('after 30 s without a turn it stays at its brightest and nothing is drawn, until the next turn', async () => { await p.evaluate(() => { (window as any).skipped += 31_000; }); await p.waitForTimeout(2600); assert.equal(await drawn(p, 1500), 0); assert.equal(await p.evaluate(() => (window as any).pulses.at(-1)[1]), 1); await turn(p, left.shift()!); assert.ok((await pulses(p, 1800)).some(([, v]) => v < 0.5)); });
    await step('once it’s scrambled the line and the glow are gone, and a cube that lies still isn’t drawn', async () => { await turn(p, left.join(' ')); await waitFor('Scrambled', async () => /^Scrambled/.test(await said(p))); assert.equal(await line(p), null); await p.waitForTimeout(700); assert.equal(await drawn(p, 1000), 0); assert.equal(await count(p, 'draws') > 0, true); await turn(p, back(text)); await waitFor('the next', async () => (await line(p)) === NEW); });
    await step('back to where several ways were left the colors and the glow go away, and at the start everything is open', async () => { await hold(p, 'Green', 'Yellow'); const next = await scrambleText(p); const rest = await untilFound(p, next); const done = next.split(' ').slice(0, next.split(' ').length - rest.length); await turn(p, back(done.at(-1)!)); await p.waitForTimeout(200); assert.equal(await line(p), FINDING); assert.equal((await pulses(p, 400)).length, 0); if (done.length > 1) await turn(p, back(done.slice(0, -1).join(' '))); await p.waitForTimeout(100); assert.equal(await line(p), NEW); await hold(p, 'Orange', 'White'); await untilFound(p, next); assert.equal(await line(p), 'Orange on top, white in front'); });
    return did;
  },
  async row() {
    const p = await open(); const { did, step } = steps(p); await step('14 scrambles and solves in a row, each held in another way, while the sensor believes the old one: no wrong turn, not for a moment', async () => {
      for (let n = 0; n < 14; n++) { const held = HOLDS[(n * 7 + 3) % 24]; await waitFor('the next', async () => (await line(p)) === NEW); await hold(p, held.top, held.front); const text = await scrambleText(p); const bad = await count(p, 'bad'); for (const m of text.split(' ')) { await turn(p, m); await p.waitForTimeout(15); const now = await line(p); if (now && / on top, /.test(now)) assert.equal(now, `${held.top} on top, ${held.front.toLowerCase()} in front`); } await waitFor('Scrambled', async () => /^Scrambled/.test(await said(p))); assert.equal(await count(p, 'bad'), bad, `${held.top} ${held.front}: ${text}`); await turn(p, back(text)); }
      await waitFor('the last', async () => (await line(p)) === NEW); const all = (await p.evaluate(() => Object.values((window as any).__saved.recordings))) as { top: string; front: string }[]; assert.deepEqual(all.map((r) => `${r.top} ${r.front}`), Array.from({ length: 14 }, (_, n) => HOLDS[(n * 7 + 3) % 24]).map((h) => `${h.top} ${h.front}`)); });
    return did;
  },
  async calm() { const p = await open({}, true); const { did, step } = steps(p); await step('with fewer animations it only glows steadily, and nothing is drawn', async () => { await untilFound(p, await scrambleText(p)); await p.waitForTimeout(600); assert.equal(await drawn(p, 2500), 0); assert.deepEqual([...new Set(await p.evaluate(() => (window as any).pulses.map((x: number[]) => x[1])))], [1]); }); return did; },
  async elsewhere() {
    const p = await open({ highlight: false }); const { did, step } = steps(p);
    await step('it glows with "Highlight pieces" off, because it isn’t a help for solving', async () => { await untilFound(p, await scrambleText(p)); assert.ok((await pulses(p, 1800)).length > 10); });
    await step('nothing of it with the setting off, or in a Trainer', async () => { await button(p, 'View').click(); await p.getByRole('switch', { name: 'Any color on top' }).click(); await p.keyboard.press('Escape'); assert.equal(await line(p), null); await p.waitForTimeout(400); assert.equal((await pulses(p, 400)).length, 0); await button(p, 'View').click(); await p.getByRole('switch', { name: 'Any color on top' }).click(); await p.keyboard.press('Escape'); await waitFor('it again', async () => (await line(p)) === NEW); for (const name of ['OLL', 'F2L']) { await openPage(p, name); await p.getByRole('tab', { name: 'Trainer' }).click(); await ready(p); await p.locator('.tile.next').waitFor(); assert.equal(await line(p), null); } });
    return did;
  },
  async theme() {
    const p = await open({ cubeStyle: 'white', theme: 'system' }); const { did, step } = steps(p); const green = async () => { await p.waitForTimeout(300); return p.evaluate(() => Math.round((window as any).color[1] * 255)); };
    await step('on White the glow is bright on dark and dark on light, and follows Windows while it’s on screen', async () => { await p.emulateMedia({ colorScheme: 'dark' }); await untilFound(p, await scrambleText(p)); assert.equal(await green(), 255); await p.emulateMedia({ colorScheme: 'light' }); assert.ok((await green()) < 130); await p.emulateMedia({ colorScheme: 'dark' }); assert.equal(await green(), 255); });
    return did;
  },
  async fast() {
    const p = await open(); const { did, step } = steps(p); await step('fast turning during the pulse stays smooth, and fully sharp', async () => { const text = await scrambleText(p); const rest = await untilFound(p, text); const gaps = p.evaluate(async () => { const all: number[] = []; let last = performance.now(); const end = last + 5000; while (last < end) { await new Promise(requestAnimationFrame); const now = performance.now(); all.push(now - last); last = now; } return all.sort((x, y) => x - y); }); for (let i = 0; i < 40; i++) { const m = rest[0][0]; await turn(p, i % 2 ? `${m}'` : m); await p.waitForTimeout(60); } const all = await gaps; assert.ok(all[Math.floor(all.length * 0.98)] < 25, `98% within ${all[Math.floor(all.length * 0.98)]} ms`); const sharp = await p.evaluate(() => { const c = document.querySelector<HTMLCanvasElement>('.stage canvas')!; return c.width / c.clientWidth; }); assert.ok(sharp > 1.99, `${sharp}`); assert.equal(await line(p), 'White on top, green in front'); });
    return did;
  },
};
const names = Object.keys(parts).filter((n) => !part || n === part);
for (const [name, did] of [...await Promise.all(names.filter((n) => n !== 'fast').map(async (n) => [n, await parts[n]().catch((e: Error) => [`FAIL  ${n} stopped: ${e.message.slice(0, 500)}`])] as const)), ...(names.includes('fast') ? [['fast', await parts.fast()] as const] : [])]) console.log(`[${name}]\n${did.join('\n')}`);
await b.close(); process.exit();
