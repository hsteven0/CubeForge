import { mkdirSync, utimesSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { Page } from 'playwright-core';
import { CASES } from '../src/cases/cases.ts';
import { inverse } from '../src/cube/notation.ts';
import { writeFileSync } from 'node:fs';
import { act, type Scene } from './scenes.ts';
import { records as solveRecords } from './scenes-step-3.ts';
import { controls, switchOn } from './use-keyboard.ts';
import { openPage } from './use-own.ts';
import { waitFor } from './use-page.ts';
import { ready, trainer } from './use-timer.ts';

export const records = solveRecords;
/** The three backups of the mockup: today, yesterday and on Tuesday. */
export function files(folder: string): void {
  for (const [days, count, hour, minute] of [[0, 56, 9, 12], [1, 42, 19, 40], [3, 31, 20, 5]]) {
    const at = new Date(); at.setDate(at.getDate() - days); at.setHours(hour, minute, 0, 0);
    const name = [at.getFullYear(), at.getMonth() + 1, at.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
    const where = join(folder, 'backups', name); mkdirSync(where, { recursive: true });
    const db = new DatabaseSync(join(where, 'cubeforge.db')); db.exec('CREATE TABLE IF NOT EXISTS records (kind TEXT NOT NULL, id TEXT NOT NULL, value TEXT NOT NULL, PRIMARY KEY (kind, id)) WITHOUT ROWID; DELETE FROM records');
    db.prepare("INSERT INTO records VALUES ('format', 'version', '1')").run(); for (let i = 0; i < count; i++) db.prepare("INSERT INTO records VALUES ('solve', ?, '{}')").run(`s${i}`); db.close();
    writeFileSync(join(where, 'settings.json'), '{}'); utimesSync(join(where, 'cubeforge.db'), at, at);
  }
}

const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true });
const settings = async (p: Page, tab: string) => { await openPage(p, 'Settings'); await p.getByRole('tab', { name: tab }).click(); };
const mockSettings = async (p: Page, tab: string) => { await act(p, 'stab', tab); await act(p, 'go', 'settings'); };
const toEnd = (p: Page, where: string) => p.locator(where).evaluate((e) => { e.scrollTop = e.scrollHeight; });
/** The mockup with the scramble and case of the app. */
async function same(p: Page, app: Page, page: 'solve' | 'oll'): Promise<void> {
  const moves = await app.locator('.scramble .tile').allInnerTexts();
  const name = page === 'solve' ? '' : await app.locator('.stage-hint b').innerText({ timeout: 300 }).catch(() => '');
  const number = CASES.oll.find((c) => c.name === name)?.number ?? 1;
  await p.evaluate(([where, all, back, n]) => { const { S } = (window as any).__m; S[where].seq = [where === 'solve' ? all.join(' ') : { n, h: back.join(' '), s: all, sl: 'FR' }]; S[where].ti = 0; }, [page, moves, inverse(moves), number] as const);
}
const mockSolve = async (p: Page, a: Page) => { await same(p, a, 'solve'); await act(p, 'go', 'solve'); };
let sample = '';
const choose = (p: Page, name: string, text: string) => p.locator('.settings-list input[type=file]').setInputFiles({ name, mimeType: 'text/plain', buffer: Buffer.from(text) });
const mockSample = async (p: Page) => { await mockSettings(p, 'data'); await act(p, 'sampleF'); };

