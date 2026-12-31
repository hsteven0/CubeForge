// The Planner with the pretend smart cube, on the finished website: every way someone can go with a scramble. After each step the cube on screen is compared with
// the real one. Usage: node tools/check-cross-cube.ts <dark | light> [website folder]
import assert from 'node:assert/strict'; import type { Page } from 'playwright-core';
import { inverse, type Move } from '../src/cube/notation.ts'; import { chromium } from './chrome.ts'; import { addPretend, pretend, turn } from './pretend.ts'; import { serveSite } from './serve-site.ts';
import { countOf, solutionTiles, steps, usual } from './use-cross.ts'; import { openPage } from './use-own.ts'; import { waitFor } from './use-page.ts'; import { connect } from './use-smart.ts'; import { ready, scrambleText } from './use-timer.ts';
const theme = process.argv[2] === 'light' ? 'Light' : 'Dark'; const site = await serveSite(process.argv[3] ?? 'dist', theme === 'Light' ? 4872 : 4871); const b = await chromium.launch({ channel: 'chrome' });
const page: Page = await b.newPage({ viewport: { width: 1100, height: 700 } }); page.setDefaultTimeout(9000); const errors: string[] = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await addPretend(page);
// Time can jump ahead, and every position that is put on screen at once is counted.
await page.addInitScript(() => { const w = window as any, now = performance.now.bind(performance); w.__ahead = 0; performance.now = () => now() + w.__ahead; });
await page.goto(site.url); const button = (name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' });
await openPage(page, 'Settings'); await page.getByRole('tab', { name: 'Appearance' }).click(); await button(theme).click(); await connect(page); await openPage(page, 'Cross'); await button('New scramble').click(); await ready(page);
const { did, step: plainStep } = steps(page); const only = process.env.ONLY; const step = async (name: string, work: () => Promise<void>) => { if (only && !name.includes(only)) return; const n = did.length; await plainStep(name, work); console.log(did.slice(n).join('\n')); if (process.env.SHOTS && did.at(-1)!.startsWith('FAIL')) await page.screenshot({ path: `${process.env.SHOTS}/${did.length}.png` }); }; const heading = () => page.locator('.plan h2').evaluate((e) => e.firstChild!.textContent!); const position = () => page.locator('.position').innerText(); const text = (where: string) => page.locator(where).innerText();
const picture = async () => { await page.waitForTimeout(330); return (await page.locator('.stage > .cube').screenshot({ animations: 'disabled' })).toString('base64'); };
/** Pressing this changes nothing about the cube on screen. The height of the panel can change, so only its state is compared: a turn there and back looks the same. */
const state = () => page.evaluate(() => { const p = (window as any).__pretend.link.cube.state; return JSON.stringify(p); });
async function scramble() {
  await waitFor('the scramble', async () => (await page.locator('.scramble .tile.next, .scramble .tile.ok').count()) > 0);
  for (let i = 0; i < 70 && (await page.locator('.scramble .tile.next, .scramble .tile.bad').count()); i++) { const tile = page.locator('.scramble .tile.bad, .scramble .tile.next').first(); const half = (await tile.getAttribute('class'))!.includes('half'); const m = (await tile.innerText()).trim(); await turn(page, half ? m[0] : m); await page.waitForTimeout(25); }
  await waitFor('scrambled', async () => (await page.locator('.scramble .tile.ok').count()) > 0);
}
/** Turns what the tiles say, from the first one that isn't done. */
async function follow() {
  for (let i = 0; i < 60; i++) {
    const h = await heading(); if (!['Back to the scramble', 'Solution', 'From here'].includes(h)) return; const bad = page.locator('.position.bad'); if (await bad.count()) { await turn(page, (await bad.innerText()).split(' ')[1]); await page.waitForTimeout(130); continue; }
    const all = await page.locator('.plan .tile').evaluateAll((l) => l.map((t) => ({ m: t.firstChild!.textContent!, c: t.className }))); const at = all.findLastIndex((t) => /\b(now|done|fills)\b/.test(t.c)) + 1; if (at >= all.length) return;
    const whole = all.findIndex((t) => t.m[0] === 'y'); const half = /half/.test(all[at].c); const next = at === whole ? at + 1 : at; const m = whole >= 0 && next > whole ? usual([all[whole].m, all[next].m])[0] : all[next].m; await turn(page, half ? m[0] : m); await page.waitForTimeout(150);
  }
  throw new Error('It never ends.');
}
const isDone = async () => { const [done, all] = /Move (\d+) of (\d+)/.exec(await position())!.slice(1); assert.equal(done, all); };
await step('own turns are counted, and the bar has two ways out', async () => {
  await scramble(); assert.equal(await page.locator('.ways-out').count(), 0); await turn(page, "R U F'"); await waitFor('3 turns', async () => (await text('.ways-out')) === '3 turns'); await turn(page, 'F'); await waitFor('2 turns', async () => (await text('.ways-out')) === '2 turns');
  await page.locator('.ways-out').click(); assert.match(await text('.ways-out'), /^2 turns\s*Back to the scramble\s*Solve from here\s*×$/); await page.locator('.ways-out .close').click(); assert.equal(await text('.ways-out'), '2 turns');
});
await step('a hint and "Show solution" leave the cube alone, and the way back comes first', async () => {
  const real = await state(); const before = await picture(); await page.locator('.hint-row button').first().click(); assert.equal(await picture(), before); await button('Show solution').click(); assert.equal(await state(), real); assert.match(await text('.plan .case-title p'), /^First back to the scramble, then the solution\.$/);
  assert.deepEqual((await solutionTiles(page, '.plan')).slice(0, 2), ["U'", "R'"]); for (const name of ['Play', 'Back to start', 'Undo one move', 'Next move']) assert.ok(await button(name).isDisabled(), name); await page.keyboard.press('ArrowRight'); await page.keyboard.press('Space'); assert.match(await position(), /^Move 0 /);
  await turn(page, "U'"); await waitFor('one', async () => (await position()).startsWith('Move 1 ')); await turn(page, 'U'); await waitFor('none', async () => (await position()).startsWith('Move 0 ')); await turn(page, 'D'); await waitFor('a wrong one', async () => (await position()) === "Undo D'"); assert.equal(await page.locator('.plan .tile.bad').count(), 1); await follow(); await isDone();
});
await step('another solution from the list, from wherever the cube is', async () => {
  const cards = page.locator('.solution-card'); for (let i = 1; i < await cards.count(); i++) { const real = await state(); await cards.nth(i).click(); assert.equal(await state(), real); assert.match(await text('.plan .case-title p'), /^First back/); await follow(); await isDone(); }
});
await step('"Try it again" leads back to the scramble, and then the hints are closed', async () => {
  await button('Try it again').click(); assert.equal(await heading(), 'Back to the scramble'); await follow(); await waitFor('the plan', async () => (await heading()) === 'Plan it in your head'); assert.equal(await page.locator('.hint-row .open').count(), 0); assert.equal(await page.locator('.scramble .tile.ok').count() > 0, true);
});
await step('"Back to the scramble", and "Solve from here" with its text', async () => {
  await turn(page, 'L D2 B'); await page.locator('.ways-out').click(); await button('Back to the scramble').click(); assert.deepEqual(await solutionTiles(page, '.plan'), ["B'", 'D2', "L'"]); await follow(); await waitFor('the plan', async () => (await heading()) === 'Plan it in your head');
  await turn(page, "L' D"); await page.locator('.ways-out').click(); const real = await state(); await button('Solve from here').click(); await waitFor('from here', async () => (await heading()) === 'From here'); assert.equal(await state(), real); assert.match(await position(), /^Move 0 /); assert.match(await text('.from-here'), /^From where your cube was/);
  await page.evaluate(() => { Object.defineProperty(navigator.clipboard, 'writeText', { configurable: true, value: async (t: string) => { (window as any).copied = t; } }); }); await page.locator('.copy').click(); assert.match(await page.evaluate(() => (window as any).copied), /\nThen I turned: (L' D|D L')\nSolution: /);
  await follow(); await isDone(); await button('Try it again').click(); await follow(); await waitFor('the plan', async () => (await heading()) === 'Plan it in your head');
});
await step('solving it yourself, and comparing', async () => {
  const moves = inverse((await scrambleText(page)).split(' ') as Move[]); await turn(page, moves.join(' ')); await waitFor('solved', async () => /^Solved in \d+ moves?$/.test(await heading())); assert.match(await text('.plan .case-title p'), /^(It can be done in \d\.|That’s as short as it gets\.)$/); assert.equal(await page.locator('.ways-out').count(), 0); await button('Compare solutions').click(); await follow(); await isDone();
});
await step('the bar opens by itself after two minutes, but not right after a turn, and only once', async () => {
  await button('New scramble').click(); await page.waitForTimeout(400); await scramble(); await turn(page, 'R'); await page.waitForTimeout(100); await page.evaluate(() => { (window as any).__ahead += 118_000; }); await page.waitForTimeout(700); assert.equal(await text('.ways-out'), '1 turn'); await turn(page, 'U'); await page.evaluate(() => { (window as any).__ahead += 3000; }); await waitFor('Stuck?', async () => (await text('.ways-out')).startsWith('Stuck?'));
  await page.locator('.ways-out .close').click(); await page.evaluate(() => { (window as any).__ahead += 500_000; }); await page.waitForTimeout(700); assert.equal(await text('.ways-out'), '2 turns');
});
await step('a lost connection: the cube on screen stays, and it goes on when it is back', async () => {
  await pretend(page, (p) => { p.link.nearby = false; p.link.drop(); }); await page.locator('.tag.lost').waitFor(); assert.equal(await text('.ways-out'), '2 turns');
  await pretend(page, (p) => { p.link.nearby = true; p.link.advertise(); }); await waitFor('it to be back', async () => { await pretend(page, (p) => { p.link.advertise(); }); return (await page.locator('.tag.live').count()) === 1; }); assert.equal(await text('.ways-out'), '2 turns');
  await button('Show solution').click(); await follow(); await isDone();
});
await step('the tile that turns the whole cube: with the sensor and without it', async () => {
  // Only with pairs at random.
  await button('Options').click(); await button('Pick at random').click(); await page.locator('.hint-row').waitFor();
  for (const seen of [true, false]) {
    let tiles: string[] = []; for (let i = 0; i < 40; i++) { await button('New scramble').click(); await page.waitForTimeout(250); await waitFor('one', async () => (await page.locator('.hint-row').count()) === 1); await button('Show solution').click(); tiles = await solutionTiles(page, '.plan'); if (tiles[0][0] === 'y') break; }
    assert.equal(tiles[0][0], 'y'); await scramble(); await page.waitForTimeout(100); assert.match(await page.locator('.first-hold').innerText(), /^(Red|Orange|Blue) in front/); const first = page.locator('.first-hold .tile'); assert.doesNotMatch((await first.getAttribute('class'))!, /now|done/);
    if (seen) { await page.evaluate((t) => { const p = (window as any).__pretend, half = ({ y: -45, "y'": 45, y2: 90 } as any)[t] * Math.PI / 180; for (const part of [0, 0.3, 0.6, 1]) p.link.hold({ w: Math.cos(half * part), x: 0, y: 0, z: Math.sin(half * part) }); }, tiles[0]); await waitFor('the tile', async () => /now|done/.test((await first.getAttribute('class'))!)); assert.equal(await position(), `Move 0 of ${countOf(tiles)}`); }
    await turn(page, usual(tiles)[0]); await waitFor('the first move', async () => (await position()).startsWith('Move 1 ')); assert.match((await first.getAttribute('class'))!, /done/); await follow(); await isDone();
  }
});
await step('leaving the page and coming back in the middle', async () => {
  const before = await position(); await turn(page, 'R'); await openPage(page, 'PLL'); await openPage(page, 'Cross'); assert.equal(await heading(), 'Solution'); assert.ok(before); await follow(); await isDone();
});
await step('after the Trainer, the solution starts with the way back too', async () => {
  await page.evaluate(() => { (window as any).__ahead = 0; });
  // Taking the scramble back leads to the cube before it, so that one has to have the same pair in already.
  await button('Options').click(); await page.locator('.slots').getByRole('button', { name: 'Back right' }).click(); await page.locator('.hint-row').waitFor(); await scramble(); await button('Show solution').click(); assert.equal(await page.locator('.first-hold').count(), 0, 'a picked pair'); await follow(); await isDone();
  await page.getByRole('tab', { name: 'Trainer' }).click(); await page.waitForTimeout(300); await scramble(); await page.keyboard.down('Space'); await page.locator('.timer.ready').waitFor(); await page.keyboard.up('Space'); await page.locator('.timer.inspecting').waitFor(); await turn(page, inverse((await scrambleText(page)).split(' ') as Move[]).join(' ')); await page.locator('.timer.idle').waitFor();
  await button('Show solution').click(); await button('Step through it').click(); assert.match(await text('.plan .case-title p'), /^First back to the scramble/); await follow(); await isDone();
});
console.log(`page problems: ${errors.length ? errors.join('\n') : 'none'}`); await b.close(); site.close(); process.exit(did.some((d) => d.startsWith('FAIL')) || errors.length ? 1 : 0);
