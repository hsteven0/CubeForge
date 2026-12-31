// Uses the Cross page like a person would. Works in Chrome and in the real app.
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import type { Slot } from '../src/cases/cases.ts';
import { type Color, sideColors } from '../src/cube/colors.ts';
import { asUsual, TURN_TO } from '../src/cross/holding.ts';
import { hasCross } from '../test/cross-check.ts';
import { openPage } from './use-own.ts';
import { waitFor } from './use-page.ts';
import { ready, scrambleText, solve as plainSolve } from './use-timer.ts';

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' });
const tab = (page: Page, name: string) => page.getByRole('tab', { name }).click();
const heading = (page: Page) => page.locator('.plan h2').evaluate((e) => e.firstChild!.textContent!);
const said = (page: Page) => page.locator('.timer .say').innerText();
const time = (page: Page) => page.locator('.timer .time').innerText();
const count = (page: Page) => page.locator('.session-head span').innerText();
const option = (page: Page, name: string) => page.locator('.cross-options').getByRole('button', { name, exact: true });
const hint = (page: Page, number: number) => page.locator('.hint-row button').nth(number);
/** The tiles of a solution. The first one may only turn the whole cube. */
export const solutionTiles = (page: Page, where = '.solution-tiles') => page.locator(`${where} .tile`).evaluateAll((all) => all.map((t) => t.firstChild!.textContent!));
const isWhole = (move: string) => 'xyz'.includes(move[0]);
/** The same turns for a cube that isn't turned as a whole, like a smart cube calls them. */
export const usual = (tiles: readonly string[]): string[] => { const front = isWhole(tiles[0]) ? TURN_TO.indexOf(tiles[0]) : 0; return asUsual(tiles.filter((m) => !isWhole(m)), front as 0); };
export const countOf = (tiles: readonly string[]) => tiles.filter((m) => !isWhole(m)).length;
export const openCrossTab = async (page: Page, name: 'Planner' | 'Trainer') => { await openPage(page, 'Cross'); await tab(page, name); };
/** Holds, lets go to inspect, and waits a moment. */
export async function inspect(page: Page, ms = 100): Promise<void> {
  await page.keyboard.down('Space'); await page.locator('.timer.ready').waitFor(); await page.keyboard.up('Space');
  await page.locator('.timer.inspecting').waitFor(); await page.waitForTimeout(ms);
}
export async function solveCross(page: Page, inspection = 100, ms = 100): Promise<void> {
  await inspect(page, inspection); await page.keyboard.press('Space'); await page.locator('.timer.running').waitFor();
  await page.waitForTimeout(ms); await page.keyboard.press('Space'); await page.locator('.timer.idle').waitFor();
}
/** Steps never stop the others, so one run shows everything that is wrong. */
export function steps(page: Page) {
  const did: string[] = [];
  return { did, step: async (name: string, work: () => Promise<void>) => {
    try { await work(); did.push(`ok    ${name}`); } catch (e) {
      did.push(`FAIL  ${name}: ${e instanceof Error ? e.message.split('\n').slice(0, 7).join(' ') : e}`);
      await page.keyboard.up('Space'); await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
    }
  } };
}
const WORDS: Record<string, Slot> = { 'front right': 'FR', 'front left': 'FL', 'back left': 'BL', 'back right': 'BR' };
const slotsIn = (text: string) => Object.entries(WORDS).filter(([w]) => text.includes(w)).map(([, s]) => s);

