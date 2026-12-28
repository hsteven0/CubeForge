import type { Page } from 'playwright-core';
import { act, escape, type Scene } from './scenes.ts';
import { algorithmMenu, openPage, SAMPLE_OWN } from './use-own.ts';

const LIST = `T Perm: R U R' U' R' F R2 U' R' U' R U R' F'
Other T: R2 U R2 U' R2 U' D R2 U' R2 U R2 D'
Sune: (R U R' U) (R U2 R')
RUR'URU2R'
fRUR'U'f'
R U R' U' R' F R2 U' R'
R U R' U' X F R F'`;

const slot = (p: Page, s: string) => p.locator('.slots button', { hasText: s }).click();
const openCase = (p: Page, name: string) => p.locator('.case-row', { has: p.locator(`b:text-is("${name}")`) }).locator('.open').click();
const toTop = (p: Page) => p.locator('.case-browser .scroll').evaluate((e) => { e.scrollTop = 0; });
const add = (p: Page) => p.getByRole('button', { name: 'Add your own algorithm', exact: true }).click();
const f2l = async (p: Page, s: string) => { await act(p, 'go', 'f2l'); await act(p, 'slot', s); };
/** Both add the same algorithm to the back left slot, and end on its case. */
const addOwn = async (p: Page) => {
  await f2l(p, 'BL'); await act(p, 'pop', 'alg'); await act(p, 'aadd');
  await p.fill('#atx', SAMPLE_OWN); await act(p, 'aok'); await act(p, 'pop', 'alg');
};
const own = (p: Page) => p.locator('.algorithm-row', { hasText: 'dded by you' });

export const scenes: Scene[] = [
  { name: 'oll-page', app: (p) => openPage(p, 'OLL'), mockup: async () => {} },
  { name: 'pll-page', app: (p) => openPage(p, 'PLL'), mockup: (p) => act(p, 'go', 'pll') },
  { name: 'f2l-front-right', app: async (p) => { await openPage(p, 'F2L'); await slot(p, 'FR'); await openCase(p, 'F2L 1'); await toTop(p); }, mockup: (p) => f2l(p, 'FR') },
  { name: 'f2l-back-left', app: (p) => slot(p, 'BL'), mockup: (p) => f2l(p, 'BL') },
  {
    name: 'f2l-back-left-only-stickers-that-matter',
    app: async (p) => { await p.locator('#root').getByRole('button', { name: 'View' }).click(); await p.getByRole('switch', { name: /^Only show/ }).click(); },
    mockup: async (p) => { await f2l(p, 'BL'); await act(p, 'pop', 'view'); await act(p, 'rel'); },
    after: async (p) => { await p.getByRole('switch', { name: /^Only show/ }).click(); await escape(p); },
  },
  {
    name: 'add-error',
    app: async (p) => { await openCase(p, 'F2L 4'); await algorithmMenu(p); await add(p); await p.fill('.text-box', "R U R' L' U L"); await toTop(p); },
    mockup: async (p) => { await f2l(p, 'BL'); await act(p, 'sel', 4); await act(p, 'pop', 'alg'); await act(p, 'aadd'); await p.fill('#atx', "R U R' L' U L"); },
    after: escape,
  },
  {
    name: 'algorithm-menu-with-own',
    app: async (p) => {
      await algorithmMenu(p);
      if (await p.locator('.case-row.shown b', { hasText: 'F2L 17' }).count()) return;
      await add(p); await p.fill('.text-box', SAMPLE_OWN);
      const button = p.getByRole('button', { name: /^Add to F2L/ });
      if (await button.count()) await button.click();
      else { await escape(p); await openCase(p, 'F2L 17'); }
      await algorithmMenu(p);
      await p.locator('.case-row.shown').evaluate((e) => e.scrollIntoView({ block: 'center' }));
    },
    mockup: addOwn,
  },
  {
    name: 'deleted-with-undo',
    app: async (p) => { await own(p).getByRole('button', { name: 'Delete' }).click(); await p.locator('.case-row.shown').evaluate((e) => e.scrollIntoView({ block: 'center' })); },
    mockup: async (p) => { await addOwn(p); await p.locator('[data-a^="adel"]').click(); },
    after: async (p) => { await p.getByRole('button', { name: 'Undo', exact: true }).click(); await own(p).getByRole('button', { name: 'Delete' }).click(); await escape(p); },
  },
  {
    name: 'add-many',
    app: async (p) => { await openPage(p, 'OLL'); await p.getByRole('button', { name: 'Add your own algorithms' }).click(); await p.fill('.text-box', LIST); await p.locator('.line').nth(6).waitFor(); },
    mockup: async (p) => { await act(p, 'bopen'); await p.fill('#btx', LIST); await p.waitForTimeout(300); },
    after: escape,
  },
  {
    name: 'add-many-empty',
    // Cancel first, because the window keeps the text of the scene before.
    app: async (p) => {
      const open = () => p.getByRole('button', { name: 'Add your own algorithms' }).click();
      await open(); await p.locator('.line').first().waitFor(); await p.getByRole('button', { name: 'Cancel' }).click(); await open();
    },
    mockup: (p) => act(p, 'bopen'),
    after: escape,
  },
];
