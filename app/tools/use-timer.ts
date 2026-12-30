// Uses the Solve page and the Trainers like a person would. Works in Chrome and in the real app.
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { CASES, type CaseSetId, spotOf, spotState } from '../src/cases/cases.ts';
import { StickerCube } from '../test/sticker-cube.ts';
import { openPage } from './use-own.ts';
import { waitFor } from './use-page.ts';

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' });
export const scrambleText = (page: Page) => page.locator('.scramble .tile').allInnerTexts().then((t) => t.join(' '));
export const ready = (page: Page) => page.locator('.scramble .tile').first().waitFor();
const time = (page: Page) => page.locator('.timer .time').innerText();
const said = (page: Page) => page.locator('.timer .say').innerText();
export const trainer = async (page: Page, name: string) => { await openPage(page, name); await page.getByRole('tab', { name: 'Trainer' }).click(); await ready(page); };
const count = (page: Page) => page.locator('.session-head span').innerText();
const rows = (page: Page) => page.locator('button.solve-row');
export async function solve(page: Page, ms = 60): Promise<void> {
  await page.keyboard.down('Space'); await page.locator('.timer.ready').waitFor(); await page.keyboard.up('Space');
  await page.waitForTimeout(ms); await page.keyboard.press('Space');
  await page.locator('.timer.idle').waitFor();
}
const menu = (page: Page) => page.locator('.session-head .button').click();

