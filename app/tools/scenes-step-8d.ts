import { readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import type { Page } from 'playwright-core';
import { madeUpBackup } from './backup-data.ts';
import { act, type Scene } from './scenes.ts';
import { records as solveRecords } from './scenes-step-3.ts';
import { files as backupFolders } from './scenes-step-6.ts';
import { openPage } from './use-own.ts';
import { waitFor } from './use-page.ts';
import { ready, trainer } from './use-timer.ts';

/** With the two types of cross that the mockup has times for. */
export const records = (): ReturnType<typeof solveRecords> => [...solveRecords(), ...([['cross', 'Cross', 9], ['x-cross', 'X-Cross', 14]] as const).flatMap(([page, name, n]) => [
  ['session', `${page}-sample`, { page, input: 'cube', name, at: 1 }] as [string, string, unknown],
  ...Array.from({ length: n }, (_, i): [string, string, unknown] => ['solve', `${page}-${i}`, { session: `${page}-sample`, at: Date.now() - 864e5 - i * 61e3, time: 3000 + i * 130, penalty: '', note: '', scramble: "R U F2 D' L", type: name }]),
])];
/** The theme is a part of the settings, so going back to a backup would change it in the picture. */
export function files(folder: string): void {
  backupFolders(folder);
  for (const day of readdirSync(join(folder, 'backups'))) writeFileSync(join(folder, 'backups', day, 'settings.json'), JSON.stringify({ theme: process.argv[6] ?? 'dark' }));
}

const FILE = join(tmpdir(), 'CubeForge backup 2026-12-26.cubeforge');
await madeUpBackup(1204, 0, 3, FILE);
const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true });
const box = (p: Page, title: string) => p.locator('.settings-list section', { has: p.locator(`h2:text-is("${title}")`) });
const data = async (p: Page) => { await openPage(p, 'Settings'); await p.getByRole('tab', { name: 'Your data' }).click(); };
const mockData = async (p: Page) => { await act(p, 'stab', 'data'); await act(p, 'go', 'settings'); };
const to = (p: Page, title: string) => p.locator('h2', { hasText: title }).evaluate((h) => { h.closest('section')!.scrollIntoView(); });
/** Fills in the window for saving that the mockup draws. */
const mockSave = (p: Page) => act(p, 'dok');
const mockExport = async (p: Page) => { await mockData(p); await act(p, 'expo'); };
const saved = (p: Page, title: string) => waitFor('it', async () => /saved/i.test(await box(p, title).innerText()));
/** The session menu on a page, with one more step. */
const menu = (page: 'Solve' | 'PLL', step: (p: Page) => Promise<unknown>, mock: (p: Page) => Promise<unknown>): Pick<Scene, 'app' | 'mockup' | 'after'> => ({
  app: async (p) => { if (page === 'Solve') { await openPage(p, page); await ready(p); } else await trainer(p, page); await p.locator('.session-head .button').click(); await step(p); },
  mockup: async (p, a) => { const moves = await a.locator('.scramble .tile').allInnerTexts(); await act(p, 'go', page.toLowerCase()); if (page === 'PLL') await act(p, 'mode', 'train'); await p.evaluate(([k, s]) => { const { S } = (window as any).__m; if (k === 'solve') { S.solve.seq = [s]; S.solve.ti = 0; } }, [page.toLowerCase(), moves.join(' ')]); await act(p, 'pop', 'sess'); await mock(p); },
  after: (p) => p.keyboard.press('Escape'),
});
const asksFor = (p: Page) => button(p, 'Export session').click();

