import type { Page } from 'playwright-core';
import { act, type Scene } from './scenes.ts';
import { records as solveRecords } from './scenes-step-3.ts';
import { openPage } from './use-own.ts';

export const records = solveRecords;

const appearance = async (p: Page) => { await openPage(p, 'Settings'); await p.getByRole('tab', { name: 'Appearance' }).click(); };
const mockAppearance = async (p: Page) => { await act(p, 'stab', 'look'); await act(p, 'go', 'settings'); };
const to = (p: Page, heading: RegExp) => p.locator('h2', { hasText: heading }).evaluate((h) => { h.scrollIntoView(); });
const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true }).click();
/** The pages in another font. */
const inFont = (font: string): Scene => ({
  name: `font-${font.toLowerCase().replaceAll(' ', '-')}`,
  app: async (p) => { await appearance(p); await button(p, 'Choose a font'); await p.locator('.font-list .choose-row', { hasText: new RegExp(`^${font}12`) }).first().click(); await button(p, 'Close the list'); await to(p, /^Font$/); },
  mockup: async (p) => { await mockAppearance(p); await act(p, 'font', font); await to(p, /^Font$/); },
  after: (p) => button(p, 'Back to the normal font'),
});

export const scenes: Scene[] = [
  { name: 'font-and-new-best', app: async (p) => { await appearance(p); await to(p, /^Font$/); }, mockup: async (p) => { await mockAppearance(p); await to(p, /^Font$/); } },
  inFont('Verdana'), inFont('Comic Sans MS'), inFont('Times New Roman'),
];
