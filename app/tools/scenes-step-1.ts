import { escape, type Scene } from './scenes.ts';

export const scenes: Scene[] = [
  { name: 'oll-page', app: async () => {}, mockup: async () => {} },
  { name: 'algorithm-menu', app: (p) => p.getByRole('button', { name: /^Algorithm 1/ }).click(), mockup: (p) => p.click('#abtn'), after: escape },
  { name: 'view-menu', app: (p) => p.getByRole('button', { name: 'View' }).click(), mockup: (p) => p.click('#vbtn'), after: escape },
  { name: 'search', app: (p) => p.fill('.search', 'fish'), mockup: (p) => p.fill('#q', 'fish'), after: (p) => p.fill('.search', '') },
  {
    name: 'rename-group', keepMouse: true,
    app: async (p) => { await p.locator('.group-head').first().hover(); await p.locator('.rename').first().click(); },
    mockup: async (p) => { await p.locator('.ghw').first().hover(); await p.locator('.gpn').first().click(); },
    after: escape,
  },
  {
    name: 'playing-to-move-6',
    app: async (p) => { await p.locator('.tile').nth(5).click(); await p.waitForTimeout(2600); },
    mockup: async (p) => { await p.locator('.foot .tiles .t').nth(5).click(); await p.waitForTimeout(2600); },
    after: (p) => p.getByRole('button', { name: 'Back to start' }).click(),
  },
  {
    name: 'only-stickers-that-matter',
    app: async (p) => { await p.getByRole('button', { name: 'View' }).click(); await p.getByRole('switch').click(); },
    mockup: async (p) => { await p.click('#vbtn'); await p.click('[data-a="rel"]'); },
    after: async (p) => { await p.getByRole('switch').click(); await escape(p); },
  },
];
