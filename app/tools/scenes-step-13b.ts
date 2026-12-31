import type { Page } from 'playwright-core';
import type { Scene } from './scenes.ts';
import { mockCross, records as crossRecords } from './scenes-step-4.ts';
import { openPage } from './use-own.ts';
import { ready } from './use-timer.ts';

// The options of the Cross page with four numbers of moves for each type, in the Planner and in the Trainer.

export const records = crossRecords;
const option = (p: Page, name: string) => p.locator('.cross-options').getByRole('button', { name, exact: true }).click();
const mock = async (p: Page, app: Page, change: object, trainer = false) => {
  await mockCross(p, app, trainer);
  await p.evaluate(([to, isTrainer]) => { const { S, full } = (window as any).__m; const { mv, ...rest } = to as any; Object.assign(S.x, rest); Object.assign(S.x.mv, mv); if (isTrainer) S.cross.set = true; full(); }, [change, trainer] as const);
};
export const scenes: Scene[] = [
  { name: 'planner X-Cross', app: async (p) => { await openPage(p, 'Cross'); await p.getByRole('tab', { name: 'Planner' }).click(); await p.getByRole('button', { name: 'New scramble' }).click(); await p.locator('.hint-row').waitFor(); }, mockup: (p, a) => mock(p, a, {}) },
  { name: 'planner X-Cross, first two and hard', app: async (p) => { for (const n of ['8', '≤6', 'Hard']) await option(p, n); await p.locator('.hint-row').waitFor(); }, mockup: (p, a) => mock(p, a, { mv: { 'X-Cross': [0, 1] }, see: 'Hard' }), after: (p) => option(p, 'Any') },
  { name: 'trainer X-Cross', app: async (p) => { await p.getByRole('tab', { name: 'Trainer' }).click(); await p.locator('.practicing').click(); await ready(p); }, mockup: (p, a) => mock(p, a, { mv: { 'X-Cross': [0, 1] } }, true) },
  { name: 'trainer Cross', app: async (p) => { await option(p, 'Cross'); await ready(p); }, mockup: (p, a) => mock(p, a, { type: 'Cross', mv: { Cross: [1, 2] } }, true) },
  { name: 'trainer XX-Cross', app: async (p) => { await option(p, 'XX-Cross'); await option(p, '10'); await option(p, '11+'); await ready(p); }, mockup: (p, a) => mock(p, a, { type: 'XX-Cross', mv: { 'XX-Cross': [1, 3] } }, true) },
];
