import type { Page } from 'playwright-core';
import { injectPretend, pretend, turn } from './pretend.ts';
import { act, type Scene } from './scenes.ts';
import { records as solveRecords } from './scenes-step-3.ts';
import { openPage } from './use-own.ts';
import { waitFor } from './use-page.ts';
import { connect } from './use-smart.ts';
import { ready, scrambleText } from './use-timer.ts';

export const records = solveRecords;
export const prepare = injectPretend;

/** After one move several ways are left, and after three only one, like in the mockup. */
const SCRAMBLE = "R U F2 L' D B2 R' F U2 L B' D2 R2 U' L2 F' D".split(' ');
const [TOP, FRONT] = ['Blue', 'Red'];

/** From here on the page's clock only goes on when told. */
const freeze = (p: Page) => p.evaluate(() => { const w = window as any; w.__real ??= performance.now.bind(performance); w.__at = performance.now(); performance.now = () => w.__at; });
const pass = async (p: Page, ms: number) => { for (let left = ms; left > 0; left -= 50) { await p.evaluate((n) => { (window as any).__at += n; }, Math.min(50, left)); await p.waitForTimeout(25); } await p.waitForTimeout(60); };
const goOn = (p: Page) => p.evaluate(() => { const w = window as any; const ahead = w.__at - w.__real(); performance.now = () => w.__real() + ahead; });
/** 0.35 s after it was found the pulse is at its brightest, and after 1.45 s at its weakest. */
const BRIGHT = 350, WEAK = 1450;

async function mockHeld(p: Page, app: Page, stage: 'new' | 'find' | 'found', guide = 'next'): Promise<void> {
  await p.evaluate(([moves, top, front]) => { const { S } = (window as any).__m; S.solve.seq = [moves]; S.solve.ti = 0; Object.assign(S, { top, front }); }, [SCRAMBLE.join(' '), TOP, FRONT] as const);
  void app; await act(p, 'cube', 'on'); await act(p, 'go', 'solve'); await act(p, 'guide', guide); await act(p, 'hd', stage);
}
const found = (name: string, ms: number, more: Partial<Scene> = {}): Scene => ({
  name,
  app: (p) => pass(p, name === 'hold-found-bright' ? ms : ms - BRIGHT),
  mockup: async (p, a) => { await mockHeld(p, a, 'find'); await freeze(p); await act(p, 'hd', 'found'); await pass(p, ms); },
  ...more,
});

export const scenes: Scene[] = [
  {
    name: 'hold-new',
    app: async (p) => {
      if (!(await p.locator('.tag.live').count())) await connect(p);
      await pretend(p, (x) => { x.hold('White', 'Green'); });
      await openPage(p, 'Solve'); await ready(p);
      await p.evaluate((m) => { (window as any).__pretend.scramble = m; }, SCRAMBLE);
      await waitFor('its scramble', async () => { if ((await scrambleText(p)) === SCRAMBLE.join(' ')) return true; await p.keyboard.press('ArrowRight'); await p.waitForTimeout(100); return false; });
      await pretend(p, (x) => { x.scramble = null; });
      await p.locator('.known-hold').waitFor(); await p.evaluate(([t, f]) => (window as any).__pretend.hold(t, f), [TOP, FRONT]);
    },
    mockup: (p, a) => mockHeld(p, a, 'new'),
  },
  { name: 'hold-finding', app: async (p) => { await turn(p, SCRAMBLE[0]); await p.waitForTimeout(300); }, mockup: (p, a) => mockHeld(p, a, 'find') },
  found('hold-found-bright', BRIGHT, { app: async (p) => { await turn(p, SCRAMBLE[1]); await p.waitForTimeout(300); await freeze(p); await turn(p, SCRAMBLE[2]); await pass(p, BRIGHT); } }),
  found('hold-found-weak', WEAK, { after: goOn }),
  { name: 'hold-wrong-turn', app: async (p) => { await turn(p, "R'"); await turn(p, 'D'); await waitFor('it', async () => (await p.locator('.tile.bad').count()) === 1); await freeze(p); await p.waitForTimeout(100); await goOn(p); await p.waitForTimeout(100); }, mockup: (p, a) => mockHeld(p, a, 'found', 'wrong'), after: async (p) => { await turn(p, "D' R"); } },
  { name: 'hold-finished', app: async (p) => { await turn(p, SCRAMBLE.slice(3).join(' ')); await waitFor('it', async () => (await p.locator('.known-hold').count()) === 0); await p.waitForTimeout(400); }, mockup: (p, a) => mockHeld(p, a, 'found', 'done') },
];