export async function useCross(page: Page): Promise<string[]> {
  const { did, step } = steps(page);
  await step('Planner: empty at first, with the usual options', async () => {
    await openPage(page, 'Cross');
    await waitFor('the solver', async () => (await page.locator('.plan p').innerText()).startsWith('Get a scramble'), 60000);
    assert.equal(await heading(page), 'Ready to plan a cross?'); assert.equal(await page.locator('.scramble').count(), 0);
assert.deepEqual(await page.locator('.cross-options [aria-pressed=true]').allInnerTexts(), ['X-Cross', 'BR', '7', '8', 'Any']); assert.match(await page.locator('.cross-options').innerText(), /The shortest solution takes 7 or 8 moves\./);
  });
  await step('a new scramble is there at once, and every hint opens and closes by itself', async () => {
    await page.waitForTimeout(400); const start = Date.now(); await button(page, 'New scramble').click(); await ready(page);
    assert.ok(Date.now() - start < 300, `${Date.now() - start} ms`);
    assert.equal(await heading(page), 'Plan it in your head'); const open = () => page.locator('.hint-row .open').count(); const text = (n: number) => hint(page, n).locator('b').innerText();
    assert.deepEqual([await open(), await text(0), await text(3)], [0, '?', '?']);
    await hint(page, 2).click(); assert.equal(await open(), 1); assert.match(await text(2), /^(y'? |y2 )?[RUFLDB][2']?$/); await page.keyboard.press('ArrowDown'); assert.match(await text(0), /^\d( or \d)?$/); assert.equal(await text(1), '?');
    await page.keyboard.press('ArrowDown'); assert.match(await text(1), /glowing/i); assert.equal(await text(3), '?'); await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown'); assert.equal(await open(), 4); assert.match(await text(3), /^\S+ \S+$/);
    await hint(page, 1).click(); assert.deepEqual([await open(), await text(1)], [3, '?']); await hint(page, 1).click(); assert.equal(await page.locator('.hint-row [title], .ways-out[title]').count(), 0, 'no tooltips');
  });
  await step('the solution solves it, and plays move by move', async () => {
    const first = await hint(page, 2).locator('b').innerText(), then = await hint(page, 3).locator('b').innerText(), moves = await hint(page, 0).locator('b').innerText();
    await button(page, 'Show solution').click(); await page.locator('.solution-card').first().waitFor();
    const tiles = await solutionTiles(page, '.plan'), n = countOf(tiles), about = await page.locator('.plan .case-title p').innerText(); assert.equal(await page.locator('.plan .tile[title]').count(), 0);
    assert.equal(about, `X-Cross, back right in ${n} moves`); assert.ok(moves.endsWith(`${n}`)); assert.equal(`${first} ${then}`, tiles.slice(0, tiles.length - n + 3).join(' '));
    assert.ok(hasCross([...(await scrambleText(page)).split(' '), ...usual(tiles)], ['BR'], sideColors('White', 'Green')));
    await page.keyboard.press('ArrowRight'); if (tiles.length > n) { await waitFor('the whole cube', async () => (await page.locator('.plan .tile.now').count()) === 1); assert.equal(await page.locator('.position').innerText(), `Move 0 of ${n}`); await page.keyboard.press('ArrowRight'); } await waitFor('one move', async () => (await page.locator('.position').innerText()) === `Move 1 of ${n}`);
    await page.locator('.plan .tile').nth(tiles.length - n + 2).click(); await waitFor('move 3', async () => (await page.locator('.position').innerText()) === `Move 3 of ${n}` && !(await button(page, 'Pause').count()));
    await page.locator('h1').click(); await page.keyboard.press('Space'); await waitFor('the end', async () => (await button(page, 'Play again').count()) === 1);
    await page.keyboard.press('Enter'); assert.equal(await page.locator('.position').innerText(), `Move 0 of ${n}`);
  });
  await step('every card of the list solves it, and says what fits', async () => {
    const cards = page.locator('.solution-card'), n = await cards.count(); assert.ok(n >= 1 && n <= 4); assert.match(await page.locator('.solutions .order').innerText(), /^Nicest to turn first\s*(Easy|Medium|Hard) to see$/); assert.match(await cards.first().innerText(), /Nicest/);
    for (let i = 0; i < n; i++) {
      await cards.nth(i).click(); await waitFor('the card', async () => (await cards.nth(i).getAttribute('aria-pressed')) === 'true'); const tiles = await solutionTiles(page, '.plan'), text = await cards.nth(i).innerText();
      assert.ok(hasCross([...(await scrambleText(page)).split(' '), ...usual(tiles)], ['BR'], sideColors('White', 'Green')), `card ${i}`); assert.equal((await cards.nth(i).locator('.moves').innerText()).replace(/\s+/g, ' '), tiles.join(' ')); assert.ok(text.startsWith(`${countOf(tiles)} moves`));
      const side = usual([tiles[0].startsWith('y') ? tiles[0] : 'F', 'F'])[0]; assert.equal(/(\w+) in front/.exec(text)?.[1] ?? 'Green', tiles[0].startsWith('y') ? sideColors('White', 'Green')[side as 'F'] : 'Green');
      const thumb = /(Left|Right) thumb [a-z ]+/.exec(text)?.[0] ?? ''; assert.equal((await page.locator('.solution-tiles .thumb').allInnerTexts()).join(), thumb);
    }
    await cards.first().click(); await waitFor('the first', async () => (await cards.first().getAttribute('aria-pressed')) === 'true');
  });
  await step('Copy: the text leads to a solved cross, and says so when it does not work', async () => {
    const copy = async (work: () => Promise<unknown>) => { await page.evaluate(() => { const w = window as any; w.copied = null; w.works = true; Object.defineProperty(navigator.clipboard, 'writeText', { configurable: true, value: async (t: string) => { if (!w.works) throw new Error('no'); w.copied = t; } }); }); await work(); return page.evaluate(() => (window as any).copied as string | null); };
    const text = (await copy(() => page.locator('.copy').click()))!; assert.equal(await page.locator('.copy').innerText(), 'Copied'); await waitFor('Copy again', async () => (await page.locator('.copy').innerText()) === 'Copy');
    const line = (name: string) => new RegExp(`^${name}: ([^(\n]*?)(?: \\((.*)\\))?$`, 'm').exec(text)!; assert.match(text, /^X-Cross, back right\n/); assert.equal(line('Scramble')[1], await scrambleText(page)); assert.equal(line('Scramble')[2], 'white on top, green in front'); assert.match(text, /\nStart: .+\n.+\. Nicest\. (Easy|Medium|Hard) to see\./);
    assert.ok(hasCross([...line('Scramble')[1].split(' '), ...usual(line('Solution')[1].split(' '))], ['BR'], sideColors('White', 'Green')));
    await page.evaluate(() => { document.execCommand = () => false; }); await copy(async () => { await page.evaluate(() => { (window as any).works = false; }); await page.locator('.copy').click(); await waitFor('the truth', async () => (await page.locator('.copy').innerText()) === 'Copying didn’t work'); }); await page.evaluate(() => { delete (document as any).execCommand; delete (navigator.clipboard as any).writeText; });
  });
  await step('Try it again closes all hints, and the options are next to the list', async () => {
    await page.keyboard.press('ArrowRight'); await page.waitForTimeout(400); await button(page, 'Options').click(); assert.equal(await page.locator('.cross-options').count(), 1); await button(page, 'Try it again').click(); await waitFor('back', async () => (await heading(page)) === 'Plan it in your head'); assert.equal(await page.locator('.hint-row .open').count(), 0); assert.equal(await page.locator('.side-tabs').count(), 0);
  });
  await step('Apply to cube plays the scramble and ends in the same place', async () => {
    const picture = () => page.locator('.stage canvas').screenshot().then((b) => b.toString('base64'));
    await page.mouse.move(400, 20); const before = await picture(); await button(page, 'Apply to cube').click(); await page.mouse.move(400, 20); await page.waitForTimeout(250); assert.notEqual(await picture(), before);
    await page.waitForTimeout(150 * 24 + 500); assert.equal(await picture(), before);
  });
  await step('options: any numbers of moves together, none is any, and each type keeps its own', async () => {
    const about = async () => (await page.locator('.cross-options section').nth(-2).locator('p').innerText()); const on = async () => (await page.locator('.move-numbers [aria-pressed=true]').allInnerTexts()).join(' '); const old = await scrambleText(page);
    await option(page, '9+').click(); assert.equal(await about(), 'The shortest solution takes 7 moves or more.'); await waitFor('another one', async () => (await scrambleText(page).catch(() => old)) !== old); await waitFor('the plan', async () => (await heading(page)) === 'Plan it in your head');
    await option(page, 'XX-Cross').click(); assert.equal(await on(), '9 10'); await option(page, '9').click(); await option(page, '10').click(); assert.equal(await about(), 'Any number of moves.');
    await option(page, '≤8').click(); assert.equal(await about(), 'The shortest solution takes 8 moves or fewer.'); for (const see of ['Easy', 'Medium', 'Hard']) { await option(page, see).click(); await ready(page); await button(page, 'Show solution').click(); assert.match(await page.locator('.solutions .level').innerText(), new RegExp(`${see} to see`)); await button(page, 'Options').click(); }
    await option(page, 'Any').click(); await option(page, 'X-Cross').click(); assert.equal(await on(), '7 8 9+'); await option(page, '9+').click(); await option(page, 'XX-Cross').click(); await ready(page);
  });
  await step('pairs: picking, one more, and at random with an outline', async () => {
    assert.match(await page.locator('.cross-options').innerText(), /The other pair is random/);
    await page.locator('.slots').getByRole('button', { name: 'Front left' }).click(); assert.deepEqual(await page.locator('.slots [aria-pressed=true]').allInnerTexts(), ['BR', 'FL']);
    await page.locator('.slots').getByRole('button', { name: 'Back left' }).click(); assert.deepEqual(await page.locator('.slots [aria-pressed=true]').allInnerTexts(), ['BL', 'FL'], 'the oldest goes');
    await ready(page); await button(page, 'Show solution').click(); assert.match(await page.locator('.plan .case-title p').innerText(), /, front left and back left in \d+ moves$/);
    await button(page, 'Options').click(); await button(page, 'Pick at random').click(); await ready(page); await waitFor('two outlines', async () => (await page.locator('.slots .random').count()) === 2); assert.ok(await button(page, 'Random: on').isVisible());
  });
  await step('a picked pair keeps the usual side in front, and at random any side may be there again', async () => {
    const turned = async (n: number) => { let y = 0; for (let i = 0; i < n; i++) { await page.waitForTimeout(150); const old = await scrambleText(page); await button(page, 'New scramble').click(); await waitFor('another one', async () => (await scrambleText(page)) !== old); await button(page, 'Show solution').click(); await page.locator('.solution-card').first().waitFor(); for (const m of await page.locator('.solution-card .moves').allInnerTexts()) if (m.startsWith('y')) y++; assert.equal(await page.locator('.first-hold').count() > 0, (await page.locator('.solution-card .moves').first().innerText()).startsWith('y')); } return y; };
    const slot = async (name: string) => { if (await button(page, 'Options').count()) await button(page, 'Options').click(); await page.locator('.slots').getByRole('button', { name }).click(); await ready(page); await page.locator('.hint-row').waitFor(); };
    // The one on screen and every one after it, also the one that was made ahead of time.
    assert.ok((await turned(8)) > 0); await slot('Front left'); assert.equal(await turned(8), 0, 'one of two is picked'); await slot('Back left'); assert.equal(await turned(5), 0, 'both are'); await button(page, 'Options').click(); await button(page, 'Pick at random').click(); await page.locator('.hint-row').waitFor(); assert.ok((await turned(8)) > 0, 'at random again');
  });
  await step('the cross is at the bottom for any top and front, and its color is named', async () => {
    for (const [top, front] of [['Yellow', 'Orange'], ['Blue', 'White'], ['White', 'Green']] as [Color, Color][]) {
      await button(page, 'View').click(); await page.getByRole('group', { name: 'Top color' }).getByRole('button', { name: top }).click(); await page.getByRole('group', { name: 'Front color' }).getByRole('button', { name: front }).click(); await page.keyboard.press('Escape');
      if (await button(page, 'Show solution').count()) await button(page, 'Show solution').click(); await page.locator('.solution-card').first().waitFor();
      const slots = slotsIn(await page.locator('.plan .case-title p').innerText()); assert.equal(slots.length, 2);
      assert.ok(hasCross([...(await scrambleText(page)).split(' '), ...usual(await solutionTiles(page, '.plan'))], slots, sideColors(top, front)));
      // The names and the squares go with it.
      for (const [i, card] of (await page.locator('.solution-card').all()).entries()) { const first = (await card.locator('.moves').innerText()).split(/\s+/)[0]; if (first[0] !== 'y') continue; const side = usual([first, 'F'])[0] as 'F'; assert.match(await card.innerText(), new RegExp(`${sideColors(top, front)[side]} in front`), `card ${i}`); assert.match(await card.locator('.hold i').getAttribute('style') ?? '', new RegExp(sideColors(top, front)[side], 'i')); }
    }
  });
  await step('Trainer: goes on with the Planner’s scramble, unless its solution was on screen', async () => {
    if (await button(page, 'Options').count()) await button(page, 'Options').click(); await option(page, 'X-Cross').click(); await page.locator('.slots').getByRole('button', { name: 'Back right' }).click(); await ready(page);
    const fresh = await scrambleText(page); await tab(page, 'Trainer'); assert.equal(await scrambleText(page), fresh);
    assert.equal(await page.locator('.stage-goal').innerText(), 'Yellow cross\nplus back right pair'); assert.equal(await count(page), '0 solves'); assert.match(await said(page), /hold Space to start inspecting$/);
    await tab(page, 'Planner'); assert.equal(await scrambleText(page), fresh); await button(page, 'Show solution').click(); await tab(page, 'Trainer');
    await waitFor('another scramble', async () => (await scrambleText(page)) !== fresh);
  });
  await step('inspect, solve, stop, solution, next', async () => {
    const text = await scrambleText(page);
    await inspect(page, 1100); assert.equal(await time(page), '1'); assert.equal(await page.locator('.phase').innerText(), 'Inspection'); assert.match(await said(page), /^Plan your cross\. Press Space when you’re ready$/);
    assert.equal(await page.locator('.solving').evaluate((e) => getComputedStyle(e).backgroundColor), 'rgb(88, 88, 88)'); assert.ok(await button(page, 'Give up this solve').isVisible()); assert.equal(await page.locator('.sidebar').evaluate((e) => getComputedStyle(e).opacity), '0.18');
    await page.keyboard.press('Space'); await page.waitForTimeout(300);
    assert.equal(await page.locator('.phase').innerText(), 'Solve'); assert.match(await page.locator('.solving').evaluate((e) => getComputedStyle(e).outline), /4px solid rgb\(57, 255, 20\)/); assert.equal(await page.locator('.timer .time').evaluate((e) => getComputedStyle(e).color), 'rgb(57, 255, 20)');
    assert.equal(await button(page, 'Show solution').count(), 0, 'not before the end');
    await page.keyboard.press('Space'); assert.equal(await count(page), '1 solve'); assert.equal(await scrambleText(page), text); assert.equal(await said(page), 'Press Space for the next scramble');
    await button(page, 'Show solution').click(); const moves = await page.locator('.stage-hint .tile').allInnerTexts(); assert.equal(countOf(moves), moves.length, 'with a picked pair nothing turns the whole cube here either'); assert.ok(hasCross([...text.split(' '), ...usual(moves)], ['BR'], sideColors('White', 'Green')));
    await page.keyboard.press('Space'); await waitFor('the next one', async () => (await scrambleText(page)) !== text); assert.equal(await page.locator('.timer.idle').count(), 1, 'it does not start by itself');
    assert.match(await page.locator('.averages').innerText(), /Inspection\s*1\.\d\d/);
    await page.locator('button.solve-row').first().click(); assert.match(await page.locator('.solve-details .label').first().innerText(), /^X-Cross, inspected for 1\.\d\d$/); await button(page, 'Done').click();
  });
  await step('a way out during inspection and solve: Escape, Enter and the button. Nothing is saved', async () => {
    const text = await scrambleText(page);
    for (const out of [() => page.keyboard.press('Escape'), () => page.keyboard.press('Enter'), () => button(page, 'Give up this solve').click()]) {
      await inspect(page); await out(); await page.locator('.timer.idle').waitFor();
      await inspect(page); await page.keyboard.press('Space'); await page.locator('.timer.running').waitFor(); await out(); await page.locator('.timer.idle').waitFor();
    }
    assert.equal(await count(page), '1 solve'); assert.equal(await scrambleText(page), text);
  });
  await step('options in the side panel: Change and Done, and each type has its own times', async () => {
    await button(page, /^X-Cross, 7 or 8/).click(); assert.equal(await page.locator('.practicing span').last().innerText(), 'Done'); await option(page, 'Cross').click();
    assert.equal(await page.locator('.practicing span').first().innerText(), 'Cross, 5 or 6'); await page.locator('.practicing').click(); assert.equal(await page.locator('.session-head .button').innerText(), 'Cross ▾'); assert.equal(await count(page), '0 solves');
    await ready(page); await solveCross(page); assert.equal(await count(page), '1 solve');
    await page.locator('.practicing').click(); await page.keyboard.press('Escape'); assert.equal(await page.locator('.cross-options').count(), 0, 'Escape closes them');
    await page.locator('.practicing').click(); await option(page, 'X-Cross').click(); await ready(page); await inspect(page); assert.equal(await page.locator('.cross-options').count(), 0, 'and so does starting'); await page.keyboard.press('Escape'); assert.equal(await count(page), '1 solve');
  });
  await step('Step through it opens the solution in the Planner', async () => {
    await solveCross(page); const text = await scrambleText(page); await button(page, 'Show solution').click(); const moves = await page.locator('.stage-hint .tile').allInnerTexts();
    await button(page, 'Step through it').click(); assert.equal(await heading(page), 'Solution'); assert.equal(await scrambleText(page), text); assert.deepEqual(await page.locator('.plan .tile').allInnerTexts(), moves);
    const whole = moves.length - countOf(moves); for (let i = 0; i <= whole; i++) { await button(page, 'Next move').click(); await waitFor(`tile ${i}`, async () => (await page.locator('.plan .tile:is(.now, .done)').count()) === i + 1 && !(await button(page, 'Pause').count())); } assert.match(await page.locator('.position').innerText(), /^Move 1 /);
    await openPage(page, 'PLL'); await openPage(page, 'Cross'); assert.match(await page.locator('.position').innerText(), /^Move 1 /, 'it is still there after another page');
    await tab(page, 'Trainer'); await waitFor('a new scramble', async () => (await scrambleText(page)) !== text);
  });
  await step('previous and next scramble', async () => {
    const now = await scrambleText(page); await page.keyboard.press('ArrowRight'); await waitFor('next', async () => (await scrambleText(page)) !== now); await page.keyboard.press('ArrowLeft'); assert.equal(await scrambleText(page), now);
  });
  await step('Space never presses a button here either', async () => {
    const before = await count(page);
    for (const target of [page.getByRole('switch'), page.locator('.practicing')]) { await target.focus(); await page.keyboard.press('Space'); }
    assert.equal(await page.getByRole('switch').getAttribute('aria-checked'), 'false'); assert.equal(await page.locator('.cross-options').count(), 0); assert.equal(await count(page), before); await page.locator('h1').click();
  });
  return did;
}