export const scenes: Scene[] = [
  { name: 'settings-general', app: (p) => settings(p, 'General'), mockup: (p) => mockSettings(p, 'gen') },
  { name: 'settings-keyboard', app: (p) => settings(p, 'Keyboard'), mockup: (p) => mockSettings(p, 'key') },
  { name: 'key-being-changed', app: (p) => p.getByRole('button', { name: /^Key for F, now/ }).click(), mockup: async (p) => { await mockSettings(p, 'key'); await act(p, 'cap', 'F'); } },
  { name: 'key-that-was-taken', app: (p) => p.keyboard.press('KeyI'), mockup: async (p) => { await mockSettings(p, 'key'); await act(p, 'cap', 'F'); await p.keyboard.press('KeyI'); }, after: async (p) => { await button(p, 'Reset all keys').click(); } },
  { name: 'settings-your-data', app: (p) => settings(p, 'Your data'), mockup: async (p) => { await mockSettings(p, 'data'); await p.evaluate(() => { (window as any).__m.ACT.sampleF(); }); sample = await p.evaluate(() => (window as any).__m.S.smp); await act(p, 'impX'); } },
  { name: 'cstimer-choosing-sessions', app: async (p) => { await choose(p, 'cstimer_sample.txt', sample); await p.locator('.choose-row').first().waitFor(); }, mockup: mockSample },
  { name: 'cstimer-done', app: async (p) => { await p.locator('.choose-row').nth(1).click(); await p.locator('.settings-list .primary').first().click(); await waitFor('it', async () => /Added/.test(await p.locator('.settings-list').innerText())); }, mockup: async (p) => { await mockSample(p); await act(p, 'impT', 1); await act(p, 'impOk'); }, after: async (p) => { await button(p, 'See them').click(); await p.locator('.session-head .button').click(); await p.locator('.session-menu').getByRole('button', { name: 'Delete' }).click(); await button(p, 'Delete session').click(); } },
  { name: 'cstimer-unreadable-file', app: async (p) => { await settings(p, 'Your data'); await choose(p, 'holiday.txt', 'Dear diary'); await waitFor('the message', async () => /can't read/.test(await p.locator('.settings-list').innerText())); }, mockup: async (p) => { await mockSettings(p, 'data'); await p.evaluate(() => { const { S, ACT } = (window as any).__m; S.imp = { f: 'holiday.txt', err: 1 }; ACT.go('settings'); }); }, after: (p) => button(p, 'Cancel').click() },
  { name: 'backup-list', app: async (p) => { await button(p, 'Restore a backup').click(); await p.locator('.choose-row').first().waitFor(); await toEnd(p, '.settings .scroll'); }, mockup: async (p) => { await mockSettings(p, 'data'); await act(p, 'rstS'); await toEnd(p, '#sr'); } },
  { name: 'backup-restore-question', app: async (p) => { await p.locator('.choose-row').nth(1).click(); await button(p, 'Restore').waitFor(); await toEnd(p, '.settings .scroll'); }, mockup: async (p) => { await mockSettings(p, 'data'); await act(p, 'rstS'); await act(p, 'rst', 1); await toEnd(p, '#sr'); }, after: (p) => button(p, 'Cancel').click() },
  { name: 'keyboard-menu', app: async (p) => { await openPage(p, 'OLL'); await p.getByRole('tab', { name: 'Algorithm' }).click(); await controls(p).click(); }, mockup: async (p) => { await act(p, 'go', 'oll'); await act(p, 'pop', 'kb'); }, after: (p) => p.keyboard.press('Escape') },
  { name: 'key-guide-and-tiles', app: async (p) => { await switchOn(p); await p.keyboard.press('KeyI'); }, mockup: async (p) => { await act(p, 'go', 'oll'); await act(p, 'kbd'); await p.keyboard.press('KeyI'); } },
  { name: 'key-guide-moved-and-bigger', app: async (p) => { const b = (await p.locator('.key-guide').boundingBox())!; await p.mouse.move(b.x + 40, b.y + 18); await p.mouse.down(); await p.mouse.move(300, 200); await p.mouse.move(b.x + 40 - 300, b.y + 18 - 260); await p.mouse.up(); const c = (await p.locator('.key-guide').boundingBox())!; await p.mouse.move(c.x + c.width + 1, c.y + c.height + 1); await p.mouse.down(); await p.mouse.move(c.x + c.width + 40, c.y + c.height + 20); await p.mouse.move(c.x + c.width + 81, c.y + c.height + 41); await p.mouse.up(); },
    mockup: async (p, a) => { const at = await a.locator('.key-guide').evaluate((e) => [parseFloat((e as HTMLElement).style.left), parseFloat((e as HTMLElement).style.top), Number(/scale\((.*)\)/.exec((e as HTMLElement).style.transform)![1])]); await act(p, 'go', 'oll'); await act(p, 'kbd'); await p.keyboard.press('KeyI'); await p.evaluate(([l, t, z]) => { const { S, ACT } = (window as any).__m; S.kpos = { l: l - 1, t: t - 1 }; S.kz = z; ACT.close(); }, at); }, after: (p) => p.locator('.key-guide').getByRole('button', { name: 'Reset' }).click() },
  { name: 'keyboard-ready-to-solve', app: async (p) => { await openPage(p, 'Solve'); await ready(p); }, mockup: async (p, a) => { await mockSolve(p, a); await act(p, 'kbd'); } },
  { name: 'keyboard-solve', app: async (p) => { await p.keyboard.press('KeyI'); await p.keyboard.press('KeyJ'); await p.waitForTimeout(900); }, mockup: async (p, a) => { await mockSolve(p, a); await act(p, 'kbd'); await p.keyboard.press('KeyI'); await p.keyboard.press('KeyJ'); await p.waitForTimeout(900); }, after: async (p) => { await p.keyboard.press('Escape'); await switchOn(p, false); } },
  { name: 'scramble-below', app: async (p) => { await settings(p, 'General'); await button(p, 'Below the cube').click(); await openPage(p, 'Solve'); await ready(p); }, mockup: async (p, a) => { await act(p, 'pos', 'low'); await mockSolve(p, a); } },
  { name: 'scramble-below-in-a-trainer', app: (p) => trainer(p, 'OLL'), mockup: async (p, a) => { await act(p, 'pos', 'low'); await same(p, a, 'oll'); await act(p, 'go', 'oll'); await act(p, 'mode', 'train'); }, after: async (p) => { await settings(p, 'General'); await button(p, 'Above the cube').click(); } },
];
