import type { Page } from 'playwright-core';
import { injectPretend } from './pretend.ts';
import { act, type Scene } from './scenes.ts';
import { records as solveRecords } from './scenes-step-3.ts';
import { openPage } from './use-own.ts';
import { connect } from './use-smart.ts';
import { ready } from './use-timer.ts';

// Before anything was recorded. A recorded solve would stay the last one, so these have data of their own.
export const records = solveRecords;
export const prepare = injectPretend;
const lastSolve = async (p: Page) => { await openPage(p, 'Solve'); await ready(p); await p.getByRole('button', { name: 'Last solve' }).click(); };
/** The mockup with the scramble of the app. */
export async function mockLast(p: Page, app: Page, cube: string): Promise<void> {
  const moves = await app.locator('.scramble .tile').allInnerTexts();
  // During a replay there is no scramble on screen.
  if (moves.length) await p.evaluate((all) => { const { S } = (window as any).__m; S.solve.seq = [all.join(' ')]; S.solve.ti = 0; }, moves);
  await act(p, 'cube', cube); await act(p, 'go', 'solve'); await act(p, 'tab', 'last');
}
export const scenes: Scene[] = [
  { name: 'last-solve-no-cube', app: lastSolve, mockup: (p, a) => mockLast(p, a, 'off') },
  {
    name: 'last-solve-nothing-recorded',
    app: async (p) => { await connect(p); await lastSolve(p); await p.waitForTimeout(200); },
    // Nothing recorded and a cube means a new user in the mockup, so only the panel is the same there.
    mockup: async (p, a) => { await act(p, 'data', 'new'); await mockLast(p, a, 'on'); await act(p, 'guide', 'next'); await p.evaluate(() => { const { main } = (window as any).__m; main.reset(); }); },
    after: async (p) => { await openPage(p, 'GAN i4'); await p.getByRole('button', { name: 'Disconnect', exact: true }).click(); },
  },
];
