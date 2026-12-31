import type { Page } from 'playwright-core';
import { injectPretend } from './pretend.ts';
import { sampleRecording, type SampleName, timeOf } from './sample-solve.ts';
import { act, escape, type Scene } from './scenes.ts';
import { records as solveRecords } from './scenes-step-3.ts';
import { mockCross } from './scenes-step-4.ts';
import { mockLast } from './scenes-step-5b-empty.ts';
import { openPage } from './use-own.ts';
import { waitFor } from './use-page.ts';
import { connect } from './use-smart.ts';
import { ready, trainer } from './use-timer.ts';

/** Which sample solve of the mockup: normal, x, xxx, ps or ms. Only the normal one has the other pages too. */
const SOLVE = (process.env.SOLVE ?? 'normal') as SampleName;
const sample = await sampleRecording(SOLVE);
export const records = (): [string, string, unknown][] => [...solveRecords(), ['solve', 'solve-99', { session: 'solve-sample', at: Date.now() - 1000, time: timeOf(SOLVE), penalty: '', note: '', scramble: 'R U F', recording: 'complete' }]];
export const recordings = (): [string, unknown][] => [['solve-99', sample]];
export const prepare = injectPretend;

const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true });
/** To the start of a card, and some moves further. */
const replay = (name: string, card: number, steps = 0, speed?: number): Scene => ({
  name: `replay-${SOLVE}-${name}`,
  app: async (p) => {
    if (!(await p.locator('.replay').count())) { await openPage(p, 'Solve'); await ready(p); await button(p, 'Last solve').click(); }
    await p.locator('.step').nth(card).click(); await p.locator('.replay').waitFor();
    for (let i = 0; i < steps; i++) { await p.keyboard.press('ArrowRight'); await p.waitForTimeout(700); }
    const slider = p.locator('.player input[type=range]'); await slider.fill(String(speed ?? 9)); await slider.blur();
  },
  mockup: async (p, a) => {
    await mockLast(p, a, 'on'); if (SOLVE !== 'normal') await act(p, 'smp', SOLVE); await act(p, 'rj', card);
    for (let i = 0; i < steps; i++) { await p.click('#pF'); await p.waitForTimeout(700); }
    if (speed !== undefined) { await p.locator('#speed').fill(String(speed)); await p.locator('#speed').blur(); }
  },
});
const SLOTS = ['BL', 'BR', 'FL', 'FR'];
const mockF2l = async (p: Page, slot: string) => { await act(p, 'go', 'f2l'); await act(p, 'slot', slot); };
const f2l = async (p: Page, slot: string) => { await openPage(p, 'F2L'); await p.getByRole('tab', { name: 'Algorithm' }).click(); await p.locator('.slot-map button, .slots button').nth(SLOTS.indexOf(slot)).click(); await p.locator('.case-row .open').first().click(); };
const isApart = async (p: Page) => { await p.waitForTimeout(100); };

const others: Scene[] = [
  { name: 'f2l-back-left', app: async (p) => { await f2l(p, 'BL'); await isApart(p); }, mockup: (p) => mockF2l(p, 'BL') },
  { name: 'f2l-back-right-halfway', app: async (p) => { await f2l(p, 'BR'); for (let i = 0; i < 2; i++) { await p.keyboard.press('ArrowRight'); await p.waitForTimeout(750); } }, mockup: async (p) => { await mockF2l(p, 'BR'); for (let i = 0; i < 2; i++) { await p.click('#pF'); await p.waitForTimeout(750); } } },
  { name: 'f2l-view-menu', app: async (p) => { await f2l(p, 'BL'); await button(p, 'View').click(); }, mockup: async (p) => { await mockF2l(p, 'BL'); await act(p, 'pop', 'view'); }, after: escape },
  { name: 'f2l-trainer-no-hint', app: (p) => trainer(p, 'F2L'), mockup: async (p) => { await act(p, 'go', 'f2l'); await act(p, 'mode', 'train'); } },
  { name: 'cross-hints', app: async (p) => { await openPage(p, 'Cross'); await p.getByRole('tab', { name: 'Planner' }).click(); await button(p, 'New scramble').click(); await ready(p); for (let i = 0; i < 4; i++) await p.keyboard.press('ArrowDown'); }, mockup: async (p, a) => { await mockCross(p, a, false); for (let i = 0; i < 4; i++) await act(p, 'xh'); } },
  { name: 'cross-solution', app: async (p) => { await button(p, 'Show solution').click(); await p.keyboard.press('ArrowRight'); await p.waitForTimeout(750); }, mockup: async (p, a) => { await mockCross(p, a, false); await act(p, 'xr'); await p.click('#pF'); await p.waitForTimeout(750); } },
  { name: 'cross-view-menu', app: (p) => button(p, 'View').click(), mockup: async (p, a) => { await mockCross(p, a, false); await act(p, 'xr'); await p.click('#pF'); await p.waitForTimeout(750); await act(p, 'pop', 'view'); }, after: escape },
  { name: 'new-best-text', app: async (p) => { await openPage(p, 'Settings'); await p.getByRole('tab', { name: 'Appearance' }).click(); await p.locator('h2', { hasText: 'New best time' }).evaluate((h) => h.scrollIntoView()); }, mockup: async (p) => { await act(p, 'stab', 'look'); await act(p, 'go', 'settings'); await p.locator('h2', { hasText: 'New best time' }).evaluate((h) => h.scrollIntoView()); } },
  { name: 'cstimer-warning', app: async (p) => { await openPage(p, 'Solve'); await ready(p); await button(p, 'Session').click().catch(() => {}); await p.locator('.session-head .button').click(); await button(p, 'Export session').click(); await p.locator('.big-choice').nth(1).click(); }, mockup: async (p, a) => { const moves = await a.locator('.scramble .tile').allInnerTexts(); await act(p, 'go', 'solve'); await p.evaluate((s) => { const { S } = (window as any).__m; S.solve.seq = [s]; S.solve.ti = 0; }, moves.join(' ')); await act(p, 'pop', 'sess'); await act(p, 'exS'); await act(p, 'ex1', 'cs'); }, after: escape },
  { name: 'smart-scramble-with', app: async (p) => { await connect(p); await waitFor('it', async () => (await p.locator('.choice').count()) === 4); }, mockup: async (p) => { await act(p, 'go', 'smart'); await act(p, 'cube', 'on'); await p.evaluate(() => { const { S } = (window as any).__m; S.mt = false; }); await act(p, 'go', 'smart'); } },
  { name: 'smart-solve-view-menu', app: async (p) => { await openPage(p, 'Solve'); await p.locator('.tile.next').waitFor(); await button(p, 'View').click(); }, mockup: async (p) => { await act(p, 'cube', 'on'); await act(p, 'go', 'solve'); await act(p, 'pop', 'view'); }, after: escape },
];
export const scenes: Scene[] = [
  ...(SOLVE === 'normal' ? [replay('cross', 0, 1), replay('second-pair', 2, 1), replay('fourth-pair-slow', 4, 2, 2), replay('oll', 5, 2)] : [replay('start', 0, 1), replay('later', 0, 5), replay('pair', 1, 2)]),
  ...(SOLVE === 'normal' ? others : []),
];
