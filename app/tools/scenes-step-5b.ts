import type { Page } from 'playwright-core';
import { SAMPLE_TIME, sampleRecording } from './sample-solve.ts';
import { act, type Scene } from './scenes.ts';
import { records as solveRecords } from './scenes-step-3.ts';
import { mockLast } from './scenes-step-5b-empty.ts';
import { openPage } from './use-own.ts';
import { waitFor } from './use-page.ts';
import { ready } from './use-timer.ts';

// The app gets the mockup's own sample solve as a recording, so both show the same one.
export const records = (): [string, string, unknown][] => [...solveRecords(), ['solve', 'solve-99', { session: 'solve-sample', at: Date.now() - 1000, time: SAMPLE_TIME, penalty: '', note: '', scramble: "R U F", recording: 'complete' }]];
const sample = await sampleRecording();
export const recordings = (): [string, unknown][] => [['solve-99', sample]];

const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true });
const mock = (p: Page, a: Page) => mockLast(p, a, 'on');
/** Moves that belong to the steps before this one. */
const position = async (p: Page) => Number(/Move (\d+)/.exec(await p.locator('.replay .position').innerText())![1]);
const reach = async (p: Page, step: number) => { while (await position(p) < step) { const before = await position(p); await p.keyboard.press('ArrowRight'); await waitFor('the move', async () => (await position(p)) > before && (await button(p, 'Play').count()) === 1); } };
const mockReplay = async (p: Page, a: Page, card: number, steps = 0) => {
  await mock(p, a);
  await act(p, 'rj', card);
  for (let i = 0; i < steps; i++) { await p.click('#pF'); await p.waitForTimeout(500); }
};
export const scenes: Scene[] = [
  { name: 'breakdown', app: async (p) => { await openPage(p, 'Solve'); await ready(p); await button(p, 'Last solve').click(); await p.locator('.step').first().waitFor(); }, mockup: mock },
  { name: 'replay-at-the-start', app: async (p) => { await p.locator('.step').first().click(); await p.locator('.replay').waitFor(); await p.keyboard.press('Enter'); }, mockup: (p, a) => mockReplay(p, a, 0) },
  { name: 'replay-in-the-middle-with-a-rotation', app: async (p) => { await p.locator('.step').nth(2).click(); await reach(p, 12); }, mockup: (p, a) => mockReplay(p, a, 2, 2) },
  { name: 'replay-paused-after-clicking-a-card', app: (p) => p.locator('.step').nth(5).click(), mockup: (p, a) => mockReplay(p, a, 5), after: (p) => button(p, 'Back to solving').click() },
];
