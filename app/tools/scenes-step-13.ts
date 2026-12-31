import type { Page } from 'playwright-core';
import { injectPretend, pretend, turn } from './pretend.ts';
import { act, escape, type Scene } from './scenes.ts';
import { mockCross, records as crossRecords } from './scenes-step-4.ts';
import { openPage } from './use-own.ts';
import { connect } from './use-smart.ts';
import { waitFor } from './use-page.ts';
import { ready } from './use-timer.ts';

// The Cross page of 2.2. The mockup gets the scramble and the list of the app, so both show the same cube.

export const records = crossRecords;
/** For the pictures in the real app. */
export const prepare = injectPretend;
const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true });
const moved = (p: Page) => p.waitForTimeout(750);
/** The mockup with this scramble, and with a smart cube or without one. */
async function mock(p: Page, app: Page, live: boolean, then: (p: Page) => Promise<unknown> = async () => {}): Promise<void> {
  if (live) { await act(p, 'cube', 'on'); await act(p, 'guide', 'done'); }
  await mockCross(p, app, false); await then(p); await p.waitForTimeout(400);
}
const TRIED = ['R', 'U', "F'"];
async function scrambleCube(p: Page): Promise<void> {
  await waitFor('something to turn', async () => (await p.locator('.scramble .tile.next, .scramble .tile.ok').count()) > 0);
  for (let i = 0; i < 70 && (await p.locator('.scramble .tile.next').count()); i++) { const t = p.locator('.scramble .tile.next').first(); const half = (await t.getAttribute('class'))!.includes('half'); const m = (await t.innerText()).trim(); await turn(p, half ? m[0] : m); await p.waitForTimeout(25); }
}
const fresh = async (p: Page) => { await openPage(p, 'Cross'); await p.getByRole('tab', { name: 'Planner' }).click(); await button(p, 'New scramble').click(); await ready(p); await p.locator('.hint-row').waitFor(); };

export const scenes: Scene[] = [
  { name: 'plan', app: fresh, mockup: (p, a) => mock(p, a, false) },
  { name: 'hints', app: async (p) => { for (const n of [0, 1, 3]) await p.locator('.hint-row button').nth(n).click(); await moved(p); }, mockup: (p, a) => mock(p, a, false, async (m) => { for (const n of ['0', '1', '3']) await act(m, 'xh', n); await moved(m); }) },
  { name: 'solution', app: async (p) => { await button(p, 'Show solution').click(); await p.locator('.solution-card').first().waitFor(); }, mockup: (p, a) => mock(p, a, false, (m) => act(m, 'xr')) },
  { name: 'last-solution', app: async (p) => { await p.locator('.solution-card').last().click(); await moved(p); }, mockup: (p, a) => mock(p, a, false, async (m) => { await act(m, 'xr'); await m.evaluate(() => { const { S, ACT } = (window as any).__m; ACT.xpick(String(S.x.all.length - 1)); }); await moved(m); }) },
  { name: 'words', app: (p) => button(p, 'Shortcuts').click(), mockup: (p, a) => mock(p, a, false, async (m) => { await act(m, 'xr'); await act(m, 'pop', 'help'); }), after: escape },
  { name: 'options', app: async (p) => { await button(p, 'Options').click(); await p.locator('.cross-options').getByRole('button', { name: 'Hard', exact: true }).click(); await ready(p); await p.locator('.hint-row').waitFor(); }, mockup: (p, a) => mock(p, a, false, (m) => m.evaluate(() => { const { S, full } = (window as any).__m; S.x.see = 'Hard'; full(); })), after: async (p) => { await p.locator('.cross-options').getByRole('button', { name: 'Any', exact: true }).click(); } },
  {
    name: 'cube-own-turns', app: async (p) => { await connect(p); await fresh(p); await scrambleCube(p); await turn(p, TRIED.join(' ')); await p.locator('.ways-out').waitFor(); },
    mockup: (p, a) => mock(p, a, true, mockOwn),
  },
  { name: 'cube-ways-out', app: async (p) => { await p.locator('.ways-out').click(); await p.waitForTimeout(500); }, mockup: (p, a) => mock(p, a, true, async (m) => { await mockOwn(m); await act(m, 'xsk', '1'); await m.waitForTimeout(500); }) },
  { name: 'cube-back', app: (p) => button(p, 'Back to the scramble').click(), mockup: (p, a) => mock(p, a, true, async (m) => { await mockOwn(m); await act(m, 'xback'); }) },
  { name: 'cube-way-and-solution', app: async (p) => { await button(p, 'Show solution').click(); await p.locator('.solution-card').first().waitFor(); }, mockup: (p, a) => mock(p, a, true, async (m) => { await mockOwn(m); await act(m, 'xr'); }) },
  {
    name: 'cube-from-here', app: async (p) => { await button(p, 'New scramble').click(); await p.waitForTimeout(300); await scrambleCube(p); await turn(p, TRIED.join(' ')); await p.locator('.ways-out').click(); await button(p, 'Solve from here').click(); await p.locator('.from-here').waitFor(); },
    mockup: (p, a) => mock(p, a, true, async (m) => { await mockOwn(m); await act(m, 'xhere'); }),
    after: async (p) => { await pretend(p, (x) => { x.link.nearby = true; }); await openPage(p, 'GAN i4'); await button(p, 'Disconnect').click(); },
  },
];
/** Turns of one's own in the mockup, the way its own cube makes them. */
async function mockOwn(p: Page): Promise<void> {
  await p.evaluate(async (moves) => {
    const { S, ACT } = (window as any).__m; S.guide = 'done'; const real = Math.random; const left = moves.flatMap((m) => ['RUFLDB'.indexOf(m[0]) / 6 + 0.01, m.endsWith("'") ? 0.6 : 0.1]);
    Math.random = () => left.shift() ?? real(); ACT.xtry(); Math.random = real;
  }, TRIED);
  await p.waitForTimeout(1700);
}
