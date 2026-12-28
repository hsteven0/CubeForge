import type { Page } from 'playwright-core';
import { CASES, type CaseSetId } from '../src/cases/cases.ts';
import { inverse } from '../src/cube/notation.ts';
import { act, escape, type Scene } from './scenes.ts';
import { openPage } from './use-own.ts';
import { ready, trainer } from './use-timer.ts';

// The app gets the same times as the mockup's returning user, written straight to its data by screenshots.ts.
// The mockup gets the scramble the app made, so both show the same cube.

const session = (p: Page) => p.locator('.session-head .button').click();
const hold = async (p: Page, ms: number) => { await p.keyboard.down('Space'); await p.waitForTimeout(ms); };
const solve = async (p: Page) => { await openPage(p, 'Solve'); await ready(p); };
/** Lets go and leaves the timer as it was. */
const letGo = async (p: Page) => { await p.keyboard.press('Escape'); await p.keyboard.up('Space'); };
const running = async (p: Page) => { await hold(p, 600); await p.keyboard.up('Space'); await p.waitForTimeout(1200); };
/** Puts the app's scramble and case into the mockup. Undoing the scramble gives it the same cube. */
async function sameScramble(p: Page, app: Page, page: string): Promise<void> {
  const moves = await app.locator('.scramble .tile').allInnerTexts();
  const name = page === 'solve' ? '' : await app.locator('.stage-hint b').innerText({ timeout: 300 }).catch(() => '');
  const number = CASES[page as CaseSetId]?.find((c) => c.name === name)?.number ?? 1;
  await p.evaluate(([where, all, back, n]) => {
    const { S } = (window as any).__m;
    S[where].seq = [where === 'solve' ? all.join(' ') : { n, h: back.join(' '), s: all, sl: 'FR' }];
    S[where].ti = 0;
  }, [page, moves, inverse(moves), number] as const);
}
const mockSolve = async (p: Page, app: Page) => { await sameScramble(p, app, 'solve'); await act(p, 'go', 'solve'); };
const mockTrainer = async (p: Page, app: Page, page: string) => { await sameScramble(p, app, page); await act(p, 'go', page); await act(p, 'mode', 'train'); };

export const scenes: Scene[] = [
  { name: 'solve-with-times', app: solve, mockup: mockSolve },
  { name: 'session-menu', app: session, mockup: async (p, a) => { await mockSolve(p, a); await act(p, 'pop', 'sess'); }, after: escape },
  { name: 'solve-details', app: (p) => p.locator('button.solve-row').nth(4).click(), mockup: async (p, a) => { await mockSolve(p, a); await p.click('#h9'); }, after: escape },
  {
    name: 'solve-deleted-with-undo',
    app: (p) => p.locator('.quick').getByRole('button', { name: 'Delete' }).click(),
    mockup: async (p, a) => { await mockSolve(p, a); await act(p, 'qd'); },
    after: (p) => p.getByRole('button', { name: 'Undo', exact: true }).click(),
  },
  { name: 'holding', app: (p) => hold(p, 200), mockup: async (p, a) => { await mockSolve(p, a); await hold(p, 200); }, after: letGo, quick: true },
  { name: 'ready', app: (p) => hold(p, 700), mockup: async (p, a) => { await mockSolve(p, a); await hold(p, 700); }, after: letGo },
  { name: 'running', app: running, mockup: async (p, a) => { await mockSolve(p, a); await running(p); }, after: escape },
  { name: 'last-solve-tab', app: (p) => p.getByRole('button', { name: 'Last solve' }).click(), mockup: async (p, a) => { await mockSolve(p, a); await act(p, 'tab', 'last'); }, after: (p) => p.getByRole('button', { name: 'Session', exact: true }).click() },
  {
    name: 'solve-without-times',
    app: async (p) => { await session(p); await p.getByRole('button', { name: 'New session' }).click(); },
    mockup: async (p, a) => { await act(p, 'data', 'new'); await mockSolve(p, a); },
    after: async (p) => {
      await session(p); await p.locator('.session-menu > button', { hasText: 'Delete' }).click(); await p.getByRole('button', { name: 'Delete session' }).click();
    },
  },
  { name: 'f2l-trainer', app: (p) => trainer(p, 'F2L'), mockup: (p, a) => mockTrainer(p, a, 'f2l') },
  { name: 'oll-trainer', app: (p) => trainer(p, 'OLL'), mockup: (p, a) => mockTrainer(p, a, 'oll') },
  { name: 'case-picker', app: (p) => p.locator('.practicing').click(), mockup: async (p) => { await act(p, 'go', 'oll'); await act(p, 'mode', 'train'); await act(p, 'pkopen'); }, after: escape },
  { name: 'pll-trainer', app: (p) => trainer(p, 'PLL'), mockup: (p, a) => mockTrainer(p, a, 'pll') },
  {
    name: 'pll-trainer-hint',
    app: async (p) => { for (let i = 0; i < 3; i++) await p.keyboard.press('ArrowDown'); },
    mockup: async (p, a) => { await mockTrainer(p, a, 'pll'); for (let i = 0; i < 3; i++) await act(p, 'hint'); },
  },
];

/** The mockup's sample times, in ms. */
export const SAMPLE = [1.08, 0.97, 1.21, 0.93, 1.02, 1.11, 0.9, 1.04, 0.99, 1.15, 0.95, 1.06, 0.92, 0.96];
const BASE = { solve: 15.4, f2l: 2.4, oll: 1.9, pll: 2.2 };
export function records(): [kind: string, id: string, value: unknown][] {
  return Object.entries(BASE).flatMap(([page, base]) => [
    ['session', `${page}-sample`, { page, input: 'cube', name: 'Session 1', at: 1 }] as [string, string, unknown],
    ...SAMPLE.map((v, i): [string, string, unknown] => ['solve', `${page}-${String(i).padStart(2, '0')}`, {
      session: `${page}-sample`, at: Date.now() - (14 - i) * 47e3 - 864e5, time: Math.round(base * v * 100) * 10, penalty: i === 9 ? '+2' : '', note: '',
      scramble: "B R' B2 U2 L' R' B L2 F' D2 B2 R2 U' B2 F' U2 F' L D2 R2",
    }]),
  ]);
}
