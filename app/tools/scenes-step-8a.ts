import type { Page } from 'playwright-core';
import { act, type Scene } from './scenes.ts';
import { records as solveRecords } from './scenes-step-3.ts';
import { openPage } from './use-own.ts';

export const records = solveRecords;

const appearance = async (p: Page) => { await openPage(p, 'Settings'); await p.getByRole('tab', { name: 'Appearance' }).click(); };
const mockAppearance = async (p: Page) => { await act(p, 'stab', 'look'); await act(p, 'go', 'settings'); };
const choose = (p: Page, name: string) => p.getByRole('button', { name, exact: true }).click();
const accent = (name: string): Scene => ({
  name: `appearance-${name.toLowerCase().replace(' ', '-')}`,
  app: async (p) => { await appearance(p); await choose(p, name); },
  mockup: async (p) => { await act(p, 'acc', name); await mockAppearance(p); },
});
/** The OLL page with another accent. */
const oll = (name: string): Scene => ({
  name: `oll-${name.toLowerCase().replace(' ', '-')}`,
  app: async (p) => { await appearance(p); await choose(p, name); await openPage(p, 'OLL'); },
  mockup: async (p) => { await act(p, 'acc', name); await act(p, 'go', 'oll'); },
  after: async (p) => { await appearance(p); await choose(p, 'Neon green'); },
});

export const scenes: Scene[] = [accent('Neon green'), accent('Sky'), accent('Purple'), oll('Pink'), oll('Lime')];
