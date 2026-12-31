import type { Page } from 'playwright-core';
import { TURN_TO } from '../src/cross/holding.ts';
import type { SolutionList } from '../src/cross/list.ts';
import { act, escape, type Scene } from './scenes.ts';
import { SAMPLE } from './scenes-step-3.ts';
import { inspect } from './use-cross.ts';
import { openPage } from './use-own.ts';
import { ready, scrambleText } from './use-timer.ts';

// The mockup gets the scramble and solution of the app, so both show the same cube.

/** The list of the app, from the page's own memory, the way the mockup keeps it. */
async function listOf(app: Page) {
  const list = await app.evaluate(() => {
    const root = document.getElementById('root')!; const waiting = [(root as any)[Object.keys(root).find((k) => k.startsWith('__reactContainer'))!]];
    while (waiting.length) {
      const fiber = waiting.pop(); if (!fiber) continue;
      for (let hook = fiber.memoizedState; hook && typeof hook === 'object' && 'next' in hook; hook = hook.next) { const kept = hook.memoizedState, found = kept?.current?.cross?.list ?? kept?.cross?.list; if (found?.solutions) return found; }
      waiting.push(fiber.sibling, fiber.child);
    }
    return null;
  }) as SolutionList | null;
  if (!list) throw new Error('No list of solutions on this page.');
  return { all: list.solutions.map((s) => ({ m: s.moves.join(' '), k: s.front, v: s.rating, g: s.regrips, e: Number(s.endsHome), b: 0, s: s.start, x: s.also })), least: list.shortest, lev: list.level, ez: list.easiest };
}
export async function mockCross(p: Page, app: Page, trainer: boolean): Promise<void> {
  const [scramble, list] = [await scrambleText(app), await listOf(app)];
  await p.evaluate(([scr, { all, least, lev, ez }, turns]) => {
    const { S } = (window as any).__m; const [first] = all; const sol = [...(first.k ? [turns[first.k]] : []), ...first.m.split(' ')];
    Object.assign(S.x, { type: 'X-Cross', slots: ['BR'], res: ['BR'], mv: { ...S.x.mv, 'X-Cross': [1, 2] }, see: 'Any', scr, sol, all, least, lev, ez, pick: 0, pre: [], own: [], back: false, here: false, tab: 'opt', hs: {}, won: 0, sk: 0, skd: 0, sku: 0, cpd: 0, ap: true, rev: false, step: 0, hint: 0 });
    S.cross.seq = [{ s: scr.split(' '), scr, sol, res: ['BR'], all, least, y: 'X-Cross' }]; S.cross.ti = 0;
  }, [scramble, list, TURN_TO] as const);
  await act(p, 'go', 'cross');
  if (trainer) await act(p, 'mode', 'train');
}
const mockInspect = async (p: Page, app: Page, ms: number) => {
  await mockCross(p, app, true); await p.keyboard.down('Space'); await p.waitForTimeout(650); await p.keyboard.up('Space'); await p.waitForTimeout(ms);
};
const press = (p: Page) => p.keyboard.press('Space');
const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true });
const idle = async (p: Page) => { await p.keyboard.press('Escape'); await p.locator('.timer.idle').waitFor(); };

export const scenes: Scene[] = [
  { name: 'planner-empty', app: async (p) => { await openPage(p, 'Cross'); await p.waitForTimeout(700); }, mockup: (p) => act(p, 'go', 'cross') },
  { name: 'planner-scramble', app: async (p) => { await button(p, 'New scramble').click(); await ready(p); }, mockup: (p, a) => mockCross(p, a, false) },
  {
    name: 'planner-hints',
    app: async (p) => { for (let i = 0; i < 4; i++) await p.keyboard.press('ArrowDown'); },
    mockup: async (p, a) => { await mockCross(p, a, false); for (let i = 0; i < 4; i++) await act(p, 'xh'); },
  },
  { name: 'planner-solution', app: (p) => button(p, 'Show solution').click(), mockup: async (p, a) => { await mockCross(p, a, false); await act(p, 'xr'); } },
  { name: 'trainer', app: async (p) => { await p.getByRole('tab', { name: 'Trainer' }).click(); await p.waitForTimeout(400); }, mockup: (p, a) => mockCross(p, a, true) },
  { name: 'trainer-session-menu', app: (p) => p.locator('.session-head .button').click(), mockup: async (p, a) => { await mockCross(p, a, true); await act(p, 'pop', 'sess'); }, after: escape },
  {
    name: 'trainer-ready',
    app: async (p) => { await p.keyboard.down('Space'); await p.locator('.timer.ready').waitFor(); },
    mockup: async (p, a) => { await mockCross(p, a, true); await p.keyboard.down('Space'); await p.waitForTimeout(650); },
    after: async (p) => { await p.keyboard.press('Escape'); await p.keyboard.up('Space'); },
  },
  { name: 'trainer-inspecting', app: (p) => inspect(p, 0), mockup: async (p, a) => { await mockInspect(p, a, 0); await a.waitForTimeout(100); }, after: idle, shows: '1' },
  {
    name: 'trainer-past-15-seconds',
    app: async (p) => { await p.getByRole('switch').click(); await inspect(p, 14600); },
    mockup: async (p, a) => { await mockInspect(p, a, 0); await act(p, 'xcomp'); await p.evaluate(() => { (window as any).__m.S.cross.i0 -= 15400; }); },
    after: async (p) => { await idle(p); await p.getByRole('switch').click(); }, shows: '16',
  },
  {
    name: 'trainer-solving',
    app: async (p) => { await inspect(p, 300); await press(p); await p.waitForTimeout(900); },
    mockup: async (p, a) => { await mockInspect(p, a, 300); await press(p); await p.waitForTimeout(900); }, after: idle,
  },
  {
    name: 'trainer-done-with-solution',
    app: async (p) => { await inspect(p, 900); await press(p); await p.waitForTimeout(1500); await press(p); await button(p, 'Show solution').click(); },
    mockup: async (p, a) => { await mockInspect(p, a, 1000); await press(p); await p.waitForTimeout(1500); await press(p); await p.waitForTimeout(100); await act(p, 'xsee'); },
    after: async (p) => { await button(p, 'Delete').click(); await press(p); await p.waitForTimeout(400); },
  },
  { name: 'trainer-options', app: (p) => p.locator('.practicing').click(), mockup: async (p, a) => { await mockCross(p, a, true); await act(p, 'xset'); }, after: escape },
];

/** The mockup's sample X-Cross times, in ms. */
export function records(): [kind: string, id: string, value: unknown][] {
  return [
    ['session', 'x-sample', { page: 'x-cross', input: 'cube', name: 'X-Cross', at: 1 }],
    ...SAMPLE.map((v, i): [string, string, unknown] => ['solve', `x-${String(i).padStart(2, '0')}`, {
      session: 'x-sample', at: Date.now() - (14 - i) * 61e3 - 864e5, time: Math.round(5.1 * v * 100) * 10, penalty: '', note: '', type: 'X-Cross', pairs: ['BR'],
      inspection: Math.round(9.4 * SAMPLE[(i + 5) % 14] * 1.25 * 100) * 10, scramble: "B R' B2 U2 L' R' B L2 F' D2 B2 R2 U' B2 F' U2 F' L D2 R2",
    }]),
  ];
}
