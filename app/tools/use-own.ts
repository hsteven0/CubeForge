// Uses the PLL and F2L pages and adds, edits, deletes and restores algorithms, like a person would.
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { position, waitFor } from './use-page.ts';

const row = (page: Page, name: string) => page.locator('.case-row', { has: page.locator(`b:text-is("${name}")`) });
export const openPage = (page: Page, name: string) => page.locator('.sidebar button', { hasText: name }).click();
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' });
export const algorithmMenu = (page: Page) => page.locator('.actions .button', { hasText: 'Algorithm' }).click();
const title = (page: Page) => page.locator('.verdict b').innerText();
const tileText = (page: Page) => page.locator('.moves-row .tile').allInnerTexts();
export const SAMPLE_OWN = "y2 R U2 R' U' R U R' y2";

export async function useOwnAlgorithms(page: Page): Promise<string[]> {
  const did: string[] = [];
  const step = async (name: string, work: () => Promise<void>) => {
    try { await work(); did.push(`ok    ${name}`); } catch (e) {
      did.push(`FAIL  ${name}: ${e instanceof Error ? e.message.split('\n').slice(0, 6).join(' ') : e}`);
      await page.keyboard.press('Escape');
    }
  };
  await step('PLL: 21 cases, search by name, play', async () => {
    await openPage(page, 'PLL');
    assert.equal(await page.locator('.case-row').count(), 21);
    await page.fill('.search', 'na perm'); await row(page, 'Na Perm').locator('.open').click();
    assert.equal((await tileText(page)).at(-1), "R'");
    await page.fill('.search', '');
    await button(page, 'Next move').click(); await waitFor('one move', async () => (await position(page)).startsWith('Move 1 '));
  });
  await step('F2L: 41 cases, 4 slots, and the slot never changes the front color', async () => {
    await openPage(page, 'F2L');
    assert.equal(await page.locator('.case-row').count(), 41);
    await row(page, 'F2L 2').locator('.open').click();
    await row(page, 'F2L 2').locator('.known').click();
    const wanted: Record<string, string[]> = { BL: ["U'", "f'", 'L', 'f'], BR: ["U'", "R'", 'U', 'R'], FL: ["U'", "L'", 'U', 'L'], FR: ['F', "R'", "F'", 'R'] };
    for (const [slot, moves] of Object.entries(wanted)) {
      await page.locator('.slots button', { hasText: slot }).click();
      assert.deepEqual(await tileText(page), moves, slot);
      assert.equal(await row(page, 'F2L 2').locator('.known').getAttribute('aria-pressed'), 'true', 'known is per case');
      await page.locator('#root').getByRole('button', { name: 'View' }).click();
      assert.equal(await page.getByRole('group', { name: 'Front color' }).locator('[aria-pressed=true]').getAttribute('aria-label'), 'Green');
      await page.keyboard.press('Escape');
    }
    await row(page, 'F2L 2').locator('.known').click();
  });
  await step('the star is per slot', async () => {
    await page.locator('.slots button', { hasText: 'BL' }).click();
    await algorithmMenu(page); await page.locator('.star').nth(1).click(); await page.keyboard.press('Escape');
    assert.deepEqual(await tileText(page), ['l', 'U', "L'", "U'", "M'"]);
    await page.locator('.slots button', { hasText: 'FR' }).click();
    assert.deepEqual(await tileText(page), ['F', "R'", "F'", 'R']);
    await page.locator('.slots button', { hasText: 'BL' }).click();
    await algorithmMenu(page); await page.locator('.star').nth(0).click(); await page.keyboard.press('Escape');
  });
  await step('typing: empty, unreadable, broken, already there, another case, missing turn', async () => {
    await row(page, 'F2L 4').locator('.open').click();
    await algorithmMenu(page); await button(page, 'Add your own algorithm').click();
    const says = async (text: string, wanted: string | RegExp) => {
      await page.fill('.text-box', text);
      const t = await title(page);
      if (typeof wanted === 'string') assert.equal(t, wanted); else assert.match(t, wanted);
    };
    await says('', 'Type or paste your moves');
    await says('R U X', 'Can\'t read “X”');
    assert.equal(await page.locator('.verdict .tile.bad').innerText(), 'X');
    await says("R U R' L' U L", "This one doesn't solve a case");
    assert.equal(await button(page, 'Add algorithm').count(), 0);
    await says("L U L'", 'You already have this one');
    await says("Rw U R' U' Rw' F R F'", 'You already have this one');
    await says("y2 R U2 R' U' R U R' y2", /^This solves F2L/);
    await says("U y2 R U R'", /^(You already have|Works from)/);
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('.popup').count(), 0);
  });
  await step('watching it on the cube leaves the case and its moves alone', async () => {
    await algorithmMenu(page); await button(page, 'Add your own algorithm').click();
    await page.fill('.text-box', "R U R' L' U L");
    const before = await position(page);
    await button(page, 'Watch it on the cube').click(); await page.waitForTimeout(700);
    assert.equal(await position(page), before);
    await button(page, 'Cancel').click();
    await button(page, 'Next move').click(); await waitFor('one move', async () => (await position(page)).startsWith('Move 1 '));
    await button(page, 'Back to start').click();
  });
  await step('adding goes to the right case and slot, and never takes the star', async () => {
    await algorithmMenu(page); await button(page, 'Add your own algorithm').click();
    await page.fill('.text-box', SAMPLE_OWN);
    await button(page, /^Add to F2L/).click();
    assert.match(await page.locator('.case-title p').innerText(), /, your algorithm$/);
    assert.equal(await page.locator('.slots [aria-pressed=true]').innerText(), 'BL');
    await algorithmMenu(page);
    assert.equal(await page.locator('.algorithm-row.shown small').innerText(), 'Added by you');
    assert.equal(await page.locator('.algorithm-row.shown .star').getAttribute('aria-pressed'), 'false');
    const seen = await page.locator('.case-row.shown').evaluate((r) => { const a = r.getBoundingClientRect(), b = r.closest('.scroll')!.getBoundingClientRect(); return a.top >= b.top && a.bottom <= b.bottom; });
    assert.ok(seen, 'its row is in view');
    await page.keyboard.press('Escape');
  });
  await step('star it, edit it, delete it, and Undo brings back the star', async () => {
    await algorithmMenu(page);
    const own = page.locator('.algorithm-row', { hasText: 'dded by you' });
    await own.locator('.star').click(); assert.equal(await own.locator('small').innerText(), 'Main, added by you');
    await own.getByRole('button', { name: 'Edit' }).click();
    assert.equal(await title(page), 'No changes yet');
    assert.equal(await page.getByRole('switch').count(), 0);
    await page.fill('.text-box', "U U' y2 RU2R' U'RUR' y2");
    await button(page, 'Save changes').click();
    await algorithmMenu(page);
    assert.equal(await own.locator('small').innerText(), 'Main, added by you');
    await own.getByRole('button', { name: 'Delete' }).click();
    assert.equal(await page.locator('.algorithm-row.deleted small').innerText(), 'Deleted');
    assert.equal(await page.locator('.star[aria-pressed=true]').count(), 1);
    await button(page, 'Undo').click();
    assert.equal(await own.locator('small').innerText(), 'Main, added by you');
    await page.keyboard.press('Escape');
  });
  await step('adding many: the sample, a star, fixing the rest', async () => {
    await openPage(page, 'OLL'); await button(page, 'Add your own algorithms').click();
    await button(page, 'Use this sample').click(); await page.locator('.line').first().waitFor();
    assert.deepEqual(await page.locator('.counts span').allInnerTexts(), ['2 ready', '2 need a look', '4 you already have']);
    await page.locator('.line', { hasText: 'OLL 44' }).getByRole('button').click();
    await waitFor('the star', async () => (await page.locator('.line', { hasText: 'OLL 44' }).getByRole('button').getAttribute('aria-pressed')) === 'true');
    await button(page, 'Add 2 algorithms').click();
    assert.equal(await page.locator('.popup h3').innerText(), 'Added 1 F2L and 1 OLL algorithms');
    assert.match(await page.locator('.popup .about').innerText(), /^1 main algorithm changed\./);
    await button(page, 'Fix the rest').click();
    assert.equal((await page.locator('.text-box').inputValue()).split('\n').length, 2);
    await page.keyboard.press('Escape');
    await row(page, 'OLL 44').locator('.open').click();
    assert.match(await page.locator('.case-title p').innerText(), /, your algorithm$/);
  });
  await step('a .txt file, chosen and dropped, also in the other Notepad format', async () => {
    await button(page, 'Add your own algorithms').click();
    const text = "R U R' U R U2 R'\r\nnonsense\r\n";
    await page.locator('input[type=file]').setInputFiles({ name: 'mine.txt', mimeType: 'text/plain', buffer: Buffer.from(text) });
    await page.locator('.line').first().waitFor(); assert.equal(await page.locator('.line').count(), 2);
    const drop = (selector: string, bytes: number[], name = 'drop.txt') => page.locator(selector).evaluate((e, [b, n]) => {
      const d = new DataTransfer(); d.items.add(new File([new Uint8Array(b as number[])], n as string));
      for (const type of ['dragover', 'drop']) e.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: d }));
    }, [bytes, name] as const);
    await drop('.add-many .text-box', [0xff, 0xfe, ...Buffer.from("F R U R' U' F'\r\nM' U' M U2 M' U' M", 'utf16le')]);
    await waitFor('the dropped text', async () => (await page.locator('.text-box').inputValue()).startsWith('F R U'));
    await drop('.add-many .text-box', [1, 0, 2, 0, 0, 0], 'photo.png');
    assert.match(await page.locator('.sources [role=alert]').innerText(), /photo.png is not a text file/);
    await page.keyboard.press('Escape');
    await drop('.stage', [65]); await page.waitForTimeout(100);
    assert.equal(await page.locator('.case-row').count(), 57, 'a file dropped elsewhere does nothing');
  });
  await step('500 lines at once: the page keeps responding', async () => {
    const lines = await page.evaluate(() => 0).then(() => Array.from({ length: 500 }, (_, i) => ["R U R' U R U2 R'", "(R U R' U') (R' F R F')", "F2 U R' L F2 L' R U F2", "R U R' U' X", "y' R U2 R' U' R U R'"][i % 5] + (i % 5 === 3 ? i : '') + ` U`.repeat(i % 4)));
    await button(page, 'Add your own algorithms').click();
    const longest = await page.evaluate(async (text) => {
      const box = document.querySelector<HTMLTextAreaElement>('.add-many .text-box')!;
      let last = performance.now(), worst = 0, on = true;
      const channel = new MessageChannel();
      channel.port1.onmessage = () => { const n = performance.now(); worst = Math.max(worst, n - last); last = n; if (on) channel.port2.postMessage(0); };
      channel.port2.postMessage(0);
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(box, text);
      box.dispatchEvent(new Event('input', { bubbles: true }));
      while (document.querySelectorAll('.line').length < 500) await new Promise((r) => setTimeout(r, 5));
      await new Promise((r) => setTimeout(r, 300));
      document.querySelector<HTMLButtonElement>('.line button')!.click();
      await new Promise((r) => setTimeout(r, 300));
      on = false;
      return Math.round(worst);
    }, lines.join('\n'));
    did.push(`      longest pause with 500 lines: ${longest} ms`);
    assert.ok(longest < 250, `${longest} ms`);
    await button(page, 'Cancel').click();
  });
  return did;
}