/** The real clock past 15 and 17 seconds. Takes almost a minute. */
export async function useInspection(page: Page): Promise<string[]> {
  const { did, step } = steps(page);
  const color = () => page.locator('.timer .time').evaluate((e) => getComputedStyle(e).color);
  await openCrossTab(page, 'Trainer'); await ready(page);
  await step('no limit: red after 15 seconds, and no penalty', async () => {
    await inspect(page, 14300); assert.equal(await color(), 'rgb(208, 208, 208)'); await page.waitForTimeout(1300); assert.equal(await time(page), '15'); assert.equal(await color(), 'rgb(255, 154, 144)');
    assert.match(await said(page), /^Plan your cross/); await page.keyboard.press('Space'); await page.keyboard.press('Space'); await page.locator('.timer.idle').waitFor();
    assert.match(await page.locator('button.solve-row').first().innerText(), /^1\s+0\.\d\d\s+15\.\d\d/); await page.keyboard.press('Space');
  });
  await step('competition: warns, then +2, then DNF', async () => {
    await page.getByRole('switch').click(); assert.match(await page.getByRole('switch').innerText(), /\+2 after 15 seconds, DNF after 17\./); await ready(page);
    await inspect(page, 15300); assert.equal(await said(page), 'Starting now adds 2 seconds'); await page.keyboard.press('Space'); await page.keyboard.press('Space'); await page.locator('.timer.idle').waitFor();
    assert.match(await time(page), /^2\.\d\d$/); assert.equal(await button(page, '+2').getAttribute('aria-pressed'), 'true');
    await page.keyboard.press('Space'); await page.waitForTimeout(400);
    await inspect(page, 17300); assert.equal(await said(page), 'Too late, this one is a DNF'); await page.keyboard.press('Space'); await page.keyboard.press('Space'); await page.locator('.timer.idle').waitFor(); assert.equal(await time(page), 'DNF');
  });
  return did;
}

