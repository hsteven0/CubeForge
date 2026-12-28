// Uses the OLL page the way a person would, and checks what happens. Works on any address,
// so the same steps run in Chrome (the website) and in the desktop app's window.
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { CASES } from '../src/cases/cases.ts';

const PLL_ORDER = CASES.pll.map((c) => c.name);

export const tiles = (page: Page) => page.locator('.tiles .tile');
export const position = (page: Page) => page.locator('.position').innerText();
const lit = (page: Page) => tiles(page).evaluateAll((all) => all.findIndex((t) => t.classList.contains('now')) + 1);
/**
 * Exactly what is drawn, as text to compare. The graphics card forgets its picture once it is on the screen, so this lets the cube draw
 * again (scrolling by nothing changes nothing) and reads it right after that.
 */
export const cubePicture = (page: Page) => page.locator('.stage .cube').evaluate(async (place: HTMLElement) => {
  place.dispatchEvent(new WheelEvent('wheel', { deltaY: 0, cancelable: true, bubbles: true })); await new Promise(requestAnimationFrame);
  const canvas = place.querySelector('canvas')!;
  // Reading pictures all the time is slow, so the automatic sharpness may have gone down. A moment later it's drawn fully sharp again.
  if (canvas.getContext('webgl2')) for (const end = performance.now() + 1000; canvas.width / canvas.clientWidth < 1.99 && performance.now() < end;) await new Promise(requestAnimationFrame);
  const copy = document.createElement('canvas'); copy.width = canvas.width; copy.height = canvas.height; const g = copy.getContext('2d', { willReadFrequently: true })!; g.drawImage(canvas, 0, 0); const data = g.getImageData(0, 0, copy.width, copy.height).data;
  // The graphics card rounds a few pixels differently now and then, by 1 of 255. Then it still counts as the same picture as one before.
  const seen: { name: string; data: Uint8ClampedArray }[] = ((window as any).cubesSeen ??= []); const same = seen.find((s) => s.name.startsWith(`${copy.width} x ${copy.height},`) && s.data.every((v, k) => Math.abs(v - data[k]) <= 2)); if (same) { seen.push(...seen.splice(seen.indexOf(same), 1)); return same.name; }
  let h = 0; for (const v of data) h = (h * 31 + v) | 0; const name = `${copy.width} x ${copy.height}, ${h}`; seen.push({ name, data }); if (seen.length > 40) seen.shift(); return name;
});
/** The same, as the picture itself. */
const cubeImage = (page: Page) => page.locator('.stage .cube').evaluate(async (place: HTMLElement) => {
  place.dispatchEvent(new WheelEvent('wheel', { deltaY: 0, cancelable: true, bubbles: true })); await new Promise(requestAnimationFrame); return place.querySelector('canvas')!.toDataURL();
});
/** How many pixels changed while something was done. The graphics card rounds one or two differently now and then, by 1 of 255, so 2 is allowed. */
export async function cubeChanges(page: Page, work: () => Promise<unknown>): Promise<number> {
  const before = await cubeImage(page); await work(); const after = await cubeImage(page);
  return page.evaluate(async (both) => {
    const [a, b] = await Promise.all(both.map(async (url) => { const i = new Image(); i.src = url; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d')!; g.drawImage(i, 0, 0); return g.getImageData(0, 0, c.width, c.height).data; }));
    if (a.length !== b.length) return Infinity; let n = 0; for (let k = 0; k < a.length; k += 4) if ([0, 1, 2, 3].some((o) => Math.abs(a[k + o] - b[k + o]) > 2)) n++; return n;
  }, [before, after]);
}
export const waitFor = async (what: string, check: () => Promise<boolean>, ms = 8000) => {
  const end = Date.now() + ms;
  while (!(await check())) {
    if (Date.now() > end) throw new Error(`Waited too long for: ${what}`);
    await new Promise((r) => setTimeout(r, 15));
  }
};
const row = (page: Page, name: string) => page.locator('.case-row', { has: page.locator(`b:text-is("${name}")`) });

/** The mockup's returning user knows these, so both pictures can be compared. */
export async function knowLikeMockup(page: Page): Promise<void> {
  for (const [name, count] of [['PLL', 9], ['F2L', 14], ['OLL', 23]] as const) {
    await page.locator('.sidebar button', { hasText: name }).click();
    const known = page.locator('.case-row .known');
    // The mockup counts in the order of the case numbers, not in the order of the list.
    const order = await page.locator('.case-row').evaluateAll((rows) => rows.map((r) => r.querySelector('b')!.textContent!));
    const numbered = name === 'PLL' ? PLL_ORDER : order.toSorted((a, b) => Number(a.slice(4)) - Number(b.slice(4)));
    for (let i = 0; i < count; i++) {
      const button = known.nth(order.indexOf(numbered[i]));
      if (i % 4 !== 3 && (await button.getAttribute('aria-pressed')) === 'false') await button.click();
    }
  }
}

export async function useOllPage(page: Page): Promise<string[]> {
  const did: string[] = [];
  const step = async (name: string, work: () => Promise<void>) => {
    try { await work(); did.push(`ok    ${name}`); } catch (e) { did.push(`FAIL  ${name}: ${e instanceof Error ? e.message.split('\n').slice(0, 4).join(' ') : e}`); }
  };
  const at = async (n: number, of = 11) => assert.equal(await position(page), `Move ${n} of ${of}`);
  const settled = (n: number, of = 11) => waitFor(`move ${n}`, async () => (await position(page)) === `Move ${n} of ${of}` && !(await page.getByRole('button', { name: 'Pause' }).count()));

  await step('all 57 cases are listed', async () => assert.equal(await page.locator('.case-row').count(), 57));
  await step('search by group', async () => { await page.fill('.search', 'fish'); assert.equal(await page.locator('.case-row').count(), 4); });
  await step('search by number and no match', async () => {
    await page.fill('.search', '57'); assert.equal(await page.locator('.case-row').count(), 1);
    await page.fill('.search', 'zzz'); assert.match(await page.locator('.no-cases').innerText(), /No cases match “zzz”/);
    await page.fill('.search', '');
  });
  await step('typing in the search box never controls the cube', async () => {
    await page.focus('.search'); await page.keyboard.press('Space'); await page.keyboard.press('ArrowRight'); await at(0);
    await page.fill('.search', ''); await page.locator('h1').click();
  });
  await step('mark as known, and the Learning and Known lists', async () => {
    await row(page, 'OLL 5').locator('.known').click();
    await page.locator('.segments button', { hasText: 'Known' }).click();
    assert.ok(await row(page, 'OLL 5').count());
    await page.locator('.segments button', { hasText: 'Learning' }).click();
    assert.equal(await row(page, 'OLL 5').count(), 0);
    await page.locator('.segments button', { hasText: 'All' }).click();
    await row(page, 'OLL 5').locator('.known').click();
  });
  await step('fold and unfold a group', async () => {
    await page.locator('.group-head .fold').first().click(); assert.equal(await page.locator('.case-row').count(), 49);
    await page.locator('.group-head .name').first().click(); assert.equal(await page.locator('.case-row').count(), 57);
  });
  await step('rename a group: Escape keeps, Enter saves, search finds both names, empty resets', async () => {
    const pen = () => page.locator('.group-head .rename').first().click({ force: true });
    await pen(); await page.fill('.new-name', 'Nope'); await page.keyboard.press('Escape');
    assert.equal(await page.locator('.group-head .name').first().innerText(), 'Dot Cases');
    await pen(); await page.fill('.new-name', 'No edges'); await page.keyboard.press('Enter');
    assert.equal(await page.locator('.group-head .name').first().innerText(), 'No edges');
    assert.equal(await page.locator('.case-title p').innerText(), 'No edges');
    for (const q of ['no edges', 'dot cases']) { await page.fill('.search', q); assert.equal(await page.locator('.case-row').count(), 8, q); }
    await page.fill('.search', '');
    await pen(); await page.fill('.new-name', ''); await row(page, 'OLL 2').locator('.open').click();
    assert.equal(await page.locator('.group-head .name').first().innerText(), 'Dot Cases', 'a click elsewhere saves');
    assert.equal(await page.locator('.case-title h2').innerText(), 'OLL 2', 'and the click still counts');
    await row(page, 'OLL 1').locator('.open').click();
  });
  await step('step forward and back', async () => {
    await page.getByRole('button', { name: 'Next move' }).click(); assert.equal(await lit(page), 1, 'lit at once');
    await settled(1); await page.getByRole('button', { name: 'Undo one move' }).click(); await settled(0);
  });
  await step('click a tile, then click it again', async () => {
    await tiles(page).nth(5).click(); assert.ok(await tiles(page).nth(5).evaluate((t) => t.classList.contains('goal')), 'the goal is white on the way');
    await settled(6); await tiles(page).nth(5).click(); await settled(5);
  });
  await step('play to the end, play again, pause', async () => {
    await page.getByRole('button', { name: 'Play' }).click(); await settled(11);
    await page.getByRole('button', { name: 'Play again' }).click(); await waitFor('move 2', async () => (await lit(page)) === 2);
    await page.getByRole('button', { name: 'Pause' }).click(); await at(2);
    await page.getByRole('button', { name: 'Back to start' }).click(); await at(0);
  });
  await step('keyboard: space, arrows, enter, up', async () => {
    await page.keyboard.press('Space'); await waitFor('move 1', async () => (await lit(page)) >= 1); await page.keyboard.press('Space');
    await page.keyboard.press('Enter'); await at(0);
    await page.keyboard.press('ArrowRight'); await settled(1); await page.keyboard.press('ArrowLeft'); await settled(0);
    await page.keyboard.press('ArrowUp'); assert.equal(await page.locator('.tile.hidden').count(), 11);
    assert.equal(await row(page, 'OLL 1').locator('.open span').innerText(), 'Moves hidden');
    await page.getByRole('button', { name: 'Next move' }).click(); await settled(1); assert.equal(await page.locator('.tile.hidden').count(), 10);
    await page.getByRole('button', { name: 'Show moves' }).click(); await at(0); assert.equal(await page.locator('.tile.hidden').count(), 0);
  });
  await step('speed slider, up to instant', async () => {
    const slider = page.locator('.speed input');
    await slider.fill('11'); assert.equal(await page.locator('.speed b').innerText(), 'Instant');
    await page.getByRole('button', { name: 'Play' }).click(); await at(11);
    await page.getByRole('button', { name: 'Back to start' }).click(); await slider.fill('3'); assert.equal(await page.locator('.speed b').innerText(), '1×');
  });
  await step('view menu: colors, gray stickers, Escape and click outside', async () => {
    await page.getByRole('button', { name: 'View' }).click();
    const top = page.getByRole('group', { name: 'Top color' }), front = page.getByRole('group', { name: 'Front color' });
    assert.ok(await front.getByRole('button', { name: 'Yellow' }).isDisabled());
    await top.getByRole('button', { name: 'Green' }).click();
    assert.equal(await front.locator('[aria-pressed=true]').getAttribute('aria-label'), 'Red');
    await top.getByRole('button', { name: 'White' }).click(); await front.getByRole('button', { name: 'Green' }).click();
    const toggle = page.getByRole('switch'); await toggle.click(); assert.equal(await toggle.getAttribute('aria-checked'), 'true'); await toggle.click();
    await page.keyboard.press('Escape'); assert.equal(await page.locator('.popup').count(), 0);
    await page.getByRole('button', { name: /^Algorithm 1 of 1/ }).click(); assert.equal(await page.locator('.popup .star[aria-pressed=true]').count(), 1);
    await page.mouse.click(300, 300); assert.equal(await page.locator('.popup').count(), 0);
  });
  await step('leaving the page keeps the case, step, filter and folded groups', async () => {
    await row(page, 'OLL 21').locator('.open').click(); await page.getByRole('button', { name: 'Next move' }).click(); await page.waitForTimeout(500);
    await page.locator('.group-head .fold').first().click();
    await page.getByRole('button', { name: 'Settings' }).click(); assert.match(await page.locator('.settings').innerText(), /Scramble position/);
    await page.getByRole('button', { name: 'OLL' }).first().click();
    assert.equal(await page.locator('.case-title h2').innerText(), 'OLL 21'); assert.match(await position(page), /^Move 1 of/);
    assert.equal(await page.locator('.case-row').count(), 49);
    await page.locator('.group-head .fold').first().click(); await row(page, 'OLL 1').locator('.open').click();
  });
  await step('nothing is switched off any more', async () => {
    assert.ok(await page.getByRole('button', { name: 'Keyboard' }).isEnabled());
  });
  return did;
}