export async function useTimers(page: Page): Promise<string[]> {
  const did: string[] = [];
  const step = async (name: string, work: () => Promise<void>) => {
    try { await work(); did.push(`ok    ${name}`); } catch (e) {
      did.push(`FAIL  ${name}: ${e instanceof Error ? e.message.split('\n').slice(0, 7).join(' ') : e}`);
      await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
    }
  };
  await step('Solve: empty at first, with a scramble', async () => {
    await openPage(page, 'Solve'); await ready(page);
    assert.match(await page.locator('.no-times').innerText(), /No times yet/);
    assert.equal(await time(page), '0.00'); assert.equal(await said(page), 'Scramble your cube, then hold Space');
    assert.ok(await button(page, 'Previous scramble').isDisabled());
    for (const name of ['Controls', 'Bring them over']) assert.ok(await button(page, name).isEnabled(), name);
  });
  await step('hold, ready, running and stop, with the right words and dimming', async () => {
    const before = await scrambleText(page);
    await page.keyboard.down('Space'); assert.equal(await said(page), 'Keep holding…');
    await page.locator('.timer.ready').waitFor(); assert.equal(await said(page), 'Release to start');
    await page.keyboard.up('Space'); assert.equal(await said(page), 'Press Space to stop');
    assert.equal(await page.locator('.sidebar').evaluate((e) => getComputedStyle(e).opacity), '0.18');
    assert.ok(await page.locator('.sidebar').evaluate((e: HTMLElement) => e.inert), 'and it can not be used');
    assert.ok(await button(page, 'Give up this solve').isVisible());
    await page.waitForTimeout(200); await page.keyboard.down('Space');
    const shown = await time(page); await page.waitForTimeout(150);
    assert.equal(await time(page), shown, 'it stands still'); assert.equal(await scrambleText(page), before, 'the scramble stays until Space is let go');
    await page.keyboard.up('Space'); await waitFor('the next scramble', async () => (await scrambleText(page)) !== before);
    assert.equal(await count(page), '1 solve'); assert.equal(await rows(page).locator('b').innerText(), shown);
  });
  await step('letting go early, Escape and the button save nothing', async () => {
    await page.keyboard.down('Space'); await page.waitForTimeout(200); await page.keyboard.up('Space'); assert.equal(await page.locator('.timer.idle').count(), 1);
    await page.keyboard.down('Space'); await page.locator('.timer.ready').waitFor(); await page.keyboard.press('Escape'); await page.keyboard.up('Space');
    assert.equal(await page.locator('.timer.idle').count(), 1, 'Escape while holding');
    for (const out of [() => page.keyboard.press('Escape'), () => button(page, 'Give up this solve').click(), () => page.keyboard.press('Enter')]) {
      await page.keyboard.down('Space'); await page.locator('.timer.ready').waitFor(); await page.keyboard.up('Space');
      await page.locator('.timer.running').waitFor(); await out(); await page.locator('.timer.idle').waitFor();
    }
    assert.equal(await count(page), '1 solve');
  });
  await step('Space never presses a button that has the focus', async () => {
    const before = await scrambleText(page);
    for (const target of [button(page, 'Next scramble'), button(page, 'Delete'), page.locator('.session-head .button')]) {
      await target.focus(); await page.keyboard.press('Space'); await page.waitForTimeout(50);
    }
    assert.equal(await scrambleText(page), before); assert.equal(await count(page), '1 solve'); assert.equal(await page.locator('.popup').count(), 0);
    await button(page, 'Next scramble').focus(); await solve(page); assert.equal(await count(page), '2 solves');
    await page.locator('h1').click();
  });
  await step('previous and next scramble, with buttons and arrows', async () => {
    const now = await scrambleText(page);
    await button(page, 'Previous scramble').click(); const old = await scrambleText(page); assert.notEqual(old, now);
    await page.keyboard.press('ArrowRight'); assert.equal(await scrambleText(page), now);
    await page.keyboard.press('ArrowLeft'); assert.equal(await scrambleText(page), old); await page.keyboard.press('ArrowRight');
  });
  await step('+2, DNF, delete and Undo for the last solve', async () => {
    for (let i = 0; i < 4; i++) await solve(page);
    const plain = Number(await time(page));
    await button(page, '+2').click(); assert.equal(await time(page), (plain + 2).toFixed(2));
    assert.match(await rows(page).first().locator('b').innerText(), /\+$/);
    await button(page, 'DNF').click(); assert.equal(await time(page), 'DNF'); await button(page, 'DNF').click(); assert.equal(await time(page), plain.toFixed(2));
    await button(page, 'Delete').click(); assert.equal(await count(page), '5 solves');
    await button(page, 'Undo').click(); assert.equal(await count(page), '6 solves'); assert.equal(await time(page), plain.toFixed(2));
    assert.equal(await page.locator('.solve-deleted').count(), 0);
  });
  await step('details of a solve: penalty, note, delete from the middle, Undo to the same place', async () => {
    const all = () => rows(page).locator('b').allInnerTexts();
    const before = await all();
    await rows(page).nth(2).click();
    assert.match(await page.locator('.solve-details').innerText(), /Solve 4/);
    assert.equal((await page.locator('.solve-details .tile').count()) >= 10, true);
    await page.fill('.solve-details .search', 'PLL skip '); await page.keyboard.press('Space');
    assert.equal(await page.locator('.solve-details .search').inputValue(), 'PLL skip  ', 'Space types a space here');
    await page.locator('.solve-details').getByRole('button', { name: 'DNF' }).click(); assert.equal(await page.locator('.solve-details .result span').first().innerText(), 'DNF');
    await page.locator('.solve-details').getByRole('button', { name: 'OK' }).click();
    await button(page, 'Delete solve').click(); assert.equal((await all()).length, 5);
    await button(page, 'Undo').click(); assert.deepEqual(await all(), before);
    assert.equal(await rows(page).nth(2).getAttribute('title'), 'PLL skip  ');
  });
  await step('sessions: new, rename, switch, delete with a question', async () => {
    await menu(page); assert.ok(await page.locator('.session-menu').getByRole('button', { name: 'Delete' }).isDisabled(), 'the only one stays');
    await button(page, 'New session').click(); assert.equal(await count(page), '0 solves'); await solve(page);
    await menu(page); await button(page, 'Rename').click(); await page.fill('.session-menu .search', 'One-handed'); await page.keyboard.press('Enter');
    assert.equal(await page.locator('.session-head .button').innerText(), 'One-handed ▾'); assert.equal(await count(page), '1 solve');
    await menu(page); await page.locator('.session-list button', { hasText: 'Session 1' }).click(); assert.equal(await count(page), '6 solves');
    await menu(page); await page.locator('.session-list button', { hasText: 'One-handed' }).click();
    await menu(page); await page.locator('.session-menu > button', { hasText: 'Delete' }).click();
    assert.match(await page.locator('.question').innerText(), /Delete One-handed\?\s+Its 1 solve will be gone for good\./);
    await button(page, 'Cancel').click(); assert.equal(await count(page), '1 solve');
    await menu(page); await page.locator('.session-menu > button', { hasText: 'Delete' }).click(); await button(page, 'Delete session').click();
    assert.equal(await count(page), '6 solves');
  });
  await step('the Last solve tab shows the smart cube message', async () => {
    await button(page, 'Last solve').click(); assert.match(await page.locator('.no-times').innerText(), /See how your solve broke down/);
    await button(page, 'Connect a smart cube').click(); assert.equal(await page.locator('h1').innerText(), 'Smart cube');
    if (!(await page.evaluate(() => (window as any).isTauri))) assert.match(await page.locator('.smart').innerText(), /Smart cubes come later here/, 'the website says so');
    await openPage(page, 'Solve'); await button(page, 'Session').click();
  });
  for (const [set, name] of [['f2l', 'F2L'], ['oll', 'OLL'], ['pll', 'PLL']] as [CaseSetId, string][]) {
    await step(`${name} Trainer: the scramble gives the case, hints solve it, and the solve is saved with its case`, async () => {
      await trainer(page, name); assert.equal(await count(page), '0 solves', 'its own session');
      await button(page, 'Show a hint').click();
      const shownName = await page.locator('.stage-hint b').innerText();
      const shown = CASES[set].find((c) => c.name === shownName)!;
      const text = await scrambleText(page);
      const cube = new StickerCube().apply(text).facelets();
      if (set === 'pll') assert.equal(cube, spotState(spotOf(set, shown, 'FR')));
      if (set === 'oll') assert.deepEqual([...cube].map((x) => x === 'U'), [...spotState(spotOf(set, shown, 'FR'))].map((x) => x === 'U'));
      await page.keyboard.press('ArrowDown'); await button(page, 'Next move').click(); assert.equal(await page.locator('.stage-hint .tile').count(), 2);
      for (let i = 0; i < 30 && (await button(page, 'Next move').count()); i++) await page.keyboard.press('ArrowDown');
      await solve(page); assert.equal(await count(page), '1 solve');
      assert.equal(await page.locator('.stage-hint b').count(), 0, 'the hint goes with its scramble');
      await rows(page).first().click(); assert.ok((await page.locator('.solve-details .label').first().innerText()).startsWith(shownName)); await button(page, 'Done').click();
    });
  }
  await step('F2L: the slots to practice', async () => {
    await trainer(page, 'F2L');
    for (const s of ['Front right', 'Front left', 'Back right']) await page.locator('.slots').getByRole('button', { name: s }).click();
    assert.equal(await page.locator('.slot-map p').innerText(), 'Back left');
    await page.locator('.slots').getByRole('button', { name: 'Back left' }).click(); assert.equal(await page.locator('.slots [aria-pressed=true]').count(), 1, 'one always stays');
    await ready(page); await solve(page); await solve(page);
    for (const i of [0, 1]) { await rows(page).nth(i).click(); if (!i) assert.match(await page.locator('.solve-details .label').first().innerText(), /, back left$/); await page.keyboard.press('Escape'); }
  });
  await step('choosing cases: buttons, by hand, None, Cancel and Practice', async () => {
    await trainer(page, 'OLL');
    const lit = () => page.locator('.picker .segments [aria-pressed=true]').innerText();
    await page.locator('.practicing').click(); assert.match(await lit(), /^All/);
    await button(page, 'Learning 57').click(); assert.match(await lit(), /^Learning/, 'the clicked one stays lit, though All means the same');
    await button(page, 'None').click(); assert.ok(await button(page, 'Practice').isDisabled()); assert.match(await page.locator('.picker .header p').innerText(), /Pick at least one/);
    await page.locator('.pattern', { hasText: 'OLL 27' }).click(); await page.locator('.pattern', { hasText: 'OLL 26' }).click(); assert.equal(await lit(), 'My picks 2');
    await button(page, /^Add all Fish/).click(); assert.equal(await lit(), 'My picks 6'); await button(page, /^Remove all Fish/).click();
    await page.keyboard.press('Escape'); assert.equal(await page.locator('.practicing span').first().innerText(), 'Practicing all 57 cases', 'Escape changes nothing');
    await page.locator('.practicing').click(); await button(page, 'None').click();
    await page.locator('.pattern', { hasText: 'OLL 27' }).click(); await page.locator('.pattern', { hasText: 'OLL 26' }).click(); await button(page, 'Practice').click();
    assert.equal(await page.locator('.practicing span').first().innerText(), 'Practicing 2 cases');
    for (let i = 0; i < 6; i++) { await ready(page); await button(page, 'Show a hint').click(); assert.match(await page.locator('.stage-hint b').innerText(), /^OLL 2[67]$/); await page.keyboard.press('ArrowRight'); await page.waitForTimeout(150); }
  });
  await step('Practice this case', async () => {
    await openPage(page, 'F2L'); await page.getByRole('tab', { name: 'Algorithm' }).click();
    await page.locator('.slots').getByRole('button', { name: 'Front left' }).click();
    await page.locator('.case-row', { has: page.locator('b:text-is("F2L 3")') }).locator('.open').click();
    await button(page, 'Practice this case').click(); await ready(page);
    assert.equal(await page.locator('.practicing span').first().innerText(), 'Practicing 1 case'); assert.equal(await page.locator('.slot-map p').innerText(), 'Front left');
    await button(page, 'Show a hint').click(); assert.equal(await page.locator('.stage-hint b').innerText(), 'F2L 3');
  });
  await step('leaving and coming back keeps the scramble, tab, times and choices', async () => {
    const text = await scrambleText(page), times = await count(page);
    await openPage(page, 'Solve'); assert.equal(await count(page), '6 solves'); const other = await scrambleText(page);
    await openPage(page, 'F2L'); assert.equal(await scrambleText(page), text); assert.equal(await count(page), times); assert.equal(await page.locator('.practicing span').first().innerText(), 'Practicing 1 case');
    await openPage(page, 'Solve'); assert.equal(await scrambleText(page), other);
  });
  await step('the add windows keep their text until adding or Cancel', async () => {
    await openPage(page, 'OLL'); await page.getByRole('tab', { name: 'Algorithm' }).click();
    const many = () => button(page, 'Add your own algorithms').click(), box = page.locator('.text-box');
    await many(); await box.fill('R U R\nnonsense'); await page.mouse.click(60, 300); assert.equal(await page.locator('.popup').count(), 0);
    await many(); assert.equal(await box.inputValue(), 'R U R\nnonsense'); await page.keyboard.press('Escape');
    await openPage(page, 'PLL'); await page.getByRole('tab', { name: 'Algorithm' }).click(); await many(); assert.equal(await box.inputValue(), 'R U R\nnonsense');
    await page.locator('.line').first().waitFor(); await button(page, 'Cancel').click(); await many(); assert.equal(await box.inputValue(), ''); await page.keyboard.press('Escape');
    const one = async () => { await page.locator('.actions .button', { hasText: 'Algorithm' }).click(); await button(page, 'Add your own algorithm').click(); };
    await one(); await box.fill("R U R' U"); await page.keyboard.press('Escape'); await one(); assert.equal(await box.inputValue(), "R U R' U");
    await button(page, 'Cancel').click(); await one(); assert.equal(await box.inputValue(), ''); await page.keyboard.press('Escape');
    await many(); await box.fill("M' U' M' U' M' U' M' U' M' U' M' U' M' U' M' U' y' y\nbroken"); await page.locator('.line').first().waitFor();
    if (await button(page, /^Add 1/).count()) { await button(page, /^Add 1/).click(); await button(page, 'Fix the rest').click(); assert.equal(await box.inputValue(), 'broken'); }
    await page.locator('.line').first().waitFor(); await button(page, 'Cancel').click();
  });
  return did;
}