/** Both fixes, with every scramble taking `window.__slow` ms longer. check-cross-page.ts puts that in. */
export async function useSlowScrambles(page: Page): Promise<string[]> {
  const { did, step } = steps(page);
  const slow = (ms: number) => page.evaluate((v) => { (window as any).__slow = v; }, ms);
  const saved = async () => { await page.locator('button.solve-row').first().click(); const t = await page.locator('.solve-details .tile').allInnerTexts(); await page.keyboard.press('Escape'); return t.join(' '); };
  for (const cross of [false, true]) await step(`${cross ? 'Cross' : 'Solve'}: skipping ahead and starting before the next scramble is there`, async () => {
    if (cross) await openCrossTab(page, 'Trainer'); else await openPage(page, 'Solve');
    await ready(page); await page.waitForTimeout(500); await slow(1500);
    await page.keyboard.press('ArrowRight'); await page.waitForTimeout(100); // This one was ready. The one after it is slow.
    const text = await scrambleText(page); await page.keyboard.press('ArrowRight'); assert.equal(await scrambleText(page), text);
    if (cross) { assert.equal(await page.locator('.scramble.coming').count(), 1, 'it shows that another one is being made'); await inspect(page, 1500); assert.equal(await page.locator('.scramble.coming').count(), 0); assert.equal(await scrambleText(page), text, 'during the inspection'); await page.keyboard.press('Space'); await page.waitForTimeout(300); }
    else { await page.keyboard.down('Space'); await page.locator('.timer.ready').waitFor(); await page.keyboard.up('Space'); await page.waitForTimeout(1800); }
    assert.equal(await scrambleText(page), text, 'during the solve');
    await page.locator('.scramble .icon-button').last().click({ force: true, timeout: 500 }).catch(() => {}); assert.equal(await scrambleText(page), text, 'and the arrow does nothing');
    await page.keyboard.press('Space'); assert.equal(await saved(), text); await slow(0);
    if (cross) await page.keyboard.press('Space');
    await waitFor('the next scramble', async () => (await scrambleText(page)) !== text);
  });
  await step('the Keyboard button fades with the rest while the timer runs', async () => {
    await openPage(page, 'Solve'); await ready(page);
    const look = () => page.evaluate(() => { let o = 1; for (let e = document.querySelector('.stage-tools .button') as Element | null; e; e = e.parentElement) o *= Number(getComputedStyle(e).opacity); return o; });
    assert.equal(await look(), 1);
    await page.keyboard.down('Space'); await page.locator('.timer.ready').waitFor(); assert.equal(await look(), 1); await page.keyboard.up('Space'); await page.locator('.timer.running').waitFor();
    assert.equal(await look(), 0.18); await page.keyboard.press('Escape');
  });
  await step('a normal solve still works', () => plainSolve(page));
  return did;
}
