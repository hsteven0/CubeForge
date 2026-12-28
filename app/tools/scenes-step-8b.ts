import type { Page } from 'playwright-core';
import { STYLE_NAMES, type StyleId } from '../src/cube3d/styles.ts';
import { act, type Scene } from './scenes.ts';
import { records as solveRecords } from './scenes-step-3.ts';
import { openPage } from './use-own.ts';

export const records = solveRecords;

const appearance = async (p: Page) => { await openPage(p, 'Settings'); await p.getByRole('tab', { name: 'Appearance' }).click(); };
const mockAppearance = async (p: Page) => { await act(p, 'stab', 'look'); await act(p, 'go', 'settings'); };
const to = (p: Page, heading: string) => p.locator('h2', { hasText: heading }).evaluate((h) => { h.scrollIntoView(); });
const all = (id: StyleId): Scene => ({
  name: `all-styles-${id}`,
  app: async (p) => { await appearance(p); await p.getByRole('button', { name: 'See all 16 styles' }).click(); await p.locator('.style-card', { hasText: new RegExp(`^${STYLE_NAMES[id]}$`) }).click(); },
  mockup: async (p) => { await mockAppearance(p); await act(p, 'ast'); await act(p, 'sty', id === 'underglow' ? 'under' : id); },
  after: (p) => p.keyboard.press('Escape'),
});

export const scenes: Scene[] = [
  { name: 'appearance', app: appearance, mockup: mockAppearance },
  { name: 'sticker-colors', app: async (p) => { await appearance(p); await to(p, 'Cube style'); }, mockup: async (p) => { await mockAppearance(p); await to(p, 'Cube style'); } },
  { name: 'sticker-colors-own-too-alike', app: async (p) => { await appearance(p); await p.getByRole('button', { name: /^Your own/ }).click(); await p.locator('.own-colors input').nth(3).fill('#e8301e'); await to(p, 'Sticker colors'); },
    mockup: async (p) => { await mockAppearance(p); await act(p, 'stk', 'own'); await p.locator('.own input').nth(3).fill('#e8301e'); await to(p, 'Sticker colors'); },
    after: async (p) => { await p.getByRole('button', { name: 'Start over' }).click(); await p.getByRole('button', { name: /^Standard/ }).click(); } },
  all('glossy'), all('classic'), all('underglow'), all('carbon'),
];