export const scenes: Scene[] = [
  { name: 'session-menu', ...menu('Solve', async () => {}, async () => {}) },
  { name: 'export-session', ...menu('Solve', asksFor, (p) => act(p, 'exS')) },
  { name: 'export-session-cstimer', ...menu('Solve', async (p) => { await asksFor(p); await p.locator('.big-choice').nth(1).click(); }, async (p) => { await act(p, 'exS'); await act(p, 'ex1', 'cs'); }) },
  { name: 'export-session-cstimer-done', ...menu('Solve', async (p) => { await asksFor(p); await p.locator('.big-choice').nth(1).click(); await button(p, 'Export for csTimer').click(); await button(p, 'Done').waitFor(); }, async (p) => { await act(p, 'exS'); await act(p, 'ex1', 'csok'); await mockSave(p); }) },
  { name: 'export-session-pll-done', ...menu('PLL', async (p) => { await asksFor(p); await button(p, 'Done').waitFor(); }, async (p) => { await act(p, 'exS'); await mockSave(p); }) },
  { name: 'your-data', app: async (p) => { await data(p); await to(p, 'Your algorithms'); }, mockup: async (p) => { await mockData(p); await to(p, 'Your algorithms'); } },
  { name: 'export', app: async (p) => { await button(p, 'Export solves').click(); await to(p, 'Export'); }, mockup: mockExport },
  { name: 'export-cstimer', app: async (p) => { await p.locator('.export .segments button').nth(1).click(); }, mockup: async (p) => { await mockExport(p); await act(p, 'expF', 'cs'); } },
  { name: 'export-done', app: async (p) => { await p.locator('.export .primary').click(); await saved(p, 'Export'); await to(p, 'Export'); }, mockup: async (p) => { await mockExport(p); await act(p, 'expF', 'cs'); await act(p, 'expOk'); await mockSave(p); await to(p, 'Export'); }, after: (p) => button(p, 'Done').click() },
  { name: 'backup-saved', app: async (p) => { await button(p, 'Save a backup').click(); await saved(p, 'Backups'); await to(p, 'Backups'); }, mockup: async (p) => { await mockData(p); await act(p, 'bfs'); await mockSave(p); await to(p, 'Backups'); } },
  { name: 'backup-list', app: async (p) => { await button(p, 'Restore a backup').click(); await p.locator('.choose-row').first().waitFor(); await to(p, 'Backups'); }, mockup: async (p) => { await mockData(p); await act(p, 'rstS'); await to(p, 'Backups'); } },
  { name: 'backup-day', app: async (p) => { await p.locator('.choose-row').nth(1).click(); await button(p, 'Restore').waitFor(); await to(p, 'Backups'); }, mockup: async (p) => { await mockData(p); await act(p, 'rstS'); await act(p, 'rst', 1); await to(p, 'Backups'); }, after: (p) => button(p, 'Cancel').click() },
  { name: 'backup-file', app: async (p) => { await p.locator('.backups input').setInputFiles(FILE); await button(p, 'Restore').waitFor(); await to(p, 'Backups'); }, mockup: async (p) => { await mockData(p); await act(p, 'rstS'); await act(p, 'bft'); await to(p, 'Backups'); }, after: (p) => button(p, 'Cancel').click() },
  { name: 'backup-wrong-file', app: async (p) => { await p.locator('.backups input').setInputFiles({ name: 'holiday.txt', mimeType: 'text/plain', buffer: Buffer.from('Dear diary') }); await button(p, 'Choose another file').waitFor(); await to(p, 'Backups'); }, mockup: async (p) => { await mockData(p); await act(p, 'rstS'); await p.evaluate(() => { const m = (window as any).__m; m.S.bf = { n: 'holiday.txt', err: 1 }; m.ACT.size(m.S.size.join('x')); }); await to(p, 'Backups'); }, after: (p) => button(p, 'Cancel').click() },
  { name: 'backup-restored', app: async (p) => { await button(p, 'Restore a backup').click(); await p.locator('.choose-row').first().waitFor(); await p.locator('.choose-row', { hasText: /^Today, [^,]+56 solves$/ }).click(); await button(p, 'Restore').click(); await button(p, 'Undo').waitFor(); await to(p, 'Backups'); }, mockup: async (p) => { await mockData(p); await act(p, 'rstS'); await act(p, 'rst', 0); await act(p, 'rstOk'); await to(p, 'Backups'); }, after: async (p) => { await button(p, 'Undo').click(); await waitFor('it', async () => /back to how it was/.test(await box(p, 'Backups').innerText())); } },
];
